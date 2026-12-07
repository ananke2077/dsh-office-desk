import test from 'node:test'
import assert from 'node:assert/strict'
import { parsePageRange } from '../lib/range.js'

test('parses ranges, singles and separators', () => {
  assert.deepEqual(parsePageRange('1-3,5', 10), [1, 2, 3, 5])
  assert.deepEqual(parsePageRange(' 1 – 2，4 ', 10), [1, 2, 4])
  assert.deepEqual(parsePageRange('7', 10), [7])
})

test('preserves order and removes duplicates', () => {
  assert.deepEqual(parsePageRange('3,1-2,2', 10), [3, 1, 2])
})

test('rejects malformed or out-of-range selections', () => {
  assert.throws(() => parsePageRange('', 10), /请输入页码/)
  assert.throws(() => parsePageRange('a-b', 10), /格式不对/)
  assert.throws(() => parsePageRange('3-1', 10), /起点大于终点/)
  assert.throws(() => parsePageRange('0-2', 10), /超出范围/)
  assert.throws(() => parsePageRange('9-12', 10), /超出范围/)
})

test('caps one extraction at 100 pages', () => {
  assert.throws(() => parsePageRange('1-101', 200), /最多提取 100 页/)
})
