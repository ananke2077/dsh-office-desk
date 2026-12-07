window.__ModuleLoader__.load({
  id: "dsh-office-desk",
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
const CLIP_MAX = 50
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

function persistClips() {
  safeStorageSet(CLIP_KEY, clipItems)
}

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
.odf-pill {
  position: fixed; z-index: 7; display: inline-flex; align-items: center; gap: 5px;
  height: 28px; padding: 0 10px; border-radius: 14px; border: 1px solid var(--odf-line2);
  background: var(--odf-panel); color: var(--odf-text); font-size: 11.5px; cursor: pointer;
  box-shadow: 0 8px 22px rgba(15, 23, 42, .22); pointer-events: auto;
}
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
.odf-dict-foot { display: flex; justify-content: space-between; gap: 8px; padding: 6px 10px 7px 12px; border-top: 1px solid var(--odf-line); color: var(--odf-muted); font-size: 10.5px; }
.odf-dict-foot button { border: 0; background: transparent; color: var(--odf-muted); font: inherit; cursor: pointer; padding: 0; }
.odf-dict-foot button:hover { color: var(--odf-brand); }
.odf-dict-error { color: var(--odf-err); padding: 8px 0; font-size: 11.5px; }
.odf-dict-empty { color: var(--odf-muted); padding: 10px 0; font-size: 11.5px; }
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
  warning: [['path', { d: 'M12 3.5 21 20H3z' }], ['path', { d: 'M12 9v5' }], ['circle', { cx: 12, cy: 17, r: 0.8 }]],
  book: [['path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z' }], ['path', { d: 'M4 18.5V5.5' }], ['path', { d: 'M8 7h8M8 10.5h6' }]],
  prev: [['path', { d: 'M14.5 6 8.5 12l6 6' }]],
  next: [['path', { d: 'M9.5 6l6 6-6 6' }]],
  file: [['path', { d: 'M6 3.5h7l5 5V20H6z' }], ['path', { d: 'M13 3.5v5h5' }]],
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
  return body ? body.querySelector('[data-textpreview-content]') : null
}

