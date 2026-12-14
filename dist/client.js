window.__ModuleLoader__.load({
  id: "@ananke2077/dsh-office-desk",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
// ---- src/client.js ----
// ============================================================================
// Office sidebar — browser half.
//
// This file is not bundled by esbuild: scripts/build-client.mjs wraps it in the
// host ModuleLoader closure. Only react / react-dom are available via require().
// ============================================================================

const React = require('react')
const ReactDOM = require('react-dom')

const { useCallback, useEffect, useMemo, useRef, useState } = React
const h = React.createElement

const ID = 'dsh-office-desk'
const KIND = 'office-desk'
const BASE = '/office-desk'
const PREFS_KEY = 'dsh-office-desk:v1:prefs'
const CLIP_KEY = 'dsh-office-desk:v1:clipboard'
const CLIP_MAX = 100
const CLIP_MAX_CHARS = 20000
const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]
const DPI_BUCKETS = [96, 144, 192, 288]
const WORD_EXT = new Set(['doc', 'docx', 'odt'])
const SLIDE_EXT = new Set(['ppt', 'pptx', 'odp'])
const SHEET_EXT = new Set(['xls', 'xlsx', 'ods'])
const PDF_EXT = new Set(['pdf'])
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg'])
const TEXT_EXT = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonl', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx',
  'css', 'html', 'htm', 'xml', 'yml', 'yaml', 'csv', 'tsv', 'log', 'ini', 'toml',
  'py', 'ps1', 'sh', 'bat', 'c', 'h', 'cc', 'cpp', 'hpp', 'java', 'go', 'rs',
  'sql', 'vue', 'svelte', 'lock',
])

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function cx(...values) {
  return values.filter(Boolean).join(' ')
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function extOf(filePath) {
  if (typeof filePath !== 'string') return ''
  const base = filePath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ''
  const dot = base.lastIndexOf('.')
  if (dot <= 0 || dot === base.length - 1) return ''
  return base.slice(dot + 1).toLowerCase()
}

function kindOf(filePath) {
  const ext = extOf(filePath)
  if (PDF_EXT.has(ext)) return 'pdf'
  if (WORD_EXT.has(ext)) return 'word'
  if (SLIDE_EXT.has(ext)) return 'slides'
  if (SHEET_EXT.has(ext)) return 'sheet'
  if (IMAGE_EXT.has(ext)) return 'image'
  if (TEXT_EXT.has(ext)) return 'text'
  return 'other'
}

function basename(filePath) {
  if (typeof filePath !== 'string') return ''
  return filePath.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ''
}

function dirname(filePath) {
  if (typeof filePath !== 'string') return ''
  const normalized = filePath.replace(/\\/g, '/')
  const index = normalized.lastIndexOf('/')
  if (index < 0) return ''
  return normalized.slice(0, index)
}

function joinPath(dir, name) {
  if (!dir) return name
  return `${dir.replace(/[\\/]+$/, '')}/${name}`
}

function parentPath(dir) {
  const normalized = String(dir || '').replace(/\\/g, '/').replace(/\/+$/, '')
  const index = normalized.lastIndexOf('/')
  return index < 0 ? '' : normalized.slice(0, index)
}

function fmtBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value < 0) return ''
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

