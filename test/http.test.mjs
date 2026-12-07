import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  readJson, sendJson, sendError, requestRejection, intParam, stringParam,
} from '../lib/http.js'
import { httpError } from '../lib/errors.js'

function fakeRequest({ method = 'POST', headers = {}, body = '' } = {}) {
  const req = new EventEmitter()
  req.method = method
  req.headers = headers
  req.destroy = () => { req.destroyed = true }
  process.nextTick(() => {
    if (body) req.emit('data', Buffer.from(body, 'utf8'))
    req.emit('end')
  })
  return req
}

function fakeResponse() {
  return {
    status: 0,
    headers: null,
    body: '',
    headersSent: false,
    writeHead(status, headers) { this.status = status; this.headers = headers; this.headersSent = true },
    end(value) { this.body = value === undefined ? '' : String(value) },
  }
}

test('readJson parses a same-origin JSON body', async () => {
  const req = fakeRequest({
    headers: {
      'content-type': 'application/json',
      'sec-fetch-site': 'same-origin',
      origin: 'http://127.0.0.1:55138',
      host: '127.0.0.1:55138',
    },
    body: '{"sessionId":"s1","path":"a.docx"}',
  })
  const value = await readJson(req)
  assert.equal(value.path, 'a.docx')
})

test('readJson rejects wrong methods, types, origins and oversized bodies', async () => {
  await assert.rejects(readJson(fakeRequest({ method: 'GET' })), /只接受 POST/)
  await assert.rejects(readJson(fakeRequest({ headers: { 'content-type': 'text/plain' }, body: '{}' })), /application\/json/)
  await assert.rejects(readJson(fakeRequest({
    headers: {
      'content-type': 'application/json',
      origin: 'https://evil.example',
      host: '127.0.0.1:55138',
    },
    body: '{}',
  })), /不同源|跨站/)
  const big = `{"x":"${'a'.repeat(70 * 1024)}"}`
  await assert.rejects(readJson(fakeRequest({
    headers: { 'content-type': 'application/json' },
    body: big,
  })), /请求体过大/)
})

test('intParam and stringParam validate bounds', () => {
  assert.equal(intParam(undefined, 144, 72, 300), 144)
  assert.equal(intParam('150', 144, 72, 300), 150)
  assert.throws(() => intParam('1000', 144, 72, 300), /超出范围/)
  assert.throws(() => stringParam('', 'path'), /缺少 path/)
  assert.doesNotThrow(() => stringParam('a.docx', 'path'))
})

test('sendJson and sendError produce one JSON envelope', () => {
  const ok = fakeResponse()
  sendJson(ok, 200, { ok: true })
  assert.equal(ok.status, 200)
  assert.deepEqual(JSON.parse(ok.body), { ok: true })

  const failed = fakeResponse()
  sendError(failed, httpError(415, 'unsupported', '不支持'))
  assert.equal(failed.status, 415)
  assert.deepEqual(JSON.parse(failed.body), { error: { code: 'unsupported', message: '不支持' } })

  const internal = fakeResponse()
  sendError(internal, new Error('secret detail'))
  assert.equal(internal.status, 500)
  assert.equal(JSON.parse(internal.body).error.code, 'internal')
  assert.doesNotMatch(internal.body, /secret detail/)
})

test('requestRejection defers to the connection service', () => {
  const rejecting = { get: () => ({ requestRejection: () => 401 }) }
  assert.equal(requestRejection(rejecting, { headers: {} }), 401)
  const accepting = { get: () => ({ requestRejection: () => false }) }
  assert.equal(requestRejection(accepting, { headers: {} }), false)
  assert.equal(requestRejection({ get: () => undefined }, { headers: {} }), false)
})
