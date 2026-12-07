import test from 'node:test'
import assert from 'node:assert/strict'
import { extOf, kindOf, isOfficeKitExt, isPreviewable, mimeOf } from '../lib/kinds.js'

test('extension detection ignores trailing separators and casing', () => {
  assert.equal(extOf('C:\\docs\\Report.DOCX'), 'docx')
  assert.equal(extOf('/tmp/a.pdf'), 'pdf')
  assert.equal(extOf('noext'), '')
  assert.equal(extOf('.gitignore'), '')
  assert.equal(extOf('folder/'), '')
})

test('preview kinds', () => {
  assert.equal(kindOf('a.doc'), 'word')
  assert.equal(kindOf('a.docx'), 'word')
  assert.equal(kindOf('a.ppt'), 'slides')
  assert.equal(kindOf('a.xlsx'), 'sheet')
  assert.equal(kindOf('a.pdf'), 'pdf')
  assert.equal(kindOf('a.png'), 'image')
  assert.equal(kindOf('a.md'), 'text')
  assert.equal(kindOf('a.bin'), 'other')
  assert.equal(isPreviewable('sheet'), false)
  assert.equal(isPreviewable('pdf'), true)
})

test('officeKit accepts office and pdf but not images', () => {
  assert.equal(isOfficeKitExt('docx'), true)
  assert.equal(isOfficeKitExt('pdf'), true)
  assert.equal(isOfficeKitExt('png'), false)
})

test('raw MIME types', () => {
  assert.equal(mimeOf('a.PNG'), 'image/png')
  assert.equal(mimeOf('a.pdf'), 'application/pdf')
  assert.equal(mimeOf('a.bin'), 'application/octet-stream')
})