function fmtTime(time) {
  const date = new Date(Number(time) || Date.now())
  const pad = value => String(value).padStart(2, '0')
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function isCjk(text) {
  return /[\u3400-\u9fff]/.test(String(text || ''))
}

function dictUrl(text) {
  const word = String(text || '').trim().slice(0, 200)
  const lang = isCjk(word) ? 'zh' : 'en'
  return `https://dict.youdao.com/result?word=${encodeURIComponent(word)}&lang=${lang}`
}

function parseFileAddress(address) {
  if (typeof address !== 'string') return null
  const prefix = 'dsh-resource://file/session/'
  if (!address.toLowerCase().startsWith(prefix)) return null
  const rest = address.slice(prefix.length).split(/[?#]/)[0]
  const slash = rest.indexOf('/')
  if (slash <= 0) return null
  let sessionId
  let path
  try {
    sessionId = decodeURIComponent(rest.slice(0, slash))
    path = rest.slice(slash + 1).split('/').map(decodeURIComponent).join('/')
  } catch {
    return null
  }
  if (!sessionId || !path) return null
  return { sessionId, path }
}

function makeFileAddress(sessionId, filePath) {
  const prefix = 'dsh-resource://file/session/'
  if (!sessionId || typeof filePath !== 'string' || !filePath) return ''
  const path = filePath.replace(/\\/g, '/').split('/').map((segment, index) => {
    // Keep the drive colon readable; encode everything else per component.
    if (index === 0 && /^[a-zA-Z]:$/.test(segment)) return segment
    return encodeURIComponent(segment)
  }).join('/')
  return `${prefix}${encodeURIComponent(sessionId)}/${path}`
}

function bucketDpi(dpi) {
  let chosen = DPI_BUCKETS[0]
  for (const bucket of DPI_BUCKETS) {
    if (dpi >= bucket - 12) chosen = bucket
  }
  return clamp(chosen, 72, 300)
}

function deviceRatio() {
  return typeof window !== 'undefined' && window.devicePixelRatio ? clamp(window.devicePixelRatio, 1, 2) : 1
}

function safeStorageGet(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    const value = JSON.parse(raw)
    return value === null || value === undefined ? fallback : value
  } catch {
    return fallback
  }
}

function safeStorageSet(key, value) {
  try { window.localStorage.setItem(key, JSON.stringify(value)) } catch { /* quota or private mode */ }
}

function loadPrefs() {
  const raw = safeStorageGet(PREFS_KEY, null)
  if (!raw || typeof raw !== 'object') {
    return { fit: true, scale: 1, treeOpen: true, clipboardPaused: false }
  }
  return {
    fit: raw.fit !== false,
    scale: Number.isFinite(raw.scale) ? clamp(raw.scale, 0.25, 4) : 1,
    treeOpen: raw.treeOpen !== false,
    clipboardPaused: Boolean(raw.clipboardPaused),
  }
}

let prefs = loadPrefs()

function savePrefs(patch) {
  prefs = { ...prefs, ...patch }
  safeStorageSet(PREFS_KEY, prefs)
}

// ---------------------------------------------------------------------------
// Clipboard history store (localStorage, text only)
// ---------------------------------------------------------------------------

const clipListeners = new Set()
let clipItems = (() => {
  const raw = safeStorageGet(CLIP_KEY, [])
  if (!Array.isArray(raw)) return []
  return raw
    .filter(item => item && typeof item.text === 'string' && item.text.trim())
    .slice(0, CLIP_MAX)
    .map(item => ({
      id: typeof item.id === 'string' ? item.id : uid('c'),
      text: item.text.slice(0, CLIP_MAX_CHARS),
      time: Number(item.time) || Date.now(),
      pinned: Boolean(item.pinned),
    }))
})()

function emitClips() {
  for (const listener of clipListeners) {
    try { listener() } catch { /* one bad listener must not stop the rest */ }
  }
}

let clipPersistTimer = 0
function persistClips() {
  if (clipPersistTimer) window.clearTimeout(clipPersistTimer)
  clipPersistTimer = window.setTimeout(() => {
    clipPersistTimer = 0
    safeStorageSet(CLIP_KEY, clipItems)
  }, 250)
}
window.addEventListener?.('pagehide', () => {
  if (!clipPersistTimer) return
  window.clearTimeout(clipPersistTimer)
  clipPersistTimer = 0
  safeStorageSet(CLIP_KEY, clipItems)
})

function getClips() {
  return clipItems.slice()
}

function subscribeClips(listener) {
  clipListeners.add(listener)
  return () => clipListeners.delete(listener)
}

function addClip(text) {
  const value = String(text || '').replace(/\r\n/g, '\n').replace(/\s+$/g, '')
  if (!value.trim()) return null
  const clipped = value.slice(0, CLIP_MAX_CHARS)
  const existing = clipItems.find(item => item.text === clipped)
  if (existing) {
    clipItems = [{ ...existing, time: Date.now() }, ...clipItems.filter(item => item.id !== existing.id)]
  } else {
    clipItems = [{ id: uid('c'), text: clipped, time: Date.now(), pinned: false }, ...clipItems]
  }
  const pinned = clipItems.filter(item => item.pinned)
  const rest = clipItems.filter(item => !item.pinned)
  clipItems = [...pinned, ...rest].slice(0, Math.max(CLIP_MAX, pinned.length))
  persistClips()
  emitClips()
  return clipItems.find(item => item.text === clipped) || null
}

function removeClip(id) {
  clipItems = clipItems.filter(item => item.id !== id)
  persistClips()
  emitClips()
}

function togglePin(id) {
  clipItems = clipItems.map(item => item.id === id ? { ...item, pinned: !item.pinned } : item)
  clipItems = [...clipItems.filter(item => item.pinned), ...clipItems.filter(item => !item.pinned)]
  persistClips()
  emitClips()
}

function clearClips() {
  clipItems = []
  persistClips()
  emitClips()
}

function setClipboardPaused(paused) {
  savePrefs({ clipboardPaused: Boolean(paused) })
  emitClips()
}

function useClips() {
  const [value, setValue] = useState(getClips)
  useEffect(() => {
    setValue(getClips())
    return subscribeClips(() => setValue(getClips()))
  }, [])
  return value
}

// ---------------------------------------------------------------------------
// Selection pill store (dictionary on selected text in the right sidebar)
// ---------------------------------------------------------------------------

const selectionListeners = new Set()
let selectionState = { visible: false, text: '', x: 0, y: 0 }

function getSelection() {
  return selectionState
}

function subscribeSelection(listener) {
  selectionListeners.add(listener)
  return () => selectionListeners.delete(listener)
}

function setSelection(next) {
  selectionState = next
  for (const listener of selectionListeners) {
    try { listener() } catch { /* ignore */ }
  }
}

function hideSelection() {
  if (selectionState.visible) setSelection({ visible: false, text: '', x: 0, y: 0 })
}

function useSelection() {
  const [value, setValue] = useState(getSelection)
  useEffect(() => subscribeSelection(() => setValue(getSelection())), [])
  return value
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

function apiUrl(path, params) {
  const url = new URL(BASE + path, window.location.origin)
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    }
  }
  return url
}

async function readError(response) {
  let payload = null
  try { payload = await response.json() } catch { /* not JSON */ }
  const error = new Error(payload?.error?.message || `请求失败（HTTP ${response.status}）`)
  error.code = payload?.error?.code || 'http'
  error.status = response.status
  return error
}

async function getJson(path, params, signal) {
  let response
  try {
    response = await fetch(apiUrl(path, params), { signal, credentials: 'same-origin' })
  } catch (error) {
    if (error && error.name === 'AbortError') throw error
    const failure = new Error('无法连接 DSH 插件服务，请刷新页面或重启 DSH。')
    failure.code = 'network'
    throw failure
  }
  if (!response.ok) throw await readError(response)
  return response.json()
}

async function postJson(path, body, signal) {
  let response
  try {
    response = await fetch(apiUrl(path), {
      method: 'POST',
      signal,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    })
  } catch (error) {
    if (error && error.name === 'AbortError') throw error
    const failure = new Error('无法连接 DSH 插件服务，请刷新页面或重启 DSH。')
    failure.code = 'network'
    throw failure
  }
  if (!response.ok) throw await readError(response)
  return response.json()
}

async function getBlob(path, params, signal) {
  let response
  try {
    response = await fetch(apiUrl(path, params), { signal, credentials: 'same-origin' })
  } catch (error) {
    if (error && error.name === 'AbortError') throw error
    const failure = new Error('无法连接 DSH 插件服务，请刷新页面或重启 DSH。')
    failure.code = 'network'
    throw failure
  }
  if (!response.ok) throw await readError(response)
  const blob = await response.blob()
  return { blob, headers: response.headers }
}

async function copyText(text) {
  const value = String(text || '')
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch { /* fall through */ }
  try {
    const area = document.createElement('textarea')
    area.value = value
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

let sidebarRightService = null

function openDictionary(text) {
  const word = String(text || '').trim()
  if (!word) return
  const url = dictUrl(word)
  if (sidebarRightService && typeof sidebarRightService.openTab === 'function') {
    try {
      sidebarRightService.openTab('browser', { params: { url }, preferNewPane: true })
      return
    } catch { /* fall back to a window */ }
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}


// ---- src/search.js ----
// Search across the rendered preview DOM, including the PDF text layer.
//
// Kept free of `import`/`export` so the build script can concatenate it into the
// browser bundle factory; tests evaluate this file inside a Function with a
// stubbed DOM.
//
// PDF text layers split one visual line into many spans (and sometimes a word
// into several nodes) and are usually transparent / aria-hidden, so we ignore
// the generic chrome filters there and map matches back across nodes.

let lastFlatText = ''
let lastSeenText = 0

function flattenTextNodes(roots) {
  const list = Array.isArray(roots) ? roots : [roots]
  const segments = []
  let flat = ''
  let seen = 0
  const blocked = 'script, style, noscript, [aria-hidden="true"], [data-files-navigator-row], [data-sidebar-files], [data-files-navigator], [data-document-zoom-controls], [data-textpreview-path], [role="tablist"], [role="status"], button, input, select, textarea'
  const layerSelector = '[data-pdf-text]'
  const visit = (element) => {
    for (const child of element.childNodes || []) {
      if (child.nodeType === 3) {
        seen += 1
        const value = child.nodeValue
        if (!value || !value.trim()) continue
        const parent = child.parentElement
        if (!parent) continue
        const inPdfLayer = typeof parent.closest === 'function' && Boolean(parent.closest(layerSelector))
        if (!inPdfLayer) {
          if (parent.closest(blocked)) continue
          if (parent.getClientRects().length === 0) continue
        }
        const text = value.replace(/\u00a0/g, ' ')
        segments.push({ node: child, start: flat.length, length: text.length })
        flat += text
      } else if (child.nodeType === 1) {
        visit(child)
      }
    }
  }
  for (const root of list) visit(root)
  return { flat, segments, seen }
}

function segmentAt(segments, offset) {
  let low = 0
  let high = segments.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const seg = segments[mid]
    if (offset < seg.start) high = mid - 1
    else if (offset >= seg.start + seg.length) low = mid + 1
    else return seg
  }
  return null
}

function searchRanges(roots, query) {
  const needle = String(query || '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!roots || !needle) return []
  const { flat, segments, seen } = flattenTextNodes(roots)
  lastFlatText = flat
  lastSeenText = seen
  if (!segments.length) return []
  const haystack = flat.toLowerCase()
  const ranges = []
  let from = 0
  while (ranges.length < 400) {
    const at = haystack.indexOf(needle, from)
    if (at === -1) break
    const startSeg = segmentAt(segments, at)
    const endSeg = segmentAt(segments, at + needle.length - 1)
    if (startSeg && endSeg) {
      try {
        const range = document.createRange()
        range.setStart(startSeg.node, Math.min(at - startSeg.start, startSeg.length - 1))
        range.setEnd(endSeg.node, Math.min(at + needle.length - endSeg.start, endSeg.length))
        ranges.push(range)
      } catch { /* ignore malformed mapping */ }
    }
    from = at + Math.max(1, needle.length)
  }
  return ranges
}


// ---- src/floating.js ----
// ============================================================================
// Floating Office toolbar for the existing right Sidebar preview.
//
// This file is bundled after client.js (helpers, clipboard store, API helpers)
// and registers a single shell overlay: a draggable orb that expands into a
// vertical tool column. Zoom, search and office tools act on the document that
// is already open in DSH's right Sidebar preview — no extra tab or sidebar.
// ============================================================================

const ODF_POS_KEY = 'dsh-office-desk:v2:position'
const ODF_ORB = 52
const ODF_COL = 54
const ODF_PANEL = 342
const ODF_GAP = 8
const ODF_TEXT_MIN = 0.5
const ODF_TEXT_MAX = 2.5
const ODF_TEXT_STEP = 0.25
const ODF_SELECTION_HOST = '[data-rightbar-col], [data-sidebar-right-session], [data-sidebar-right-tab], [data-conversation], [data-conversation-scroll], [data-chat], [data-chat-scroll], [data-message-id], [data-message-list], [role="log"], main, .conversation, .chat-scroll, [data-dsh-app], #root, #app, .odf-layer, .odf-panel'
const ODF_EDITABLE = 'input, textarea, select, [contenteditable="true"], [role="textbox"]'
const ODF_INPUT_MAX = 12_000
const ODF_ASK_TEXT_DEFAULT = '请解释下面这段选中内容的含义，用简明中文回答；如果有专业术语，请解释。'
const ODF_ASK_IMAGE_DEFAULT = '请解释这张截图里选中区域的内容和含义，指出关键信息。'
const ODF_ASK_MODEL_KEY = 'dsh-office-desk:v1:ask-model'

function askModelKey(provider, model) {
  return `${provider || ''}\u0000${model || ''}`
}

function readAskModelSelection() {
  try {
    const raw = window.localStorage.getItem(ODF_ASK_MODEL_KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    if (value && typeof value.provider === 'string' && typeof value.model === 'string' && value.provider && value.model) {
      return {
        provider: value.provider,
        model: value.model,
        reasoningEffort: typeof value.reasoningEffort === 'string' ? value.reasoningEffort : undefined,
      }
    }
  } catch { /* ignore corrupt local settings */ }
  return null
}

function saveAskModelSelection(selection) {
  if (!selection) return
  try {
    window.localStorage.setItem(ODF_ASK_MODEL_KEY, JSON.stringify({
      provider: selection.provider,
      model: selection.model,
      reasoningEffort: typeof selection.reasoningEffort === 'string' ? selection.reasoningEffort : '',
    }))
  } catch { /* storage may be unavailable */ }
}

function askModelSupportsImage(model) {
  return !Array.isArray(model?.inputModalities) || model.inputModalities.includes('image')
}

function pickAskModel(models, defaultModel, hasImage) {
  const available = (models || []).filter(model => !hasImage || askModelSupportsImage(model))
  const saved = readAskModelSelection()
  return available.find(model => saved && model.provider === saved.provider && model.id === saved.model)
    || available.find(model => defaultModel && model.provider === defaultModel.provider && model.id === defaultModel.model)
    || available[0]
    || null
}

function archiveRelKey(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase()
}

const ODF_CSS = String.raw`
.odf-layer {
  --odf-bg: var(--dsw-alias-bg-base, #ffffff);
  --odf-panel: var(--dsw-alias-bg-overlay, #ffffff);
  --odf-panel2: var(--dsw-alias-bg-layer-2, #f4f6f9);
  --odf-line: var(--dsw-alias-border-l1, #e4e7ec);
  --odf-line2: var(--dsw-alias-border-l2, #cfd5de);
  --odf-text: var(--dsw-alias-label-primary, #1f2329);
  --odf-muted: var(--dsw-alias-label-secondary, #6b7280);
  --odf-brand: var(--dsw-alias-brand-primary, #3b6fe0);
  --odf-hover: color-mix(in srgb, var(--odf-text) 8%, transparent);
  --odf-warn: var(--dsw-alias-state-warn-primary, #b7791f);
  --odf-err: var(--dsw-alias-state-error-primary, #d14343);
  --odf-ok: var(--dsw-alias-state-success-primary, #2f855a);
  position: fixed; inset: 0; z-index: 2147483000; pointer-events: none;
  color: var(--odf-text); font-size: 12px; line-height: 1.4;
  font-family: inherit;
}
.odf-layer *, .odf-portal * { box-sizing: border-box; }
.odf-orb {
  position: fixed; width: 52px; height: 52px; padding: 0; border-radius: 26px;
  border: 1px solid color-mix(in srgb, var(--odf-brand) 55%, var(--odf-line2));
  background:
    radial-gradient(120% 120% at 28% 18%, color-mix(in srgb, var(--odf-bg) 22%, transparent), transparent 52%),
    linear-gradient(145deg, color-mix(in srgb, var(--odf-brand) 88%, var(--odf-bg)), var(--odf-brand));
  color: var(--odf-bg); display: inline-flex; align-items: center; justify-content: center;
  box-shadow: 0 10px 28px rgba(15, 23, 42, .28), 0 2px 6px rgba(15, 23, 42, .16);
  cursor: grab; touch-action: none; pointer-events: auto; z-index: 3;
  user-select: none;
  transition: transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s ease, filter .18s ease;
}
.odf-orb:hover { transform: translateY(-2px) scale(1.03); box-shadow: 0 14px 34px rgba(15, 23, 42, .32), 0 3px 8px rgba(15, 23, 42, .18); }
.odf-orb:active, .odf-orb.dragging { cursor: grabbing; transform: scale(.97); transition: none; }
.odf-orb:focus-visible { outline: 3px solid color-mix(in srgb, var(--odf-brand) 55%, transparent); outline-offset: 3px; }
.odf-orb-glyph { position: absolute; display: inline-flex; transition: opacity .16s ease, transform .2s ease; }
.odf-orb-cue {
  position: absolute; right: -4px; bottom: -4px; width: 18px; height: 18px; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--odf-panel); border: 1px solid var(--odf-line2); color: var(--odf-text);
  box-shadow: 0 2px 6px rgba(15, 23, 42, .2); transform: rotate(180deg);
  transition: transform .2s ease, background .15s ease;
}
.odf-orb.open .odf-orb-cue { transform: none; }
.odf-orb:hover .odf-orb-cue { background: var(--odf-hover); }
.odf-orb-dot {
  position: absolute; right: 3px; top: 3px; width: 10px; height: 10px; border-radius: 50%;
  background: var(--odf-ok); border: 2px solid var(--odf-panel);
  box-shadow: 0 0 0 1px rgba(255,255,255,.35);
}
.odf-column {
  position: fixed; width: 54px; padding: 6px; border-radius: 27px;
  background: color-mix(in srgb, var(--odf-panel) 92%, transparent);
  border: 1px solid var(--odf-line2);
  box-shadow: 0 18px 44px rgba(15, 23, 42, .26), 0 4px 12px rgba(15, 23, 42, .14);
  backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  display: flex; flex-direction: column; gap: 6px; align-items: center;
  pointer-events: auto; z-index: 2; overflow: visible;
  transform-origin: bottom center;
  opacity: 0; visibility: hidden; transform: scale(.72) translateY(12px);
  transition: opacity .18s ease, transform .22s cubic-bezier(.2,.8,.2,1), visibility 0s linear .22s;
}
.odf-column.down { transform-origin: top center; }
.odf-column.open { opacity: 1; visibility: visible; transform: none; pointer-events: auto; transition: opacity .18s ease, transform .22s cubic-bezier(.2,.8,.2,1), visibility 0s; }
.odf-grip {
  width: 42px; height: 26px; border-radius: 14px; display: flex; align-items: center; justify-content: center;
  gap: 4px; color: var(--odf-muted); cursor: grab; touch-action: none; user-select: none;
  border: 1px solid transparent; background: transparent;}
.odf-grip:hover { background: var(--odf-hover); border-color: var(--odf-line); }
.odf-grip:active { cursor: grabbing; }
.odf-grip:focus-visible { outline: 2px solid var(--odf-brand); outline-offset: 1px; }
.odf-pct { font-size: 10px; line-height: 1; color: var(--odf-muted); font-variant-numeric: tabular-nums; }
.odf-sep { width: 26px; height: 1px; background: var(--odf-line); margin: 1px 0; flex: 0 0 auto; }
.odf-tool {
  position: relative; width: 42px; height: 42px; padding: 0; flex: 0 0 auto;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid transparent; border-radius: 14px; background: transparent;
  color: var(--odf-text); cursor: pointer; touch-action: manipulation;
  transition: background .15s ease, color .15s ease, transform .15s ease, border-color .15s ease;
}
.odf-tool[data-accent="zoom"] { --odf-accent: var(--odf-brand); }
.odf-tool[data-accent="search"] { --odf-accent: color-mix(in srgb, #2f9e7a 70%, var(--odf-text)); }
.odf-tool[data-accent="clip"] { --odf-accent: color-mix(in srgb, #c9862b 70%, var(--odf-text)); }
.odf-tool[data-accent="tools"] { --odf-accent: color-mix(in srgb, #7a5bc4 70%, var(--odf-text)); }
.odf-tool[data-accent="capture"] { --odf-accent: color-mix(in srgb, #c0547a 70%, var(--odf-text)); }
.odf-tool[data-accent="files"] { --odf-accent: color-mix(in srgb, #3a8f8a 70%, var(--odf-text)); }
.odf-tool:hover { color: var(--odf-accent, var(--odf-brand)); background: color-mix(in srgb, var(--odf-accent, var(--odf-brand)) 12%, transparent); border-color: color-mix(in srgb, var(--odf-accent, var(--odf-brand)) 24%, transparent); transform: scale(1.04); }
.odf-tool:active { transform: scale(.94); }
.odf-tool.active { color: var(--odf-accent, var(--odf-brand)); background: color-mix(in srgb, var(--odf-accent, var(--odf-brand)) 16%, transparent); border-color: color-mix(in srgb, var(--odf-accent, var(--odf-brand)) 30%, transparent); }
.odf-tool.active::after { content: ''; position: absolute; right: 5px; bottom: 5px; width: 4px; height: 4px; border-radius: 50%; background: var(--odf-accent, var(--odf-brand)); }
.odf-tool[aria-disabled="true"] { opacity: .32; cursor: default; background: transparent; border-color: transparent; transform: none; color: var(--odf-text); }
.odf-tool:focus-visible { outline: 2px solid var(--odf-brand); outline-offset: 1px; }
.odf-tool svg { transition: transform .15s ease; }
.odf-tool:hover svg { transform: scale(1.06); }
.odf-tool::before, .odf-orb::before {
  content: attr(data-tip); position: absolute; right: calc(100% + 12px); top: 50%;
  transform: translateY(-50%) translateX(4px); opacity: 0; pointer-events: none;
  padding: 4px 8px; border-radius: 7px; white-space: nowrap;
  background: var(--dsw-alias-tooltip-bg, var(--odf-panel)); color: var(--dsw-alias-tooltip-label, var(--odf-text));
  border: 1px solid var(--odf-line2);
  box-shadow: 0 8px 22px rgba(15, 23, 42, .18); font-size: 11px; line-height: 1.35;
  transition: opacity .14s ease, transform .14s ease; z-index: 8;
}
.odf-tool:hover::before, .odf-tool:focus-visible::before, .odf-orb:hover::before, .odf-orb:focus-visible::before {
  opacity: 1; transform: translateY(-50%) translateX(0);
}
.odf-layer.tip-right .odf-tool::before, .odf-layer.tip-right .odf-orb::before {
  right: auto; left: calc(100% + 12px); transform: translateY(-50%) translateX(-4px);
}
.odf-layer.tip-right .odf-tool:hover::before, .odf-layer.tip-right .odf-tool:focus-visible::before,
.odf-layer.tip-right .odf-orb:hover::before, .odf-layer.tip-right .odf-orb:focus-visible::before {
  transform: translateY(-50%) translateX(0);
}
.odf-column.open .odf-tool { animation: odf-pop .22s cubic-bezier(.2,.8,.2,1) both; animation-delay: calc(var(--odf-i, 0) * 18ms); }
.odf-column.compact .odf-tool::before { display: none; }
@keyframes odf-pop { from { opacity: 0; transform: translateY(7px) scale(.9); } to { opacity: 1; transform: none; } }
@keyframes odf-spin { to { transform: rotate(360deg); } }
.odf-panel {
  position: fixed; width: min(342px, calc(100vw - 24px)); max-height: 60vh;
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--odf-panel);
  background: color-mix(in srgb, var(--odf-panel) 94%, transparent);
  border: 1px solid var(--odf-line2); border-radius: 14px;
  box-shadow: 0 20px 50px rgba(15, 23, 42, .28), 0 4px 14px rgba(15, 23, 42, .14);
  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
  color: var(--odf-text); pointer-events: auto; z-index: 4;
  animation: odf-panel-in .18s cubic-bezier(.2,.8,.2,1) both;
}
@keyframes odf-panel-in { from { opacity: 0; transform: translateX(8px) scale(.98); } to { opacity: 1; transform: none; } }
.odf-head { display: flex; align-items: center; gap: 6px; min-height: 38px; padding: 0 8px 0 12px; border-bottom: 1px solid var(--odf-line); }
.odf-title { flex: 1; min-width: 0; font-weight: 600; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.odf-sub { max-width: 42%; font-size: 11px; color: var(--odf-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.odf-x { width: 24px; height: 24px; border: 0; border-radius: 7px; background: transparent; color: var(--odf-muted); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.odf-x:hover { background: var(--odf-hover); color: var(--odf-text); }
.odf-x:focus-visible { outline: 2px solid var(--odf-brand); }
.odf-body { flex: 1; min-height: 0; overflow: auto; padding: 10px 12px 12px; }
.odf-searchrow { display: flex; align-items: center; gap: 4px; }
.odf-input {
  flex: 1; min-width: 0; height: 28px; padding: 0 9px; font: inherit; font-size: 12px;
  color: var(--odf-text); background: var(--odf-bg); border: 1px solid var(--odf-line2);
  border-radius: 8px; outline: none;
}
.odf-input:focus { border-color: var(--odf-brand); box-shadow: 0 0 0 2px color-mix(in srgb, var(--odf-brand) 18%, transparent); }
.odf-iconbtn { width: 26px; height: 26px; padding: 0; flex: 0 0 auto; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--odf-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.odf-iconbtn:hover { color: var(--odf-text); background: var(--odf-hover); border-color: var(--odf-line); }
.odf-iconbtn[disabled] { opacity: .35; cursor: default; }
.odf-iconbtn:focus-visible { outline: 2px solid var(--odf-brand); }
.odf-count { min-width: 44px; text-align: center; font-size: 11px; color: var(--odf-muted); font-variant-numeric: tabular-nums; }
.odf-secondary { height: 28px; padding: 0 11px; border-radius: 8px; border: 1px solid var(--odf-line2); background: var(--odf-panel); color: var(--odf-text); font: inherit; font-size: 12px; cursor: pointer; }
.odf-secondary:hover { background: var(--odf-hover); }
.odf-secondary[disabled] { opacity: .4; cursor: default; }
.odf-primary { height: 28px; padding: 0 13px; border-radius: 8px; border: 1px solid var(--odf-brand); background: var(--odf-brand); color: var(--odf-bg); font: inherit; font-size: 12px; cursor: pointer; }
.odf-primary:hover { filter: brightness(1.05); }
.odf-primary[disabled] { opacity: .42; cursor: default; }
.odf-primary:focus-visible, .odf-secondary:focus-visible { outline: 2px solid var(--odf-brand); outline-offset: 1px; }
.odf-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding-top: 10px; }
.odf-hint { font-size: 11px; line-height: 1.45; color: var(--odf-muted); word-break: break-word; }
.odf-err { color: var(--odf-err); font-size: 11px; margin-top: 8px; white-space: pre-wrap; }
.odf-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 24px 8px; color: var(--odf-muted); text-align: center; font-size: 11.5px; }
.odf-filetag { display: inline-flex; align-items: center; gap: 6px; min-width: 0; color: var(--odf-muted); font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.odf-badge { flex: 0 0 auto; width: 20px; height: 20px; border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; font-size: 8px; font-weight: 700; letter-spacing: .2px; background: var(--odf-panel2); color: var(--odf-muted); border: 1px solid var(--odf-line); }
.odf-badge.w { color: color-mix(in srgb, #4a78d0 70%, var(--odf-text)); } .odf-badge.p { color: color-mix(in srgb, #c26b2b 70%, var(--odf-text)); } .odf-badge.x { color: color-mix(in srgb, #2f8a55 70%, var(--odf-text)); }
.odf-badge.pdf { color: color-mix(in srgb, #c94444 72%, var(--odf-text)); } .odf-badge.img { color: color-mix(in srgb, #7a5bc4 70%, var(--odf-text)); } .odf-badge.txt { color: color-mix(in srgb, #5d718c 70%, var(--odf-text)); }
.odf-list { display: flex; flex-direction: column; gap: 2px; }
.odf-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 7px; border: 0; border-radius: 8px; background: transparent; color: var(--odf-text); text-align: left; font: inherit; font-size: 12px; cursor: pointer; }
.odf-row:hover { background: var(--odf-hover); }
.odf-row:focus-visible { outline: 2px solid var(--odf-brand); outline-offset: -1px; }
.odf-row[disabled] { opacity: .36; cursor: default; background: transparent; }
.odf-row .odf-grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.odf-row .odf-small { font-size: 11px; color: var(--odf-muted); }
.odf-row svg { flex: 0 0 auto; }
.odf-split { height: 1px; background: var(--odf-line); margin: 4px 2px; }
.odf-clip {
  border: 1px solid var(--odf-line); border-radius: 9px; padding: 7px 8px; margin-bottom: 6px;
  background: var(--odf-bg); cursor: pointer; outline: none;
}
.odf-clip:hover { border-color: var(--odf-line2); }
.odf-clip:focus-visible { border-color: var(--odf-brand); box-shadow: 0 0 0 2px color-mix(in srgb, var(--odf-brand) 16%, transparent); }
.odf-clip.pinned { border-color: color-mix(in srgb, var(--odf-brand) 38%, var(--odf-line)); }
.odf-cliptext { font-size: 11.5px; white-space: pre-wrap; word-break: break-word; max-height: 68px; overflow: hidden; }
.odf-clipfoot { display: flex; align-items: center; gap: 4px; margin-top: 4px; font-size: 11px; color: var(--odf-muted); }
.odf-clipfoot .odf-grow { flex: 1; min-width: 0; }
.odf-mini { width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--odf-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.odf-mini:hover { background: var(--odf-hover); color: var(--odf-text); }
.odf-mini:focus-visible { outline: 2px solid var(--odf-brand); }
.odf-mini.odf-confirm { width: auto; padding: 0 6px; font: inherit; font-size: 10px; color: var(--odf-err); }
.odf-pre {
  margin: 0; max-height: 48vh; overflow: auto; white-space: pre-wrap; word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Consolas, "Cascadia Mono", monospace;
  font-size: 12px; line-height: 1.6; color: var(--odf-text); background: var(--odf-bg);
  border: 1px solid var(--odf-line); border-radius: 9px; padding: 10px;
}
.odf-field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
.odf-label { font-size: 11px; color: var(--odf-muted); }
.odf-select { height: 28px; padding: 0 8px; border-radius: 8px; border: 1px solid var(--odf-line2); background: var(--odf-bg); color: var(--odf-text); font: inherit; font-size: 12px; }
.odf-check { display: flex; align-items: center; gap: 8px; padding: 6px 7px; border-radius: 8px; cursor: pointer; }
.odf-check:hover { background: var(--odf-hover); }
.odf-checkinput { width: 14px; height: 14px; accent-color: var(--odf-brand); }
.odf-busy {
  position: fixed; display: flex; align-items: center; gap: 8px; min-height: 34px; padding: 5px 7px 5px 11px;
  border-radius: 10px; background: var(--odf-panel); border: 1px solid var(--odf-line2);
  box-shadow: 0 12px 30px rgba(15, 23, 42, .22); color: var(--odf-text); font-size: 11.5px;
  pointer-events: auto; z-index: 5;
}
.odf-spinner { width: 15px; height: 15px; border-radius: 50%; border: 2px solid var(--odf-line2); border-top-color: var(--odf-brand); animation: odf-spin .8s linear infinite; flex: 0 0 auto; }
.odf-toasts { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); display: flex; flex-direction: column; gap: 6px; align-items: center; pointer-events: none; z-index: 6; width: min(420px, calc(100vw - 40px)); }
.odf-toast {
  pointer-events: auto; display: flex; align-items: flex-start; gap: 8px; width: 100%;
  padding: 8px 10px; border-radius: 10px; font-size: 11.5px;
  background: var(--odf-panel); border: 1px solid var(--odf-line2);
  border-left: 3px solid var(--odf-brand); box-shadow: 0 12px 30px rgba(15, 23, 42, .22);
  animation: odf-toast-in .18s cubic-bezier(.2,.8,.2,1) both;
}
.odf-toast.err { border-left-color: var(--odf-err); }
.odf-toast.warn { border-left-color: var(--odf-warn); }
.odf-toast.ok { border-left-color: var(--odf-ok); }
@keyframes odf-toast-in { from { opacity: 0; transform: translateY(8px) scale(.98); } to { opacity: 1; transform: none; } }
.odf-toast .odf-grow { flex: 1; min-width: 0; word-break: break-word; }
.odf-pillgroup {
  position: fixed; z-index: 7; display: inline-flex; gap: 4px; pointer-events: auto;
}
.odf-pill {
  position: static; z-index: 7; display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 10px; border-radius: 14px; border: 1px solid var(--odf-line2);
  background: var(--odf-panel); color: var(--odf-text); font-size: 11.5px; cursor: pointer;
  box-shadow: 0 8px 22px rgba(15, 23, 42, .22); pointer-events: auto;
}
.odf-pill.ask { border-color: color-mix(in srgb, var(--odf-brand) 35%, var(--odf-line2)); color: var(--odf-brand); }
.odf-pill:hover { border-color: var(--odf-brand); color: var(--odf-brand); }
.odf-pill:focus-visible { outline: 2px solid var(--odf-brand); }
.odf-ctx {
  position: fixed; width: 184px; padding: 4px; z-index: 9; pointer-events: auto;
  background: var(--odf-panel); border: 1px solid var(--odf-line2); border-radius: 10px;
  box-shadow: 0 14px 36px rgba(15, 23, 42, .26), 0 3px 10px rgba(15, 23, 42, .12);
  backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  animation: odf-panel-in .14s cubic-bezier(.2,.8,.2,1) both;
}
.odf-ctx-row {
  display: flex; align-items: center; gap: 8px; width: 100%; height: 30px; padding: 0 8px;
  border: 0; border-radius: 6px; background: transparent; color: var(--odf-text);
  font: inherit; font-size: 12px; text-align: left; cursor: pointer;
}
.odf-ctx-row:hover { background: var(--odf-hover); }
.odf-ctx-row:focus-visible { outline: 2px solid var(--odf-brand); outline-offset: -1px; }
.odf-dict {
  position: fixed; width: min(330px, calc(100vw - 24px)); max-height: min(340px, calc(100vh - 24px));
  z-index: 11; pointer-events: auto; display: flex; flex-direction: column; overflow: hidden;
  background: var(--odf-panel); border: 1px solid var(--odf-line2); border-radius: 12px;
  box-shadow: 0 18px 44px rgba(15, 23, 42, .3), 0 4px 12px rgba(15, 23, 42, .14);
  backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px);
  animation: odf-panel-in .16s cubic-bezier(.2,.8,.2,1) both;
}
.odf-dict-head { display: flex; align-items: flex-start; gap: 8px; padding: 10px 8px 9px 12px; border-bottom: 1px solid var(--odf-line); }
.odf-dict-headmain { flex: 1; min-width: 0; }
.odf-dict-word { font-size: 15px; font-weight: 650; line-height: 1.25; word-break: break-word; }
.odf-dict-phone { margin-top: 2px; font-size: 11px; color: var(--odf-muted); font-family: ui-monospace, Consolas, monospace; }
.odf-dict-body { flex: 1; min-height: 0; overflow: auto; padding: 9px 12px 10px; font-size: 12px; line-height: 1.55; }
.odf-dict-loading { display: flex; align-items: center; gap: 8px; padding: 12px 2px; color: var(--odf-muted); font-size: 11.5px; }
.odf-dict-tr { display: flex; gap: 7px; padding: 3px 0; }
.odf-dict-pos { flex: 0 0 auto; color: var(--odf-brand); font-size: 10.5px; font-weight: 600; }
.odf-dict-text { flex: 1; min-width: 0; word-break: break-word; }
.odf-dict-ex { margin-top: 7px; padding: 6px 8px; border-radius: 7px; background: var(--odf-hover); color: var(--odf-muted); font-size: 11px; line-height: 1.5; }
.odf-dict-ex b { color: var(--odf-text); font-weight: 550; }
.odf-dict-ex-zh { margin-top: 2px; color: var(--odf-muted); }
.odf-dict-sec { margin-top: 9px; padding-top: 7px; border-top: 1px dashed var(--odf-line); }
.odf-dict-sec-title { margin-bottom: 3px; font-size: 10.5px; font-weight: 600; color: var(--odf-muted); letter-spacing: .02em; }
.odf-dict-links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.odf-dict-link { padding: 2px 8px; border-radius: 999px; border: 1px solid var(--odf-line); color: var(--odf-brand); font-size: 10.5px; text-decoration: none; }
.odf-dict-link:hover { background: var(--odf-hover); }
.odf-dict-foot { display: flex; justify-content: space-between; gap: 8px; padding: 6px 10px 7px 12px; border-top: 1px solid var(--odf-line); color: var(--odf-muted); font-size: 10.5px; }
.odf-dict-foot button { border: 0; background: transparent; color: var(--odf-muted); font: inherit; cursor: pointer; padding: 0; }
.odf-dict-foot button:hover { color: var(--odf-brand); }
.odf-dict-error { color: var(--odf-err); padding: 8px 0; font-size: 11.5px; }
.odf-dict-empty { color: var(--odf-muted); padding: 10px 0; font-size: 11.5px; }
.odf-capture {
  position: fixed; inset: 0; z-index: 12; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 12px; padding: 18px;
  background: rgba(8, 11, 16, .72); pointer-events: auto;
  animation: odf-capture-in .16s ease both;
}
@keyframes odf-capture-in { from { opacity: 0; } to { opacity: 1; } }
.odf-capture-stage { position: relative; display: inline-block; max-width: 94vw; max-height: 82vh; user-select: none; touch-action: none; cursor: crosshair; }
.odf-capture-stage img { display: block; max-width: 94vw; max-height: 82vh; border-radius: 8px; box-shadow: 0 20px 60px rgba(0,0,0,.5); pointer-events: none; }
.odf-capture-mask { position: absolute; inset: 0; background: rgba(0,0,0,.12); border-radius: 8px; }
.odf-capture-box { position: absolute; border: 1.5px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.5) inset; background: rgba(255,255,255,.1); pointer-events: none; }
.odf-capture-bar { display: flex; align-items: center; gap: 8px; padding: 6px 8px 6px 12px; border-radius: 11px; background: var(--odf-panel); border: 1px solid var(--odf-line2); box-shadow: 0 10px 30px rgba(0,0,0,.3); color: var(--odf-text); font-size: 11.5px; }
.odf-capture-bar .odf-grow { flex: 1; min-width: 0; color: var(--odf-muted); }
.odf-capture-hint { color: rgba(255,255,255,.82); font-size: 11.5px; text-align: center; }
.odf-files-summary { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; font-size: 11px; color: var(--odf-muted); }
.odf-files-sort { display: flex; align-items: center; gap: 4px; margin: 2px 0 6px; }
.odf-files-sort .odf-small { margin-right: 2px; color: var(--odf-muted); font-size: 10.5px; }
.odf-sortbtn { height: 24px; padding: 0 8px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--odf-muted); font: inherit; font-size: 10.5px; cursor: pointer; }
.odf-sortbtn:hover { background: var(--odf-hover); color: var(--odf-text); }
.odf-sortbtn.on { background: var(--odf-panel2); border-color: var(--odf-line); color: var(--odf-text); font-weight: 600; }
.odf-catbar { display: flex; align-items: center; gap: 4px; overflow-x: auto; padding: 1px 0 4px; margin-bottom: 3px; }
.odf-catchip, .odf-catadd { flex: 0 0 auto; height: 23px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--odf-line); background: transparent; color: var(--odf-muted); font: inherit; font-size: 10.5px; cursor: pointer; white-space: nowrap; }
.odf-catchip:hover, .odf-catadd:hover { background: var(--odf-hover); color: var(--odf-text); }
.odf-catchip.on { background: var(--odf-panel2); border-color: var(--odf-line2); color: var(--odf-text); font-weight: 600; }
.odf-catadd { border-style: dashed; color: var(--odf-brand); }
.odf-catadd[disabled] { opacity: .45; cursor: default; }
.odf-catdel { flex: 0 0 auto; height: 23px; padding: 0 8px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--odf-err); font: inherit; font-size: 10.5px; cursor: pointer; white-space: nowrap; }
.odf-catdel:hover, .odf-catdel.confirm { background: color-mix(in srgb, var(--odf-err) 12%, transparent); }
.odf-catdel[disabled] { opacity: .45; cursor: default; }
.odf-catnew { display: flex; align-items: center; gap: 3px; margin-bottom: 5px; }
.odf-catnew .odf-input { height: 26px; padding: 0 7px; font-size: 11.5px; flex: 1; min-width: 0; }
.odf-selectbar { display: flex; align-items: center; gap: 4px; margin: 0 0 6px; }
.odf-selectbtn { flex: 0 0 auto; height: 23px; padding: 0 8px; border-radius: 7px; border: 1px solid var(--odf-line); background: transparent; color: var(--odf-muted); font: inherit; font-size: 10.5px; cursor: pointer; }
.odf-selectbtn:hover { background: var(--odf-hover); color: var(--odf-text); }
.odf-selectbtn[disabled] { opacity: .4; cursor: default; }
.odf-selectbar .odf-grow { font-size: 10.5px; color: var(--odf-muted); }
.odf-dragcheck { width: 16px; height: 16px; padding: 0; border-radius: 4px; border: 1px solid var(--odf-line2); background: transparent; color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; }
.odf-dragcheck:hover { border-color: var(--odf-brand); }
.odf-dragcheck.on { background: var(--odf-brand); border-color: var(--odf-brand); }
.odf-list.selecting, .odf-list.selecting .odf-files-row { cursor: crosshair; }
.odf-list.selecting { user-select: none; }
.odf-files-row .odf-filemain { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.odf-files-row .odf-filemain > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.odf-files-row .odf-filemeta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; color: var(--odf-muted); }
.odf-originalname { cursor: default; touch-action: manipulation; }
.odf-originaltip { position: fixed; z-index: 22; max-width: 260px; padding: 8px 10px; border-radius: 9px; background: var(--odf-panel); border: 1px solid var(--odf-line2); box-shadow: 0 12px 32px rgba(15, 23, 42, .28); pointer-events: none; animation: odf-panel-in .14s cubic-bezier(.2,.8,.2,1) both; user-select: none; }
.odf-originaltip-title { font-size: 10px; color: var(--odf-muted); margin-bottom: 2px; }
.odf-originaltip-name { font-size: 12px; font-weight: 600; color: var(--odf-text); word-break: break-all; }
.odf-originaltip-src { margin-top: 4px; font-size: 10px; color: var(--odf-muted); word-break: break-all; }
.odf-askmodal { position: fixed; inset: 0; z-index: 13; display: flex; align-items: center; justify-content: center; padding: 18px; background: rgba(8, 11, 16, .66); pointer-events: auto; animation: odf-capture-in .16s ease both; }
.odf-askbox { width: min(560px, calc(100vw - 24px)); max-height: 88vh; display: flex; flex-direction: column; overflow: hidden; background: var(--odf-panel); border: 1px solid var(--odf-line2); border-radius: 14px; box-shadow: 0 22px 60px rgba(0, 0, 0, .42); color: var(--odf-text); }
.odf-askhead { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 10px 9px 14px; border-bottom: 1px solid var(--odf-line); }
.odf-asktitle { font-size: 14px; font-weight: 650; }
.odf-askbody { display: flex; flex-direction: column; gap: 10px; overflow: auto; padding: 12px 14px; }
.odf-askfile { font-size: 10.5px; color: var(--odf-muted); }
.odf-askfield { display: flex; flex-direction: column; gap: 4px; }
.odf-asklabel { font-size: 11px; font-weight: 600; color: var(--odf-muted); letter-spacing: .01em; }
.odf-askcontext { max-height: 104px; overflow: auto; padding: 8px 9px; border-radius: 8px; border: 1px solid var(--odf-line); background: var(--odf-hover); font-size: 11.5px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; user-select: text; }
.odf-askimage { display: block; max-width: 100%; max-height: 150px; object-fit: contain; align-self: flex-start; border: 1px solid var(--odf-line); border-radius: 8px; background: #111; }
.odf-askinput { width: 100%; min-height: 84px; resize: vertical; padding: 8px 9px; border: 1px solid var(--odf-line2); border-radius: 8px; background: var(--odf-panel); color: var(--odf-text); font: inherit; font-size: 12px; line-height: 1.55; }
.odf-askinput:focus { outline: none; border-color: var(--odf-brand); box-shadow: 0 0 0 2px color-mix(in srgb, var(--odf-brand) 18%, transparent); }
.odf-askhint { font-size: 10.5px; line-height: 1.45; color: var(--odf-muted); }
.odf-answerwrap { margin-top: 2px; padding-top: 9px; border-top: 1px dashed var(--odf-line); }
.odf-answerhead { display: flex; align-items: center; gap: 7px; }
.odf-answerhead .odf-askhint { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.odf-answertext { margin-top: 6px; max-height: 240px; overflow: auto; padding: 8px 9px; border-radius: 8px; background: var(--odf-hover); font-size: 12px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; user-select: text; }
.odf-askfoot { display: flex; justify-content: flex-end; gap: 8px; padding: 10px 14px 12px; border-top: 1px solid var(--odf-line); }
.odf-files-row .odf-input { height: 26px; padding: 0 7px; font-size: 11.5px; flex: 1; min-width: 0; }
.odf-files-row .odf-row-actions { display: inline-flex; align-items: center; gap: 2px; flex: 0 0 auto; }
.odf-files-row .odf-confirm { color: var(--odf-err); }
.odf-files-row.is-confirm { background: color-mix(in srgb, var(--odf-err) 8%, transparent); }
.odf-files-row { display: flex; align-items: center; gap: 7px; padding: 6px 7px; border-radius: 8px; }
.odf-files-row:hover { background: var(--odf-hover); }
.odf-files-row .odf-grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.odf-files-row .odf-small { flex: 0 0 auto; font-size: 10.5px; color: var(--odf-muted); }
.odf-savepath { margin-top: 8px; padding: 7px 8px; border-radius: 8px; background: var(--odf-hover); border: 1px dashed var(--odf-line2); font: 10.5px/1.45 ui-monospace, Consolas, monospace; word-break: break-all; color: var(--odf-text); user-select: text; }
.odf-layer.odf-capturing .odf-column,
.odf-layer.odf-capturing .odf-orb,
.odf-layer.odf-capturing .odf-panel,
.odf-layer.odf-capturing .odf-ctx,
.odf-layer.odf-capturing .odf-dict,
.odf-layer.odf-capturing .odf-busy,
.odf-layer.odf-capturing .odf-toasts,
.odf-layer.odf-capturing .odf-pillgroup { visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
.odf-tabs { display: flex; gap: 4px; padding: 0 0 8px; }
.odf-tab { height: 26px; padding: 0 9px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--odf-muted); font: inherit; font-size: 11px; cursor: pointer; }
.odf-tab:hover { background: var(--odf-hover); }
.odf-tab.on { background: var(--odf-panel2); color: var(--odf-text); border-color: var(--odf-line); }
@media (prefers-reduced-motion: reduce) {
  .odf-column, .odf-orb, .odf-tool, .odf-panel, .odf-toast { transition: none !important; animation: none !important; }
  .odf-tool::before, .odf-orb::before { transition: none; }
}
`

const ODF_STYLE_ID = 'dsh-office-desk-floating-styles'

function installFloatingStyles(doc) {
  if (!doc) return
  const existing = doc.getElementById(ODF_STYLE_ID)
  if (existing) { existing.textContent = ODF_CSS; return }
  const style = doc.createElement('style')
  style.id = ODF_STYLE_ID
  style.textContent = ODF_CSS
  doc.head?.appendChild(style)
}

// ---------------------------------------------------------------------------
// Icons — one distinct glyph per tool, 24px line artwork.
// ---------------------------------------------------------------------------

const ODF_ICONS = {
  zoomIn: [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15l5 5' }], ['path', { d: 'M7.5 10.5h6M10.5 7.5v6' }]],
  zoomOut: [['circle', { cx: 10.5, cy: 10.5, r: 6 }], ['path', { d: 'M15 15l5 5' }], ['path', { d: 'M7.5 10.5h6' }]],
  fit: [['path', { d: 'M3 12h18' }], ['path', { d: 'M7 8l-4 4 4 4' }], ['path', { d: 'M17 8l4 4-4 4' }]],
  search: [['path', { d: 'M6 3.5h7l4 4V20H6z' }], ['path', { d: 'M13 3.5v4h4' }], ['circle', { cx: 11, cy: 13, r: 3.2 }], ['path', { d: 'M13.3 15.3 16 18' }]],
  clipboard: [['rect', { x: 5, y: 4, width: 14, height: 17, rx: 2 }], ['path', { d: 'M9 4.5V3h6v1.5' }], ['path', { d: 'M8.5 9.5h7M8.5 13h7M8.5 16.5h4' }]],
  tools: [['rect', { x: 3, y: 8, width: 18, height: 11, rx: 2 }], ['path', { d: 'M9 8V6h6v2' }], ['path', { d: 'M3 12h18' }], ['path', { d: 'M10 12v3h4v-3' }]],
  close: [['path', { d: 'M6 6l12 12M18 6 6 18' }]],
  chevronDown: [['path', { d: 'M6 9l6 6 6-6' }]],
  grip: [['circle', { cx: 9, cy: 7, r: 1 }], ['circle', { cx: 15, cy: 7, r: 1 }], ['circle', { cx: 9, cy: 12, r: 1 }], ['circle', { cx: 15, cy: 12, r: 1 }], ['circle', { cx: 9, cy: 17, r: 1 }], ['circle', { cx: 15, cy: 17, r: 1 }]],
  convert: [['path', { d: 'M6 3.5h7l5 5V20H6z' }], ['path', { d: 'M13 3.5v5h5' }], ['path', { d: 'M9 13h6M13 10.5 15.5 13 13 15.5' }]],
  imageExport: [['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2 }], ['circle', { cx: 9, cy: 10, r: 1.5 }], ['path', { d: 'M4.5 17.5 10 12l3.5 3.5 2.5-2 3.5 4' }]],
  textExtract: [['path', { d: 'M5 6h14' }], ['path', { d: 'M12 6v12' }], ['path', { d: 'M9 18h6' }], ['path', { d: 'M18.5 12h3M20 10.5v3' }]],
  pageExtract: [['rect', { x: 4, y: 4, width: 11, height: 15, rx: 1.5 }], ['path', { d: 'M7.5 8h4M7.5 11h4M7.5 14h2.5' }], ['path', { d: 'M17 4v3M17 9v3M17 14v3M17 19v1' }]],
  merge: [['rect', { x: 3, y: 5, width: 8.5, height: 11, rx: 1.5 }], ['rect', { x: 12.5, y: 8, width: 8.5, height: 11, rx: 1.5 }], ['path', { d: 'M7.5 8.5h9' }]],
  reveal: [['path', { d: 'M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h8' }], ['path', { d: 'M3.5 7.5V6.5A1.5 1.5 0 0 1 5 5h5l2 2.5h7A1.5 1.5 0 0 1 20.5 9v3' }], ['path', { d: 'M12.5 15.5h7' }], ['path', { d: 'M16.5 12.5l3 3-3 3' }]],
  external: [['path', { d: 'M14 4h6v6' }], ['path', { d: 'M20 4l-8 8' }], ['path', { d: 'M19 14v5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V6.5A1.5 1.5 0 0 1 5 5h5' }]],
  copy: [['rect', { x: 8, y: 8, width: 11, height: 12, rx: 1.5 }], ['path', { d: 'M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8' }]],
  pin: [['path', { d: 'M9 4h6l-1 6 4 4H6l4-4z' }], ['path', { d: 'M12 14v6' }]],
  trash: [['path', { d: 'M5 7h14' }], ['path', { d: 'M9 7V4.5h6V7' }], ['path', { d: 'M7 7l1 13h8l1-13' }], ['path', { d: 'M10 11v5M14 11v5' }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  pause: [['rect', { x: 7, y: 5, width: 3.5, height: 14, rx: 1 }], ['rect', { x: 13.5, y: 5, width: 3.5, height: 14, rx: 1 }]],
  play: [['path', { d: 'M8 5l11 7-11 7z' }]],
  check: [['path', { d: 'M4.5 12.5 9 17l10.5-10.5' }]],
  edit: [['path', { d: 'M4 20h4L19 9l-4-4L4 16z' }], ['path', { d: 'M13.5 6.5l4 4' }]],
  warning: [['path', { d: 'M12 3.5 21 20H3z' }], ['path', { d: 'M12 9v5' }], ['circle', { cx: 12, cy: 17, r: 0.8 }]],
  book: [['path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z' }], ['path', { d: 'M4 18.5V5.5' }], ['path', { d: 'M8 7h8M8 10.5h6' }]],
  prev: [['path', { d: 'M14.5 6 8.5 12l6 6' }]],
  next: [['path', { d: 'M9.5 6l6 6-6 6' }]],
  file: [['path', { d: 'M6 3.5h7l5 5V20H6z' }], ['path', { d: 'M13 3.5v5h5' }]],
  capture: [['path', { d: 'M4 9V5h4' }], ['path', { d: 'M20 9V5h-4' }], ['path', { d: 'M4 15v4h4' }], ['path', { d: 'M20 15v4h-4' }], ['circle', { cx: 12, cy: 12, r: 3.2 }]],
  files: [['path', { d: 'M3.5 7.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5V9A1.5 1.5 0 0 0 19 7.5h-7L10 5H5A1.5 1.5 0 0 0 3.5 6.5z' }], ['path', { d: 'M4 9h16' }]],
  refresh: [['path', { d: 'M20 11a8 8 0 1 0-2.3 5.7' }], ['path', { d: 'M20 4v7h-7' }]],
  ask: [['path', { d: 'M12 3.5l1.9 4.6L18.5 10l-4.6 1.9L12 16.5l-1.9-4.6L5.5 10l4.6-1.9z' }], ['path', { d: 'M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z' }]],
  send: [['path', { d: 'M21 3.5 10 14.5' }], ['path', { d: 'M21 3.5 14.5 21l-4-6.5L4 10.5z' }]],
  up: [['path', { d: 'M12 20V5' }], ['path', { d: 'M6.5 10.5 12 5l5.5 5.5' }]],
  down: [['path', { d: 'M12 4v15' }], ['path', { d: 'M6.5 13.5 12 19l5.5-5.5' }]],
  download: [['path', { d: 'M12 4v11' }], ['path', { d: 'M7.5 11 12 15.5 16.5 11' }], ['path', { d: 'M5 20h14' }]],
}

function FIcon({ name, size = 20 }) {
  const paths = ODF_ICONS[name] || ODF_ICONS.file
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true',
  }, paths.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })))
}

function OrbGlyph() {
  return h('svg', { width: 25, height: 25, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
    h('path', { d: 'M6 3.5h7l5 5V19a1.5 1.5 0 0 1-1.5 1.5H8A1.5 1.5 0 0 1 6.5 19z', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
    h('path', { d: 'M13 3.5v5h5', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
    h('path', { d: 'M9.5 11h3.5M9.5 14h5M9.5 17h2.5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }),
    h('rect', { x: 15.5, y: 12.5, width: 5.5, height: 8, rx: 2.75, fill: 'currentColor', fillOpacity: .16, stroke: 'currentColor', strokeWidth: 1.2 }),
    h('circle', { cx: 18.25, cy: 15, r: .7, fill: 'currentColor' }),
    h('circle', { cx: 18.25, cy: 18, r: .7, fill: 'currentColor' }))
}

// ---------------------------------------------------------------------------
// DOM helpers: the built-in right Sidebar keeps stable data attributes.
// ---------------------------------------------------------------------------

function odfDelay(ms) {
  return new Promise(resolve => { window.setTimeout(resolve, ms) })
}

function isShown(element) {
  if (!element) return false
  const rect = element.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0
}

function tabBody(tabId) {
  if (!tabId || typeof document === 'undefined') return null
  const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(tabId)
    : String(tabId).replace(/["\\]/g, '\\$&')
  const markers = [...document.querySelectorAll(`[data-sidebar-right-tab="${escaped}"]`)]
  for (const marker of markers) {
    if (marker.querySelector('[data-textpreview-content]') || marker.querySelector('[data-document-zoom-frame]')) return marker
  }
  const visibleDiv = markers.find(element => element.tagName === 'DIV' && isShown(element))
  if (visibleDiv) return visibleDiv
  const anyDiv = markers.find(element => element.tagName === 'DIV')
  if (anyDiv) return anyDiv
  // Version fallback: no tab marker, but the active preview content is visible.
  const visibleContent = [...document.querySelectorAll('[data-rightbar-col] [data-textpreview-content]')].filter(isShown)[0]
  return visibleContent ? (visibleContent.closest('[data-sidebar-right-tab]') || visibleContent.parentElement) : null
}

function previewContentOf(body) {
  if (!body) return null
  const direct = body.querySelector('[data-textpreview-content]')
  if (direct) return direct
  const candidates = [...body.querySelectorAll(
    '[data-markdown-body], .markdown-body, [data-code-body], [data-document-body], [data-pdf-text], iframe, article, pre',
  )].filter(isShown)
  return candidates[0] || null
}

// The content row also hosts the workspace file navigator. Search and text
// zoom must stay on the document itself, not the navigator or zoom chrome.
function documentContentOf(body) {
  const content = previewContentOf(body)
  if (!content) return null
  const children = [...content.children].filter(element => !element.matches(
    '[data-files-navigator-row], [data-sidebar-files], [data-files-navigator], [data-textpreview-path], [data-document-zoom-controls]',
  ))
  return children[0] || content
}

function zoomFrameOf(body) {
  return body ? body.querySelector('[data-document-zoom-frame]') : null
}

function zoomControlsOf(body) {
  return body ? body.querySelector('[data-document-zoom-controls]') : null
}

function readActive(service) {
  if (!service) return null
  let mounted
  try { mounted = service.mounted && typeof service.mounted.getSnapshot === 'function' ? service.mounted.getSnapshot() : undefined } catch { mounted = undefined }
  if (service.mounted && mounted === undefined) return null
  let tab
  try { tab = service.active && service.active() } catch { tab = undefined }
  let expanded = false
  try { expanded = Boolean(service.isExpanded && service.isExpanded()) } catch { expanded = false }
  if (!tab) return { expanded, tabId: '', contentId: '', file: null, sessionId: mounted || '', title: '' }
  const parsed = parseFileAddress(tab.contentId)
  const base = { expanded, tabId: tab.id || '', contentId: tab.contentId || '', title: tab.title || '' }
  let file = parsed
  if (!file && mounted) {
    const label = tabBody(tab.id)?.querySelector('[data-textpreview-path]')?.textContent?.trim()
    if (label) file = { sessionId: mounted, path: label }
  }
  if (!file) return { ...base, file: null, sessionId: mounted || '' }
  return {
    ...base,
    file: { sessionId: file.sessionId, path: file.path },
    sessionId: file.sessionId,
    path: file.path,
    kind: kindOf(file.path),
    name: basename(file.path),
  }
}

function sameActive(left, right) {
  if (!left || !right) return left === right
  return left.tabId === right.tabId
    && left.contentId === right.contentId
    && left.expanded === right.expanded
    && left.path === right.path
}

function useActiveFile(service) {
  const [state, setState] = useState(() => readActive(service))
  useEffect(() => {
    if (!service) { setState(null); return undefined }
    let alive = true
    const read = () => {
      if (!alive) return
      const next = readActive(service)
      setState(previous => (sameActive(previous, next) ? previous : next))
    }
    read()
    const tick = () => { if (document.visibilityState !== 'hidden') read() }
    const timer = window.setInterval(tick, 1000)
    const onChange = () => read()
    window.addEventListener('focus', onChange)
    document.addEventListener('click', onChange, true)
    document.addEventListener('visibilitychange', onChange)
    let unsubscribe = () => {}
    if (service.mounted && typeof service.mounted.subscribe === 'function') {
      try { unsubscribe = service.mounted.subscribe(read) } catch { unsubscribe = () => {} }
    }
    return () => {
      alive = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onChange)
      document.removeEventListener('click', onChange, true)
      document.removeEventListener('visibilitychange', onChange)
      try { unsubscribe() } catch { /* already gone */ }
    }
  }, [service])
  return state
}

function useCapabilities(sessionId) {
  const [capabilities, setCapabilities] = useState({ office: true, pdfTools: true, loaded: false })
  useEffect(() => {
    if (!sessionId) {
      setCapabilities({ office: true, pdfTools: true, loaded: false })
      return undefined
    }
    const controller = new AbortController()
    let alive = true
    getJson('/api/capabilities', { sessionId }, controller.signal)
      .then((data) => {
        if (!alive) return
        setCapabilities({ office: Boolean(data && data.office), pdfTools: Boolean(data && data.pdfTools), loaded: true })
      })
      .catch(() => { /* optimistic defaults; the tool will explain a real failure */ })
    return () => { alive = false; controller.abort() }
  }, [sessionId])
  return capabilities
}

// ---------------------------------------------------------------------------
// Zoom through the built-in ZoomViewport controls (PDF/Office/image), or CSS
// zoom for text-ish renderers that do not use the shared viewport.
// ---------------------------------------------------------------------------

function readZoom(active) {
  if (!active || !active.tabId) return { scale: 1, canZoom: false, mode: '' }
  const body = tabBody(active.tabId)
  if (!body) return { scale: 1, canZoom: false, mode: '' }
  const frame = zoomFrameOf(body)
  const content = previewContentOf(body)
  if (frame) {
    if (content && content.style.zoom) content.style.zoom = ''
    let raw = ''
    try {
      raw = frame.style.getPropertyValue('--document-zoom') || window.getComputedStyle(frame).getPropertyValue('--document-zoom')
    } catch { raw = '' }
    const scale = Number(raw)
    return {
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
      canZoom: Boolean(zoomControlsOf(body)),
      mode: frame.getAttribute('data-document-zoom-mode') || '',
    }
  }
  if (content) {
    const documentContent = documentContentOf(body)
    const raw = Number(documentContent?.style.zoom)
    return { scale: Number.isFinite(raw) && raw > 0 ? raw : 1, canZoom: true, mode: 'css' }
  }
  return { scale: 1, canZoom: false, mode: '' }
}

function zoomBy(active, direction) {
  if (!active || !active.tabId) return 'none'
  const body = tabBody(active.tabId)
  if (!body) return 'none'
  const controls = zoomControlsOf(body)
  if (controls) {
    const buttons = [...controls.querySelectorAll('button')]
    const target = direction === 'in' ? buttons[buttons.length - 1] : buttons[0]
    if (!target || target.disabled) return 'limit'
    target.click()
    return 'ok'
  }
  if (zoomFrameOf(body)) return 'none'
  const content = documentContentOf(body)
  if (!content) return 'none'
  const current = Number(content.style.zoom) || 1
  const next = clamp(current + (direction === 'in' ? ODF_TEXT_STEP : -ODF_TEXT_STEP), ODF_TEXT_MIN, ODF_TEXT_MAX)
  content.style.zoom = next === 1 ? '' : String(next)
  return 'ok'
}

async function fitWidth(active) {
  if (!active || !active.tabId) return 'none'
  const body = tabBody(active.tabId)
  if (!body) return 'none'
  const controls = zoomControlsOf(body)
  if (!controls) {
    if (zoomFrameOf(body)) return 'none'
    const content = documentContentOf(body)
    if (!content) return 'none'
    content.style.zoom = ''
    return 'ok'
  }
  const percent = controls.querySelector('button[aria-expanded]')
  if (!percent) return 'none'
  if (percent.getAttribute('aria-expanded') !== 'true') percent.click()
  await odfDelay(120)
  const menus = [...document.querySelectorAll('[role="menu"]')].filter(isShown)
  let item
  for (const menu of menus) {
    const candidates = [...menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"], button')].filter(isShown)
    item = candidates.find(element => /适应宽度|适合宽度|适配宽度|fit\s*width/i.test(element.textContent || ''))
    if (item) break
  }
  if (!item) {
    for (const menu of menus) {
      const candidates = [...menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"], button')].filter(isShown)
      if (candidates.some(element => /%|宽度|fit/i.test(element.textContent || ''))) {
        item = candidates[0]
        break
      }
    }
  }
  if (!item) {
    const all = [...document.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')].filter(isShown)
    item = all.find(element => /适应宽度|适合宽度|fit\s*width/i.test(element.textContent || '')) || null
  }
  if (!item) {
    const frame = zoomFrameOf(body)
    if (frame) {
      frame.setAttribute('data-document-zoom-mode', 'fit-width')
      frame.style.setProperty('--document-zoom', '1')
      return 'ok'
    }
    return 'none'
  }
  item.click()
  return 'ok'
}

// ---------------------------------------------------------------------------
// Search through the rendered preview DOM (including the PDF text layer).
// A native Range selection shows and scrolls to the match without mutating
// React-owned nodes.
// ---------------------------------------------------------------------------

// PDF text layers split a single visual line into many spans (and sometimes a
// word into several nodes), so a per-node indexOf misses matches such as
// "office-desk". We concatenate every searchable text node, find the needle in
// that flat string, then map the hit back to one Range (possibly spanning
// several nodes).

// Search helpers (flattenTextNodes / segmentAt / searchRanges) live in
// src/search.js, which is concatenated earlier into the same bundle scope.

function selectRange(range) {
  if (!range) return
  const selection = window.getSelection()
  if (!selection) return
  try {
    selection.removeAllRanges()
    selection.addRange(range)
  } catch { return }
  const node = range.startContainer
  const element = node && (node.nodeType === 1 ? node : node.parentElement)
  try { element?.scrollIntoView({ block: 'center', behavior: 'smooth' }) } catch { element?.scrollIntoView?.() }
}

function clearSelection() {
  try { window.getSelection()?.removeAllRanges() } catch { /* no selection API */ }
}

// ---------------------------------------------------------------------------
// Floating position: default to the left of the open right Sidebar, persist a
// user drag, and keep the orb inside the viewport.
// ---------------------------------------------------------------------------

function clampPosition(position) {
  const width = window.innerWidth
  const height = window.innerHeight
  return {
    x: clamp(position.x, 8, Math.max(8, width - ODF_ORB - 8)),
    y: clamp(position.y, 8, Math.max(8, height - ODF_ORB - 8)),
  }
}

function defaultPosition() {
  const width = window.innerWidth
  const height = window.innerHeight
  const fallback = { x: width - ODF_ORB - 280, y: height - ODF_ORB - 140 }
  try {
    const panel = document.querySelector('[data-sidebar-right-session]')
    if (panel) {
      const rect = panel.getBoundingClientRect()
      if (rect.width > 0 && rect.left < width - 40) {
        const candidate = rect.left - ODF_ORB - 16
        const x = candidate >= 12 ? candidate : Math.min(width - ODF_ORB - 12, Math.max(12, rect.left + 12))
        return clampPosition({ x, y: height - ODF_ORB - 280 })
      }
    }
  } catch { /* fallback */ }
  return clampPosition(fallback)
}

function readSavedPosition() {
  try {
    const raw = window.localStorage.getItem(ODF_POS_KEY)
    if (raw) {
      const value = JSON.parse(raw)
      if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) {
        return { position: clampPosition(value), saved: true }
      }
    }
  } catch { /* ignore */ }
  return { position: defaultPosition(), saved: false }
}

function savePosition(position) {
  try { window.localStorage.setItem(ODF_POS_KEY, JSON.stringify(position)) } catch { /* private mode */ }
}

function kindName(kind) {
  switch (kind) {
    case 'pdf': return 'PDF'
    case 'word': return 'Word'
    case 'slides': return 'PPT'
    case 'sheet': return '表格'
    case 'image': return '图片'
    case 'text': return '文本'
    default: return '文件'
  }
}

function badgeForKind(kind) {
  return kind === 'word' ? 'W' : kind === 'slides' ? 'P' : kind === 'sheet' ? 'X'
    : kind === 'pdf' ? 'PDF' : kind === 'image' ? 'IMG' : kind === 'text' ? 'TXT' : '?'
}

function ToolsPanel({ active, capabilities, busy, style, onClose, onAction }) {
  const file = active?.file
  const kind = active?.kind
  const office = capabilities.office !== false
  const pdfTools = capabilities.pdfTools !== false
  const canConvert = Boolean(file) && ['word', 'slides', 'sheet'].includes(kind) && office
  const canExport = Boolean(file) && ['pdf', 'word', 'slides'].includes(kind) && office
  const canText = Boolean(file) && ['word', 'slides'].includes(kind) && office
  const canPages = Boolean(file) && kind === 'pdf' && office && pdfTools
  const canMerge = Boolean(file) && kind === 'pdf' && office && pdfTools

  const items = [
    { id: 'convert', icon: 'convert', label: '转为 PDF', hint: !office ? '引擎不可用' : (!canConvert ? '仅 Word/PPT/Excel' : ''), disabled: !canConvert },
    { id: 'export', icon: 'imageExport', label: '导出全部页 PNG', hint: !office ? '引擎不可用' : (!canExport ? '仅 PDF/Word/PPT' : ''), disabled: !canExport },
    { separator: true },
    { id: 'text', icon: 'textExtract', label: '提取文字', hint: !office ? '引擎不可用' : (!canText ? '仅 Word/PPT' : ''), disabled: !canText },
    { id: 'pages', icon: 'pageExtract', label: '提取 PDF 页面…', hint: !pdfTools ? '需要 Python' : (!canPages ? '仅 PDF' : ''), disabled: !canPages },
    { id: 'merge', icon: 'merge', label: '合并 PDF…', hint: !pdfTools ? '需要 Python' : (!canMerge ? '仅 PDF' : ''), disabled: !canMerge },
    { separator: true },
    { id: 'reveal', icon: 'reveal', label: '在资源管理器中显示', disabled: !file },
    { id: 'open', icon: 'external', label: '用系统应用打开', disabled: !file },
  ]

  return h(PanelFrame, {
    title: 'Office 工具',
    subtitle: active?.name || '',
    onClose,
    style,
    actions: file ? h('span', { className: 'odf-filetag' },
      h('span', { className: `odf-badge ${kind}` }, badgeForKind(kind)),
      kindName(kind)) : null,
  },
  !file
    ? h('div', { className: 'odf-empty' }, h(FIcon, { name: 'file', size: 22 }), h('span', null, '先在右侧栏打开一个文件。'))
    : h('div', { className: 'odf-list' }, items.map((item, index) => item.separator
      ? h('div', { key: `sep-${index}`, className: 'odf-split' })
      : h('button', {
        key: item.id,
        type: 'button',
        className: 'odf-row',
        disabled: Boolean(busy || item.disabled),
        onClick: () => onAction(item.id),
      },
      h(FIcon, { name: item.icon, size: 18 }),
      h('span', { className: 'odf-grow' }, item.label),
      item.hint ? h('span', { className: 'odf-small' }, item.hint) : null))))
}

function TextPanel({ result, style, onClose, onToast }) {
  const text = result?.text || ''
  return h(PanelFrame, {
    title: result?.title || '提取文字',
    subtitle: result?.path || '',
    onClose,
    style,
    actions: h('button', {
      type: 'button', className: 'odf-iconbtn', title: '复制全文', 'aria-label': '复制全文',
      onClick: () => copyText(text).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制全文。' : '复制失败。')),
    }, h(FIcon, { name: 'copy', size: 15 })),
  }, h('pre', { className: 'odf-pre' }, text || '（没有提取到文字）'))
}

function PagesPanel({ active, style, onClose, onToast }) {
  const [range, setRange] = useState('')
  const [dpi, setDpi] = useState(150)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)
  const controllerRef = useRef(null)

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40)
    return () => window.clearTimeout(timer)
  }, [])
  useEffect(() => () => { if (controllerRef.current) controllerRef.current.abort() }, [])

  function close() {
    if (controllerRef.current) controllerRef.current.abort()
    onClose()
  }

  async function run() {
    if (!active?.file || busy) return
    if (!range.trim()) { setError('请输入页码，例如 1-3,5。'); return }
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const data = await postJson('/api/extract-pages', {
        sessionId: active.file.sessionId, path: active.file.path, range, dpi,
      }, controller.signal)
      onToast('ok', `已生成 ${data.pages} 页 PDF：${data.relativePath}`)
      onClose()
    } catch (errorValue) {
      if (errorValue.name !== 'AbortError') setError(errorValue.message || '提取失败')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }

  return h(PanelFrame, { title: '提取 PDF 页面', subtitle: active?.name || '', onClose: close, style },
    h('div', { className: 'odf-field' },
      h('label', { className: 'odf-label', htmlFor: 'odf-pages-range' }, '页码'),
      h('input', {
        id: 'odf-pages-range', ref: inputRef, className: 'odf-input', value: range,
        placeholder: '例如 1-3,5', onChange: event => setRange(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Enter' && !busy) run() },
      })),
    h('div', { className: 'odf-field' },
      h('label', { className: 'odf-label', htmlFor: 'odf-pages-dpi' }, '渲染 DPI'),
      h('select', {
        id: 'odf-pages-dpi', className: 'odf-select', value: dpi,
        onChange: event => setDpi(Number(event.target.value)),
      }, [120, 150, 200, 250].map(value => h('option', { key: value, value }, `${value} DPI`)))),
    h('div', { className: 'odf-hint' }, '生成图像版 PDF：外观保留，文字不可选、体积略大。'),
    error ? h('div', { className: 'odf-err' }, error) : null,
    h('div', { className: 'odf-foot' },
      h('button', { type: 'button', className: 'odf-secondary', onClick: close }, busy ? '取消请求' : '取消'),
      h('button', { type: 'button', className: 'odf-primary', disabled: busy || !range.trim(), onClick: run }, busy ? '生成中…' : '生成 PDF')))
}

function MergePanel({ active, style, onClose, onToast }) {
  const file = active?.file
  const directory = file ? dirname(file.path) : ''
  const [entries, setEntries] = useState([])
  const [selected, setSelected] = useState(() => new Set())
  const [dpi, setDpi] = useState(150)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const controllerRef = useRef(null)

  useEffect(() => {
    if (!file) { setLoading(false); return undefined }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getJson('/api/tree', { sessionId: file.sessionId, path: directory || '.' }, controller.signal)
      .then((data) => {
        const pdfs = (data.entries || [])
          .filter(entry => entry.type === 'file' && /\.pdf$/i.test(entry.name))
          .map(entry => joinPath(directory, entry.name))
        setEntries(pdfs)
        setSelected(new Set(pdfs.includes(file.path) ? [file.path] : (pdfs[0] ? [pdfs[0]] : [])))
      })
      .catch((errorValue) => { if (errorValue.name !== 'AbortError') setError(errorValue.message || '读取目录失败') })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [file?.sessionId, file?.path, directory])

  useEffect(() => () => { if (controllerRef.current) controllerRef.current.abort() }, [])

  function close() {
    if (controllerRef.current) controllerRef.current.abort()
    onClose()
  }

  function toggle(path) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  async function run() {
    if (!file || busy) return
    const paths = entries.filter(path => selected.has(path))
    if (paths.length < 2) { setError('至少选择两个 PDF。'); return }
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const data = await postJson('/api/merge', { sessionId: file.sessionId, paths, dpi }, controller.signal)
      onToast('ok', `已合并 ${data.files} 个 PDF（${data.pages} 页）：${data.relativePath}`)
      onClose()
    } catch (errorValue) {
      if (errorValue.name !== 'AbortError') setError(errorValue.message || '合并失败')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }

  const chosen = entries.filter(path => selected.has(path)).length
  return h(PanelFrame, {
    title: '合并 PDF',
    subtitle: active?.name || '',
    onClose: close,
    style,
    actions: file ? h('span', { className: 'odf-filetag' }, h('span', { className: 'odf-badge pdf' }, 'PDF'), kindName('pdf')) : null,
  },
  h('div', { className: 'odf-hint', style: { marginBottom: 8 } }, `目录：${directory || '工作区根目录'}`),
  loading
    ? h('div', { className: 'odf-empty' }, h('span', { className: 'odf-spinner' }), h('span', null, '读取 PDF 列表…'))
    : entries.length === 0
      ? h('div', { className: 'odf-empty' }, '这个目录里没有 PDF。')
      : h('div', { className: 'odf-list', style: { maxHeight: 210, overflow: 'auto' } }, entries.map(path => h('label', { key: path, className: 'odf-check' },
        h('input', {
          className: 'odf-checkinput', type: 'checkbox', checked: selected.has(path),
          onChange: () => toggle(path),
        }),
        h('span', { className: 'odf-badge pdf' }, 'PDF'),
        h('span', { className: 'odf-grow', style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, basename(path))))),
  h('div', { className: 'odf-field', style: { marginTop: 10 } },
    h('label', { className: 'odf-label', htmlFor: 'odf-merge-dpi' }, '渲染 DPI'),
    h('select', {
      id: 'odf-merge-dpi', className: 'odf-select', value: dpi,
      onChange: event => setDpi(Number(event.target.value)),
    }, [120, 150, 200, 250].map(value => h('option', { key: value, value }, `${value} DPI`)))),
  h('div', { className: 'odf-hint' }, '按列表顺序合成；图像版，文字不可选。'),
  error ? h('div', { className: 'odf-err' }, error) : null,
  h('div', { className: 'odf-foot' },
    h('span', { className: 'odf-hint', style: { marginRight: 'auto' } }, `已选 ${chosen} / ${entries.length}`),
    h('button', { type: 'button', className: 'odf-secondary', onClick: close }, busy ? '取消请求' : '取消'),
    h('button', { type: 'button', className: 'odf-primary', disabled: busy || chosen < 2, onClick: run }, busy ? '合并中…' : '合并')))
}


// ---------------------------------------------------------------------------
// UI building blocks
// ---------------------------------------------------------------------------

function PanelFrame({ title, subtitle, onClose, actions, children, style }) {
  const rootRef = useRef(null)
  const previousRef = useRef(null)
  if (previousRef.current === null) previousRef.current = document.activeElement
  useEffect(() => {
    const root = rootRef.current
    const target = root?.querySelector('.odf-body input, .odf-body select, .odf-body textarea, .odf-body button:not([disabled]), .odf-head button:not(.odf-x), .odf-x')
    target?.focus?.()
    return () => {
      const previous = previousRef.current
      const active = document.activeElement
      const inside = Boolean(root && active && root.contains(active))
      if (previous && previous !== document.body && previous.isConnected && (!active || active === document.body || inside)) previous.focus?.()
    }
  }, [])
  return h('div', { ref: rootRef, className: 'odf-panel', role: 'dialog', 'aria-label': title, tabIndex: -1, style },
    h('div', { className: 'odf-head' },
      h('div', { className: 'odf-title' }, title),
      subtitle ? h('div', { className: 'odf-sub', title: subtitle }, subtitle) : null,
      actions || null,
      h('button', {
        type: 'button', className: 'odf-x', title: '关闭', 'aria-label': '关闭', onClick: onClose,
      }, h(FIcon, { name: 'close', size: 15 }))),
    h('div', { className: 'odf-body' }, children))
}

function ToolButton({ icon, label, accent, disabled, disabledTip, active, index, onClick }) {
  const tip = disabled && disabledTip ? disabledTip : label
  return h('button', {
    type: 'button',
    className: cx('odf-tool', active && 'active'),
    'data-accent': accent,
    'data-tip': tip,
    title: tip,
    'aria-label': disabled && disabledTip ? `${label}（${disabledTip}）` : label,
    'aria-disabled': disabled ? 'true' : undefined,
    'aria-pressed': active === undefined ? undefined : (active ? 'true' : 'false'),
    style: { '--odf-i': index || 0 },
    onClick: disabled ? undefined : onClick,
  }, h(FIcon, { name: icon, size: 20 }))
}

function SearchPanel({ active, initialQuery, onClose, style }) {
  const [query, setQuery] = useState(initialQuery || '')
  const [count, setCount] = useState(0)
  const [index, setIndex] = useState(0)
  const [note, setNote] = useState('')
  const inputRef = useRef(null)
  const rootRef = useRef(null)
  const rangesRef = useRef([])
  const diagRef = useRef(null)

  useEffect(() => {
    const panel = inputRef.current?.closest('.odf-panel')
    const keepFocus = () => {
      const active = document.activeElement
      if (!active || active === document.body || (panel && !panel.contains(active))) {
        inputRef.current?.focus()
      }
    }
    keepFocus()
    const timers = [40, 200, 500, 900, 1500].map(ms => window.setTimeout(keepFocus, ms))
    return () => { for (const timer of timers) window.clearTimeout(timer) }
  }, [])

  useEffect(() => {
    const panel = inputRef.current?.closest('.odf-panel')
    const active = document.activeElement
    if (!active || active === document.body || (panel && !panel.contains(active))) inputRef.current?.focus()
  }, [active?.expanded])

  useEffect(() => {
    if (initialQuery) setQuery(initialQuery)
  }, [initialQuery])

  useEffect(() => {
    const body = active?.tabId ? tabBody(active.tabId) : null
    const root = previewContentOf(body) || body
    const documentRoot = documentContentOf(body) || body
    const frame = zoomFrameOf(body)
    const textRoots = frame
      ? [...frame.querySelectorAll('[data-pdf-text]')]
      : []
    if (documentRoot) textRoots.push(documentRoot)
    // Some host builds render the PDF text layer under a different marker;
    // fall back to the whole preview so "no text" is only reported when the
    // preview really has none.
    if (!textRoots.length && root) textRoots.push(root)
    // The PDF text layers live inside the zoom frame and are NOT inside the
    // text-preview wrapper, so search that frame when it exists.
    // PDF text layers are the authoritative source; search them directly so the
    // result never depends on how the surrounding preview is nested.
    const layerRoots = textRoots.filter(element =>
      element.matches?.('[data-pdf-text]') && (element.textContent || '').trim())
    const searchRoots = layerRoots.length ? layerRoots : (frame ? [frame] : (root ? [root] : []))
    rootRef.current = searchRoots
    rangesRef.current = []
    clearSelection()
    setCount(0)
    setIndex(0)
    if (!active?.file) {
      setNote('先在右侧栏打开一个文件。')
      return
    }
    if (!root) {
      setNote('右侧栏里没有可搜索的预览。')
      return
    }
    const stats = { roots: textRoots.length, chars: 0, nodes: 0, pdf: 0, layerChars: [], layerSample: '', rootKind: layerRoots.length ? 'layers' : (frame ? 'frame' : 'root') }
    for (const element of textRoots) {
      stats.chars += (element.textContent || '').length
      stats.nodes += element.querySelectorAll('*').length
      if (element.matches?.('[data-pdf-text]') || element.closest?.('[data-pdf-text]')) {
        stats.pdf += 1
        const layerText = element.textContent || ''
        stats.layerChars.push(layerText.length)
        if (!stats.layerSample && layerText) {
          stats.layerSample = layerText.slice(0, 40).replace(/\s+/g, ' ')
        }
      }
    }
    diagRef.current = stats
    if (!stats.chars) {
      setNote('这个文件没有可搜索的文字（图片、HTML 或尚未渲染）。PDF 请等页面渲染完再试。')
      return
    }
    setNote('')
  }, [active?.tabId, active?.contentId])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    if (!query.trim()) {
      rangesRef.current = []
      setCount(0)
      setIndex(0)
      clearSelection()
      return undefined
    }
    const timer = window.setTimeout(() => {
      const ranges = searchRanges(root, query)
      rangesRef.current = ranges
      setCount(ranges.length)
      setIndex(0)
      if (ranges.length) {
        setNote('')
        selectRange(ranges[0])
      } else {
        clearSelection()
        setNote('没有匹配的文字。')
      }
    }, 180)
    return () => window.clearTimeout(timer)
  }, [query, active?.tabId, active?.contentId])

  useEffect(() => () => { clearSelection() }, [])

  function close() {
    clearSelection()
    onClose()
  }

  function go(delta) {
    const total = rangesRef.current.length
    if (!total) return
    const next = (index + delta + total) % total
    setIndex(next)
    selectRange(rangesRef.current[next])
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault()
      go(event.shiftKey ? -1 : 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  const isPaged = active?.kind && ['pdf', 'word', 'slides'].includes(active.kind)
  return h(PanelFrame, { title: '查找', subtitle: active?.name || '', onClose: close, style },
    h('div', { className: 'odf-searchrow' },
      h('input', {
        ref: inputRef,
        className: 'odf-input',
        placeholder: '在当前预览中查找',
        value: query,
        onChange: event => setQuery(event.target.value),
        onKeyDown,
        'aria-label': '查找当前预览',
      }),
      h('span', { className: 'odf-count', 'aria-live': 'polite', 'aria-atomic': 'true' }, `${count ? index + 1 : 0}/${count}`),
      h('button', {
        type: 'button', className: 'odf-iconbtn', title: '上一个 (Shift+Enter)', 'aria-label': '上一个匹配',
        disabled: !count, onClick: () => go(-1),
      }, h(FIcon, { name: 'up', size: 15 })),
      h('button', {
        type: 'button', className: 'odf-iconbtn', title: '下一个 (Enter)', 'aria-label': '下一个匹配',
        disabled: !count, onClick: () => go(1),
      }, h(FIcon, { name: 'down', size: 15 }))),
    note ? h('div', { className: 'odf-hint', style: { marginTop: 8 } }, note) : null,
    isPaged ? h('div', { className: 'odf-hint', style: { marginTop: 8 } }, 'PDF/Office 只搜索当前已经渲染的页面；继续滚动会加载更多页。') : null,
    query.trim() && count === 0 && !note ? h('div', { className: 'odf-err' }, '没有匹配的文字。') : null)
}

function ClipboardPanel({ style, onClose, onToast }) {
  const items = useClips()
  const [query, setQuery] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const paused = prefs.clipboardPaused

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return items
    return items.filter(item => item.text.toLowerCase().includes(needle))
  }, [items, query])

  async function addFromSystem() {
    try {
      const text = await navigator.clipboard.readText()
      if (!text || !text.trim()) { onToast('warn', '系统剪贴板里没有文本。'); return }
      addClip(text)
      onToast('ok', '已加入剪贴板历史。')
    } catch {
      onToast('err', '读取系统剪贴板失败，请检查浏览器权限。')
    }
  }

  function clearHistory() {
    if (!confirmClear) {
      setConfirmClear(true)
      onToast('warn', '再点一次「清空」确认。')
      window.setTimeout(() => setConfirmClear(false), 3000)
      return
    }
    setConfirmClear(false)
    clearClips()
    onToast('ok', '已清空剪贴板历史。')
  }

  return h(PanelFrame, {
    title: `剪贴板${items.length ? ` · ${items.length}` : ''}`,
    onClose,
    style,
    actions: h(React.Fragment, null,
      h('button', {
        type: 'button', className: 'odf-iconbtn',
        title: paused ? '恢复复制捕获' : '暂停复制捕获',
        'aria-label': paused ? '恢复复制捕获' : '暂停复制捕获',
        style: paused ? { color: 'var(--odf-brand)' } : undefined,
        onClick: () => {
          setClipboardPaused(!paused)
          onToast('ok', paused ? '已恢复复制捕获。' : '已暂停复制捕获。')
        },
      }, h(FIcon, { name: paused ? 'play' : 'pause', size: 14 })),
      h('button', {
        type: 'button', className: 'odf-iconbtn', title: '从系统剪贴板添加', 'aria-label': '从系统剪贴板添加',
        onClick: addFromSystem,
      }, h(FIcon, { name: 'plus', size: 15 })),
      h('button', {
        type: 'button', className: 'odf-iconbtn', title: confirmClear ? '再次点击确认清空' : '清空',
        'aria-label': '清空剪贴板历史', disabled: !items.length, onClick: clearHistory,
      }, h(FIcon, { name: 'trash', size: 14 }))),
  },
  h('div', { className: 'odf-searchrow' },
    h('input', {
      className: 'odf-input', placeholder: '搜索剪贴板', value: query,
      onChange: event => setQuery(event.target.value),
      onKeyDown: (event) => { if (event.key === 'Escape') onClose() },
      'aria-label': '搜索剪贴板',
    })),
  h('div', { className: 'odf-hint', style: { margin: '6px 0 8px' } }, '复制文本会自动记录在本机；可暂停或清空。'),
  visible.length === 0
    ? h('div', { className: 'odf-empty' }, h(FIcon, { name: 'clipboard', size: 22 }), h('span', null, items.length ? '没有匹配的条目。' : '复制任意文字后会自动出现在这里。'))
    : h('div', null, visible.map(item => h('div', {
      key: item.id,
      className: cx('odf-clip', item.pinned && 'pinned'),
      title: '点击复制',
      onClick: () => { copyText(item.text).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制。' : '复制失败。')) },
    },
    h('div', { className: 'odf-cliptext' }, item.text.slice(0, 400)),
    h('div', { className: 'odf-clipfoot' },
      h('span', { className: 'odf-grow' }, fmtTime(item.time)),
      h('button', {
        type: 'button', className: 'odf-mini', title: '复制', 'aria-label': '复制这条剪贴板内容',
        onClick: (event) => {
          event.stopPropagation()
          copyText(item.text).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制。' : '复制失败。'))
        },
      }, h(FIcon, { name: 'copy', size: 13 })),
      h('button', {
        type: 'button', className: 'odf-mini', title: item.pinned ? '取消置顶' : '置顶',
        'aria-label': item.pinned ? '取消置顶' : '置顶',
        onClick: (event) => { event.stopPropagation(); togglePin(item.id) },
      }, h(FIcon, { name: 'pin', size: 13 })),
      h('button', {
        type: 'button', className: 'odf-mini', title: '删除', 'aria-label': '删除这条剪贴板内容',
        onClick: (event) => { event.stopPropagation(); removeClip(item.id) },
      }, h(FIcon, { name: 'trash', size: 13 })))))))
}

// ---------------------------------------------------------------------------
// Floating root: draggable orb, animated vertical column, panels.
// ---------------------------------------------------------------------------

function SelectionPill({ onLookup, onAsk }) {
  const selection = useSelection()
  if (!selection.visible || !selection.text) return null
  const anchorX = selection.anchorX ?? selection.x
  const anchorY = selection.anchorY ?? selection.y
  return h('div', {
    className: 'odf-pillgroup',
    style: { left: `${selection.x}px`, top: `${selection.y}px`, pointerEvents: 'auto' },
    onMouseDown: (event) => event.preventDefault(),
  },
  h('button', {
    type: 'button', className: 'odf-pill', title: '查词典',
    onClick: () => { onLookup?.(selection.text, anchorX, anchorY); hideSelection() },
  }, h(FIcon, { name: 'book', size: 14 }), '查词'),
  h('button', {
    type: 'button', className: 'odf-pill ask', title: '问 DeepSeek',
    onClick: () => { onAsk?.(selection.text, anchorX, anchorY); hideSelection() },
  }, h(FIcon, { name: 'ask', size: 14 }), '问AI'))
}

function TextContextMenu({ menu, style, onDictionary, onCopy, onFind, onClipboard, onAsk }) {
  if (!menu) return null
  return h('div', { className: 'odf-ctx', role: 'menu', 'aria-label': '选中文字操作', style },
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onDictionary },
      h(FIcon, { name: 'book', size: 15 }), '查词典'),
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onAsk },
      h(FIcon, { name: 'ask', size: 15 }), '问 DeepSeek'),
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onClipboard },
      h(FIcon, { name: 'clipboard', size: 15 }), '存入超级剪贴板'),
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onCopy },
      h(FIcon, { name: 'copy', size: 15 }), '复制选中文字'),
    onFind ? h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onFind },
      h(FIcon, { name: 'search', size: 15 }), '在预览中查找') : null)
}

function DictionaryPopover({ state, style, onClose, onRetry }) {
  if (!state) return null
  const data = state.data
  return h('div', { className: 'odf-dict', role: 'dialog', 'aria-label': `词典：${state.word}`, style },
    h('div', { className: 'odf-dict-head' },
      h('div', { className: 'odf-dict-headmain' },
        h('div', { className: 'odf-dict-word' }, state.word),
        data?.phonetic ? h('div', { className: 'odf-dict-phone' }, data.phonetic) : null),
      h('button', { type: 'button', className: 'odf-x', title: '关闭', 'aria-label': '关闭词典', onClick: onClose },
        h(FIcon, { name: 'close', size: 15 }))),
    h('div', { className: 'odf-dict-body' },
      state.loading
        ? h('div', { className: 'odf-dict-loading' }, h('span', { className: 'odf-spinner' }), '正在查词典…')
        : state.error
          ? h('div', null,
            h('div', { className: 'odf-dict-error' }, state.error),
            h('button', { type: 'button', className: 'odf-secondary', onClick: onRetry }, '重试'))
          : data?.notFound
            ? h('div', { className: 'odf-dict-empty' }, '没有查到这个词。')
            : h('div', null,
              ...(data?.translations || []).map((line, index) => h('div', { key: index, className: 'odf-dict-tr' },
                h('div', { className: 'odf-dict-text' }, line))),
              (data?.idiomSources || []).length
                ? h('div', { className: 'odf-dict-sec' },
                  h('div', { className: 'odf-dict-sec-title' }, '出处'),
                  ...data.idiomSources.map((line, index) => h('div', { key: `src-${index}`, className: 'odf-dict-text' }, line)))
                : null,
              ...(data?.examples || []).map((example, index) => h('div', { key: `ex-${index}`, className: 'odf-dict-ex' },
                h('b', null, example.en),
                example.zh ? h('div', { className: 'odf-dict-ex-zh' }, example.zh) : null)),
              (data?.idiomExamples || []).length
                ? h('div', { className: 'odf-dict-sec' },
                  h('div', { className: 'odf-dict-sec-title' }, '示例'),
                  ...data.idiomExamples.map((line, index) => h('div', { key: `iex-${index}`, className: 'odf-dict-text' }, line)))
                : null,
              (data?.web || []).length
                ? h('div', { className: 'odf-dict-sec' },
                  h('div', { className: 'odf-dict-sec-title' }, '网络释义'),
                  ...data.web.map((line, index) => h('div', { key: `web-${index}`, className: 'odf-dict-text' }, line)))
                : null,
              (data?.links || []).length
                ? h('div', { className: 'odf-dict-links' },
                  ...data.links.map((link, index) => h('a', {
                    key: `lnk-${index}`,
                    href: link.url,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    className: 'odf-dict-link',
                    title: link.url,
                  }, link.label)))
                : null)),
    h('div', { className: 'odf-dict-foot' },
      h('span', null, data?.source || '有道词典'),
      h('button', { type: 'button', onClick: onClose }, '关闭')))
}

function ToastStack({ items, onDismiss }) {
  if (!items.length) return null
  return h('div', { className: 'odf-toasts', role: 'status', 'aria-live': 'polite' },
    items.map(item => h('div', { key: item.id, className: cx('odf-toast', item.type) },
      h(FIcon, { name: item.type === 'err' ? 'warning' : item.type === 'warn' ? 'warning' : 'check', size: 15 }),
      h('div', { className: 'odf-grow' }, item.message),
      h('button', {
        type: 'button', className: 'odf-mini', title: '关闭', 'aria-label': '关闭提示',
        onClick: () => onDismiss(item.id),
      }, h(FIcon, { name: 'close', size: 12 })))))
}

function CaptureOverlay({ capture, onCancel, onAsk, onToast }) {
  const stageRef = useRef(null)
  const imgRef = useRef(null)
  const dragRef = useRef(null)
  const [selection, setSelection] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')
  const [imageReady, setImageReady] = useState(false)

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onCancel() }
      else if (event.key === 'Enter' && selection) {
        if (event.target?.closest?.('button, input, textarea, select')) return
        event.preventDefault()
        send()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function localPoint(event) {
    const stage = stageRef.current
    if (!stage) return { x: 0, y: 0 }
    const rect = stage.getBoundingClientRect()
    return {
      x: clamp(event.clientX - rect.left, 0, rect.width),
      y: clamp(event.clientY - rect.top, 0, rect.height),
    }
  }

  function down(event) {
    if (!imageReady) return
    event.preventDefault()
    const point = localPoint(event)
    dragRef.current = point
    setDragging(true)
    setSelection({ left: point.x, top: point.y, width: 0, height: 0 })
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* ignore */ }
  }

  function move(event) {
    if (!dragging || !dragRef.current) return
    const point = localPoint(event)
    const start = dragRef.current
    setSelection({
      left: Math.min(start.x, point.x),
      top: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    })
  }

  function up(event) {
    if (!dragging) return
    setDragging(false)
    try { event.currentTarget.releasePointerCapture?.(event.pointerId) } catch { /* ignore */ }
    if (selection && (selection.width < 8 || selection.height < 8)) setSelection(null)
  }

  function send() {
    if (!selection || !imgRef.current || !stageRef.current) return
    const image = imgRef.current
    const rect = stageRef.current.getBoundingClientRect()
    const naturalWidth = image.naturalWidth
    const naturalHeight = image.naturalHeight
    if (!naturalWidth || !naturalHeight || !rect.width || !rect.height) { setError('截图尚未加载完成。'); return }
    const sx = selection.left * naturalWidth / rect.width
    const sy = selection.top * naturalHeight / rect.height
    const sw = selection.width * naturalWidth / rect.width
    const sh = selection.height * naturalHeight / rect.height
    if (sw < 4 || sh < 4) { setError('选区太小。'); return }
    const scale = Math.min(1, 1600 / Math.max(sw, sh))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sw * scale))
    canvas.height = Math.max(1, Math.round(sh * scale))
    const context = canvas.getContext('2d')
    if (!context) { setError('浏览器无法裁剪截图。'); return }
    try {
      context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
      onAsk(canvas.toDataURL('image/jpeg', 0.85))
    } catch (errorValue) {
      setError(errorValue?.message || '截图裁剪失败。')
    }
  }

  return h('div', { className: 'odf-capture', role: 'dialog', 'aria-label': '截图提问' },
    h('div', { className: 'odf-capture-hint' }, '拖拽框选要解释的区域；截图不会包含浮动工具栏'),
    h('div', {
      ref: stageRef,
      className: 'odf-capture-stage',
      onPointerDown: down,
      onPointerMove: move,
      onPointerUp: up,
      onPointerCancel: up,
    },
    h('img', {
      ref: imgRef,
      src: `${BASE}/api/capture?id=${encodeURIComponent(capture.id)}`,
      alt: '桌面截图',
      onLoad: () => { setImageReady(true); setError('') },
      onError: () => { setImageReady(false); setError('截图加载失败，请重试。') },
      draggable: false,
    }),
    h('div', { className: 'odf-capture-mask' }),
    selection ? h('div', {
      className: 'odf-capture-box',
      style: {
        left: `${selection.left}px`, top: `${selection.top}px`,
        width: `${selection.width}px`, height: `${selection.height}px`,
      },
    }) : null),
    h('div', { className: 'odf-capture-bar' },
      h('span', { className: 'odf-grow' },
        error || (selection
          ? `已选 ${Math.round(selection.width)} × ${Math.round(selection.height)} px`
          : imageReady ? '拖拽选择区域' : '截图加载中…')),
      h('button', { type: 'button', className: 'odf-secondary', onClick: onCancel }, '取消'),
      h('button', {
        type: 'button', className: 'odf-primary', disabled: !selection || Boolean(error),
        onClick: send,
      }, '问 DeepSeek')))
}

