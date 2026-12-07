import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import path from 'node:path'
import { LruCache } from '../lib/cache.js'
import { createHandler } from '../lib/routes.js'

const ROOT = path.resolve('C:/work')

function makeCtx(kit) {
  const session = { id: 's1', header: { cwd: ROOT } }
  return {
    get(name) {
      if (name === 'connection') return { requestRejection: () => false }
      if (name === 'sessions') return { get: id => (id === 's1' ? session : undefined) }
      if (name === 'workingDirectory') return { get: () => ROOT }
      if (name === 'officeKit') return kit
      return undefined
    },
    workspaceFiles: {
      async stat(scope, absolutePath) {
        return { absolutePath, version: 'v1', bytes: 10 }
      },
      async list() {
        return { path: '', entries: [{ name: 'a.docx', type: 'file', size: 10 }], truncated: false }
      },
    },
  }
}

function fakeRes() {
  const res = new EventEmitter()
  res.status = 0
  res.headers = {}
  res.body = Buffer.alloc(0)
  res.headersSent = false
  res.writableEnded = false
  res.writeHead = (status, headers) => {
    res.status = status
    res.headers = headers || {}
    res.headersSent = true
    return res
  }
  res.end = (value) => {
    if (value !== undefined) res.body = Buffer.isBuffer(value) ? value : Buffer.from(String(value))
    res.writableEnded = true
    res.emit('finish')
    return res
  }
  res.destroy = () => {}
  return res
}

async function call(handler, url, method = 'GET') {
  const req = { method, url, headers: {} }
  const res = fakeRes()
  await handler(req, res)
  return res
}

test('route dispatches tree, page and unknown routes', async () => {
  const kit = {
    async renderImages(request) {
      return {
        images: [{ png: Buffer.from([1, 2, 3]), width: 800, height: 1000, page: request.pages[0] }],
        pageCount: 4,
        dpi: request.dpi,
        missingFonts: [],
      }
    },
  }
  const handler = createHandler(makeCtx(kit), new LruCache())

  const tree = await call(handler, '/office-desk/api/tree?sessionId=s1&path=.')
  assert.equal(tree.status, 200)
  const listing = JSON.parse(tree.body.toString('utf8'))
  assert.equal(listing.entries[0].name, 'a.docx')

  const page = await call(handler, '/office-desk/api/page?sessionId=s1&path=a.docx&page=2&dpi=144')
  assert.equal(page.status, 200)
  assert.equal(page.headers['content-type'], 'image/png')
  assert.equal(page.headers['x-odk-pages'], '4')
  assert.equal(page.headers['x-odk-width'], '800')
  assert.deepEqual([...page.body], [1, 2, 3])

  const missing = await call(handler, '/office-desk/api/page?sessionId=missing&path=a.docx')
  assert.equal(missing.status, 404)
  assert.equal(JSON.parse(missing.body.toString('utf8')).error.code, 'session-not-found')

  const unknown = await call(handler, '/office-desk/api/nope?sessionId=s1')
  assert.equal(unknown.status, 404)
})
