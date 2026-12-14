// Answer a question about a text selection or screenshot with the model the
// user picked for this feature. The call goes straight to the Host `llm`
// service, so it never changes the Session model or the configured default.

import { httpError } from './errors.js'

export const TEXT_DEFAULT_QUESTION = '请解释下面这段选中内容的含义，用简明中文回答；如果有专业术语，请解释。'
export const IMAGE_DEFAULT_QUESTION = '请解释这张截图里选中区域的内容和含义，指出关键信息。'

const QUESTION_MAX = 4_000
const TEXT_MAX = 12_000
const FILE_NAME_MAX = 200
const IMAGE_MAX_BYTES = 6 * 1024 * 1024
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const MODEL_CACHE_MS = 60_000
const RATE_MS = 800
const lastAsk = new Map()
let modelCache

function service(ctx, name) {
  try { return ctx.get ? ctx.get(name) : ctx[name] } catch { return undefined }
}

function cleanText(value, max) {
  const text = String(value ?? '').replace(/\r\n/g, '\n').trim()
  return text.length > max ? text.slice(0, max) : text
}

function cleanImage(image) {
  if (!image || typeof image !== 'object') return null
  const mediaType = String(image.mediaType || '')
  if (!IMAGE_TYPES.has(mediaType)) throw httpError(400, 'bad-image', '只支持 PNG/JPEG/WebP 截图。')
  let data = String(image.data || '')
  const comma = data.indexOf(',')
  if (data.startsWith('data:')) data = data.slice(comma + 1)
  if (!data || !/^[A-Za-z0-9+/=\s]+$/.test(data)) throw httpError(400, 'bad-image', '图片数据无效。')
  data = data.replace(/\s+/g, '')
  const bytes = Math.floor(data.length * 3 / 4) - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
  if (bytes <= 0) throw httpError(400, 'bad-image', '图片数据为空。')
  if (bytes > IMAGE_MAX_BYTES) throw httpError(413, 'image-too-large', '截图不能超过 6MB。')
  return { type: 'image', mediaType, data, name: cleanText(image.name || 'selection.jpg', 80) || 'selection.jpg' }
}

export function buildAskRequest(input) {
  const text = cleanText(input?.text, TEXT_MAX)
  const question = cleanText(input?.question, QUESTION_MAX)
  const fileName = cleanText(input?.fileName, FILE_NAME_MAX)
  const image = cleanImage(input?.image)
  if (!text && !image) throw httpError(400, 'empty-question', '请先选中文字或截取一块区域。')
  const instruction = question || (image ? IMAGE_DEFAULT_QUESTION : TEXT_DEFAULT_QUESTION)
  let body = instruction
  if (fileName) body += `\n\n来源文件：${fileName}`
  if (text) body += `\n\n"""\n${text}\n"""`
  return { instruction, text, fileName, image, userText: body }
}

function cleanModelSelection(value) {
  return {
    provider: cleanText(value?.provider, 200),
    model: cleanText(value?.model, 200),
  }
}

export async function listAskModels(ctx) {
  if (modelCache && Date.now() - modelCache.at < MODEL_CACHE_MS) return modelCache.value
  const controller = service(ctx, 'sessionController')
  const llm = service(ctx, 'llm')
  let defaultSelection = cleanModelSelection(service(ctx, 'agentDefaultModel')?.currentSelection?.())
  const models = []
  let catalog
  try {
    if (typeof controller?.modelCatalog === 'function') catalog = await controller.modelCatalog()
  } catch { catalog = undefined }
  if (catalog?.groups?.length) {
    const catalogDefault = cleanModelSelection(catalog.default)
    if (catalogDefault.provider && catalogDefault.model) defaultSelection = catalogDefault
    for (const group of catalog.groups) {
      let modalities = new Map()
      try {
        if (typeof llm?.listModels === 'function') {
          for (const info of await llm.listModels(group.id)) {
            modalities.set(info.id, Array.isArray(info.inputModalities) ? info.inputModalities : null)
          }
        }
      } catch { modalities = new Map() }
      for (const model of group.models || []) {
        models.push({
          provider: group.id,
          providerName: group.name || group.id,
          id: model.id,
          name: model.name || model.id,
          description: model.description || '',
          inputModalities: modalities.get(model.id) || null,
          reasoning: model.reasoning || null,
        })
      }
    }
  } else if (llm?.listProviders && llm?.listModels) {
    try {
      const providers = await llm.listProviders()
      for (const provider of providers) {
        let list = []
        try { list = await llm.listModels(provider.id) } catch { list = [] }
        for (const model of list) {
          models.push({
            provider: provider.id,
            providerName: provider.name || provider.id,
            id: model.id,
            name: model.name || model.id,
            description: model.description || '',
            inputModalities: Array.isArray(model.inputModalities) ? model.inputModalities : null,
            reasoning: null,
          })
        }
      }
    } catch { /* reported below */ }
  }
  if (!models.length) {
    throw httpError(503, 'models-unavailable', '当前没有可用的模型，请先配置模型服务。')
  }
  if (defaultSelection.provider && defaultSelection.model) {
    const exists = models.some(model => model.provider === defaultSelection.provider && model.id === defaultSelection.model)
    if (!exists) {
      models.unshift({
        provider: defaultSelection.provider,
        providerName: defaultSelection.provider,
        id: defaultSelection.model,
        name: defaultSelection.model,
        description: '',
        inputModalities: null,
        reasoning: null,
      })
    }
  } else {
    defaultSelection = { provider: models[0].provider, model: models[0].id }
  }
  const value = { default: defaultSelection, models }
  modelCache = { at: Date.now(), value }
  return value
}