function AskDialog({ draft, sessionId, onClose, onToast }) {
  const hasImage = Boolean(draft.image)
  const defaultQuestion = hasImage ? ODF_ASK_IMAGE_DEFAULT : ODF_ASK_TEXT_DEFAULT
  const [question, setQuestion] = useState(draft.question || defaultQuestion)
  const [modelsState, setModelsState] = useState({ loading: true, list: [], defaultModel: null, error: null })
  const [selectedKey, setSelectedKey] = useState('')
  const [reasoningEffort, setReasoningEffort] = useState('')
  const [answer, setAnswer] = useState('')
  const [answerMeta, setAnswerMeta] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reqRef = useRef(null)
  const inputRef = useRef(null)

  const allModels = modelsState.list
  const selectedModel = allModels.find(model => askModelKey(model.provider, model.id) === selectedKey) || null
  const modelGroups = useMemo(() => {
    const groups = new Map()
    for (const model of allModels) {
      if (!groups.has(model.provider)) groups.set(model.provider, { provider: model.provider, name: model.providerName || model.provider, models: [] })
      groups.get(model.provider).models.push(model)
    }
    return [...groups.values()]
  }, [allModels])

  useEffect(() => {
    const controller = new AbortController()
    getJson('/api/ask-models', {}, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        const list = Array.isArray(data?.models) ? data.models : []
        const picked = pickAskModel(list, data?.default, hasImage)
        setModelsState({ loading: false, list, defaultModel: data?.default || null, error: null })
        setSelectedKey(picked ? askModelKey(picked.provider, picked.id) : '')
        const saved = readAskModelSelection()
        const efforts = picked?.reasoning?.efforts || []
        const defaultEffort = picked?.reasoning?.defaultEffort
          && efforts.some(effort => effort.id === picked.reasoning.defaultEffort)
          ? picked.reasoning.defaultEffort
          : ''
        const savedMatches = saved && picked && saved.provider === picked.provider && saved.model === picked.id
        const savedEffort = savedMatches && saved.reasoningEffort !== undefined
          && (saved.reasoningEffort === '' || efforts.some(effort => effort.id === saved.reasoningEffort))
          ? saved.reasoningEffort
          : defaultEffort
        setReasoningEffort(savedEffort)
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return
        setModelsState({ loading: false, list: [], defaultModel: null, error: err?.message || '读取模型列表失败。' })
      })
    return () => controller.abort()
  }, [hasImage])

  useEffect(() => {
    inputRef.current?.focus?.()
    return () => { try { reqRef.current?.abort() } catch { /* ignore */ } }
  }, [])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const imageSrc = draft.imageUrl
    || (draft.image ? `data:${draft.image.mediaType};base64,${draft.image.data}` : '')

  function close() {
    try { reqRef.current?.abort() } catch { /* ignore */ }
    reqRef.current = null
    onClose()
  }

  function changeModel(event) {
    const value = event.target.value
    setSelectedKey(value)
    const model = allModels.find(item => askModelKey(item.provider, item.id) === value)
    if (!model) return
    const efforts = model.reasoning?.efforts || []
    const defaultEffort = model.reasoning?.defaultEffort && efforts.some(effort => effort.id === model.reasoning.defaultEffort)
      ? model.reasoning.defaultEffort
      : ''
    setReasoningEffort(defaultEffort)
    saveAskModelSelection({ provider: model.provider, model: model.id, reasoningEffort: defaultEffort })
  }

  function changeReasoning(event) {
    const value = event.target.value
    setReasoningEffort(value)
    if (selectedModel) saveAskModelSelection({
      provider: selectedModel.provider,
      model: selectedModel.id,
      reasoningEffort: value,
    })
  }

  async function submit() {
    if (busy) return
    const model = selectedModel
    if (!model) { setError('请先选择一个模型。'); return }
    const controller = new AbortController()
    reqRef.current = controller
    setBusy(true)
    setError('')
    setAnswer('')
    setAnswerMeta(null)
    try {
      const data = await postJson('/api/ask', {
        sessionId,
        provider: model.provider,
        model: model.id,
        ...(reasoningEffort ? { reasoningEffort } : {}),
        question: question.trim(),
        ...(draft.text ? { text: draft.text } : {}),
        ...(draft.image ? { image: draft.image } : {}),
        ...(draft.fileName ? { fileName: draft.fileName } : {}),
      }, controller.signal)
      if (!controller.signal.aborted) {
        setAnswer(String(data?.answer || ''))
        setAnswerMeta({ providerName: model.providerName || model.provider, modelName: model.name || model.id })
        if (!data?.answer) setError('模型没有返回文本。')
      }
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err?.message || '提问失败。')
    } finally {
      if (reqRef.current === controller) reqRef.current = null
      setBusy(false)
    }
  }

  const modelEnabled = !modelsState.loading && Boolean(selectedModel)
    && (!hasImage || askModelSupportsImage(selectedModel))
  const imageFiltered = hasImage && allModels.some(model => !askModelSupportsImage(model))

  return h('div', { className: 'odf-askmodal', role: 'dialog', 'aria-label': '问 DeepSeek' },
    h('div', { className: 'odf-askbox' },
      h('div', { className: 'odf-askhead' },
        h('div', { className: 'odf-asktitle' }, '问 DeepSeek'),
        h('button', { type: 'button', className: 'odf-iconbtn', title: '关闭', 'aria-label': '关闭提问框', onClick: close },
          h(FIcon, { name: 'close', size: 16 }))),
      h('div', { className: 'odf-askbody' },
        draft.fileName ? h('div', { className: 'odf-askfile' }, `来源文件：${draft.fileName}`) : null,
        draft.text ? h('div', { className: 'odf-askfield' },
          h('div', { className: 'odf-asklabel' }, '选中文本'),
          h('div', { className: 'odf-askcontext' }, draft.text)) : null,
        imageSrc ? h('div', { className: 'odf-askfield' },
          h('div', { className: 'odf-asklabel' }, '截图区域'),
          h('img', { src: imageSrc, alt: '截图区域', className: 'odf-askimage' })) : null,
        h('div', { className: 'odf-askfield' },
          h('label', { className: 'odf-asklabel', htmlFor: 'odf-ask-question' }, '问题'),
          h('textarea', {
            id: 'odf-ask-question', ref: inputRef, className: 'odf-askinput',
            value: question, maxLength: 4000, rows: 3,
            placeholder: defaultQuestion,
            onChange: event => setQuestion(event.target.value),
            onKeyDown: (event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); submit() }
            },
          }),
          h('div', { className: 'odf-askhint' }, '默认问题保持原样，可直接修改。')),
        h('div', { className: 'odf-askfield' },
          h('label', { className: 'odf-asklabel', htmlFor: 'odf-ask-model' }, '本功能模型'),
          modelsState.loading
            ? h('div', { className: 'odf-askhint' }, h('span', { className: 'odf-spinner' }), ' 读取模型列表…')
            : modelsState.error
              ? h('div', { className: 'odf-err' }, modelsState.error)
              : !allModels.length
                ? h('div', { className: 'odf-err' }, hasImage ? '没有支持图片的模型，请先配置。' : '没有可用的模型，请先配置。')
                : h('select', {
                id: 'odf-ask-model', className: 'odf-select', value: selectedKey,
                disabled: busy || !allModels.length,
                onChange: changeModel,
              }, modelGroups.map(group => h('optgroup', { key: group.provider, label: group.name },
                group.models.map((model) => {
                  const incompatible = hasImage && !askModelSupportsImage(model)
                  const label = model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id
                  return h('option', {
                    key: askModelKey(model.provider, model.id), value: askModelKey(model.provider, model.id),
                    disabled: incompatible,
                  }, `${label}${incompatible ? '（不支持图片）' : ''}`)
                })))),
          h('div', { className: 'odf-askhint' },
            '只影响本功能，不改变当前对话使用的模型或 DSH 默认模型设置。',
            imageFiltered ? ' 不支持图片的模型仍会列出，但截图时不可选。' : '')),
        h('div', { className: 'odf-askfield' },
          h('label', { className: 'odf-asklabel', htmlFor: 'odf-ask-reasoning' }, '推理等级'),
          selectedModel?.reasoning?.efforts?.length
            ? h('select', {
              id: 'odf-ask-reasoning', className: 'odf-select', value: reasoningEffort,
              disabled: busy, onChange: changeReasoning,
            },
            h('option', { value: '' }, '模型默认'),
            selectedModel.reasoning.efforts.map(effort => h('option', { key: effort.id, value: effort.id },
              effort.name || effort.id)))
            : h('div', { className: 'odf-askhint' }, selectedModel ? '该模型未声明可调推理等级。' : '选择模型后可设置推理等级。'),
          h('div', { className: 'odf-askhint' }, '推理等级同样只作用于本功能，不影响当前对话。')),
        error ? h('div', { className: 'odf-err', role: 'alert' }, error) : null,
        answer ? h('div', { className: 'odf-answerwrap' },
          h('div', { className: 'odf-answerhead' },
            h('span', { className: 'odf-asklabel' }, '回答'),
            answerMeta ? h('span', { className: 'odf-askhint' }, `${answerMeta.providerName} / ${answerMeta.modelName}`) : null,
            h('button', {
              type: 'button', className: 'odf-mini', title: '复制回答', 'aria-label': '复制回答',
              onClick: () => copyText(answer).then(ok => onToast(ok ? 'ok' : 'err', ok ? '回答已复制。' : '复制失败。')),
            }, h(FIcon, { name: 'copy', size: 13 }))),
          h('div', { className: 'odf-answertext' }, answer)) : null,
        h('div', { className: 'odf-askhint' }, '回答只显示在这里，不会写入当前对话，也不会更改对话模型。')),
      h('div', { className: 'odf-askfoot' },
        h('button', { type: 'button', className: 'odf-secondary', onClick: close }, busy ? '取消请求' : '取消'),
        h('button', {
          type: 'button', className: 'odf-primary', disabled: busy || !modelEnabled,
          onClick: submit, title: 'Ctrl/Cmd + Enter',
        }, busy ? h('span', null, h('span', { className: 'odf-spinner' }), ' 正在回答…') : '问 DeepSeek'))))
}

