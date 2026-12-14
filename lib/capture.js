// Host-side screenshot capture. DSH Desktop rejects getDisplayMedia in the
// renderer, so the Host process captures the Windows virtual screen and the
// browser only crops the returned still image.

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { httpError } from './errors.js'
import { ensureDir, tempRoot } from './outputs.js'

const CAPTURE_MS = 20_000
const KEEP_MS = 5 * 60 * 1000
const MAX_CAPTURES = 3
const captures = new Map()
let pending

function scriptPath() {
  return fileURLToPath(new URL('./capture-screen.ps1', import.meta.url))
}

export function isLocalRequest(req) {
  const address = String(req?.socket?.remoteAddress || '')
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

async function cleanup(force = false) {
  const now = Date.now()
  for (const [id, capture] of captures) {
    if (force || now - capture.at > KEEP_MS) {
      captures.delete(id)
      try { await rm(capture.path, { force: true }) } catch { /* best effort */ }
    }
  }
  while (captures.size > MAX_CAPTURES) {
    const oldest = captures.keys().next().value
    const capture = captures.get(oldest)
    captures.delete(oldest)
    if (capture) { try { await rm(capture.path, { force: true }) } catch { /* best effort */ } }
  }
}

function runPowerShell(file, signal) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      reject(httpError(501, 'capture-unsupported', '截图功能目前只支持 Windows 桌面。'))
      return
    }
    const powershell = process.env.SystemRoot
      ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      : 'powershell.exe'
    const escaped = scriptPath().replace(/'/g, "''")
    const command = `& ([scriptblock]::Create((Get-Content -Raw -LiteralPath '${escaped}')))`
    const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true,
      env: { ...process.env, ODK_CAPTURE_OUT: file },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    let timer
    const clearTimer = () => { if (timer) clearTimeout(timer) }
    const removeAbort = () => signal?.removeEventListener('abort', onAbort)
    const finish = (error, value) => {
      if (settled) return
      settled = true
      clearTimer()
      removeAbort()
      if (error) reject(error)
      else resolve(value)
    }
    timer = setTimeout(() => {
      try { child.kill() } catch { /* already exited */ }
      finish(httpError(504, 'capture-timeout', '截屏超时，请重试。'))
    }, CAPTURE_MS)
    const onAbort = () => {
      try { child.kill() } catch { /* already exited */ }
      finish(new DOMException('aborted', 'AbortError'))
    }
    if (signal) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    child.stdout?.on('data', chunk => { stdout += chunk.toString('utf8') })
    child.stderr?.on('data', chunk => { stderr += chunk.toString('utf8') })
    child.on('error', error => finish(httpError(502, 'capture-unavailable', `无法启动截屏服务：${error.message}`)))
    child.on('exit', (code) => {
      if (code !== 0) {
        finish(httpError(502, 'capture-failed', stderr.trim().slice(0, 600) || '截屏失败。'))
        return
      }
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean)
      let info
      try { info = JSON.parse(lines[lines.length - 1] || '{}') } catch { info = {} }
      finish(null, info)
    })
  })
}

export async function captureScreen(req, signal) {
  if (!isLocalRequest(req)) throw httpError(403, 'capture-local-only', '只能从本机发起截图。')
  await cleanup()
  if (pending) return pending
  pending = (async () => {
    const dir = path.join(tempRoot(), 'captures')
    await ensureDir(dir)
    const file = path.join(dir, `${randomUUID()}.png`)
    const info = await runPowerShell(file, signal)
    const size = await stat(file)
    if (!size.isFile() || size.size <= 0) throw httpError(502, 'capture-failed', '截屏文件为空。')
    const width = Number(info.width) || 0
    const height = Number(info.height) || 0
    if (!width || !height) throw httpError(502, 'capture-failed', '截屏尺寸无效。')
    const id = randomUUID()
    captures.set(id, { id, path: file, width, height, at: Date.now() })
    await cleanup()
    return { id, width, height }
  })()
  try {
    return await pending
  } finally {
    pending = undefined
  }
}

export async function readCapture(id) {
  await cleanup()
  const capture = captures.get(String(id || ''))
  if (!capture) throw httpError(404, 'capture-not-found', '截图已过期，请重新截取。')
  try {
    return { ...capture, data: await readFile(capture.path) }
  } catch {
    captures.delete(capture.id)
    throw httpError(404, 'capture-not-found', '截图文件已清理，请重新截取。')
  }
}
