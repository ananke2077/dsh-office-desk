// Office conversions and the image-based PDF page tools.

import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { httpError } from './errors.js'
import { extOfPath } from './files.js'
import { isOfficeKitExt, OFFICE_EXT } from './kinds.js'
import { officeSource } from './office-source.js'
import { baseStem, pagesToken, sanitizeName } from './paths.js'
import { copyFileOut, timestampToken, writeImageSet } from './outputs.js'
import { cleanupScratch, imagesToPdf, makePdfScratch, readTextFile } from './python.js'
import { parsePageRange } from './range.js'
import { officeKitOf, renderPage } from './render.js'

const MAX_PIXELS = 16_777_216
const MAX_DIMENSION = 8192
const MAX_BATCH_BYTES = 128 * 1024 * 1024
const MAX_EXPORT_PAGES = 100
const MAX_MERGE_FILES = 20
const MAX_MERGE_PAGES = 200
const CHUNK_PAGES = 10

function requireOfficeKit(ctx, method = 'convertTo') {
  const service = officeKitOf(ctx)
  if (!service || typeof service[method] !== 'function') {
    throw httpError(503, 'office-unavailable', 'Office 引擎不可用：转换与页面导出暂时无法使用。')
  }
  return service
}

function imageRequest(source, extension, pages, dpi, maxImages) {
  return {
    extension,
    source,
    pages,
    dpi,
    maxImages,
    maxPixels: MAX_PIXELS,
    maxDimension: MAX_DIMENSION,
    maxBytes: MAX_BATCH_BYTES,
  }
}

/**
 * Render pages in small batches. One 100-page batch can exceed the engine's
 * per-operation deadline, so each request stays at ten pages and the caller
 * still receives the complete, ordered set.
 */
async function renderPagesInChunks(officeKit, source, extension, pages, dpi, signal) {
  const images = []
  const missingFonts = new Set()
  let pageCount = 0
  for (let index = 0; index < pages.length; index += CHUNK_PAGES) {
    const chunk = pages.slice(index, index + CHUNK_PAGES)
    const result = await officeKit.renderImages(
      imageRequest(source, extension, chunk, dpi, chunk.length),
      signal,
    )
    if (Number.isSafeInteger(result?.pageCount)) pageCount = result.pageCount
    if (Array.isArray(result?.missingFonts)) result.missingFonts.forEach(font => missingFonts.add(font))
    if (Array.isArray(result?.images)) images.push(...result.images)
  }
  return { images, pageCount, missingFonts: [...missingFonts] }
}

/** Convert one Office file to PDF or plain text and save a copy in the workspace. */
export async function convertDocument(resolved, requested, format, signal) {
  const ext = extOfPath(requested)
  if (!OFFICE_EXT.has(ext)) {
    throw httpError(415, 'unsupported', '只有 Word/PPT/Excel/ODF 可以转换；PDF 请用页面工具。')
  }
  if (format !== 'pdf' && format !== 'txt') {
    throw httpError(400, 'bad-request', '转换格式只能是 pdf 或 txt。')
  }
  const officeKit = requireOfficeKit(resolved.ctx)
  const { stat, source } = await officeSource(resolved, requested, signal)
  const stem = baseStem(stat.absolutePath)
  const result = await officeKit.convertTo({
    extension: ext,
    format,
    source,
    output: { owner: resolved.id, name: `${sanitizeName(stem)}.${format}` },
  }, signal)
  if (!result || typeof result.path !== 'string') {
    throw httpError(500, 'render-failed', 'Office 引擎没有返回输出文件。')
  }
  const copied = await copyFileOut(resolved.root, result.path, stem, format)
  const payload = {
    ...copied,
    pages: Number.isSafeInteger(result.pageCount) ? result.pageCount : null,
    missingFonts: Array.isArray(result.missingFonts) ? result.missingFonts : [],
  }
  if (format === 'txt') {
    const text = await readTextFile(copied.absolutePath)
    payload.textPreview = text.text
    payload.truncated = text.truncated
  }
  return payload
}

/** Export the current page or every page as PNG files. */
export async function exportImages(resolved, requested, selection, page, dpi, signal, cache) {
  const ext = extOfPath(requested)
  if (!isOfficeKitExt(ext)) {
    throw httpError(415, 'unsupported', '这种文件不能导出页面图片。')
  }
  const officeKit = requireOfficeKit(resolved.ctx, 'renderImages')
  const all = selection === 'all'
  let pages
  if (all) {
    // The Host service takes an explicit page array; resolve the count from a
    // single-page render first (also cached for the toolbar).
    const first = await renderPage(resolved, requested, 1, 96, cache, signal)
    const count = first.pageCount
    if (!count) throw httpError(415, 'unsupported', '无法确定文档页数。')
    if (count > MAX_EXPORT_PAGES) {
      throw httpError(413, 'output-too-large', `一次最多导出 ${MAX_EXPORT_PAGES} 页，请用页面工具分批处理。`)
    }
    pages = Array.from({ length: count }, (_, index) => index + 1)
  } else {
    pages = [page]
  }
  const { stat, source } = await officeSource(resolved, requested, signal)
  const result = await renderPagesInChunks(officeKit, source, ext, pages, dpi, signal)
  const images = Array.isArray(result?.images) ? result.images : []
  if (images.length === 0) throw httpError(500, 'render-failed', '没有可导出的页面。')
  const written = await writeImageSet(resolved.root, images, baseStem(stat.absolutePath))
  return {
    ...written,
    pageCount: Number.isSafeInteger(result.pageCount) ? result.pageCount : images.length,
    missingFonts: result.missingFonts,
  }
}