function SessionFilesPanel({ active, style, onClose, onToast }) {
  const [state, setState] = useState({ loading: true, files: [], error: null, source: 'none' })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(null)
  const [tab, setTab] = useState('pending')
  const [sort, setSort] = useState('time')
  const [archives, setArchives] = useState({ loading: true, files: [], error: null, archives: 0, categories: [] })
  const [renaming, setRenaming] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState('')
  const [confirmCategoryDelete, setConfirmCategoryDelete] = useState(false)
  const [rowBusy, setRowBusy] = useState('')
  const [categorizing, setCategorizing] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('__all')
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [selected, setSelected] = useState(() => new Set())
  const [dragSelecting, setDragSelecting] = useState(false)
  const dragSelectRef = useRef(null)
  const [nameHint, setNameHint] = useState(null)
  const nameHintTimerRef = useRef(0)
  const nameHintHideRef = useRef(0)
  const nameHintStartRef = useRef(null)
  const sessionId = active?.sessionId || ''

  // "Pending" means a change newer than its latest archive copy. Archived
  // files disappear from this tab; editing the original brings them back.
  const archivedLatest = new Map()
  for (const file of archives.files) {
    const key = archiveRelKey(file.originalPath)
    if (!key) continue
    const at = Number(file.savedAtMs) || 0
    if (!archivedLatest.has(key) || archivedLatest.get(key) < at) archivedLatest.set(key, at)
  }
  const pendingVisible = state.files.filter((file) => {
    const at = archivedLatest.get(archiveRelKey(file.path))
    return !at || (Number(file.mtimeMs) || 0) > at
  })

  function typeOf(name) {
    return String(name || '').split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)
  }

  function formatBytes(value) {
    const bytes = Number(value) || 0
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  }

  function formatTime(value) {
    const date = new Date(Number(value) || 0)
    if (Number.isNaN(date.getTime())) return ''
    const pad = (number) => String(number).padStart(2, '0')
    return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
  }

  function sortItems(items, mode, savedItems) {
    const list = [...items]
    if (mode === 'type') {
      return list.sort((a, b) => {
        const typeA = typeOf(savedItems ? a.name : a.path)
        const typeB = typeOf(savedItems ? b.name : b.path)
        return typeA.localeCompare(typeB) || String(a.display || a.path).localeCompare(String(b.display || b.path), 'zh-CN', { numeric: true })
      })
    }
    if (mode === 'name') {
      return list.sort((a, b) => String(a.display || a.path).localeCompare(String(b.display || b.path), 'zh-CN', { numeric: true, sensitivity: 'base' }))
    }
    if (savedItems) return list.sort((a, b) => (b.savedAtMs || 0) - (a.savedAtMs || 0) || String(a.display).localeCompare(String(b.display), 'zh-CN'))
    return list.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0) || String(a.display || a.path).localeCompare(String(b.display || b.path), 'zh-CN', { numeric: true }))
  }

  function toggleSelected(filePath) {
    setSelected(current => {
      const next = new Set(current)
      if (next.has(filePath)) next.delete(filePath)
      else next.add(filePath)
      return next
    })
  }

  function selectAll() {
    setSelected(new Set(pendingVisible.map(file => file.path)))
  }

  function invertSelected() {
    setSelected(current => new Set(pendingVisible.map(file => file.path).filter(filePath => !current.has(filePath))))
  }

  function setPathSelected(filePath, checked) {
    setSelected(current => {
      if (current.has(filePath) === checked) return current
      const next = new Set(current)
      if (checked) next.add(filePath)
      else next.delete(filePath)
      return next
    })
  }

  function beginSelectDrag(event, file) {
    if (event.button !== undefined && event.button !== 0) return
    const target = event.target
    if (target && target.closest && target.closest('button:not(.odf-dragcheck), a, select, input')) return
    event.preventDefault()
    const desired = !selected.has(file.path)
    dragSelectRef.current = { desired, last: file.path, pointerId: event.pointerId }
    setDragSelecting(true)
    setPathSelected(file.path, desired)
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* ignore */ }
  }

  useEffect(() => {
    if (!dragSelecting) return undefined
    const move = (event) => {
      const drag = dragSelectRef.current
      if (!drag) return
      const element = document.elementFromPoint(event.clientX, event.clientY)
      const row = element?.closest?.('[data-odf-pending-path]')
      if (!row) return
      const filePath = row.getAttribute('data-odf-pending-path')
      if (!filePath || drag.last === filePath) return
      drag.last = filePath
      setPathSelected(filePath, drag.desired)
    }
    const finish = () => {
      dragSelectRef.current = null
      setDragSelecting(false)
    }
    document.addEventListener('pointermove', move, true)
    document.addEventListener('pointerup', finish, true)
    document.addEventListener('pointercancel', finish, true)
    window.addEventListener('blur', finish)
    return () => {
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerup', finish, true)
      document.removeEventListener('pointercancel', finish, true)
      window.removeEventListener('blur', finish)
    }
  }, [dragSelecting])

  async function refreshArchives() {
    if (!sessionId) return
    setArchives(current => ({ ...current, loading: true, error: null }))
    try {
      const data = await getJson('/api/session-archive', { sessionId })
      setArchives({
        loading: false,
        files: Array.isArray(data?.files) ? data.files : [],
        error: null,
        archives: data?.archives || 0,
        categories: Array.isArray(data?.categories) ? data.categories : [],
      })
    } catch (error) {
      setArchives({ loading: false, files: [], error: error?.message || '读取归档失败。', archives: 0, categories: [] })
    }
  }

  useEffect(() => {
    if (!sessionId) {
      setState({ loading: false, files: [], error: '当前没有会话。', source: 'none' })
      setArchives({ loading: false, files: [], error: '当前没有会话。', archives: 0, categories: [] })
      return undefined
    }
    const controller = new AbortController()
    setState(current => ({ ...current, loading: true, error: null }))
    getJson('/api/session-files', { sessionId }, controller.signal)
      .then(data => setState({
        loading: false,
        files: Array.isArray(data?.files) ? data.files : [],
        error: null,
        source: data?.source || 'none',
        cwd: data?.cwd || '',
      }))
      .catch(error => {
        if (error?.name !== 'AbortError') setState({ loading: false, files: [], error: error?.message || '读取会话文件失败。', source: 'none' })
      })
    const archiveController = new AbortController()
    getJson('/api/session-archive', { sessionId }, archiveController.signal)
      .then(data => setArchives({
        loading: false,
        files: Array.isArray(data?.files) ? data.files : [],
        error: null,
        archives: data?.archives || 0,
        categories: Array.isArray(data?.categories) ? data.categories : [],
      }))
      .catch(error => {
        if (error?.name !== 'AbortError') setArchives({ loading: false, files: [], error: error?.message || '读取归档失败。', archives: 0, categories: [] })
      })
    return () => { controller.abort(); archiveController.abort() }
  }, [sessionId])

  useEffect(() => {
    setSelected(current => {
      if (!current.size) return current
      const paths = new Set(pendingVisible.map(file => file.path))
      const next = new Set([...current].filter(filePath => paths.has(filePath)))
      return next.size === current.size ? current : next
    })
  }, [state.files, archives.files])

  async function saveAll() {
    if (saving) return
    const paths = pendingVisible.filter(file => selected.has(file.path)).map(file => file.path).filter(Boolean)
    const useCurrent = !paths.length && !pendingVisible.length && Boolean(active?.file)
    if (!paths.length && !useCurrent) { onToast('warn', '请先勾选要归档的文件。'); return }
    setSaving(true)
    try {
      const result = await postJson('/api/save-session-files', {
        sessionId,
        ...(paths.length ? { paths } : { paths: [active.file.path] }),
      })
      setSaved(result)
      setTab('saved')
      setSelected(new Set())
      onToast('ok', `已保存 ${result.copied} 个文件到 ${result.relativeDirectory}`)
      await refreshArchives()
    } catch (error) {
      onToast('err', error?.message || '保存失败。')
    } finally {
      setSaving(false)
    }
  }

  function startRename(file) {
    setConfirmDelete('')
    setCategorizing('')
    setRenaming({ id: file.id, value: file.alias || '' })
  }

  function clearNameHintTimer() {
    if (nameHintTimerRef.current) {
      window.clearTimeout(nameHintTimerRef.current)
      nameHintTimerRef.current = 0
    }
    nameHintStartRef.current = null
  }

  function beginNameHint(event, file) {
    if (event.button !== undefined && event.button !== 0) return
    clearNameHintTimer()
    window.clearTimeout(nameHintHideRef.current)
    nameHintHideRef.current = 0
    setNameHint(null)
    const point = { x: event.clientX, y: event.clientY }
    nameHintStartRef.current = point
    nameHintTimerRef.current = window.setTimeout(() => {
      nameHintTimerRef.current = 0
      nameHintStartRef.current = null
      setNameHint({
        id: file.id,
        name: file.name,
        source: basename(file.originalPath || ''),
        x: point.x,
        y: point.y,
      })
      nameHintHideRef.current = window.setTimeout(() => {
        nameHintHideRef.current = 0
        setNameHint(null)
      }, 2600)
    }, 480)
  }

  function moveNameHint(event) {
    const start = nameHintStartRef.current
    if (!start) return
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) clearNameHintTimer()
  }

  useEffect(() => () => {
    clearNameHintTimer()
    window.clearTimeout(nameHintHideRef.current)
  }, [])

  useEffect(() => {
    if (!nameHint) return
    if (!archives.files.some(file => file.id === nameHint.id)) setNameHint(null)
  }, [archives.files, nameHint])

  async function commitRename(file) {
    if (!renaming || rowBusy) return
    const alias = String(renaming.value || '').trim().slice(0, 120)
    setRowBusy(file.id)
    try {
      await postJson('/api/rename-session-archive', {
        sessionId, manifestRelativePath: file.manifestRelativePath, savedRelative: file.savedRelative, alias,
      })
      setArchives(current => ({
        ...current,
        files: current.files.map(item => (item.id === file.id
          ? { ...item, alias, display: alias || item.name }
          : item)),
      }))
      setRenaming(null)
      onToast('ok', alias ? '已在归档目录赋予新显示名；原文件名未改变。' : '已清除显示名。')
    } catch (error) {
      onToast('err', error?.message || '命名失败。')
    } finally {
      setRowBusy('')
    }
  }

  async function deleteArchive(file) {
    if (rowBusy) return
    setRowBusy(file.id)
    try {
      await postJson('/api/delete-session-archive', {
        sessionId, manifestRelativePath: file.manifestRelativePath, savedRelative: file.savedRelative,
      })
      setArchives(current => ({ ...current, files: current.files.filter(item => item.id !== file.id) }))
      setConfirmDelete('')
      setRenaming(null)
      onToast('ok', '已删除归档副本；原文件未被删除。')
    } catch (error) {
      onToast('err', error?.message || '删除失败。')
    } finally {
      setRowBusy('')
    }
  }

  async function createCategory() {
    const name = categoryName.trim()
    if (!name || rowBusy) return
    setRowBusy('__category')
    try {
      const result = await postJson('/api/session-archive-category', { sessionId, name })
      const categories = Array.isArray(result?.categories) ? result.categories : archives.categories
      setArchives(current => ({ ...current, categories }))
      setCategoryFilter(result?.name || name)
      setCategoryName('')
      setCreatingCategory(false)
      onToast('ok', `已创建分类文件夹：${result?.name || name}`)
    } catch (error) {
      onToast('err', error?.message || '创建分类失败。')
    } finally {
      setRowBusy('')
    }
  }

  async function deleteCategory() {
    const category = categoryFilter
    if (!category || category === '__all' || category === '__uncat' || rowBusy) return
    if (!confirmCategoryDelete) {
      setConfirmCategoryDelete(true)
      onToast('warn', '再点一次确认删除分类；分类里的归档副本会移回未分类，原文件不动。')
      return
    }
    setRowBusy('__categorydelete')
    try {
      const result = await postJson('/api/delete-session-archive-category', { sessionId, name: category })
      setConfirmCategoryDelete(false)
      setCategoryFilter('__all')
      await refreshArchives()
      onToast('ok', `已删除分类 ${result?.name || category}，${result?.moved || 0} 个文件移回未分类。`)
    } catch (error) {
      onToast('err', error?.message || '删除分类失败。')
    } finally {
      setRowBusy('')
    }
  }

  async function moveArchive(file, category) {
    if (rowBusy) return
    setRowBusy(file.id)
    try {
      await postJson('/api/move-session-archive', {
        sessionId,
        manifestRelativePath: file.manifestRelativePath,
        savedRelative: file.savedRelative,
        category: category || '',
      })
      setCategorizing('')
      await refreshArchives()
      onToast('ok', category ? `已移入分类：${category}` : '已移回未分类。')
    } catch (error) {
      onToast('err', error?.message || '移动分类失败。')
    } finally {
      setRowBusy('')
    }
  }

  async function openPath(filePath) {
    if (!active?.sessionId) return
    try {
      sidebarRightService?.openResource?.(makeFileAddress(active.sessionId, filePath))
    } catch {
      onToast('err', '无法在右侧栏打开这个文件。')
    }
  }

  const pendingSorted = sortItems(pendingVisible, sort, false)
  const archiveSorted = sortItems(archives.files, sort, true)
  const archiveVisible = archiveSorted.filter(file => (
    categoryFilter === '__all'
      ? true
      : categoryFilter === '__uncat'
        ? !file.category
        : file.category === categoryFilter
  ))
  const categoryCounts = new Map()
  let uncategorized = 0
  for (const file of archives.files) {
    if (file.category) categoryCounts.set(file.category, (categoryCounts.get(file.category) || 0) + 1)
    else uncategorized += 1
  }
  const activeCategory = categoryFilter !== '__all' && categoryFilter !== '__uncat'
    && archives.categories.includes(categoryFilter)
  const selectedCount = pendingVisible.filter(file => selected.has(file.path)).length
  const canSaveCurrent = !pendingVisible.length && Boolean(active?.file)
  const saveDisabled = saving || (selectedCount === 0 && !canSaveCurrent)
  const saveLabel = selectedCount > 0
    ? `保存选中 (${selectedCount})`
    : (canSaveCurrent ? '保存当前文件' : '保存选中 (0)')

  function archiveRow(file) {
    const isRenaming = renaming?.id === file.id
    const isCategorizing = categorizing === file.id
    const isConfirm = confirmDelete === file.id
    const busy = rowBusy === file.id
    const categoryChoices = archives.categories.includes(file.category)
      ? archives.categories
      : [...archives.categories, ...(file.category ? [file.category] : [])]
    const meta = [
      file.originalPath || file.name,
      file.category ? `分类：${file.category}` : '',
      formatBytes(file.bytes),
      formatTime(file.savedAtMs),
      file.missing ? '副本缺失' : '',
    ].filter(Boolean).join(' · ')
    return h('div', { key: file.id, className: cx('odf-files-row', isConfirm && 'is-confirm') },
      h('span', { className: 'odf-badge' }, (file.type || 'FILE').slice(0, 3).toUpperCase()),
      isRenaming
        ? h('input', {
          className: 'odf-input', value: renaming.value, placeholder: file.name, autoFocus: true,
          'aria-label': `归档显示名：${file.name}`, title: '只改归档显示名，不改磁盘文件名和原文件',
          onChange: event => setRenaming(current => (current && current.id === file.id
            ? { ...current, value: event.target.value }
            : current)),
          onKeyDown: (event) => {
            if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); commitRename(file) }
            else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setRenaming(null) }
          },
        })
        : isCategorizing
          ? h('select', {
            className: 'odf-input', value: file.category || '', autoFocus: true,
            'aria-label': `移动到分类：${file.display}`, title: '把归档副本移动到分类文件夹；原文件不动',
            disabled: busy,
            onChange: event => moveArchive(file, event.target.value),
            onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setCategorizing('') } },
          },
          h('option', { value: '' }, '未分类'),
          categoryChoices.map(name => h('option', { key: name, value: name }, name)))
          : h('div', { className: 'odf-filemain' },
            h('span', {
              className: 'odf-originalname', title: file.display,
              'aria-label': `显示名 ${file.display}；原文件名 ${file.name}；长按显示原文件名`,
              onPointerDown: event => beginNameHint(event, file),
              onPointerMove: moveNameHint,
              onPointerUp: clearNameHintTimer,
              onPointerLeave: clearNameHintTimer,
              onPointerCancel: clearNameHintTimer,
              onContextMenu: event => event.preventDefault(),
            }, file.display),
            h('div', { className: 'odf-filemeta', title: meta }, meta)),
      isRenaming
        ? h('span', { className: 'odf-row-actions' },
          h('button', {
            type: 'button', className: 'odf-mini', title: '保存显示名（Enter）', 'aria-label': '保存显示名',
            disabled: busy, onClick: () => commitRename(file),
          }, h(FIcon, { name: 'check', size: 13 })),
          h('button', {
            type: 'button', className: 'odf-mini', title: '取消（Esc）', 'aria-label': '取消命名',
            onClick: () => setRenaming(null),
          }, h(FIcon, { name: 'close', size: 12 })))
        : isCategorizing
          ? h('span', { className: 'odf-row-actions' },
            h('button', {
              type: 'button', className: 'odf-mini', title: '取消选择分类', 'aria-label': '取消分类',
              onClick: () => setCategorizing(''),
            }, h(FIcon, { name: 'close', size: 12 })))
          : isConfirm
            ? h('span', { className: 'odf-row-actions' },
              h('button', {
                type: 'button', className: 'odf-mini odf-confirm', title: '确认删除归档副本；原文件不动',
                disabled: busy, onClick: () => deleteArchive(file),
              }, '确认删除'),
              h('button', {
                type: 'button', className: 'odf-mini', title: '取消删除', 'aria-label': '取消删除',
                onClick: () => setConfirmDelete(''),
              }, h(FIcon, { name: 'close', size: 12 })))
            : h('span', { className: 'odf-row-actions' },
              h('button', {
                type: 'button', className: 'odf-mini', title: '在右侧栏打开原始文件', 'aria-label': '打开原始文件',
                onClick: () => openPath(file.originalPath || file.name),
              }, h(FIcon, { name: 'file', size: 13 })),
              h('button', {
                type: 'button', className: 'odf-mini', title: '移动到分类文件夹', 'aria-label': '移动到分类',
                onClick: () => { setRenaming(null); setConfirmDelete(''); setCategorizing(file.id) },
              }, h(FIcon, { name: 'files', size: 13 })),
              h('button', {
                type: 'button', className: 'odf-mini', title: '设置归档显示名（不改原文件）', 'aria-label': '命名归档文件',
                onClick: () => startRename(file),
              }, h(FIcon, { name: 'edit', size: 13 })),
              h('button', {
                type: 'button', className: 'odf-mini', title: '删除归档副本（不删原文件）', 'aria-label': '删除归档副本',
                onClick: () => { setRenaming(null); setCategorizing(''); setConfirmDelete(file.id) },
              }, h(FIcon, { name: 'trash', size: 13 })))
    )
  }

  const panelNode = h(PanelFrame, {
    title: '本对话文件',
    subtitle: active?.name || '',
    onClose,
    style,
    actions: h('button', {
      type: 'button', className: 'odf-iconbtn', title: '刷新列表', 'aria-label': '刷新会话文件',
      onClick: () => {
        setConfirmDelete('')
        setRenaming(null)
        const controller = new AbortController()
        setState(current => ({ ...current, loading: true, error: null }))
        getJson('/api/session-files', { sessionId }, controller.signal)
          .then(data => setState({ loading: false, files: data?.files || [], error: null, source: data?.source || 'none', cwd: data?.cwd || '' }))
          .catch(error => setState({ loading: false, files: [], error: error?.message || '刷新失败。', source: 'none' }))
        refreshArchives()
      },
    }, h(FIcon, { name: 'refresh', size: 15 })),
  },
  h('div', { className: 'odf-hint', style: { marginBottom: 8 } },
    '保存这个会话生成/修改过的文件，到 office-desk-out/sessions/ 下留一份可查找的副本。'),
  h('div', { className: 'odf-tabs', role: 'tablist' },
    h('button', {
      type: 'button', role: 'tab', 'aria-selected': tab === 'pending',
      className: cx('odf-tab', tab === 'pending' && 'on'),
      onClick: () => { setTab('pending'); setConfirmDelete(''); setConfirmCategoryDelete(false); setRenaming(null) },
    }, `待保存 ${pendingVisible.length}`),
    h('button', {
      type: 'button', role: 'tab', 'aria-selected': tab === 'saved',
      className: cx('odf-tab', tab === 'saved' && 'on'),
      onClick: () => { setTab('saved'); setConfirmDelete(''); setConfirmCategoryDelete(false); setRenaming(null) },
    }, `已归档 ${archives.files.length}`)),
  h('div', { className: 'odf-files-sort' },
    h('span', { className: 'odf-small' }, '排序'),
    [['time', '时间'], ['name', '名称'], ['type', '类型']].map(([key, label]) => h('button', {
      key, type: 'button', className: cx('odf-sortbtn', sort === key && 'on'),
      'aria-pressed': sort === key,
      title: key === 'time'
        ? (tab === 'saved' ? '按归档时间，最新在前' : '按文件修改时间，最新在前')
        : `按${label}排序`,
      onClick: () => setSort(key),
    }, label))),
  tab === 'pending'
    ? (state.loading
      ? h('div', { className: 'odf-empty' }, h('span', { className: 'odf-spinner' }), h('span', null, '读取会话文件…'))
      : state.error
        ? h('div', { className: 'odf-err' }, state.error)
        : h('div', null,
          h('div', { className: 'odf-files-summary' },
            h('span', null, `待保存 ${pendingVisible.length} 个文件`),
            state.files.length ? h('span', null, `共 ${state.files.length} 个变更`): null,
            pendingVisible.length ? h('span', null, `+${pendingVisible.reduce((n, f) => n + (f.added || 0), 0)} / -${pendingVisible.reduce((n, f) => n + (f.deleted || 0), 0)}`) : null),
          state.source === 'session' ? h('div', { className: 'odf-hint', style: { marginBottom: 6 } },
            '重启后 DSH 的变更摘要已失效，已从本次会话的文件工具记录恢复列表。') : null,
          pendingVisible.length ? h('div', { className: 'odf-selectbar' },
            h('span', { className: 'odf-grow', title: '按住任意文件行并拖动，可连续勾选或取消' }, '已选 ' + selectedCount + ' / ' + pendingVisible.length + ' · 按住拖动'),
            h('button', { type: 'button', className: 'odf-selectbtn', onClick: selectAll }, '全选'),
            h('button', { type: 'button', className: 'odf-selectbtn', onClick: invertSelected }, '反选'),
            h('button', { type: 'button', className: 'odf-selectbtn', disabled: !selectedCount, onClick: () => setSelected(new Set()) }, '清空')) : null,
          pendingVisible.length
            ? h('div', { className: cx('odf-list', dragSelecting && 'selecting') }, pendingSorted.slice(0, 120).map(file => h('div', {
              key: file.path, className: 'odf-files-row', 'data-odf-pending-path': file.path,
              onPointerDown: event => beginSelectDrag(event, file),
            },
              h('button', {
                type: 'button', role: 'checkbox', 'aria-checked': selected.has(file.path),
                className: cx('odf-dragcheck', selected.has(file.path) && 'on'),
                'aria-label': `选择归档：${file.display || file.path}`,
                onClick: (event) => { if (event.detail === 0) toggleSelected(file.path) },
              }, selected.has(file.path) ? h(FIcon, { name: 'check', size: 11 }) : null),
              h('span', { className: 'odf-badge' }, String(file.path.split('.').pop() || 'FILE').slice(0, 3).toUpperCase()),
              h('span', { className: 'odf-grow', title: file.path }, file.display || file.path),
              h('span', { className: 'odf-small' }, file.origin === 'session'
                ? '会话内写入'
                : (file.missing ? '原文件缺失' : `+${file.added || 0}/-${file.deleted || 0}`)),
              h('button', { type: 'button', className: 'odf-mini', title: '在右侧栏打开', 'aria-label': '在右侧栏打开', onClick: () => openPath(file.path) },
                h(FIcon, { name: 'file', size: 13 })))))
            : h('div', { className: 'odf-empty' }, state.files.length
              ? '所有变更都已在归档中；修改原文件后会重新回到待保存。'
              : '这个会话没有变更记录；可以直接保存当前右侧栏文件。')))
    : (archives.loading
      ? h('div', { className: 'odf-empty' }, h('span', { className: 'odf-spinner' }), h('span', null, '读取归档…'))
      : archives.error
        ? h('div', { className: 'odf-err' }, archives.error)
        : h('div', null,
          h('div', { className: 'odf-files-summary' },
            h('span', null, `已归档 ${archives.files.length} 个文件`),
            h('span', null, `${archives.archives} 个批次`)),
          h('div', { className: 'odf-catbar', role: 'tablist', 'aria-label': '归档分类' },
            h('button', {
              type: 'button', className: cx('odf-catchip', categoryFilter === '__all' && 'on'),
              onClick: () => { setCategoryFilter('__all'); setConfirmCategoryDelete(false) },
            }, `全部 ${archives.files.length}`),
            h('button', {
              type: 'button', className: cx('odf-catchip', categoryFilter === '__uncat' && 'on'),
              onClick: () => { setCategoryFilter('__uncat'); setConfirmCategoryDelete(false) },
            }, `未分类 ${uncategorized}`),
            archives.categories.map(name => h('button', {
              key: name, type: 'button', className: cx('odf-catchip', categoryFilter === name && 'on'),
              title: `分类文件夹：${name}`,
              onClick: () => { setCategoryFilter(name); setConfirmCategoryDelete(false) },
            }, `${name} ${categoryCounts.get(name) || 0}`)),
            h('button', {
              type: 'button', className: 'odf-catadd', title: '创建分类文件夹',
              disabled: rowBusy === '__category',
              onClick: () => { setCreatingCategory(true); setCategoryName(''); setConfirmCategoryDelete(false) },
            }, '＋分类'),
            activeCategory ? h('button', {
              type: 'button', className: cx('odf-catdel', confirmCategoryDelete && 'confirm'),
              title: '删除当前分类；分类里的归档副本会移回未分类，原文件不动',
              'aria-label': `删除分类 ${categoryFilter}`, disabled: rowBusy === '__categorydelete',
              onClick: deleteCategory,
            }, confirmCategoryDelete ? '确认删除' : '删除分类') : null),
          creatingCategory ? h('div', { className: 'odf-catnew' },
            h('input', {
              className: 'odf-input', value: categoryName, autoFocus: true,
              placeholder: '新分类名称', 'aria-label': '新分类名称',
              onChange: event => setCategoryName(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); createCategory() }
                else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setCreatingCategory(false) }
              },
            }),
            h('button', {
              type: 'button', className: 'odf-mini', title: '创建分类（Enter）', 'aria-label': '创建分类',
              disabled: !categoryName.trim() || rowBusy === '__category', onClick: createCategory,
            }, h(FIcon, { name: 'check', size: 13 })),
            h('button', {
              type: 'button', className: 'odf-mini', title: '取消', 'aria-label': '取消创建分类',
              onClick: () => { setCreatingCategory(false); setCategoryName('') },
            }, h(FIcon, { name: 'close', size: 12 }))) : null,
          h('div', { className: 'odf-hint', style: { marginBottom: 6 } },
            '分类文件夹建在归档目录 categories/ 下；移动、命名、删除只作用于归档副本。显示名只写 manifest，不改原文件。'),
          archiveVisible.length
            ? h('div', { className: 'odf-list', style: { maxHeight: 190, overflow: 'auto' } }, archiveVisible.slice(0, 200).map(archiveRow))
            : h('div', { className: 'odf-empty' }, archives.files.length
              ? '这个分类里还没有文件；用行内的文件夹按钮把归档副本移进来。'
              : '还没有归档文件；保存一次后会出现在这里。'))),
  h('div', { className: 'odf-foot' },
    saved ? h('span', { className: 'odf-hint', style: { marginRight: 'auto' } }, `已保存：${saved.relativeDirectory}`) : null,
    h('button', {
      type: 'button', className: 'odf-primary', disabled: saveDisabled,
      onClick: saveAll,
    }, saving ? '保存中…' : saveLabel)))
  return h(React.Fragment, null, panelNode, nameHint ? h('div', {
    className: 'odf-originaltip', role: 'tooltip',
    style: {
      left: `${clamp(nameHint.x, 8, Math.max(8, window.innerWidth - 280))}px`,
      top: `${clamp(nameHint.y + 14, 8, Math.max(8, window.innerHeight - 80))}px`,
    },
  },
  h('div', { className: 'odf-originaltip-title' }, '原文件名'),
  h('div', { className: 'odf-originaltip-name' }, nameHint.name),
  nameHint.source && nameHint.source !== nameHint.name
    ? h('div', { className: 'odf-originaltip-src' }, `原文件：${nameHint.source}`)
    : null) : null)
}


