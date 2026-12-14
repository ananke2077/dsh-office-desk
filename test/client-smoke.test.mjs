import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const CODE = readFileSync(new URL('../dist/client.js', import.meta.url), 'utf8')

function createHarness() {
  let hooks = []
  let cursor = 0
  const React = {
    createElement(type, props, ...children) {
      return { type, props: { ...(props || {}), children: children.length === 1 ? children[0] : children } }
    },
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
      return [hooks[index], (next) => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next }]
    },
    useEffect() { cursor += 1 },
    useRef(value) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { current: value }
      return hooks[index]
    },
    useMemo(factory) { cursor += 1; return factory() },
    useCallback(callback) { cursor += 1; return callback },
    Fragment: 'Fragment',
  }

  function renderNode(node) {
    if (node === null || node === undefined || typeof node === 'boolean') return
    if (Array.isArray(node)) { node.forEach(renderNode); return }
    if (typeof node !== 'object') return
    const { type, props } = node
    if (typeof type === 'function') {
      const previousHooks = hooks
      const previousCursor = cursor
      hooks = []
      cursor = 0
      let output
      try {
        output = type({ ...(props || {}) })
      } finally {
        hooks = previousHooks
        cursor = previousCursor
      }
      renderNode(output)
      return
    }
    if (type === 'Fragment' || typeof type === 'string') {
      renderNode(props && props.children)
    }
  }

  return { React, renderNode }
}

test('floating client bundle registers and renders the draggable Office overlay', () => {
  let factory
  const listeners = []
  const window = {
    __ModuleLoader__: { load(input) { factory = input.factory } },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    devicePixelRatio: 1,
    innerWidth: 1200,
    innerHeight: 800,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
  const sandbox = {
    window,
    document: {
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      createElement: () => ({ id: '', textContent: '' }),
      head: { appendChild: () => {} },
      addEventListener: (...args) => listeners.push(args),
      removeEventListener: () => {},
      activeElement: null,
      body: {},
    },
    console,
    setTimeout, clearTimeout, setInterval, clearInterval,
    URL, Math, JSON, Date, Promise, AbortController, Set, Map, Array, Object,
    String, Number, Boolean, RegExp, Error, Uint8Array,
    navigator: {},
    location: { origin: 'http://127.0.0.1:55138' },
  }
  vm.createContext(sandbox)
  vm.runInContext(CODE, sandbox, { filename: 'client.js' })
  assert.equal(typeof factory, 'function', 'ModuleLoader factory must be registered')

  const { React, renderNode } = createHarness()
  const reactDom = { createPortal: (node) => node }
  const app = factory((spec) => {
    if (spec === 'react') return React
    if (spec === 'react-dom') return reactDom
    throw new Error(`unexpected require: ${spec}`)
  })

  assert.equal(app.isPlugin, true)
  assert.ok(Array.isArray(app.inject) && app.inject.includes('slots'))
  assert.equal(typeof app.apply, 'function')

  const overlays = []
  const mounted = { getSnapshot: () => 's1', subscribe: () => () => {} }
  const service = {
    mounted,
    active: () => ({
      id: 'tab-1',
      kind: 'text',
      contentId: 'dsh-resource://file/session/s1/docs/a.docx',
      title: 'a.docx',
    }),
    isExpanded: () => true,
    openTab() {},
  }
  const ctx = {
    get: name => (name === 'sidebarRight' ? service : undefined),
    inject: (deps, callback) => { callback({ get: name => (name === 'sidebarRight' ? service : undefined) }) },
    effect: (fn) => { const dispose = fn(); return () => { if (typeof dispose === 'function') dispose() } },
    slots: {
      inject: (name, callback) => { callback(); return () => {} },
      register: (definition, component) => { overlays.push({ definition, component }); return () => {} },
    },
  }

  app.apply(ctx)

  const floating = overlays.find(entry => entry.definition.id === 'office-desk:floating')
  assert.ok(floating, 'floating overlay must register')
  assert.equal(floating.definition.name, 'shell.overlay')
  assert.equal(typeof floating.component, 'function')

  // Execute the overlay and its child function components with an in-process hook
  // stub. This catches missing constants and malformed element trees.
  renderNode(floating.component({}))

  const internals = app.__odfInternals
  assert.ok(internals, 'panel internals are exposed for the smoke test')
  const active = {
    tabId: 'tab-1',
    name: 'a.docx',
    kind: 'word',
    file: { sessionId: 's1', path: 'docs/a.docx' },
    expanded: true,
  }
  const noop = () => {}
  renderNode(React.createElement(internals.SearchPanel, { active, style: {}, onClose: noop }))
  renderNode(React.createElement(internals.ClipboardPanel, { style: {}, onClose: noop, onToast: noop }))
  renderNode(React.createElement(internals.ToolsPanel, {
    active, capabilities: { office: true, pdfTools: true }, busy: false, style: {}, onClose: noop, onAction: noop,
  }))
  renderNode(React.createElement(internals.TextPanel, {
    result: { title: 'a.docx · 文字', text: 'hello', path: 'office-desk-out/a.txt' }, style: {}, onClose: noop, onToast: noop,
  }))
  renderNode(React.createElement(internals.PagesPanel, { active, style: {}, onClose: noop, onToast: noop }))
  renderNode(React.createElement(internals.MergePanel, { active, style: {}, onClose: noop, onToast: noop }))
  renderNode(React.createElement(internals.PanelFrame, {
    title: 'Frame', onClose: noop, style: {}, children: React.createElement('div', null, 'body'),
  }))
  renderNode(React.createElement(internals.TextContextMenu, {
    menu: { x: 20, y: 20, text: 'hello' }, style: {}, onDictionary: noop, onCopy: noop, onFind: noop,
  }))
  renderNode(React.createElement(internals.DictionaryPopover, {
    state: { word: 'hello', x: 20, y: 20, loading: false, data: { phonetic: 'həˈloʊ', translations: ['你好'], examples: [] } },
    style: {}, onClose: noop, onRetry: noop,
  }))
  renderNode(React.createElement(internals.CaptureOverlay, {
    capture: { id: 'capture-1', width: 800, height: 600 }, onCancel: noop, onAsk: noop, onToast: noop,
  }))
  renderNode(React.createElement(internals.SessionFilesPanel, {
    active: { sessionId: 's1', file: { sessionId: 's1', path: 'docs/a.md' } }, style: {}, onClose: noop, onToast: noop,
  }))
  renderNode(React.createElement(internals.AskDialog, {
    draft: { id: 'ask-1', text: 'hello', image: null, imageUrl: '', fileName: 'a.md', question: '请解释' },
    sessionId: 's1', onClose: noop, onToast: noop,
  }))

  const other = overlays.filter(entry => entry.definition.id !== 'office-desk:floating')
  assert.equal(other.length, 0, 'no extra overlay or tab registration is expected')
})
