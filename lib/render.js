// Render one page of a PDF/Word/PPT file to PNG through officeKit.

import { httpError } from './errors.js'
import { extOfPath } from './files.js'
import { isOfficeKitExt, kindOf } from './kinds.js'
import { officeSource } from './office-source.js'

const MAX_PIXELS = 16_777_216
const MAX_DIMENSION = 8192
const MAX_PNG_BYTES = 33_554_432

export function officeKitOf(ctx) {
  const service = ctx.get ? ctx.get('officeKit') : ctx.officeKit
  if (!service) return undefined
  return (typeof service.renderImages === 'function' || typeof service.convertTo === 'function')
    ? service
    : undefined
}

export async function renderPage(resolved, requested, page, dpi, cache, signal) {
  const ext = extOfPath(requested)
  if (!isOfficeKitExt(ext)) throw httpError(415, 'unsupported', '这种文件不支持页面渲染。')
  const officeKit = officeKitOf(resolved.ctx)
  if (!officeKit || typeof officeKit.renderImages !== 'function') {
    throw httpError(503, 'office-unavailable', 'Office 引擎不可用：无法渲染 Word/PPT/PDF 页面。')
  }
  const { stat, absolutePath, source } = await officeSource(resolved, requested, signal)
  const key = `${absolutePath}:${stat.version}:${page}:${dpi}`
  const hit = cache?.get(key)
  if (hit) return hit

  const result = await officeKit.renderImages({
    extension: ext,
    source,
    pages: [page],
    dpi,
    maxImages: 1,
    maxPixels: MAX_PIXELS,
    maxDimension: MAX_DIMENSION,
    maxBytes: MAX_PNG_BYTES,
  }, signal)

  const image = Array.isArray(result?.images) ? result.images[0] : undefined
  const pageCount = Number.isSafeInteger(result?.pageCount) ? result.pageCount : 0
  if (!image || !(image.png instanceof Uint8Array) || !image.png.byteLength) {
    throw httpError(500, 'render-failed', 'Office 引擎没有返回页面图像。')
  }
  if (pageCount > 0 && (page < 1 || page > pageCount)) {
    throw httpError(400, 'bad-request', `页码超出范围：文档共 ${pageCount} 页。`)
  }
  const value = {
    png: Buffer.from(image.png),
    width: Number.isFinite(image.width) ? image.width : 0,
    height: Number.isFinite(image.height) ? image.height : 0,
    dpi: Number.isFinite(result?.dpi) ? result.dpi : dpi,
    pageCount,
    missingFonts: Array.isArray(result?.missingFonts) ? result.missingFonts : [],
    kind: kindOf(absolutePath),
  }
  cache?.set(key, value, value.png.length)
  return value
}

/** Give callers the page count without keeping the page image. */
export async function pageCountOf(resolved, requested, dpi, cache, signal) {
  const rendered = await renderPage(resolved, requested, 1, dpi, cache, signal)
  return rendered.pageCount
}
