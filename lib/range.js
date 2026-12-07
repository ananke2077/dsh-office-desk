// Parse the page selection a user types for PDF extraction, e.g. "1-3, 5, 8".
// Order is preserved, duplicates are dropped, and every page must exist.

import { httpError } from './errors.js'

const SEPARATORS = /[,，;；\s]+/
const SINGLE = /^(\d+)$/
const RANGE = /^(\d+)-(\d+)$/

/** @returns {number[]} one-based pages in the order given. */
export function parsePageRange(input, pageCount) {
  if (typeof input !== 'string' || input.trim() === '') {
    throw httpError(400, 'bad-request', '请输入页码，例如 1-3,5。')
  }
  if (!Number.isSafeInteger(pageCount) || pageCount < 1) {
    throw httpError(400, 'bad-request', '无法确定文档页数。')
  }
  const normalized = input
    .trim()
    .replace(/[–—~]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(SEPARATORS, ',')
  const seen = new Set()
  const pages = []
  for (const token of normalized.split(',')) {
    if (!token) continue
    const single = SINGLE.exec(token)
    const range = RANGE.exec(token)
    if (!single && !range) {
      throw httpError(400, 'bad-request', `页码「${token}」格式不对，请用 1-3,5 这样的写法。`)
    }
    const from = single ? Number(single[1]) : Number(range[1])
    const to = single ? from : Number(range[2])
    if (from > to) throw httpError(400, 'bad-request', `页码范围「${token}」起点大于终点。`)
    if (from < 1 || to > pageCount) {
      throw httpError(400, 'bad-request', `页码超出范围：文档共 ${pageCount} 页。`)
    }
    for (let page = from; page <= to; page += 1) {
      if (!seen.has(page)) {
        seen.add(page)
        pages.push(page)
      }
    }
    if (pages.length > 100) {
      throw httpError(413, 'output-too-large', '一次最多提取 100 页。')
    }
  }
  if (pages.length === 0) throw httpError(400, 'bad-request', '没有解析到有效页码。')
  return pages
}
