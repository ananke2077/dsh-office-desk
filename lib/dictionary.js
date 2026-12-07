// Dictionary lookup through Youdao's public JSON endpoint. The Host owns the
// network call so the browser never depends on a third party's CORS policy.

import { httpError } from './errors.js'

const UPSTREAM = 'https://dict.youdao.com/jsonapi'
const CACHE_MS = 10 * 60 * 1000
const CACHE_MAX = 80
const cache = new Map()

function cleanText(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

function unique(values) {
  const seen = new Set()
  const output = []
  for (const value of values) {
    const text = cleanText(value)
    if (!text || seen.has(text)) continue
    seen.add(text)
    output.push(text)
    if (output.length >= 8) break
  }
  return output
}

function normalizeWord(value) {
  const word = String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!word) throw httpError(400, 'bad-request', '请输入要查询的单词。')
  if (word.length > 80) throw httpError(400, 'bad-request', '查询词过长。')
  return word
}

function parse(data, word) {
  const ec = data?.ec?.word?.[0]
  const simple = data?.simple?.word?.[0]
  const translations = unique((ec?.trs || []).flatMap((entry) =>
    (entry?.tr || []).flatMap((item) => item?.l?.i || [])))
  const web = unique((data?.web_trans?.['web-translation'] || [])
    .flatMap((entry) => (entry?.trans || []).map((item) => item?.value)))
  const finalTranslations = translations.length ? translations : web
  const examples = (data?.blng_sents_part?.['sentence-pair'] || [])
    .slice(0, 3)
    .map((entry) => ({
      en: cleanText(entry?.sentence ?? entry?.sentenceEng ?? ''),
      zh: cleanText(entry?.sentenceTranslation ?? entry?.sentence_translation ?? ''),
    }))
    .filter((entry) => entry.en)
  return {
    word,
    phonetic: cleanText(ec?.ukphone || ec?.usphone || simple?.ukphone || simple?.usphone || ''),
    translations: finalTranslations,
    examples,
    source: '有道词典',
    url: `https://www.youdao.com/result?word=${encodeURIComponent(word)}&lang=en`,
    notFound: finalTranslations.length === 0 && examples.length === 0,
  }
}

export async function lookupWord(value, signal) {
  const word = normalizeWord(value)
  const cached = cache.get(word.toLowerCase())
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value
  if (cached) cache.delete(word.toLowerCase())

  let response
  try {
    response = await fetch(`${UPSTREAM}?q=${encodeURIComponent(word)}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
      headers: {
        accept: 'application/json',
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) DeepSeekHarness/office-desk',
      },
    })
  } catch (error) {
    if (signal.aborted) throw error
    throw httpError(502, 'dict-unavailable', '词典服务连接失败，请稍后再试。')
  }
  if (!response.ok) throw httpError(502, 'dict-unavailable', `词典服务返回 ${response.status}。`)
  let data
  try { data = await response.json() } catch { throw httpError(502, 'dict-unavailable', '词典返回格式异常。') }
  const result = parse(data, word)
  cache.set(word.toLowerCase(), { at: Date.now(), value: result })
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  return result
}
