import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { buildAskRequest, askModel, listAskModels, TEXT_DEFAULT_QUESTION, IMAGE_DEFAULT_QUESTION } from '../lib/ask.js'
import { isLocalRequest } from '../lib/capture.js'
import { listSessionFiles, saveSessionFiles, listSessionArchives, renameSessionArchive, deleteSessionArchive, createSessionArchiveCategory, moveSessionArchive, deleteSessionArchiveCategory } from '../lib/session-files.js'

test('session file listing falls back to tool calls after a Host restart', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'odf-pending-'))
  try {
    await mkdir(path.join(root, 'docs'), { recursive: true })
    await writeFile(path.join(root, 'docs', 'pending.md'), '# pending\n', 'utf8')
    await writeFile(path.join(root, 'plain.txt'), 'text\n', 'utf8')
    const session = {
      id: 'session-pending-test',
      ownEvents: () => [
        { type: 'tool/call', time: 10, data: { name: 'write', arguments: JSON.stringify({ file_path: path.join(root, 'docs', 'pending.md') }) } },
        { type: 'tool/call', time: 20, data: { name: 'read', arguments: JSON.stringify({ file_path: path.join(root, 'plain.txt') }) } },
        { type: 'tool/call', time: 30, data: { name: 'edit', arguments: JSON.stringify({ file_path: path.join(root, 'plain.txt') }) } },
        { type: 'tool/call', time: 40, data: { name: 'read', arguments: JSON.stringify({ file_path: 'not-here.md' }) } },
      ],
    }
    const listed = await listSessionFiles({ get: () => undefined }, {
      id: 'session-pending-test', root, session,
    }, new AbortController().signal)
    assert.equal(listed.source, 'session')
    assert.deepEqual(listed.files.map(file => file.path).sort(), ['docs/pending.md', 'plain.txt'])
    assert.ok(listed.files.every(file => file.mtimeMs > 0))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('ask request keeps the default texts and carries selected text and screenshot', () => {
  const textRequest = buildAskRequest({ text: 'hello', fileName: 'docs/a.md' })
  assert.equal(textRequest.instruction, TEXT_DEFAULT_QUESTION)
  assert.match(textRequest.userText, /hello/)
  assert.match(textRequest.userText, /docs\/a\.md/)
  const imageRequest = buildAskRequest({
    image: { mediaType: 'image/jpeg', data: 'aGVsbG8=', name: 'selection.jpg' },
  })
  assert.equal(imageRequest.instruction, IMAGE_DEFAULT_QUESTION)
  assert.equal(imageRequest.image.mediaType, 'image/jpeg')
  assert.match(imageRequest.userText, /截图/)
})

test('ask request rejects an empty selection', () => {
  assert.throws(() => buildAskRequest({ text: '   ' }), /选中文字|截取/)
})

test('askModel calls the feature-selected model directly without touching the session model', async () => {
  const streamCalls = []
  let preparedConfig
  const llm = {
    async prepareCall(config) {
      preparedConfig = config
      return {
        config,
        inputModalities: ['text'],
        stream(options) {
          streamCalls.push(options)
          return (async function* () {
            yield { type: 'text-delta', text: '这是模型回答' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          })()
        },
      }
    },
  }
  const ctx = {
    get(name) {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'default-p', model: 'default-m' }) }
      if (name === 'sessionController') return { prompt() { throw new Error('session prompt must not be called') } }
      return undefined
    },
  }
  const result = await askModel(ctx, { id: 'session-ask-direct' }, {
    provider: 'feature-p', model: 'feature-m', reasoningEffort: 'high', text: '选中文字', question: '自由编辑的问题',
  }, new AbortController().signal)
  assert.equal(result.answer, '这是模型回答')
  assert.equal(result.provider, 'feature-p')
  assert.equal(result.model, 'feature-m')
  assert.equal(preparedConfig.provider, 'feature-p')
  assert.equal(preparedConfig.model, 'feature-m')
  assert.equal(preparedConfig.reasoningEffort, 'high')
  assert.equal(streamCalls.length, 1)
  assert.match(JSON.stringify(streamCalls[0].messages), /自由编辑的问题/)
  assert.match(JSON.stringify(streamCalls[0].messages), /选中文字/)
})

test('askModel stores a screenshot attachment and checks image support', async () => {
  let savedImage
  let content
  const ctx = {
    get(name) {
      if (name === 'llm') {
        return {
          async prepareCall(config) {
            return {
              config,
              inputModalities: ['text', 'image'],
              stream(options) {
                content = options.messages[0].content
                return (async function* () {
                  yield { type: 'text-delta', text: '截图解释' }
                  yield { type: 'finish', reason: { kind: 'stop' } }
                })()
              },
            }
          },
        }
      }
      if (name === 'attachments') {
        return {
          async saveImage(input) {
            savedImage = input
            return { attachmentId: 'att-1', mediaType: input.mediaType, bytes: input.data.length, width: 1, height: 1 }
          },
        }
      }
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'p', model: 'm' }) }
      return undefined
    },
  }
  const result = await askModel(ctx, { id: 'session-ask-image' }, {
    provider: 'p', model: 'm', image: { mediaType: 'image/jpeg', data: 'aGVsbG8=' },
  }, new AbortController().signal)
  assert.equal(result.answer, '截图解释')
  assert.equal(savedImage.mediaType, 'image/jpeg')
  assert.equal(content[1].type, 'image')
  assert.equal(content[1].attachment.attachmentId, 'att-1')
  assert.match(JSON.stringify(content[0].text), /截图/)
})

