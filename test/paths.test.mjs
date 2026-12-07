import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  isInside, resolveInside, sanitizeName, baseStem, uniquePath, relativeDisplay, pagesToken,
} from '../lib/paths.js'

test('resolveInside accepts the root and children', () => {
  const root = path.resolve('C:/work')
  assert.equal(resolveInside(root, 'a/b.txt'), path.join(root, 'a', 'b.txt'))
  assert.equal(resolveInside(root, path.join(root, 'x.txt')), path.join(root, 'x.txt'))
})

test('resolveInside rejects parents and empty paths', () => {
  const root = path.resolve('C:/work')
  assert.throws(() => resolveInside(root, '../secret.txt'), /超出当前工作区/)
  assert.throws(() => resolveInside(root, 'a/../../secret.txt'), /超出当前工作区/)
  assert.throws(() => resolveInside(root, ''), /缺少文件路径/)
  assert.equal(isInside(root, path.join(root, 'ok.txt')), true)
  assert.equal(isInside(root, path.resolve('C:/other/file.txt')), false)
})

test('sanitizeName and baseStem keep readable names', () => {
  assert.equal(sanitizeName('a<b>c:d?.docx'), 'a_b_c_d_.docx')
  assert.equal(sanitizeName('   '), 'file')
  assert.equal(baseStem('C:\\docs\\My Report.docx'), 'My Report')
  assert.equal(baseStem('noext'), 'noext')
})

test('uniquePath never overwrites', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'odk-paths-'))
  try {
    const first = uniquePath(dir, 'report', 'pdf')
    await writeFile(first, 'x')
    const second = uniquePath(dir, 'report', 'pdf')
    assert.notEqual(first, second)
    assert.match(path.basename(second), /report \(1\)\.pdf$/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('relativeDisplay and page token', () => {
  const root = path.resolve('C:/work')
  assert.equal(relativeDisplay(root, path.resolve('C:/work/a/b.txt')), 'a/b.txt')
  assert.equal(pagesToken([1]), 'p1')
  assert.equal(pagesToken([1, 2, 3]), 'p1-3-3')
})
