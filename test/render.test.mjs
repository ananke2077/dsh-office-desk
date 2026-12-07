import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { LruCache } from '../lib/cache.js'
import { renderPage } from '../lib/render.js'
import { convertDocument, exportImages } from '../lib/convert.js'

function makeResolved(root, kit) {
  const ctx = {
    workspaceFiles: {
      async stat(scope, absolutePath) {
        return { absolutePath, version: 'v1', bytes: 42 }
      },
      async readBytes() {
        return { data: new Uint8Array([1, 2, 3]), version: 'v1', absolutePath: path.join(root, 'a.docx') }
      },
    },
    get(name) {
      if (name === 'officeKit') return kit
      if (name === 'sessions') return { get: () => undefined }
      return undefined
    },
  }
  return { ctx, id: 'session-test', root, session: { header: { cwd: root } } }
}

test('renderPage builds an authorized officeKit request and caches it', async () => {
  const root = path.resolve('C:/work')
  const calls = []
  const kit = {
    async renderImages(request) {
      calls.push(request)
      return {
        images: [{ png: new Uint8Array([9, 8, 7]), width: 800, height: 1000, page: request.pages[0] }],
        pageCount: 3,
        dpi: request.dpi,
        missingFonts: ['Noto Sans CJK'],
      }
    },
  }
  const resolved = makeResolved(root, kit)
  const cache = new LruCache(4, 1024 * 1024)

  const first = await renderPage(resolved, 'a.docx', 2, 144, cache, new AbortController().signal)
  assert.equal(first.pageCount, 3)
  assert.equal(first.width, 800)
  assert.deepEqual(first.missingFonts, ['Noto Sans CJK'])
  assert.equal(first.kind, 'word')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].extension, 'docx')
  assert.deepEqual(calls[0].pages, [2])
  assert.equal(calls[0].dpi, 144)
  assert.equal(calls[0].maxImages, 1)
  assert.equal(calls[0].source.version, 'v1')
  assert.match(calls[0].source.key, /session-test/)

  const second = await renderPage(resolved, 'a.docx', 2, 144, cache, new AbortController().signal)
  assert.equal(second, first)
  assert.equal(calls.length, 1, 'second call must hit the page cache')
})

test('renderPage rejects a page outside the document', async () => {
  const root = path.resolve('C:/work')
  const kit = {
    async renderImages() {
      return { images: [{ png: new Uint8Array([1]), width: 10, height: 10 }], pageCount: 2, dpi: 96, missingFonts: [] }
    },
  }
  const resolved = makeResolved(root, kit)
  await assert.rejects(
    renderPage(resolved, 'a.docx', 5, 96, new LruCache(), new AbortController().signal),
    /页码超出范围/,
  )
})

test('convertDocument copies the officeKit output into office-desk-out', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'odk-convert-'))
  try {
    const kitOutput = path.join(root, 'kit-output.pdf')
    await writeFile(kitOutput, 'pdf-bytes')
    const kit = {
      async convertTo(request) {
        assert.equal(request.format, 'pdf')
        assert.equal(request.output.owner, 'session-test')
        return { path: kitOutput, bytes: 9, pageCount: 2, missingFonts: [] }
      },
    }
    const resolved = makeResolved(root, kit)
    const result = await convertDocument(resolved, 'a.docx', 'pdf', new AbortController().signal)
    assert.equal(result.pages, 2)
    assert.match(result.relativePath, /^office-desk-out\/a\.pdf$/)
    assert.equal(await readFile(result.absolutePath, 'utf8'), 'pdf-bytes')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('exportImages resolves all pages into an explicit page array', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'odk-export-'))
  try {
    const requests = []
    const kit = {
      async renderImages(request) {
        requests.push(request)
        const pages = Array.isArray(request.pages) ? request.pages : [1]
        return {
          images: pages.map(page => ({ png: Buffer.from(`png-${page}`), width: 100, height: 100, page })),
          pageCount: 3,
          dpi: request.dpi,
          missingFonts: [],
        }
      },
    }
    const resolved = makeResolved(root, kit)
    const result = await exportImages(
      resolved, 'a.pdf', 'all', 1, 150, new AbortController().signal, new LruCache(),
    )
    assert.equal(result.files.length, 3)
    assert.deepEqual(requests[0].pages, [1])
    assert.deepEqual(requests[1].pages, [1, 2, 3])
    assert.equal(requests[1].maxImages, 3)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