function FloatingRoot({ service }) {
  const active = useActiveFile(service)
  let mountedSession = ''
  try { mountedSession = service?.mounted?.getSnapshot?.() || '' } catch { mountedSession = '' }
  const capabilities = useCapabilities(active?.sessionId || mountedSession)
  const initialRef = useRef(null)
  if (initialRef.current === null) initialRef.current = readSavedPosition()

  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState(null)
  const [textResult, setTextResult] = useState(null)
  const [contextMenu, setContextMenu] = useState(null)
  const [searchSeed, setSearchSeed] = useState('')
  const [dictState, setDictState] = useState(null)
  const dictReqRef = useRef(null)
  const dictCacheRef = useRef(new Map())
  const [capture, setCapture] = useState(null)
  const captureReqRef = useRef(null)
  const [capturing, setCapturing] = useState(false)
  const [askDraft, setAskDraft] = useState(null)
  const [pos, setPos] = useState(initialRef.current.position)
  const [moved, setMoved] = useState(initialRef.current.saved)
  const [dragging, setDragging] = useState(false)
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [toasts, setToasts] = useState([])
  const [busy, setBusy] = useState(null)
  const [zoom, setZoom] = useState({ scale: 1, canZoom: false, mode: '' })
  const posRef = useRef(pos)
  posRef.current = pos
  const dragRef = useRef(null)
  const orbRef = useRef(null)
  const columnRef = useRef(null)
  const suppressClickRef = useRef(false)
  const lastKeyRef = useRef('')

  const toast = useCallback((type, message, ttl) => {
    const id = uid('odf-toast')
    setToasts((current) => [...current.slice(-2), { id, type, message }])
    window.setTimeout(() => setToasts((current) => current.filter(item => item.id !== id)), ttl || (type === 'err' ? 8000 : 4200))
  }, [])

  const refreshZoom = useCallback(() => {
    const next = readZoom(active)
    setZoom((current) => (
      current.scale === next.scale && current.canZoom === next.canZoom && current.mode === next.mode
        ? current
        : next
    ))
  }, [active])

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    if (moved) {
      setPos(current => clampPosition(current))
      return
    }
    setPos(defaultPosition())
  }, [moved, active?.expanded, size.w, size.h])

  const activeKey = active ? `${active.tabId}|${active.contentId}` : ''
  useEffect(() => {
    if (lastKeyRef.current === activeKey) return
    lastKeyRef.current = activeKey
    setPanel(current => (current === 'clipboard' ? current : null))
    setTextResult(null)
    setContextMenu(null)
    closeDictionary()
    clearSelection()
    setZoom(readZoom(active))
    if (!moved) setPos(defaultPosition())
  }, [activeKey, active])

  useEffect(() => {
    if (!active || active.expanded !== false) return
    setPanel(current => (current === 'clipboard' ? current : null))
    setContextMenu(null)
  }, [active?.expanded])

  useEffect(() => {
    if (!active?.tabId || (!open && !panel)) return undefined
    const read = () => {
      if (document.visibilityState === 'hidden') return
      refreshZoom()
    }
    read()
    const timer = window.setInterval(read, 1200)
    return () => window.clearInterval(timer)
  }, [active?.tabId, active?.contentId, open, panel, refreshZoom])

  useEffect(() => {
    const onKey = (event) => {
      if (!event.altKey || !event.shiftKey || String(event.key).toLowerCase() !== 'v') return
      const target = event.target
      if (target && target.closest && target.closest(ODF_EDITABLE)) return
      event.preventDefault()
      openClipboardPanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => () => {
    try { captureReqRef.current?.abort() } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    if (!panel) return undefined
    const onDown = (event) => {
      if (event.button === 2) return
      const target = event.target
      if (target && target.closest && target.closest('.odf-column, .odf-orb, .odf-panel, .odf-ctx, .odf-dict, .odf-busy, .odf-toasts, .odf-pill, .odf-pillgroup')) return
      setPanel(null)
      setTextResult(null)
      clearSelection()
    }
    document.addEventListener('mousedown', onDown, true)
    return () => document.removeEventListener('mousedown', onDown, true)
  }, [panel])

  useEffect(() => {
    const onContext = (event) => {
      setContextMenu(null)
      const target = event.target
      if (!target || !target.closest) return
      if (target.closest(ODF_EDITABLE)) return
      if (!target.closest(ODF_SELECTION_HOST)) return
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed) return
      const text = selection.toString().trim()
      if (!text || text.length > ODF_INPUT_MAX) return
      const node = selection.anchorNode
      const element = node && (node.nodeType === 1 ? node : node.parentElement)
      if (!element || element.closest(ODF_EDITABLE)) return
      if (!element.closest(ODF_SELECTION_HOST)) return
      event.preventDefault()
      setContextMenu({ x: event.clientX, y: event.clientY, text: text.slice(0, ODF_INPUT_MAX) })
    }
    document.addEventListener('contextmenu', onContext, true)
    return () => document.removeEventListener('contextmenu', onContext, true)
  }, [])

  useEffect(() => {
    if (!contextMenu) return undefined
    const onDown = (event) => {
      if (event.button === 2) return
      if (event.target && event.target.closest && event.target.closest('.odf-ctx')) return
      setContextMenu(null)
    }
    const onKey = (event) => { if (event.key === 'Escape') setContextMenu(null) }
    const onScroll = () => setContextMenu(null)
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [contextMenu])

  useEffect(() => {
    if (!dictState) return undefined
    const onDown = (event) => {
      const target = event.target
      if (target && target.closest && target.closest('.odf-dict, .odf-pill, .odf-pillgroup, .odf-ctx')) return
      closeDictionary()
    }
    const onKey = (event) => { if (event.key === 'Escape') closeDictionary() }
    const onScroll = (event) => {
      const target = event.target
      if (target && target.closest && target.closest('.odf-dict')) return
      closeDictionary()
    }
    document.addEventListener('mousedown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [dictState])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      if (askDraft) { setAskDraft(null); return }
      if (capture) { closeCapture(); return }
      if (dictState) { closeDictionary(); return }
      if (contextMenu) { setContextMenu(null); return }
      const inLayer = Boolean(event.target && event.target.closest && event.target.closest('.odf-layer'))
      if (!panel && !inLayer) return
      if (panel) {
        setPanel(null)
        setTextResult(null)
        clearSelection()
      } else if (open) {
        setOpen(false)
        window.setTimeout(() => orbRef.current?.focus?.(), 30)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel, open, contextMenu, dictState, capture, askDraft])

  useEffect(() => {
    if (!dragging) return undefined
    const move = (event) => {
      const drag = dragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 5) return
        drag.moved = true
        setMoved(true)
      }
      const next = clampPosition({ x: drag.originX + dx, y: drag.originY + dy })
      posRef.current = next
      setPos(next)
    }
    const finish = (event) => {
      const drag = dragRef.current
      if (!drag) return
      if (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return
      dragRef.current = null
      setDragging(false)
      if (drag.moved) {
        if (drag.kind === 'orb') {
          suppressClickRef.current = true
          window.setTimeout(() => { suppressClickRef.current = false }, 350)
        }
        savePosition(posRef.current)
        return
      }
      if (drag.kind === 'orb' && (!event || event.type !== 'pointercancel')) {
        suppressClickRef.current = true
        window.setTimeout(() => { suppressClickRef.current = false }, 350)
        toggleExpanded()
      }
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
    }
  }, [dragging])

  function toggleExpanded() {
    const next = !open
    setOpen(next)
    if (!next) {
      if (columnRef.current && columnRef.current.contains(document.activeElement)) orbRef.current?.focus?.()
      window.setTimeout(() => orbRef.current?.focus?.(), 30)
      setPanel(null)
      setTextResult(null)
      setContextMenu(null)
      closeDictionary()
      clearSelection()
      return
    }
    try {
      if (service && !service.isExpanded?.()) service.toggleExpanded?.()
    } catch { /* no on-screen session surface */ }
    window.setTimeout(() => {
      const first = columnRef.current?.querySelector('.odf-tool:not([aria-disabled="true"])')
      first?.focus?.()
    }, 30)
  }

  function openSearch(seed) {
    setSearchSeed(seed || '')
    setContextMenu(null)
    setOpen(true)
    setPanel('search')
  }

  function closeDictionary() {
    try { dictReqRef.current?.abort() } catch { /* ignore */ }
    dictReqRef.current = null
    setDictState(null)
  }

  function showDictionary(word, x, y) {
    const text = String(word || '').trim().slice(0, 80)
    if (!text) return
    try { dictReqRef.current?.abort() } catch { /* ignore */ }
    const cached = dictCacheRef.current.get(text.toLowerCase())
    if (cached) {
      setDictState({ word: text, x: Number(x) || 0, y: Number(y) || 0, loading: false, data: cached, error: null })
      return
    }
    const controller = new AbortController()
    dictReqRef.current = controller
    setDictState({
      word: text, x: Number(x) || 0, y: Number(y) || 0, loading: true, data: null, error: null,
    })
    getJson('/api/dict', { word: text }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        const cache = dictCacheRef.current
        cache.set(text.toLowerCase(), data)
        while (cache.size > 30) cache.delete(cache.keys().next().value)
        setDictState(current => (current && current.word === text
          ? { ...current, loading: false, data, error: null }
          : current))
      })
      .catch((error) => {
        if (controller.signal.aborted || error?.name === 'AbortError') return
        setDictState(current => (current && current.word === text
          ? { ...current, loading: false, error: error?.message || '查词失败。' }
          : current))
      })
      .finally(() => { if (dictReqRef.current === controller) dictReqRef.current = null })
  }

  function openAskDraft({ text = '', image = null, imageUrl = '', fileName = '' } = {}) {
    const nextText = String(text || '').slice(0, ODF_INPUT_MAX)
    const hasImage = Boolean(image)
    if (!nextText && !hasImage) { toast('warn', '请先选中文字或截取一块区域。'); return }
    setContextMenu(null)
    setCapture(null)
    setPanel(null)
    closeDictionary()
    setAskDraft({
      id: uid('odf-ask'),
      text: nextText,
      image: image || null,
      imageUrl: imageUrl || '',
      fileName: fileName || active?.name || '',
      question: hasImage ? ODF_ASK_IMAGE_DEFAULT : ODF_ASK_TEXT_DEFAULT,
    })
  }

  function openClipboardPanel() {
    setContextMenu(null)
    setOpen(true)
    setPanel(current => (current === 'clipboard' ? null : 'clipboard'))
  }

  async function startCapture() {
    if (capturing) return
    setCapturing(true)
    setPanel(null)
    setContextMenu(null)
    closeDictionary()
    const controller = new AbortController()
    captureReqRef.current = controller
    try {
      await odfDelay(140)
      const info = await postJson('/api/capture', {}, controller.signal)
      if (!controller.signal.aborted) setCapture(info)
    } catch (error) {
      if (error?.name !== 'AbortError') toast('err', error?.message || '截屏失败。')
    } finally {
      if (captureReqRef.current === controller) captureReqRef.current = null
      setCapturing(false)
    }
  }

  function closeCapture() {
    try { captureReqRef.current?.abort() } catch { /* ignore */ }
    captureReqRef.current = null
    setCapture(null)
    setCapturing(false)
  }

  function askCapture(dataUrl) {
    if (!dataUrl) return
    const comma = dataUrl.indexOf(',')
    const header = comma >= 0 ? dataUrl.slice(0, comma) : ''
    const data = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
    const mediaType = /image\/png/i.test(header) ? 'image/png' : 'image/jpeg'
    setCapture(null)
    openAskDraft({
      image: { mediaType, data, name: mediaType === 'image/png' ? 'selection.png' : 'selection.jpg' },
      imageUrl: dataUrl,
    })
  }

  function moveBy(dx, dy) {
    const next = clampPosition({ x: pos.x + dx, y: pos.y + dy })
    posRef.current = next
    setMoved(true)
    setPos(next)
    savePosition(next)
  }

  function startDrag(event, kind) {
    if (event.button !== undefined && event.button !== 0) return
    event.preventDefault()
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* ignore */ }
    try { event.currentTarget.focus?.({ preventScroll: true }) } catch { /* ignore */ }
    dragRef.current = {
      pointerId: event.pointerId, kind,
      startX: event.clientX, startY: event.clientY,
      originX: pos.x, originY: pos.y, moved: false,
    }
    setDragging(true)
  }

  function arrowMove(event, step) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); moveBy(-step, 0); return true }
    if (event.key === 'ArrowRight') { event.preventDefault(); moveBy(step, 0); return true }
    if (event.key === 'ArrowUp') { event.preventDefault(); moveBy(0, -step); return true }
    if (event.key === 'ArrowDown') { event.preventDefault(); moveBy(0, step); return true }
    return false
  }

  function orbKey(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      suppressClickRef.current = true
      window.setTimeout(() => { suppressClickRef.current = false }, 350)
      toggleExpanded()
      return
    }
    arrowMove(event, event.shiftKey ? 32 : 12)
  }

  function orbClick() {
    if (suppressClickRef.current) {
      suppressClickRef.current = false
      return
    }
    toggleExpanded()
  }

  function gripKey(event) {
    arrowMove(event, event.shiftKey ? 32 : 12)
  }

  function handleZoom(direction) {
    if (!active?.file) { toast('warn', '先在右侧栏打开一个文件。'); return }
    try { if (service && !service.isExpanded?.()) service.toggleExpanded?.() } catch { /* no surface */ }
    const result = zoomBy(active, direction)
    if (result === 'limit') toast('warn', '已经到缩放上下限。')
    else if (result === 'none') toast('warn', '预览还没准备好，请稍后再试。')
    else window.setTimeout(refreshZoom, 80)
  }

  async function handleFit() {
    if (!active?.file) { toast('warn', '先在右侧栏打开一个文件。'); return }
    try { if (service && !service.isExpanded?.()) service.toggleExpanded?.() } catch { /* no surface */ }
    const result = await fitWidth(active)
    if (result === 'none') toast('warn', '没有找到可用的缩放控件。')
    else window.setTimeout(refreshZoom, 140)
  }

  function requireFile() {
    const current = readActive(service) || active
    if (!current?.file) { toast('warn', '先在右侧栏打开一个文件。'); return null }
    try { if (service && !current.expanded) service.toggleExpanded?.() } catch { /* no surface */ }
    return current
  }

  async function runTask(label, task) {
    if (busy) return undefined
    const controller = new AbortController()
    setBusy({ label, controller })
    try {
      return await task(controller.signal)
    } catch (error) {
      if (error?.name === 'AbortError') toast('warn', '已取消。')
      else toast('err', error?.message || '操作失败')
      return undefined
    } finally {
      setBusy(current => (current && current.controller === controller ? null : current))
    }
  }

  async function convertToPdf() {
    const current = requireFile()
    if (!current) return
    setPanel(null)
    const data = await runTask('正在转换 PDF…', signal => postJson('/api/convert', {
      sessionId: current.file.sessionId, path: current.file.path, format: 'pdf',
    }, signal))
    if (data) toast('ok', `已生成 PDF：${data.relativePath}`)
  }

  async function exportPng() {
    const current = requireFile()
    if (!current) return
    setPanel(null)
    const data = await runTask('正在导出页面…', signal => postJson('/api/export', {
      sessionId: current.file.sessionId, path: current.file.path, selection: 'all', dpi: 150,
    }, signal))
    if (data) toast('ok', `已导出 ${data.files.length} 页到 ${data.relativeDirectory}`)
  }

  async function extractText() {
    const current = requireFile()
    if (!current) return
    setPanel(null)
    const data = await runTask('正在提取文字…', signal => postJson('/api/convert', {
      sessionId: current.file.sessionId, path: current.file.path, format: 'txt',
    }, signal))
    if (data) {
      setTextResult({
        title: `${basename(current.file.path)} · 文字`,
        text: data.textPreview || '',
        path: data.relativePath,
      })
      setPanel('text')
      toast('ok', `已提取文字：${data.relativePath}`)
    }
  }

  async function reveal(mode) {
    const current = requireFile()
    if (!current) return
    setPanel(null)
    const data = await runTask(mode === 'explorer' ? '正在定位…' : '正在打开…', signal => postJson('/api/reveal', {
      sessionId: current.file.sessionId, path: current.file.path, mode,
    }, signal))
    if (data) toast('ok', mode === 'explorer' ? '已在资源管理器中定位。' : '已交给系统应用打开。')
  }

  function toolAction(id) {
    if (id === 'convert') { convertToPdf(); return }
    if (id === 'export') { exportPng(); return }
    if (id === 'text') { extractText(); return }
    if (id === 'reveal') { reveal('explorer'); return }
    if (id === 'open') { reveal('open'); return }
    if (id === 'pages') { if (requireFile()) setPanel('pages'); return }
    if (id === 'merge') { if (requireFile()) setPanel('merge'); return }
  }

  if (!active) return null

  const enabled = Boolean(active.file)
  const disabledReason = '先在右侧栏打开文件'
  const canZoom = enabled && zoom.canZoom
  const percent = zoom.canZoom ? `${Math.round(zoom.scale * 100)}%` : '--'
  const above = pos.y - 16
  const below = size.h - (pos.y + ODF_ORB) - 16
  const direction = above >= 320 || above >= below ? 'up' : 'down'
  const columnSpace = direction === 'up' ? above : below
  const columnStyle = {
    ...(direction === 'up'
      ? { left: pos.x + 1, bottom: size.h - pos.y + ODF_GAP }
      : { left: pos.x + 1, top: pos.y + ODF_ORB + ODF_GAP }),
    ...(columnSpace < 370 ? { maxHeight: Math.max(140, columnSpace), overflowY: 'auto' } : {}),
  }
  const panelLeft = pos.x - ODF_PANEL - 16 >= 8
    ? pos.x - ODF_PANEL - 16
    : Math.min(size.w - ODF_PANEL - 8, pos.x + ODF_COL + 12)
  const panelHeight = Math.max(180, Math.min(460, direction === 'up' ? above : below))
  const panelStyle = {
    left: Math.max(8, panelLeft),
    ...(direction === 'up'
      ? { bottom: size.h - pos.y + ODF_GAP }
      : { top: pos.y + ODF_ORB + ODF_GAP }),
    maxHeight: panelHeight,
  }
  const busyLeft = pos.x - 214 >= 8 ? pos.x - 214 : Math.min(size.w - 222, pos.x + ODF_COL + 10)
  const busyStyle = { left: Math.max(8, busyLeft), top: Math.min(size.h - 46, pos.y + 9) }
  const contextStyle = contextMenu
    ? {
      left: clamp(contextMenu.x, 8, Math.max(8, size.w - 196)),
      top: clamp(contextMenu.y, 8, Math.max(8, size.h - 190)),
    }
    : undefined
  const dictWidth = 330
  const dictHeight = 340
  const dictAbove = Boolean(dictState && dictState.y + dictHeight + 12 > size.h)
  const dictStyle = dictState
    ? {
      left: clamp(dictState.x + 8, 8, Math.max(8, size.w - dictWidth - 8)),
      top: dictAbove
        ? Math.max(8, dictState.y - dictHeight - 8)
        : Math.min(Math.max(8, size.h - dictHeight - 8), dictState.y + 10),
      maxHeight: Math.min(dictHeight, size.h - 16),
    }
    : undefined
  const orbLabel = active.file ? `Office 工具：${active.name}` : 'Office 工具'
  const orbTip = active.file
    ? `${active.name} · ${percent} · ${open ? '收起' : '展开'}`
    : `${open ? '收起' : '展开'} Office 工具`

  let panelNode = null
  if (panel === 'search') {
    panelNode = h(SearchPanel, { active, initialQuery: searchSeed, style: panelStyle, onClose: () => setPanel(null) })
  } else if (panel === 'clipboard') {
    panelNode = h(ClipboardPanel, { style: panelStyle, onClose: () => setPanel(null), onToast: toast })
  } else if (panel === 'tools') {
    panelNode = h(ToolsPanel, {
      active, capabilities, busy: Boolean(busy), style: panelStyle,
      onClose: () => setPanel(null), onAction: toolAction,
    })
  } else if (panel === 'text' && textResult) {
    panelNode = h(TextPanel, { result: textResult, style: panelStyle, onClose: () => setPanel(null), onToast: toast })
  } else if (panel === 'pages') {
    panelNode = h(PagesPanel, { active, style: panelStyle, onClose: () => setPanel(null), onToast: toast })
  } else if (panel === 'merge') {
    panelNode = h(MergePanel, { active, style: panelStyle, onClose: () => setPanel(null), onToast: toast })
  } else if (panel === 'files') {
    panelNode = h(SessionFilesPanel, { active, style: panelStyle, onClose: () => setPanel(null), onToast: toast })
  }

  const layer = h('div', { className: cx('odf-layer', pos.x < 280 && 'tip-right', capturing && 'odf-capturing') },
    h('div', {
      ref: columnRef,
      className: cx('odf-column', open && 'open', direction === 'down' && 'down', columnSpace < 370 && 'compact'),
      style: columnStyle,
      role: 'toolbar',
      'aria-label': 'Office 工具',
      'aria-hidden': open ? undefined : 'true',
      onPointerDown: (event) => {
        if (event.target === event.currentTarget) startDrag(event, 'grip')
      },
    },
    h('div', {
      className: 'odf-grip', role: 'separator', tabIndex: 0,
      title: '拖动工具栏；方向键微调', 'aria-label': '拖动工具栏', 'aria-orientation': 'horizontal',
      onPointerDown: event => startDrag(event, 'grip'),
      onKeyDown: gripKey,
    }, h(FIcon, { name: 'grip', size: 15 }), h('span', { className: 'odf-pct' }, percent)),
    h(ToolButton, {
      icon: 'zoomIn', label: '放大', accent: 'zoom', index: 0,
      disabled: !canZoom, disabledTip: !enabled ? disabledReason : '预览还在加载',
      onClick: () => handleZoom('in'),
    }),
    h(ToolButton, {
      icon: 'zoomOut', label: '缩小', accent: 'zoom', index: 1,
      disabled: !canZoom, disabledTip: !enabled ? disabledReason : '预览还在加载',
      onClick: () => handleZoom('out'),
    }),
    h(ToolButton, {
      icon: 'fit', label: '适应宽度', accent: 'zoom', index: 2,
      disabled: !enabled, disabledTip: disabledReason,
      active: zoom.mode === 'fit-width',
      onClick: handleFit,
    }),
    h('div', { className: 'odf-sep' }),
    h(ToolButton, {
      icon: 'search', label: '查找', accent: 'search', index: 3,
      active: panel === 'search',
      onClick: () => {
        if (panel === 'search') { setPanel(null); return }
        try { if (active?.file && service && !service.isExpanded?.()) service.toggleExpanded?.() } catch { /* no surface */ }
        openSearch('')
      },
    }),
    h(ToolButton, {
      icon: 'clipboard', label: '超级剪贴板', accent: 'clip', index: 4,
      active: panel === 'clipboard',
      onClick: () => setPanel(current => (current === 'clipboard' ? null : 'clipboard')),
    }),
    h('div', { className: 'odf-sep' }),
    h(ToolButton, {
      icon: 'capture', label: '截图提问', accent: 'capture', index: 5,
      onClick: startCapture,
    }),
    h(ToolButton, {
      icon: 'tools', label: 'Office 工具', accent: 'tools', index: 6,
      disabled: !enabled, disabledTip: disabledReason,
      active: panel === 'tools' || panel === 'pages' || panel === 'merge' || panel === 'text',
      onClick: () => setPanel(current => (current === 'tools' ? null : 'tools')),
    }),
    h(ToolButton, {
      icon: 'files', label: '本对话文件', accent: 'files', index: 7,
      active: panel === 'files',
      onClick: () => setPanel(current => (current === 'files' ? null : 'files')),
    })),
    h('button', {
      ref: orbRef,
      type: 'button',
      className: cx('odf-orb', open && 'open', dragging && 'dragging'),
      style: { left: pos.x, top: pos.y },
      'aria-expanded': open,
      'aria-label': orbLabel,
      'data-tip': orbTip,
      onPointerDown: event => startDrag(event, 'orb'),
      onKeyDown: orbKey,
      onClick: orbClick,
    },
    h(OrbGlyph),
    h('span', { className: 'odf-orb-cue' }, h(FIcon, { name: 'chevronDown', size: 11 })),
    active.file ? h('span', { className: 'odf-orb-dot' }) : null),
    panelNode,
    h(TextContextMenu, {
      menu: contextMenu,
      style: contextStyle,
      onDictionary: () => {
        const text = contextMenu?.text
        const x = contextMenu?.x || 0
        const y = contextMenu?.y || 0
        setContextMenu(null)
        if (text) showDictionary(text, x, y)
      },
      onCopy: () => {
        const text = contextMenu?.text
        setContextMenu(null)
        if (text) copyText(text).then(ok => toast(ok ? 'ok' : 'err', ok ? '已复制。' : '复制失败。'))
      },
      onClipboard: () => {
        const text = contextMenu?.text
        setContextMenu(null)
        if (text) { recordClip(text); toast('ok', '已存入超级剪贴板。') }
      },
      onAsk: () => {
        const text = contextMenu?.text
        setContextMenu(null)
        if (text) openAskDraft({ text })
      },
      onFind: active?.file ? () => {
        const text = contextMenu?.text || ''
        setContextMenu(null)
        openSearch(text)
      } : null,
    }),
    h(DictionaryPopover, {
      state: dictState,
      style: dictStyle,
      onClose: closeDictionary,
      onRetry: () => {
        if (dictState) showDictionary(dictState.word, dictState.x, dictState.y)
      },
    }),
    busy ? h('div', { className: 'odf-busy', style: busyStyle, role: 'status', 'aria-live': 'polite' },
      h('span', { className: 'odf-spinner' }),
      h('span', null, busy.label),
      h('button', {
        type: 'button', className: 'odf-mini', title: '取消', 'aria-label': '取消操作',
        onClick: () => busy.controller.abort(),
      }, h(FIcon, { name: 'close', size: 13 }))) : null,
    h(ToastStack, { items: toasts, onDismiss: id => setToasts(current => current.filter(item => item.id !== id)) }),
    h(SelectionPill, { onLookup: showDictionary, onAsk: (text) => openAskDraft({ text }) }),
    capture ? h(CaptureOverlay, { capture, onCancel: closeCapture, onAsk: askCapture, onToast: toast }) : null,
    askDraft ? h(AskDialog, {
      key: askDraft.id, draft: askDraft, sessionId: active?.sessionId || mountedSession,
      onClose: () => setAskDraft(null), onToast: toast,
    }) : null)
  return ReactDOM.createPortal(layer, document.body)
}

