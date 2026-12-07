// Authorized file access. The browser sends a Session id plus a path; this
// module pins the path inside that Session's workspace before asking the Host
// file service, so a crafted path cannot read outside the workspace.

import { httpError } from './errors.js'
import { extOf, kindOf } from './kinds.js'
import { resolveInside } from './paths.js'
import { scopeOf } from './session.js'

function mapFsError(error, path) {
  const code = error && typeof error.code === 'string' ? error.code : ''
  switch (code) {
    case 'workspace-file/not-found':
      return httpError(404, 'not-found', `找不到文件：${path}`)
    case 'workspace-file/not-regular-file':
      return httpError(400, 'bad-request', '目标不是普通文件。')
    case 'workspace-file/not-text':
      return httpError(415, 'unsupported', '这不是 UTF-8 文本文件。')
    case 'workspace-file/too-large':
      return httpError(413, 'output-too-large', '文件超过读取大小限制。')
    case 'workspace-file/not-directory':
      return httpError(400, 'bad-request', '目标不是目录。')
    case 'workspace-file/outside-workspace':
      return httpError(400, 'bad-request', '路径超出当前工作区。')
    default:
      return error
  }
}

function api(resolved) {
  const service = resolved.ctx.workspaceFiles
  if (!service) throw httpError(503, 'internal', '工作区文件服务不可用。')
  return service
}

/** Absolute path under the workspace root. */
export function absolutePath(resolved, requested) {
  return resolveInside(resolved.root, requested)
}

export function kindOfPath(filePath) {
  return kindOf(filePath)
}

export function extOfPath(filePath) {
  return extOf(filePath)
}

/** Stat one regular file inside the workspace. */
export async function statFile(resolved, requested, signal) {
  const abs = absolutePath(resolved, requested)
  try {
    const stat = await api(resolved).stat(scopeOf(resolved), abs, signal)
    if (!stat || typeof stat.absolutePath !== 'string') {
      throw httpError(404, 'not-found', `找不到文件：${requested}`)
    }
    // The service resolves links; refuse a resolved target that left the root.
    resolveInside(resolved.root, stat.absolutePath)
    return stat
  } catch (error) {
    throw mapFsError(error, requested)
  }
}

/** List one directory inside the workspace. */
export async function listDir(resolved, requested, signal) {
  const abs = absolutePath(resolved, requested || '.')
  try {
    const listing = await api(resolved).list(scopeOf(resolved), abs, signal)
    const entries = Array.isArray(listing?.entries) ? listing.entries : []
    return {
      path: typeof listing?.path === 'string' ? listing.path : '',
      entries: entries.slice(0, 1000).map(entry => ({
        name: String(entry.name || ''),
        type: entry.type === 'directory' ? 'directory' : entry.type === 'other' ? 'other' : 'file',
        ...(Number.isFinite(entry.size) ? { size: entry.size } : {}),
      })),
      truncated: Boolean(listing?.truncated) || entries.length > 1000,
    }
  } catch (error) {
    throw mapFsError(error, requested)
  }
}

/** Read a UTF-8 text page. */
export async function readText(resolved, requested, signal, limit = 4000) {
  const abs = absolutePath(resolved, requested)
  try {
    const page = await api(resolved).read(scopeOf(resolved), abs, { offset: 1, limit }, signal)
    return {
      text: typeof page?.text === 'string' ? page.text : '',
      lines: Number.isFinite(page?.lines) ? page.lines : 0,
      eof: Boolean(page?.eof),
    }
  } catch (error) {
    throw mapFsError(error, requested)
  }
}

/** Read the complete bytes of one file (bounded by the Host's complete-file cap). */
export async function readBytes(resolved, requested, signal) {
  const abs = absolutePath(resolved, requested)
  try {
    const bytes = await api(resolved).readBytes(scopeOf(resolved), abs, {}, signal)
    if (!bytes || !(bytes.data instanceof Uint8Array)) {
      throw httpError(500, 'internal', '文件读取结果无效。')
    }
    return {
      data: bytes.data,
      version: typeof bytes.version === 'string' ? bytes.version : '',
      bytes: typeof bytes.bytes === 'number' ? bytes.bytes : bytes.data.byteLength,
    }
  } catch (error) {
    throw mapFsError(error, requested)
  }
}
