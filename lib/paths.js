// Path guards and output naming. Everything the browser asks for is resolved
// against one Session workspace root; nothing escapes it.

import { existsSync } from 'node:fs'
import path from 'node:path'
import { httpError } from './errors.js'

function comparable(value) {
  return process.platform === 'win32' ? value.toLowerCase() : value
}

/** True when target is root itself or lies below it. */
export function isInside(root, target) {
  const base = comparable(path.resolve(root))
  const abs = comparable(path.resolve(target))
  return abs === base || abs.startsWith(base + path.sep)
}

/** Resolve target under root or throw a 400. */
export function resolveInside(root, target) {
  if (typeof target !== 'string' || target.length === 0) {
    throw httpError(400, 'bad-request', '缺少文件路径。')
  }
  const abs = path.resolve(root, target)
  if (!isInside(root, abs)) {
    throw httpError(400, 'bad-request', '路径超出当前工作区。')
  }
  return abs
}

/** A conservative Windows-safe file name, capped for very long source names. */
export function sanitizeName(name) {
  const raw = typeof name === 'string' ? name : 'file'
  let value = raw
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .replace(/\s+/g, ' ')
  if (!value) value = 'file'
  if (value.length > 80) value = value.slice(0, 80)
  return value
}

/** Source file name without its extension, sanitized. */
export function baseStem(filePath) {
  const base = path.basename(String(filePath || 'file'))
  const dot = base.lastIndexOf('.')
  return sanitizeName(dot > 0 ? base.slice(0, dot) : base)
}

/** First free `<dir>/<stem><suffix>.<ext>`; never overwrites. */
export function uniquePath(dir, stem, ext, suffix = '') {
  const safeExt = ext ? `.${String(ext).replace(/^\./, '')}` : ''
  let candidate = path.join(dir, `${stem}${suffix}${safeExt}`)
  let index = 1
  while (existsSync(candidate)) {
    candidate = path.join(dir, `${stem}${suffix} (${index})${safeExt}`)
    index += 1
    if (index > 999) throw httpError(409, 'output-too-large', '同名文件过多，请清理输出目录。')
  }
  return candidate
}

/** Workspace-relative display path with forward slashes. */
export function relativeDisplay(root, abs) {
  return path.relative(path.resolve(root), path.resolve(abs)).split(path.sep).join('/')
}

/** Short stable token for a page list, used in output names. */
export function pagesToken(pages) {
  if (!Array.isArray(pages) || pages.length === 0) return 'pages'
  if (pages.length === 1) return `p${pages[0]}`
  return `p${pages[0]}-${pages[pages.length - 1]}-${pages.length}`
}