export async function askModel(ctx, resolved, input, signal) {
  const llm = service(ctx, 'llm')
  if (!llm || typeof llm.prepareCall !== 'function') {
    throw httpError(503, 'ask-unavailable', '当前 Host 不支持直接调用模型。')
  }
  const request = buildAskRequest(input)
  let selection = cleanModelSelection(input)
  if (!selection.provider || !selection.model) {
    selection = cleanModelSelection(service(ctx, 'agentDefaultModel')?.currentSelection?.())
  }
  if (!selection.provider || !selection.model) {
    throw httpError(400, 'model-required', '请选择一个模型。')
  }
  const now = Date.now()
  const key = resolved?.id || `${selection.provider}:${selection.model}`
  if (now - (lastAsk.get(key) || 0) < RATE_MS) throw httpError(429, 'too-many-requests', '提问太频繁，请稍后再试。')
  lastAsk.set(key, now)
  let prepared
  const reasoningEffort = cleanText(input?.reasoningEffort, 100)
  try {
    prepared = await llm.prepareCall({
      provider: selection.provider,
      model: selection.model,
      maxTokens: 8192,
      ...(reasoningEffort ? { reasoningEffort } : {}),
    }, signal)
    if (request.image && Array.isArray(prepared.inputModalities) && !prepared.inputModalities.includes('image')) {
      throw httpError(400, 'model-no-image', '当前模型不支持图片，请换一个支持图片的模型。')
    }
  } catch (error) {
    lastAsk.delete(key)
    if (error?.name === 'AbortError' || signal?.aborted) throw new DOMException('aborted', 'AbortError')
    if (error?.status) throw error
    throw httpError(502, 'model-error', error?.message || '无法准备模型调用。')
  }
  const content = [{ type: 'text', text: request.userText }]
  if (request.image) {
    const attachments = service(ctx, 'attachments')
    if (!attachments || typeof attachments.saveImage !== 'function') {
      lastAsk.delete(key)
      throw httpError(503, 'attachments-unavailable', '当前 Host 不支持图片附件。')
    }
    let attachment
    try {
      attachment = await attachments.saveImage({
        data: Buffer.from(request.image.data, 'base64'),
        mediaType: request.image.mediaType,
        name: request.image.name,
      })
    } catch (error) {
      lastAsk.delete(key)
      throw httpError(400, 'bad-image', error?.message || '图片处理失败。')
    }
    content.push({ type: 'image', attachment })
  }
  let answer = ''
  try {
    const stream = prepared.stream({
      ...prepared.config,
      system: '你是一个嵌入在 DeepSeek Harness 中的解释助手。请围绕用户给出的内容回答问题，使用与用户问题相同的语言，简洁、准确，并指出关键信息和可能的歧义；不要编造无法从内容中确认的信息。',
      messages: [{ role: 'user', content }],
      signal,
    })
    for await (const chunk of stream) {
      if (chunk?.type === 'text-delta') answer += chunk.text ?? chunk.delta ?? ''
      if (chunk?.type === 'finish') {
        const reason = chunk.reason
        if (reason?.kind === 'error') {
          throw httpError(502, 'model-error', reason.failure?.message || reason.message || '模型调用失败。')
        }
        if (reason?.kind === 'aborted') {
          throw new DOMException('aborted', 'AbortError')
        }
      }
    }
  } catch (error) {
    if (error?.name === 'AbortError' || signal?.aborted) {
      lastAsk.delete(key)
      throw new DOMException('aborted', 'AbortError')
    }
    if (error?.status) throw error
    lastAsk.delete(key)
    throw httpError(502, 'model-error', error?.message || '模型调用失败。')
  }
  if (!answer.trim()) {
    lastAsk.delete(key)
    throw httpError(502, 'empty-answer', '模型没有返回文本，请换一个模型重试。')
  }
  return {
    answer: answer.trim(),
    provider: selection.provider,
    model: selection.model,
  }
}