// ---------------------------------------------------------------------------
// Global conveniences: clipboard capture and dictionary on selected text.
// ---------------------------------------------------------------------------

function recordClip(text) {
  const value = String(text || '').replace(/\s+$/g, '')
  if (!value.trim()) return
  const now = Date.now()
  if (recordClip.lastText === value && now - recordClip.lastAt < 150) return
  recordClip.lastText = value
  recordClip.lastAt = now
  addClip(value)
}
recordClip.lastText = ''
recordClip.lastAt = 0

function installClipboardCapture() {
  if (typeof document === 'undefined') return () => {}
  const onCopy = (event) => {
    if (prefs.clipboardPaused) return
    const target = event.target
    let text = ''
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      if (target.type === 'password') return
      if (typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number') {
        text = String(target.value || '').slice(target.selectionStart, target.selectionEnd)
      }
    } else {
      const selection = window.getSelection()
      text = selection ? selection.toString() : ''
    }
    if (text && text.trim()) recordClip(text)
  }
  document.addEventListener('copy', onCopy, true)
  document.addEventListener('cut', onCopy, true)
  return () => {
    document.removeEventListener('copy', onCopy, true)
    document.removeEventListener('cut', onCopy, true)
  }
}

function installClipboardWriteCapture() {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
    return () => {}
  }
  const clipboard = navigator.clipboard
  if (clipboard.__odfPatchedWriteText) return () => {}
  const original = clipboard.writeText.bind(clipboard)
  const patched = async function writeText(text) {
    const result = await original(text)
    if (!prefs.clipboardPaused) recordClip(String(text || ''))
    return result
  }
  try {
    Object.defineProperty(clipboard, '__odfPatchedWriteText', { value: patched, configurable: true })
    Object.defineProperty(clipboard, 'writeText', { value: patched, configurable: true, writable: true })
  } catch {
    return () => {}
  }
  return () => {
    try {
      if (clipboard.writeText === patched) clipboard.writeText = original
      delete clipboard.__odfPatchedWriteText
    } catch { /* ignore */ }
  }
}