test('listAskModels exposes the model catalog and its default without writing settings', async () => {
  let saved = false
  const ctx = {
    get(name) {
      if (name === 'sessionController') {
        return {
          async modelCatalog() {
            return {
              default: { provider: 'p1', model: 'm1' },
              groups: [{ id: 'p1', name: 'Provider One', models: [{
                id: 'm1', name: 'Model One', description: 'demo',
                reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high' },
              }] }],
            }
          },
        }
      }
      if (name === 'llm') {
        return { async listModels() { return [{ id: 'm1', inputModalities: ['text', 'image'] }] } }
      }
      if (name === 'agentDefaultModel') {
        return {
          currentSelection: () => ({ provider: 'p1', model: 'm1' }),
          saveSelection() { saved = true },
        }
      }
      return undefined
    },
  }
  const data = await listAskModels(ctx)
  assert.equal(data.default.provider, 'p1')
  assert.equal(data.default.model, 'm1')
  assert.equal(data.models[0].providerName, 'Provider One')
  assert.deepEqual(data.models[0].inputModalities, ['text', 'image'])
  assert.deepEqual(data.models[0].reasoning.efforts, [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }])
  assert.equal(data.models[0].reasoning.defaultEffort, 'high')
  assert.equal(saved, false)
})

test('screenshot capture is restricted to loopback peers', () => {
  assert.equal(isLocalRequest({ socket: { remoteAddress: '127.0.0.1' } }), true)
  assert.equal(isLocalRequest({ socket: { remoteAddress: '::1' } }), true)
  assert.equal(isLocalRequest({ socket: { remoteAddress: '192.168.1.2' } }), false)
  assert.equal(isLocalRequest({}), false)
})

test('session change summaries are merged and saved under a confined folder', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'odf-session-'))
  try {
    await mkdir(path.join(root, 'docs'), { recursive: true })
    await writeFile(path.join(root, 'docs', 'a.md'), '# hello\n', 'utf8')
    const changes = {
      summary: () => ({
        cwd: root,
        files: [
          { path: 'docs/a.md', display: 'docs/a.md', added: 2, deleted: 0 },
          { path: 'docs/missing.md', display: 'docs/missing.md', added: 1, deleted: 0 },
        ],
        total: 2,
        added: 3,
        deleted: 0,
      }),
    }
    const session = {
      id: 'session-extra-test',
      ownEvents: () => [
        { type: 'workspace/changes', seq: 3 },
        { type: 'workspace/changes', seq: 7 },
      ],
    }
    const ctx = {
      get(name) { return name === 'workspaceChanges' ? changes : undefined },
    }
    const resolved = { id: 'session-extra-test', root, session }
    const listed = await listSessionFiles(ctx, resolved, new AbortController().signal)
    assert.equal(listed.files.length, 2)
    assert.equal(listed.files[0].path, 'docs/a.md')
    const saved = await saveSessionFiles(ctx, resolved, ['docs/a.md', 'docs/missing.md'], new AbortController().signal)
    assert.equal(saved.copied, 1)
    assert.equal(saved.skipped[0].reason, 'missing')
    const manifest = JSON.parse(await readFile(path.join(saved.directory, 'manifest.json'), 'utf8'))
    assert.equal(manifest.files[0].path, 'docs/a.md')
    assert.match(await readFile(path.join(saved.directory, 'files', 'docs', 'a.md'), 'utf8'), /hello/)
    const archived = await listSessionArchives(resolved)
    assert.equal(archived.files.length, 1)
    assert.equal(archived.files[0].display, 'a.md')
    const manifestRelativePath = archived.files[0].manifestRelativePath
    const savedRelative = archived.files[0].savedRelative
    const renamed = await renameSessionArchive(resolved, {
      manifestRelativePath, savedRelative, alias: '面试材料',
    })
    assert.equal(renamed.alias, '面试材料')
    assert.ok((await listSessionArchives(resolved)).files[0].display === '面试材料')
    assert.ok((await access(path.join(saved.directory, 'files', 'docs', 'a.md'))) === undefined)
    const created = await createSessionArchiveCategory(resolved, '面试分类')
    assert.equal(created.created, true)
    const moved = await moveSessionArchive(resolved, {
      manifestRelativePath, savedRelative, category: created.name,
    })
    assert.equal(moved.category, '面试分类')
    assert.ok(moved.savedRelative.includes('categories'))
    assert.equal((await listSessionArchives(resolved)).files[0].category, '面试分类')
    await assert.rejects(access(path.join(saved.directory, 'files', 'docs', 'a.md')))
    await access(path.join(root, moved.savedRelative))
    const categoryDeleted = await deleteSessionArchiveCategory(resolved, '面试分类')
    assert.equal(categoryDeleted.moved, 1)
    const afterCategoryDelete = await listSessionArchives(resolved)
    assert.ok(!afterCategoryDelete.categories.includes('面试分类'))
    assert.equal(afterCategoryDelete.files[0].category, '')
    const restored = afterCategoryDelete.files[0]
    await assert.rejects(access(path.join(root, moved.savedRelative)))
    const deleted = await deleteSessionArchive(resolved, { manifestRelativePath, savedRelative: restored.savedRelative })
    assert.equal(deleted.removed, true)
    assert.equal(deleted.remaining, 0)
    await assert.rejects(access(path.join(root, restored.savedRelative)))
    await access(path.join(root, 'docs', 'a.md'))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
