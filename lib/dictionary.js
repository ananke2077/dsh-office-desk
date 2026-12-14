// Dictionary lookup through Youdao's public JSON endpoint. The Host owns the
// network call so the browser never depends on a third party's CORS policy.
//
// The result is normalized for three kinds of queries:
//   * English words  -> translations + example sentence pairs (with Chinese)
//   * Chinese words  -> definitions + examples
//   * Idioms (成语)   -> 【解释】/【出处】/【示例】 split into labelled sections

import { httpError } from './errors.js'

const UPSTREAM = 'https://dict.youdao.com/jsonapi'
const CACHE_MS = 10 * 60 * 1000
const CACHE_MAX = 80
const cache = new Map()
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/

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

function unique(values, limit = 8) {
  const seen = new Set()
  const output = []
  for (const value of values) {
    const text = cleanText(value)
    if (!text || seen.has(text)) continue
    seen.add(text)
    output.push(text)
    if (output.length >= limit) break
  }
  return output
}

function normalizeWord(value) {
  const word = String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!word) throw httpError(400, 'bad-request', '请输入要查询的单词。')
  if (word.length > 80) throw httpError(400, 'bad-request', '查询词过长。')
  return word
}

// 【解释】【出处】【示例】【用法】… become labelled sections; bare lines are definitions.
function splitLabelled(lines) {
  const definitions = []
  const sources = []
  const examples = []
  const others = []
  for (const line of lines) {
    const match = /^【([^】]{1,12})】\s*(.*)$/.exec(line)
    if (!match) {
      definitions.push(line)
      continue
    }
    const label = match[1]
    const body = match[2].trim()
    if (!body) continue
    if (/出处|来源|典出/.test(label)) sources.push(body)
    else if (/示例|例句|例子/.test(label)) examples.push(body)
    else if (/解释|释义|含义|意思/.test(label)) definitions.push(body)
    else others.push(`${label}：${body}`)
  }
  return { definitions, sources, examples, others }
}

function buildLinks(word) {
  const encoded = encodeURIComponent(word)
  const links = [{ label: '有道词典', url: `https://www.youdao.com/result?word=${encoded}&lang=auto` }]
  if (CJK.test(word)) {
    links.push({ label: '汉典', url: `https://www.zdic.net/hans/${encoded}` })
    links.push({ label: '百度百科', url: `https://baike.baidu.com/item/${encoded}` })
  } else {
    links.push({ label: '剑桥词典', url: `https://dictionary.cambridge.org/dictionary/english/${encoded}` })
  }
  return links
}

function parse(data, word) {
  const ec = data?.ec?.word?.[0]
  const simple = data?.simple?.word?.[0]

  const raw = (ec?.trs || []).flatMap((entry) =>
    (entry?.tr || []).flatMap((item) => item?.l?.i || []))
    .map(cleanText)
    .filter(Boolean)

  const web = unique((data?.web_trans?.['web-translation'] || [])
    .flatMap((entry) => (entry?.trans || []).map((item) => item?.value)), 6)

  const { definitions, sources, examples, others } = splitLabelled(raw)

  // Prefer the labelled definitions; fall back to everything the entry returned.
  const finalTranslations = unique(
    definitions.length ? definitions : (raw.length ? raw : web), 8)

  const examplePairs = (data?.blng_sents_part?.['sentence-pair'] || [])
    .slice(0, 3)
    .map((entry) => ({
      en: cleanText(entry?.sentence ?? entry?.sentenceEng ?? ''),
      zh: cleanText(entry?.sentenceTranslation ?? entry?.sentence_translation ?? ''),
    }))
    .filter((entry) => entry.en)

  const idiom = CJK.test(word)
    ? {
      definitions: unique(definitions, 6),
      sources: unique(sources, 4),
      examples: unique([...examples, ...others], 4),
    }
    : { definitions: [], sources: [], examples: [] }

  const notFound = finalTranslations.length === 0
    && examplePairs.length === 0
    && idiom.sources.length === 0

  return {
    word,
    phonetic: cleanText(ec?.ukphone || ec?.usphone || simple?.ukphone || simple?.usphone || ''),
    translations: finalTranslations,
    examples: examplePairs,
    // Chinese-only sections (empty for English words)
    idiomSources: idiom.sources,
    idiomExamples: idiom.examples,
    web: web.length && finalTranslations.length ? web : [],
    links: buildLinks(word),
    source: '有道词典',
    url: buildLinks(word)[0].url,
    notFound,
  }
}

export async function lookupWord(value, signal) {
  const word = normalizeWord(value)
  const cacheKey = word.toLowerCase()
  const cached = cache.get(cacheKey)
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value
  if (cached) cache.delete(cacheKey)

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
  cache.set(cacheKey, { at: Date.now(), value: result })
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value)
  return result
}