function installSelectionWatcher() {
  if (typeof document === 'undefined') return () => {}
  let timer = 0
  const update = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) { hideSelection(); return }
    const text = selection.toString().trim()
    if (!text || text.length > ODF_INPUT_MAX) { hideSelection(); return }
    const node = selection.anchorNode
    const element = node && (node.nodeType === 1 ? node : node.parentElement)
    if (!element || element.closest(ODF_EDITABLE)) { hideSelection(); return }
    const host = element.closest(ODF_SELECTION_HOST)
    if (!host) { hideSelection(); return }
    let rect
    try { rect = selection.getRangeAt(0).getBoundingClientRect() } catch { hideSelection(); return }
    if (!rect || (!rect.width && !rect.height)) { hideSelection(); return }
    setSelection({
      visible: true,
      text,
      x: clamp(rect.right, 8, Math.max(8, window.innerWidth - 180)),
      y: clamp(rect.bottom + 6, 8, Math.max(8, window.innerHeight - 42)),
      anchorX: clamp(rect.left, 8, Math.max(8, window.innerWidth - 88)),
      anchorY: clamp(rect.bottom, 8, Math.max(8, window.innerHeight - 20)),
    })
  }
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(update, 10)
  }
  const onMouseUp = () => schedule()
  const onKeyUp = (event) => {
    if (event.key === 'Escape') { hideSelection(); return }
    if (event.key === 'Shift' || event.key.startsWith('Arrow') || event.key === 'Control') schedule()
  }
  const onDown = (event) => {
    if (event.target && event.target.closest && event.target.closest('.odf-pill, .odf-pillgroup')) return
    hideSelection()
  }
  const onScroll = () => hideSelection()
  const onSelectionChange = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) hideSelection()
  }
  document.addEventListener('mouseup', onMouseUp, true)
  document.addEventListener('keyup', onKeyUp, true)
  document.addEventListener('mousedown', onDown, true)
  document.addEventListener('scroll', onScroll, true)
  document.addEventListener('selectionchange', onSelectionChange)
  return () => {
    window.clearTimeout(timer)
    document.removeEventListener('mouseup', onMouseUp, true)
    document.removeEventListener('keyup', onKeyUp, true)
    document.removeEventListener('mousedown', onDown, true)
    document.removeEventListener('scroll', onScroll, true)
    document.removeEventListener('selectionchange', onSelectionChange)
  }
}

