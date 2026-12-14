// Unit tests for src/search.js using a tiny stubbed DOM. The real target is the
// host's PDF text layer: many small spans, transparent, aria-hidden ancestors.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const CODE = readFileSync(new URL('../src/search.js', import.meta.url), 'utf8')

function createDocumentStub() {
  return {
    createRange() {
      return {
        start: null,
        end: null,
        setStart(node, offset) { this.start = { node, offset } },
        setEnd(node, offset) { this.end = { node, offset } },
      }
    },
  }
}

function load(documentStub) {
  const factory = new Function(
    'document',
    `${CODE}\nreturn { flattenTextNodes, searchRanges, state: () => ({ lastFlatText, lastSeenText }) }`,
  )
  return factory(documentStub)
}

class TextNode {
  constructor(value, parent = null) {
    this.nodeType = 3
    this.nodeValue = value
    this.parentElement = parent
  }
}

class El {
  constructor(options = {}) {
    this.nodeType = 1
    this.childNodes = []
    this.parentElement = null
    this.layer = Boolean(options.layer)
    this.ariaHidden = Boolean(options.ariaHidden)
    this.rects = options.rects ?? 1
  }

  append(...nodes) {
    for (const node of nodes) {
      node.parentElement = this
      this.childNodes.push(node)
    }
    return this
  }

  closest(selector) {
    const wantsLayer = selector.includes('data-pdf-text')
    const wantsAria = selector.includes('aria-hidden')
    let node = this
    while (node) {
      if (wantsLayer && node.layer) return node
      if (wantsAria && node.ariaHidden) return node
      if (!wantsLayer && !wantsAria) return null
      node = node.parentElement
    }
    return null
  }

  getClientRects() {
    return { length: this.rects }
  }
}

test('flattens PDF text-layer spans that live under an aria-hidden shell', () => {
  const search = load(createDocumentStub())
  const layer = new El({ layer: true })
  const spanA = new El({ rects: 0 })
  const spanB = new El({ rects: 0 })
  spanA.append(new TextNode('office', spanA))
  spanB.append(new TextNode('-desk', spanB))
  layer.append(spanA, spanB)
  const shell = new El({ ariaHidden: true })
  shell.append(layer)
  const { flat } = search.flattenTextNodes([layer])
  assert.equal(flat, 'office-desk')
})

test('finds a match that spans two text nodes', () => {
  const search = load(createDocumentStub())
  const layer = new El({ layer: true })
  const spanA = new El({ rects: 0 })
  const spanB = new El({ rects: 0 })
  spanA.append(new TextNode('office', spanA))
  spanB.append(new TextNode('-desk', spanB))
  layer.append(spanA, spanB)
  const ranges = search.searchRanges(layer, 'office-desk')
  assert.equal(ranges.length, 1)
  assert.equal(ranges[0].start.offset, 0)
  assert.equal(ranges[0].end.offset, 5)
})

test('finds Chinese text split across spans', () => {
  const search = load(createDocumentStub())
  const layer = new El({ layer: true })
  const spanA = new El({ rects: 0 })
  const spanB = new El({ rects: 0 })
  spanA.append(new TextNode('悬浮', spanA))
  spanB.append(new TextNode('工具栏', spanB))
  layer.append(spanA, spanB)
  assert.equal(search.searchRanges(layer, '悬浮工具栏').length, 1)
})

test('still ignores aria-hidden chrome outside the PDF text layer', () => {
  const search = load(createDocumentStub())
  const layer = new El({ layer: true })
  const span = new El({ rects: 0 })
  span.append(new TextNode('visible text', span))
  layer.append(span)
  const chrome = new El({ ariaHidden: true })
  chrome.append(new TextNode('hidden hint', chrome))
  const { flat } = search.flattenTextNodes([layer, chrome])
  assert.equal(flat.includes('hidden hint'), false)
  assert.equal(flat.includes('visible text'), true)
})
