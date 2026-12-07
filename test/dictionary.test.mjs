import test from 'node:test'
import assert from 'node:assert/strict'
import { lookupWord } from '../lib/dictionary.js'

test('dictionary parses a Youdao payload without leaking markup', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      ec: {
        word: [{
          ukphone: 'həˈləʊ',
          trs: [
            { tr: [{ l: { i: ['int. 你好 <b>世界</b>'] } }] },
            { tr: [{ l: { i: ['n. 问候'] } }] },
          ],
        }],
      },
      blng_sents_part: {
        'sentence-pair': [{
          sentence: 'Hello <b>there</b>',
          sentenceTranslation: '你好',
        }],
      },
    }),
  })
  try {
    const result = await lookupWord('unit-test-word', new AbortController().signal)
    assert.equal(result.word, 'unit-test-word')
    assert.equal(result.phonetic, 'həˈləʊ')
    assert.deepEqual(result.translations, ['int. 你好 世界', 'n. 问候'])
    assert.equal(result.examples[0].en, 'Hello there')
    assert.equal(result.examples[0].zh, '你好')
    assert.equal(result.notFound, false)
  } finally {
    globalThis.fetch = originalFetch
  }
})
