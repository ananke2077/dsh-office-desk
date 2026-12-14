// HTTP plumbing for the plugin's own prefix route. The web server does not
// authorize plugin routes for us, so every request passes the same checks.

import { asHttpError, httpError } from './errors.js'

const JSON_LIMIT = 64 * 1024

export function sendJson(res, status, value, extraHeaders = {}) {
  const body = JSON.stringify(value)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    ...extraHeaders,
  })
  res.end(body)
}

export function sendBuffer(res, buffer, contentType, extraHeaders = {}) {
  res.writeHead(200, {
    'content-type': contentType,
    'content-length': buffer.length,
    'cache-control': 'private, max-age=30',
    ...extraHeaders,
  })
  res.end(buffer)
}

export function sendError(res, error) {
  if (res.headersSent) {
    try { res.destroy() } catch { /* already gone */ }
    return
  }
  const mapped = asHttpError(error)
  sendJson(res, mapped.status || 500, {
    error: {
      code: mapped.code || 'internal',
      message: mapped.expose ? mapped.message : '插件内部错误，请查看 DSH 日志。',
    },
  })
}

/** The host's own per-request login check, when the connection service exposes it. */
export function requestRejection(ctx, req) {
  let connection
  try { connection = ctx.get ? ctx.get('connection') : ctx.connection } catch { connection = undefined }
  if (typeof connection?.requestRejection !== 'function') return false
  try {
    const result = connection.requestRejection({ headers: req.headers })
    return typeof result === 'number' ? result : false
  } catch {
    return 401
  }
}

/** Same-origin guard for state-changing calls. */
export function checkSameOrigin(req) {
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin' && site !== 'none') {
    throw httpError(403, 'unauthorized', '拒绝跨站请求。')
  }
  const origin = req.headers.origin
  const host = req.headers.host
  if (origin && host) {
    let parsed
    try { parsed = new URL(origin) } catch { throw httpError(403, 'unauthorized', 'Origin 无效。') }
    if (parsed.host !== host) throw httpError(403, 'unauthorized', 'Origin 与 Host 不同源。')
  }
}

/** Read a bounded JSON body from a POST request. */
export function readJson(req, limit = JSON_LIMIT) {
  return new Promise((resolve, reject) => {
    if (req.method !== 'POST') {
      reject(httpError(405, 'bad-request', '只接受 POST。'))
      return
    }
    const type = String(req.headers['content-type'] || '')
    if (!type.toLowerCase().includes('application/json')) {
      reject(httpError(415, 'bad-request', '请求体需要 application/json。'))
      return
    }
    try { checkSameOrigin(req) } catch (error) { reject(error); return }
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        req.destroy()
        reject(httpError(413, 'output-too-large', '请求体过大。'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (!text.trim()) { resolve({}); return }
      try {
        const value = JSON.parse(text)
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          reject(httpError(400, 'bad-request', '请求体需要是对象。'))
          return
        }
        resolve(value)
      } catch {
        reject(httpError(400, 'bad-request', 'JSON 解析失败。'))
      }
    })
    req.on('error', reject)
  })
}

/** Parse an integer query parameter with bounds and a default. */
export function intParam(value, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    throw httpError(400, 'bad-request', `参数超出范围（${min}–${max}）。`)
  }
  return parsed
}

/** Parse a required string query/body field. */
export function stringParam(value, field, max = 4096) {
  if (typeof value !== 'string' || value.length === 0) {
    throw httpError(400, 'bad-request', `缺少 ${field}。`)
  }
  if (value.length > max) throw httpError(400, 'bad-request', `${field} 过长。`)
  return value
}