/** Render selected PDF pages and assemble them into a new image-based PDF. */
export async function extractPdfPages(resolved, requested, rangeInput, dpi, signal, cache) {
  if (extOfPath(requested) !== 'pdf') {
    throw httpError(415, 'unsupported', '按页码提取只支持 PDF；Word/PPT 请先转 PDF。')
  }
  const officeKit = requireOfficeKit(resolved.ctx, 'renderImages')
  const first = await renderPage(resolved, requested, 1, 96, cache, signal)
  const pageCount = first.pageCount
  if (!pageCount) throw httpError(500, 'render-failed', '无法确定 PDF 页数。')
  const pages = parsePageRange(rangeInput, pageCount)
  const { stat, source } = await officeSource(resolved, requested, signal)
  const result = await renderPagesInChunks(officeKit, source, 'pdf', pages, dpi, signal)
  const images = Array.isArray(result?.images) ? result.images : []
  if (images.length !== pages.length) {
    throw httpError(500, 'render-failed', '渲染出的页数与选择不一致。')
  }
  // The engine reports document order, while the user may have typed 3,1,5.
  const byPage = new Map()
  for (const image of images) {
    if (Number.isSafeInteger(image.page)) byPage.set(image.page, image)
  }
  const ordered = pages.map(pageNumber => byPage.get(pageNumber) || images[pages.indexOf(pageNumber)])
  if (ordered.some(image => !image)) {
    throw httpError(500, 'render-failed', '渲染结果缺少所选页面。')
  }
  const scratch = await makePdfScratch()
  try {
    const pngPaths = []
    for (let index = 0; index < ordered.length; index += 1) {
      const pngPath = path.join(scratch, `page-${String(index + 1).padStart(3, '0')}.png`)
      await writeFile(pngPath, ordered[index].png)
      pngPaths.push(pngPath)
    }
    const output = path.join(scratch, 'output.pdf')
    await imagesToPdf(pngPaths, output, dpi, signal)
    const copied = await copyFileOut(
      resolved.root,
      output,
      `${baseStem(stat.absolutePath)}-pages-${pagesToken(pages)}`,
      'pdf',
    )
    return { ...copied, pages: images.length, pageCount, requestedPages: pages }
  } finally {
    await cleanupScratch(scratch)
  }
}

/** Merge several PDFs in the given order into one image-based PDF. */
export async function mergePdfs(resolved, requestedPaths, dpi, signal, cache) {
  if (!Array.isArray(requestedPaths) || requestedPaths.length < 2) {
    throw httpError(400, 'bad-request', '至少选择两个 PDF。')
  }
  if (requestedPaths.length > MAX_MERGE_FILES) {
    throw httpError(413, 'output-too-large', `一次最多合并 ${MAX_MERGE_FILES} 个 PDF。`)
  }
  const officeKit = requireOfficeKit(resolved.ctx, 'renderImages')
  const scratch = await makePdfScratch()
  try {
    const pngPaths = []
    let total = 0
    for (const requested of requestedPaths) {
      if (typeof requested !== 'string' || extOfPath(requested) !== 'pdf') {
        throw httpError(415, 'unsupported', '只能合并 PDF 文件。')
      }
      const first = await renderPage(resolved, requested, 1, 96, cache, signal)
      const count = first.pageCount
      if (!count) throw httpError(415, 'unsupported', `无法读取 ${path.basename(requested)} 的页数。`)
      total += count
      if (total > MAX_MERGE_PAGES) {
        throw httpError(413, 'output-too-large', `合并后最多 ${MAX_MERGE_PAGES} 页。`)
      }
      const pages = Array.from({ length: count }, (_, index) => index + 1)
      const { source } = await officeSource(resolved, requested, signal)
      const result = await renderPagesInChunks(officeKit, source, 'pdf', pages, dpi, signal)
      const images = Array.isArray(result?.images) ? result.images : []
      if (images.length !== pages.length) {
        throw httpError(500, 'render-failed', `无法完整读取 ${path.basename(requested)} 的页面。`)
      }
      for (const image of images) {
        const pngPath = path.join(scratch, `page-${String(pngPaths.length + 1).padStart(3, '0')}.png`)
        await writeFile(pngPath, image.png)
        pngPaths.push(pngPath)
      }
    }
    const output = path.join(scratch, 'merged.pdf')
    await imagesToPdf(pngPaths, output, dpi, signal)
    const copied = await copyFileOut(resolved.root, output, `merged-${timestampToken()}`, 'pdf')
    return { ...copied, pages: total, files: requestedPaths.length }
  } finally {
    await cleanupScratch(scratch)
  }
}