let appCtx = null

function serviceNow() {
  try {
    if (sidebarRightService) return sidebarRightService
    const service = appCtx && appCtx.get ? appCtx.get('sidebarRight') : null
    if (service) sidebarRightService = service
    return service
  } catch {
    return null
  }
}

function apply(ctx) {
  appCtx = ctx
  if (typeof document !== 'undefined') {
    installFloatingStyles(document)
    ctx.effect(() => installClipboardCapture(), 'office-desk: clipboard capture')
    ctx.effect(() => installClipboardWriteCapture(), 'office-desk: clipboard writeText capture')
    ctx.effect(() => installSelectionWatcher(), 'office-desk: selection pill')
  }

  ctx.inject(['sidebarRight'], (scope) => {
    const service = (scope.get ? scope.get('sidebarRight') : scope.sidebarRight) || serviceNow()
    if (!service) return
    sidebarRightService = service
    ctx.slots.inject('shell.overlay', () => ctx.slots.register({
      name: 'shell.overlay',
      id: 'office-desk:floating',
    }, () => h(FloatingRoot, { service })))
  })
}

exports.isPlugin = true
exports.inject = ['slots']
exports.apply = apply
exports.__odfInternals = {
  SearchPanel, ClipboardPanel, ToolsPanel, TextPanel, PagesPanel, MergePanel, PanelFrame, TextContextMenu, DictionaryPopover,
  CaptureOverlay, SessionFilesPanel, AskDialog,
}

    return module.exports;
  }
});
