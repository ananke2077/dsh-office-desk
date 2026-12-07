// Registration and global conveniences: tab type, body, document header button,
// selection-dictionary pill, clipboard capture.

let pluginCtx = null

function getSidebarRight() {
  if (sidebarRightService) return sidebarRightService
  try {
    const service = pluginCtx && pluginCtx.get ? pluginCtx.get('sidebarRight') : null
    if (service) sidebarRightService = service
    return service
  } catch {
    return null
  }
}

function installClipboardCapture() {
  if (typeof document === 'undefined') return () => {}
  const onCopy = (event) => {
    if (prefs.clipboardPaused) return
    const target = event.target
    let text = ''
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      if (target.type === 'password') return
      if (typeof target.selectionStart === 'number' && typeof target.selectionEnd === 'number') {
        text = String(target.value || '').slice(target.selectionStart, target.selectionEnd)
      }
    } else {
      const selection = window.getSelection()
      text = selection ? selection.toString() : ''
    }
    if (text && text.trim()) addClip(text)
  }
  document.addEventListener('copy', onCopy, true)
  document.addEventListener('cut', onCopy, true)
  return () => {
    document.removeEventListener('copy', onCopy, true)
    document.removeEventListener('cut', onCopy, true)
  }
}

function installSelectionWatcher() {
  if (typeof document === 'undefined') return () => {}
  let timer = 0
  const update = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) { hideSelection(); return }
    const text = selection.toString().trim()
    if (!text || text.length > 200) { hideSelection(); return }
    const node = selection.anchorNode
    const element = node && (node.nodeType === 1 ? node : node.parentElement)
    if (!element) { hideSelection(); return }
    const host = element.closest('[data-rightbar-col], .odk-root, .odk-portal')
    if (!host) { hideSelection(); return }
    let rect
    try { rect = selection.getRangeAt(0).getBoundingClientRect() } catch { hideSelection(); return }
    if (!rect || (!rect.width && !rect.height)) { hideSelection(); return }
    setSelection({
      visible: true,
      text,
      x: clamp(rect.right, 8, Math.max(8, window.innerWidth - 88)),
      y: clamp(rect.bottom + 6, 8, Math.max(8, window.innerHeight - 42)),
    })
  }
  const schedule = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(update, 10)
  }
  const onMouseUp = () => schedule()
  const onKeyUp = (event) => {
    if (event.key === 'Escape') { hideSelection(); return }
    if (event.key === 'Shift' || event.key.startsWith('Arrow') || event.key === 'Control') schedule()
  }
  const onDown = (event) => {
    if (event.target && event.target.closest && event.target.closest('.odk-pill')) return
    hideSelection()
  }
  const onScroll = () => hideSelection()
  const onSelectionChange = () => {
    const selection = window.getSelection()
    if (!selection || selection.isCollapsed) hideSelection()
  }
  document.addEventListener('mouseup', onMouseUp, true)
  document.addEventListener('keyup', onKeyUp, true)
  document.addEventListener('mousedown', onDown, true)
  document.addEventListener('scroll', onScroll, true)
  document.addEventListener('selectionchange', onSelectionChange)
  return () => {
    window.clearTimeout(timer)
    document.removeEventListener('mouseup', onMouseUp, true)
    document.removeEventListener('keyup', onKeyUp, true)
    document.removeEventListener('mousedown', onDown, true)
    document.removeEventListener('scroll', onScroll, true)
    document.removeEventListener('selectionchange', onSelectionChange)
  }
}

function GuideIcon(props) {
  return h(OfficeGlyph, { size: props && props.size ? props.size : 18, className: props && props.className })
}

function DocOpenAction({ absolutePath }) {
  if (!absolutePath || typeof absolutePath !== 'string') return null
  const kind = kindOf(absolutePath)
  if (!['pdf', 'word', 'slides', 'image', 'text'].includes(kind)) return null
  return h('span', { className: 'odk-portal', style: { display: 'inline-flex' } },
    h('button', {
      type: 'button',
      className: 'odk-btn wide',
      title: '在 Office 侧栏中打开（缩放与办公工具）',
      'aria-label': '在 Office 侧栏中打开',
      onClick: () => {
        const service = getSidebarRight()
        if (!service || typeof service.openTab !== 'function') return
        try {
          service.openTab(KIND, { params: { path: absolutePath }, preferNewPane: true })
        } catch {
          // The header action must stay silently inert if the sidebar is not ready.
        }
      },
    }, h(Icon, { name: 'convert', size: 15 }), h('span', { className: 'odk-hide-compact' }, 'Office')))
}

function apply(ctx) {
  pluginCtx = ctx
  if (typeof document !== 'undefined') {
    installStyles(document)
    ctx.effect(() => installClipboardCapture(), 'office-desk: clipboard capture')
    ctx.effect(() => installSelectionWatcher(), 'office-desk: selection pill')
  }

  ctx.inject(['sidebarRight'], (scope) => {
    sidebarRightService = (scope.get ? scope.get('sidebarRight') : scope.sidebarRight) || sidebarRightService
  })

  ctx.inject(['sidebarRightTabs'], (scope) => {
    const tabs = scope.get ? scope.get('sidebarRightTabs') : scope.sidebarRightTabs
    if (!tabs || typeof tabs.register !== 'function') return
    ctx.effect(() => tabs.register({
      id: ID,
      kind: KIND,
      patterns: ['*.doc', '*.docx', '*.odt', '*.ppt', '*.pptx', '*.odp'],
      canOpen: (address) => String(address).toLowerCase().startsWith('dsh-resource://file/session/'),
      keepMounted: true,
      title: (address) => {
        const parsed = parseFileAddress(address)
        return parsed ? (basename(parsed.path) || 'Office 侧栏') : 'Office 侧栏'
      },
      guide: [{
        id: 'main',
        order: 20,
        title: () => 'Office 侧栏',
        description: () => '预览缩放、转 PDF、导出图片、PDF 页面工具、查找与剪贴板',
        icon: GuideIcon,
      }],
    }), 'office-desk: tab type')
  })

  ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
    name: 'sidebar.right.pane.tab',
    key: ID,
    inject: (sessionId) => ({ sessionId }),
  }, Panel))

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'office-desk:selection',
  }, SelectionPill))

  ctx.inject(['sidebarRight'], (scope) => {
    const service = scope.get ? scope.get('sidebarRight') : scope.sidebarRight
    if (!service) return
    ctx.slots.inject('sidebar.right.tab.document.actions', () => ctx.slots.register({
      name: 'sidebar.right.tab.document.actions',
      id: 'office-desk:open',
      order: 40,
      label: () => 'Office 侧栏',
    }, DocOpenAction))
  })
}

exports.isPlugin = true
exports.inject = ['slots']
exports.apply = apply
