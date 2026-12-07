// File-type classification shared by Host routes.
// Keep this list aligned with what the preview and the office tools can really do.

const WORD = new Set(['doc', 'docx', 'odt'])
const SLIDES = new Set(['ppt', 'pptx', 'odp'])
const SHEETS = new Set(['xls', 'xlsx', 'ods'])
const PDF = new Set(['pdf'])
const IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg'])
const TEXT = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonl', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'css', 'html', 'htm', 'xml', 'yml', 'yaml', 'csv', 'tsv', 'log', 'ini', 'toml',
  'py', 'ps1', 'sh', 'bat', 'c', 'h', 'cc', 'cpp', 'hpp', 'java', 'go', 'rs',
  'sql', 'vue', 'svelte', 'lock', 'gitignore', 'env.example',
])

export const OFFICE_EXT = new Set([...WORD, ...SLIDES, ...SHEETS])
export const IMAGE_EXT = IMAGE
export const TEXT_EXT = TEXT
export const PDF_EXT = PDF

/** Lowercase extension without the dot; empty string when there is none. */
export function extOf(filePath) {
  if (typeof filePath !== 'string') return ''
  const base = filePath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return ''
  return base.slice(dot + 1).toLowerCase()
}

/** Coarse preview kind: pdf | word | slides | sheet | image | text | other. */
export function kindOf(filePath) {
  const ext = extOf(filePath)
  if (PDF.has(ext)) return 'pdf'
  if (WORD.has(ext)) return 'word'
  if (SLIDES.has(ext)) return 'slides'
  if (SHEETS.has(ext)) return 'sheet'
  if (IMAGE.has(ext)) return 'image'
  if (TEXT.has(ext)) return 'text'
  return 'other'
}

/** Whether officeKit.renderImages accepts this extension. */
export function isOfficeKitExt(ext) {
  return OFFICE_EXT.has(ext) || PDF.has(ext)
}

/** Whether the preview can render this kind at all. */
export function isPreviewable(kind) {
  return kind === 'pdf' || kind === 'word' || kind === 'slides' || kind === 'image' || kind === 'text'
}

/** MIME type for raw image/byte responses. */
export function mimeOf(filePath) {
  switch (extOf(filePath)) {
    case 'png': return 'image/png'
    case 'jpg':
    case 'jpeg': return 'image/jpeg'
    case 'gif': return 'image/gif'
    case 'webp': return 'image/webp'
    case 'bmp': return 'image/bmp'
    case 'ico': return 'image/x-icon'
    case 'svg': return 'image/svg+xml'
    case 'pdf': return 'application/pdf'
    default: return 'application/octet-stream'
  }
}
