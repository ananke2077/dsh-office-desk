// Collect the files a Session changed through the Host workspace-change
// recorder, then copy them into a stable per-conversation folder.

import { copyFile, mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { httpError } from './errors.js'
import { outRoot, ensureDir, timestampToken, uniqueDir } from './outputs.js'
import { relativeDisplay, sanitizeName } from './paths.js'

const MAX_FILES = 200
const MAX_BYTES = 100 * 1024 * 1024
const LIST_CACHE_MS = 2_000
const ARCHIVE_MAX = 1_000
const FILE_TOOLS = new Set(['write', 'edit', 'multi_edit', 'apply_patch', 'create_file'])
const listCache = new Map()

function service(ctx, name) {
  try { return ctx.get ? ctx.get(name) : ctx[name] } catch { return undefined }
}

function inside(root, target) {
  const relative = path.relative(root, target)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function absFile(root, filePath) {
  return path.isAbsolute(filePath) ? path.resolve(filePath) : path.resolve(root, filePath)
}

function mergeSummary(state, summary) {
  if (!summary) return
  if (!state.cwd && summary.cwd) state.cwd = summary.cwd
  for (const file of summary.files || []) {
    if (!file || typeof file.path !== 'string') continue
    state.files.set(file.path, {
      path: file.path,
      display: file.display || file.path,
      added: Number(file.added) || 0,
      deleted: Number(file.deleted) || 0,
      binary: Boolean(file.binary),
      oversized: Boolean(file.oversized),
      origin: 'workspace',
    })
  }
}

function candidatesFromArguments(name, args) {
  const paths = []
  if (!args || typeof args !== 'object') return paths
  for (const key of ['file_path', 'filePath', 'path', 'target']) {
    if (typeof args[key] === 'string' && args[key].trim()) paths.push(args[key])
  }
  if (name === 'apply_patch' && typeof args.patch === 'string') {
    const pattern = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm
    let match
    while ((match = pattern.exec(args.patch))) paths.push(match[1].trim())
  }
  return paths
}

// workspaceChanges keeps summaries only while this Host process is alive.
// After a DSH restart the summaries disappear even though the change events
// remain in the session log. File-tool calls are a durable fallback so the
// pending list never silently becomes zero.
function sessionEventFiles(resolved) {
  const root = resolved.root
  const found = new Map()
  if (typeof resolved.session?.ownEvents !== 'function') return found
  const remember = (candidate, time) => {
    if (typeof candidate !== 'string' || !candidate.trim()) return
    const absolute = absFile(root, candidate)
    if (!inside(root, absolute)) return
    const relative = path.relative(root, absolute).replace(/\\/g, '/')
    if (!relative) return
    const key = relative.toLowerCase()
    if (found.has(key)) return
    found.set(key, {
      path: relative,
      display: relative,
      added: 0,
      deleted: 0,
      origin: 'session',
      lastEventAt: Number(time) || 0,
    })
  }
  for (const event of resolved.session.ownEvents()) {
    if (event?.type === 'deliverables/presented') {
      for (const file of event.data?.files || []) remember(file?.path, event.time)
      continue
    }
    if (event?.type !== 'tool/call') continue
    const data = event.data || {}
    const name = String(data.name || '')
    if (!FILE_TOOLS.has(name)) continue
    let args = data.arguments
    if (typeof args === 'string') {
      try { args = JSON.parse(args) } catch { args = null }
    }
    for (const candidate of candidatesFromArguments(name, args)) remember(candidate, event.time)
  }
  return found
}

export async function listSessionFiles(ctx, resolved, signal) {
  const cached = listCache.get(resolved.id)
  if (cached && Date.now() - cached.at < LIST_CACHE_MS) return cached.value
  const changes = service(ctx, 'workspaceChanges')
  const state = { cwd: resolved.root, files: new Map() }
  let source = 'none'
  let hasSummary = false
  let lastError
  try {
    const events = typeof resolved.session?.ownEvents === 'function' ? resolved.session.ownEvents() : []
    for (const event of events) {
      if (event?.type !== 'workspace/changes' || !Number.isFinite(event.seq)) continue
      const summary = changes?.summary?.(resolved.id, event.seq)
      if (summary) hasSummary = true
      mergeSummary(state, summary)
    }
    if (state.files.size) source = 'live'
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    lastError = error
  }
  const eventFiles = sessionEventFiles(resolved)
  let hasSessionEvents = false
  for (const [key, file] of eventFiles) {
    if (state.files.has(key) || state.files.has(file.path)) continue
    state.files.set(key, file)
    hasSessionEvents = true
  }
  if (hasSessionEvents) source = hasSummary ? 'live+session' : 'session'
  const files = await Promise.all([...state.files.values()].map(async (file) => {
    const absolute = absFile(resolved.root, file.path)
    if (!inside(resolved.root, absolute)) return { ...file, missing: true, mtimeMs: file.lastEventAt || 0, bytes: 0 }
    let info
    try { info = await stat(absolute) } catch { info = null }
    return {
      ...file,
      missing: !info?.isFile(),
      mtimeMs: info?.mtimeMs || file.lastEventAt || 0,
      bytes: info?.size || 0,
    }
  }))
  files.sort((a, b) => a.path.localeCompare(b.path))
  const value = {
    sessionId: resolved.id,
    cwd: state.cwd || resolved.root,
    files,
    total: files.length,
    added: files.reduce((sum, file) => sum + file.added, 0),
    deleted: files.reduce((sum, file) => sum + file.deleted, 0),
    source,
    ...(lastError ? { warning: '部分变更记录不可用，已展示能读到的文件。' } : {}),
  }
  listCache.set(resolved.id, { at: Date.now(), value })
  return value
}

export async function saveSessionFiles(ctx, resolved, requestedPaths, signal) {
  listCache.delete(resolved.id)
  const discovered = requestedPaths?.length
    ? { files: requestedPaths.map(path => ({ path })), source: 'selected' }
    : await listSessionFiles(ctx, resolved, signal)
  const root = resolved.root
  const paths = [...new Set((discovered.files || []).map(file => file.path).filter(Boolean))]
  if (!paths.length) throw httpError(409, 'no-files', '当前会话没有可保存的文件；请先在右侧栏打开文件。')
  const base = path.join(outRoot(root), 'sessions', sanitizeName(resolved.id.slice(0, 16)))
  await ensureDir(base)
  const targetRoot = uniqueDir(base, timestampToken())
  const filesDir = path.join(targetRoot, 'files')
  await mkdir(filesDir, { recursive: true })
  const copied = []
  const skipped = []
  let totalBytes = 0
  for (const filePath of paths.slice(0, MAX_FILES)) {
    const absolute = absFile(root, filePath)
    if (!inside(root, absolute)) { skipped.push({ path: filePath, reason: 'outside-workspace' }); continue }
    let info
    try { info = await stat(absolute) } catch { skipped.push({ path: filePath, reason: 'missing' }); continue }
    if (!info.isFile()) { skipped.push({ path: filePath, reason: 'not-a-file' }); continue }
    if (info.size > MAX_BYTES || totalBytes + info.size > MAX_BYTES) {
      skipped.push({ path: filePath, reason: 'too-large' }); continue
    }
    const relative = relativeDisplay(root, absolute)
    const destination = path.join(filesDir, relative)
    await mkdir(path.dirname(destination), { recursive: true })
    try {
      await copyFile(absolute, destination)
      totalBytes += info.size
      copied.push({
        path: filePath,
        relative,
        savedRelative: relativeDisplay(root, destination),
        bytes: info.size,
      })
    } catch {
      skipped.push({ path: filePath, reason: 'copy-failed' })
    }
  }
  const manifest = {
    sessionId: resolved.id,
    cwd: root,
    savedAt: new Date().toISOString(),
    source: discovered.source || 'current-file',
    files: copied,
    skipped,
  }
  const manifestPath = path.join(targetRoot, 'manifest.json')
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  await writeFile(path.join(targetRoot, 'README.md'), [
    '# 本对话文件备份',
    '',
    `- Session: ${resolved.id}`,
    `- 工作目录: ${root}`,
    `- 备份时间: ${manifest.savedAt}`,
    `- 已保存: ${copied.length} 个文件`,
    '',
    '原始文件未被移动或删除；manifest.json 记录了原始路径。',
    '',
  ].join('\n'), 'utf8')
  return {
    directory: targetRoot,
    relativeDirectory: relativeDisplay(root, targetRoot),
    manifestRelativePath: relativeDisplay(root, manifestPath),
    copied: copied.length,
    skipped,
    bytes: totalBytes,
  }
}

function archiveBase(root, sessionId) {
  return path.join(outRoot(root), 'sessions', sanitizeName(sessionId.slice(0, 16)))
}

function cleanAlias(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

function extOf(name) {
  return path.extname(String(name || '')).replace(/^\./, '').toLowerCase()
}

async function readArchiveManifest(resolved, manifestRelative) {
  const root = resolved.root
  const manifestAbs = absFile(root, String(manifestRelative || ''))
  const base = archiveBase(root, resolved.id)
  if (path.basename(manifestAbs).toLowerCase() !== 'manifest.json' || !inside(base, manifestAbs)) {
    throw httpError(400, 'bad-archive', '不是本会话的归档清单。')
  }
  let manifest
  try {
    manifest = JSON.parse(await readFile(manifestAbs, 'utf8'))
  } catch {
    throw httpError(404, 'archive-not-found', '归档清单不存在或已损坏。')
  }
  if (!manifest || typeof manifest !== 'object' || !Array.isArray(manifest.files)) {
    throw httpError(400, 'bad-archive', '归档清单格式不正确。')
  }
  if (manifest.sessionId && manifest.sessionId !== resolved.id) {
    throw httpError(403, 'bad-archive', '归档不属于当前会话。')
  }
  const batchDir = path.dirname(manifestAbs)
  const categoriesDir = path.join(archiveBase(root, resolved.id), 'categories')
  return { manifestAbs, manifest, batchDir, filesDir: path.join(batchDir, 'files'), categoriesDir }
}

async function writeArchiveManifest(manifestAbs, manifest) {
  const temporary = `${manifestAbs}.tmp`
  await writeFile(temporary, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  await rename(temporary, manifestAbs)
}

export async function listSessionArchives(resolved) {
  const root = resolved.root
  const base = archiveBase(root, resolved.id)
  const categoriesDir = path.join(base, 'categories')
  const categories = new Set()
  try {
    for (const entry of await readdir(categoriesDir, { withFileTypes: true })) {
      if (entry.isDirectory()) categories.add(entry.name)
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  let entries
  try {
    entries = await readdir(base, { withFileTypes: true })
  } catch (error) {
    if (error?.code === 'ENOENT') return {
      sessionId: resolved.id,
      archives: 0,
      categories: [...categories].sort(),
      files: [],
      total: 0,
    }
    throw error
  }
  const files = []
  const seen = new Set()
  let archives = 0
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const batchDir = path.join(base, entry.name)
    const manifestPath = path.join(batchDir, 'manifest.json')
    let manifest
    try { manifest = JSON.parse(await readFile(manifestPath, 'utf8')) } catch { continue }
    if (!manifest || !Array.isArray(manifest.files)) continue
    if (manifest.sessionId && manifest.sessionId !== resolved.id) continue
    archives += 1
    for (const file of manifest.files) {
      if (!file || typeof file.savedRelative !== 'string') continue
      const savedAbs = absFile(root, file.savedRelative)
      const batchFiles = path.join(batchDir, 'files')
      if (!inside(batchFiles, savedAbs) && !inside(categoriesDir, savedAbs)) continue
      if (seen.has(file.savedRelative)) continue
      seen.add(file.savedRelative)
      let info
      try { info = await stat(savedAbs) } catch { info = null }
      const savedName = path.basename(savedAbs)
      const alias = cleanAlias(file.alias)
      const category = cleanAlias(file.category)
      if (category) categories.add(category)
      const savedAt = typeof manifest.savedAt === 'string' ? manifest.savedAt : ''
      const savedAtMs = Date.parse(savedAt) || info?.mtimeMs || 0
      files.push({
        id: file.savedRelative,
        archiveRelative: relativeDisplay(root, batchDir),
        manifestRelativePath: relativeDisplay(root, manifestPath),
        savedRelative: file.savedRelative,
        originalPath: file.path || '',
        relative: file.relative || '',
        name: savedName,
        alias,
        category,
        display: alias || savedName,
        type: extOf(savedName),
        bytes: Number(file.bytes) || info?.size || 0,
        missing: !info?.isFile(),
        savedAt,
        savedAtMs,
      })
    }
  }
  files.sort((a, b) => b.savedAtMs - a.savedAtMs || a.display.localeCompare(b.display))
  return {
    sessionId: resolved.id,
    archives,
    categories: [...categories].sort((a, b) => a.localeCompare(b, 'zh-CN')),
    files: files.slice(0, ARCHIVE_MAX),
    total: files.length,
  }
}

export async function renameSessionArchive(resolved, input) {
  const { manifestAbs, manifest } = await readArchiveManifest(resolved, input?.manifestRelativePath)
  const savedRelative = String(input?.savedRelative || '')
  const entry = manifest.files.find(file => file && file.savedRelative === savedRelative)
  if (!entry) throw httpError(404, 'archive-entry-not-found', '归档文件不存在。')
  const alias = cleanAlias(input?.alias)
  if (alias) entry.alias = alias
  else delete entry.alias
  await writeArchiveManifest(manifestAbs, manifest)
  return {
    ok: true,
    savedRelative,
    alias,
    display: alias || path.basename(savedRelative),
  }
}

export async function deleteSessionArchive(resolved, input) {
  const { manifestAbs, manifest, filesDir, categoriesDir } = await readArchiveManifest(resolved, input?.manifestRelativePath)
  const savedRelative = String(input?.savedRelative || '')
  const index = manifest.files.findIndex(file => file && file.savedRelative === savedRelative)
  if (index < 0) throw httpError(404, 'archive-entry-not-found', '归档文件不存在。')
  const entry = manifest.files[index]
  const savedAbs = absFile(resolved.root, savedRelative)
  if (!inside(filesDir, savedAbs) && !inside(categoriesDir, savedAbs)) {
    throw httpError(400, 'bad-archive', '只能删除归档目录里的副本。')
  }
  let removed = false
  try {
    const info = await stat(savedAbs)
    if (!info.isFile()) throw httpError(400, 'bad-archive', '归档路径不是文件。')
    await rm(savedAbs, { force: true })
    removed = true
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  manifest.files.splice(index, 1)
  await writeArchiveManifest(manifestAbs, manifest)
  return {
    ok: true,
    removed,
    remaining: manifest.files.length,
    originalPath: entry.path || '',
  }
}

export function cleanCategoryName(value) {
  const name = String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
  if (!name) throw httpError(400, 'bad-category', '分类名称不能为空。')
  if (name.length > 60) throw httpError(400, 'bad-category', '分类名称最多 60 个字符。')
  if (name === '.' || name === '..' || /[. ]$/.test(name) || /[<>:"/\\|?*]/.test(name)) {
    throw httpError(400, 'bad-category', '分类名称包含文件系统不允许的字符。')
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) {
    throw httpError(400, 'bad-category', '这个分类名称是 Windows 保留名。')
  }
  return name
}

async function listCategoryDirs(categoriesDir) {
  try {
    return (await readdir(categoriesDir, { withFileTypes: true }))
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

async function resolveCategoryName(categoriesDir, value) {
  const name = cleanCategoryName(value)
  const existing = (await listCategoryDirs(categoriesDir)).find(item => item.toLowerCase() === name.toLowerCase())
  return existing || name
}

export async function createSessionArchiveCategory(resolved, value) {
  const root = resolved.root
  const categoriesDir = path.join(archiveBase(root, resolved.id), 'categories')
  await mkdir(categoriesDir, { recursive: true })
  const name = await resolveCategoryName(categoriesDir, value)
  const directory = path.join(categoriesDir, name)
  let created = false
  try {
    await stat(directory)
  } catch {
    await mkdir(directory)
    created = true
  }
  return {
    ok: true,
    name,
    created,
    categories: (await listCategoryDirs(categoriesDir)).sort((a, b) => a.localeCompare(b, 'zh-CN')),
  }
}

export async function deleteSessionArchiveCategory(resolved, value) {
  const root = resolved.root
  const categoriesDir = path.join(archiveBase(root, resolved.id), 'categories')
  const category = await resolveCategoryName(categoriesDir, value)
  const directory = path.join(categoriesDir, category)
  let isDirectory = false
  try { isDirectory = (await stat(directory)).isDirectory() } catch { isDirectory = false }
  if (!isDirectory) throw httpError(404, 'category-not-found', '分类文件夹不存在。')
  const listed = await listSessionArchives(resolved)
  const affected = listed.files.filter(file => (file.category || '').toLowerCase() === category.toLowerCase())
  let moved = 0
  for (const file of affected) {
    await moveSessionArchive(resolved, {
      manifestRelativePath: file.manifestRelativePath,
      savedRelative: file.savedRelative,
      category: '',
    })
    moved += 1
  }
  await pruneEmptyDirs(directory)
  if (await fileExists(directory)) {
    throw httpError(409, 'category-not-empty', '分类文件夹里还有未登记文件，未删除文件夹。')
  }
  return {
    ok: true,
    name: category,
    moved,
    categories: (await listCategoryDirs(categoriesDir)).sort((a, b) => a.localeCompare(b, 'zh-CN')),
  }
}

async function fileExists(target) {
  try { await stat(target); return true } catch { return false }
}

async function pruneEmptyDirs(directory) {
  let entries
  try { entries = await readdir(directory, { withFileTypes: true }) } catch { return }
  for (const entry of entries) {
    if (entry.isDirectory()) await pruneEmptyDirs(path.join(directory, entry.name))
  }
  try { await rmdir(directory) } catch { /* not empty or already gone */ }
}

async function uniqueFilePath(desired) {
  if (!(await fileExists(desired))) return desired
  const extension = path.extname(desired)
  const base = desired.slice(0, desired.length - extension.length)
  for (let index = 1; index < 1000; index += 1) {
    const candidate = `${base} (${index})${extension}`
    if (!(await fileExists(candidate))) return candidate
  }
  throw httpError(409, 'archive-name-conflict', '归档目录里同名文件太多。')
}

function entryRelative(entry, root, oldAbs) {
  const relative = String(entry?.relative || '').replace(/\\/g, '/')
  const normalized = path.normalize(relative)
  if (relative && !path.isAbsolute(normalized) && !normalized.split(path.sep).includes('..')) return normalized
  return path.relative(root, oldAbs)
}

export async function moveSessionArchive(resolved, input) {
  const { manifestAbs, manifest, batchDir, filesDir, categoriesDir } = await readArchiveManifest(resolved, input?.manifestRelativePath)
  const savedRelative = String(input?.savedRelative || '')
  const entry = manifest.files.find(file => file && file.savedRelative === savedRelative)
  if (!entry) throw httpError(404, 'archive-entry-not-found', '归档文件不存在。')
  const root = resolved.root
  const oldAbs = absFile(root, savedRelative)
  if (!inside(filesDir, oldAbs) && !inside(categoriesDir, oldAbs)) {
    throw httpError(400, 'bad-archive', '只能移动归档目录里的副本。')
  }
  const requestedCategory = String(input?.category || '').trim()
  const category = requestedCategory ? await resolveCategoryName(categoriesDir, requestedCategory) : ''
  const relative = entryRelative(entry, root, oldAbs)
  let destination
  if (category) {
    const categoryDir = path.join(categoriesDir, category)
    await mkdir(categoryDir, { recursive: true })
    destination = path.resolve(categoryDir, relative)
    if (!inside(categoryDir, destination)) destination = path.join(categoryDir, path.basename(oldAbs))
  } else {
    destination = path.resolve(batchDir, 'files', relative)
    if (!inside(filesDir, destination)) destination = path.join(filesDir, path.basename(oldAbs))
  }
  if (oldAbs === destination) {
    if (category) entry.category = category
    else delete entry.category
    await writeArchiveManifest(manifestAbs, manifest)
    return { ok: true, savedRelative, category, display: cleanAlias(entry.alias) || path.basename(destination) }
  }
  try {
    const info = await stat(oldAbs)
    if (!info.isFile()) throw httpError(400, 'bad-archive', '归档路径不是文件。')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    throw httpError(404, 'archive-entry-not-found', '归档副本不存在。')
  }
  await mkdir(path.dirname(destination), { recursive: true })
  if (await fileExists(destination)) destination = await uniqueFilePath(destination)
  try {
    await rename(oldAbs, destination)
  } catch (error) {
    if (error?.code !== 'EXDEV') throw error
    await copyFile(oldAbs, destination)
    await rm(oldAbs, { force: true })
  }
  entry.savedRelative = relativeDisplay(root, destination)
  if (category) entry.category = category
  else delete entry.category
  await writeArchiveManifest(manifestAbs, manifest)
  return {
    ok: true,
    savedRelative: entry.savedRelative,
    category,
    display: cleanAlias(entry.alias) || path.basename(destination),
    archiveRelative: relativeDisplay(root, batchDir),
  }
}