// The content row also hosts the workspace file navigator. Search and text
// zoom must stay on the document itself, not the navigator or zoom chrome.
function documentContentOf(body) {
  const content = previewContentOf(body)
  if (!content) return null
  const children = [...content.children].filter(element => !element.matches(
    '[data-files-navigator-row], [data-sidebar-files], [data-files-navigator]',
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
  if (!parsed) return { ...base, file: null, sessionId: mounted || '' }
  return {
    ...base,
    file: { sessionId: parsed.sessionId, path: parsed.path },
    sessionId: parsed.sessionId,
    path: parsed.path,
    kind: kindOf(parsed.path),
    name: basename(parsed.path),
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
    if (!service) { setState(null); return undefined }    let alive = true
    const read = () => {
      if (!alive) return
      const next = readActive(service)
      setState(previous => (sameActive(previous, next) ? previous : next))
    }
    read()
    const timer = window.setInterval(read, 800)
    const onChange = () => read()
    window.addEventListener('focus', onChange)
    document.addEventListener('click', onChange, true)
    let unsubscribe = () => {}
    if (service.mounted && typeof service.mounted.subscribe === 'function') {
      try { unsubscribe = service.mounted.subscribe(read) } catch { unsubscribe = () => {} }
    }
    return () => {
      alive = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onChange)
      document.removeEventListener('click', onChange, true)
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

function searchRanges(root, query) {
  const needle = String(query || '').toLowerCase()
  if (!root || !needle) return []
  const ranges = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const value = node.nodeValue
      if (!value || !value.trim()) return NodeFilter.FILTER_REJECT
      const parent = node.parentElement
      if (!parent) return NodeFilter.FILTER_REJECT
      if (parent.closest('script, style, noscript, [aria-hidden="true"], [data-files-navigator-row], [data-sidebar-files], [data-files-navigator], [data-document-zoom-controls]')) return NodeFilter.FILTER_REJECT
      if (parent.getClientRects().length === 0) return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  let node = walker.nextNode()
  while (node) {
    const text = node.nodeValue
    const lower = text.toLowerCase()
    let index = lower.indexOf(needle)
    while (index >= 0) {
      const range = document.createRange()
      range.setStart(node, index)
      range.setEnd(node, index + needle.length)
      ranges.push(range)
      if (ranges.length >= 400) return ranges
      index = lower.indexOf(needle, index + Math.max(1, needle.length))
    }
    node = walker.nextNode()
  }
  return ranges
}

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
    const root = previewContentOf(body)
    const documentRoot = documentContentOf(body)
    const frame = zoomFrameOf(body)
    const textRoots = frame
      ? [...frame.querySelectorAll('[data-pdf-text]')]
      : (documentRoot ? [documentRoot] : [])
    rootRef.current = root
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
    if (!textRoots.some(element => (element.innerText || '').trim())) {
      setNote('这个文件没有可搜索的文字（图片、HTML 或尚未渲染）。')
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

function SelectionPill({ onLookup }) {
  const selection = useSelection()
  if (!selection.visible || !selection.text) return null
  return h('button', {
    type: 'button',
    className: 'odf-pill',
    style: {
      left: `${selection.x}px`, top: `${selection.y}px`, pointerEvents: 'auto',
    },
    title: '查词典',
    onMouseDown: (event) => event.preventDefault(),
    onClick: () => {
      onLookup?.(selection.text, selection.anchorX ?? selection.x, selection.anchorY ?? selection.y)
      hideSelection()
    },
  }, h(FIcon, { name: 'book', size: 14 }), '查词')
}

function TextContextMenu({ menu, style, onDictionary, onCopy, onFind }) {
  if (!menu) return null
  return h('div', { className: 'odf-ctx', role: 'menu', 'aria-label': '选中文字操作', style },
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onDictionary },
      h(FIcon, { name: 'book', size: 15 }), '查词典'),
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onCopy },
      h(FIcon, { name: 'copy', size: 15 }), '复制选中文字'),
    h('button', { type: 'button', className: 'odf-ctx-row', role: 'menuitem', onClick: onFind },
      h(FIcon, { name: 'search', size: 15 }), '在预览中查找'))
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
              ...(data?.examples || []).map((example, index) => h('div', { key: `ex-${index}`, className: 'odf-dict-ex' },
                h('b', null, example.en),
                example.zh ? h('div', null, example.zh) : null)))),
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
    if (!active?.tabId) return undefined
    const read = () => refreshZoom()
    read()
    const timer = window.setInterval(read, 900)
    return () => window.clearInterval(timer)
  }, [active?.tabId, active?.contentId, refreshZoom])

  useEffect(() => {
    if (!panel) return undefined
    const onDown = (event) => {
      if (event.button === 2) return
      const target = event.target
      if (target && target.closest && target.closest('.odf-column, .odf-orb, .odf-panel, .odf-ctx, .odf-dict, .odf-busy, .odf-toasts, .odf-pill')) return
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
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return
      if (!target.closest('[data-rightbar-col], [data-sidebar-right-session], [data-sidebar-right-tab], .odf-panel')) return
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed) return
      const text = selection.toString().trim()
      if (!text || text.length > 4000) return
      const node = selection.anchorNode
      const element = node && (node.nodeType === 1 ? node : node.parentElement)
      if (!element || !element.closest('[data-textpreview-content], [data-document-zoom-frame], .odf-panel')) return
      event.preventDefault()
      setContextMenu({ x: event.clientX, y: event.clientY, text: text.slice(0, 4000) })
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
      if (target && target.closest && target.closest('.odf-dict, .odf-pill, .odf-ctx')) return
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
  }, [panel, open, contextMenu, dictState])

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
    const controller = new AbortController()
    dictReqRef.current = controller
    setDictState({
      word: text, x: Number(x) || 0, y: Number(y) || 0, loading: true, data: null, error: null,
    })
    getJson('/api/dict', { word: text }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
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
      top: clamp(contextMenu.y, 8, Math.max(8, size.h - 116)),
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
  }

  const layer = h('div', { className: cx('odf-layer', pos.x < 280 && 'tip-right') },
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
      icon: 'tools', label: 'Office 工具', accent: 'tools', index: 5,
      disabled: !enabled, disabledTip: disabledReason,
      active: panel === 'tools' || panel === 'pages' || panel === 'merge' || panel === 'text',
      onClick: () => setPanel(current => (current === 'tools' ? null : 'tools')),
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
      onFind: () => {
        const text = contextMenu?.text || ''
        setContextMenu(null)
        openSearch(text)
      },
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
    h(SelectionPill, { onLookup: showDictionary }))
  return ReactDOM.createPortal(layer, document.body)
}

// ---------------------------------------------------------------------------
// Global conveniences: clipboard capture and dictionary on selected text.
// ---------------------------------------------------------------------------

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
    if (text && text.trim()) addClip(text)
  }
  document.addEventListener('copy', onCopy, true)
  document.addEventListener('cut', onCopy, true)
  return () => {
    document.removeEventListener('copy', onCopy, true)
    document.removeEventListener('cut', onCopy, true)
  }
}

function installSelectionWatcher() {
  if (typeof document === 'undefined') return () => {}
  let timer = 0
  const update = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) { hideSelection(); return }
    const text = selection.toString().trim()
    if (!text || text.length > 200) { hideSelection(); return }
    const node = selection.anchorNode
    const element = node && (node.nodeType === 1 ? node : node.parentElement)
    if (!element) { hideSelection(); return }
    const host = element.closest('[data-rightbar-col], [data-sidebar-right-session], [data-sidebar-right-tab], .odf-layer, .odf-panel, .odf-pill')
    if (!host) { hideSelection(); return }
    let rect
    try { rect = selection.getRangeAt(0).getBoundingClientRect() } catch { hideSelection(); return }
    if (!rect || (!rect.width && !rect.height)) { hideSelection(); return }
    setSelection({
      visible: true,
      text,
      x: clamp(rect.right, 8, Math.max(8, window.innerWidth - 88)),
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
    if (event.target && event.target.closest && event.target.closest('.odf-pill')) return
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
}





    return module.exports;
  }
});
