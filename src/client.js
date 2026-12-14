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
