// The main tab body: header, toolbar, navigator, preview, tools, clipboard.

function PopupMenu({ anchor, items, onClose, width = 214 }) {
  const left = clamp(anchor.x - width, 8, Math.max(8, window.innerWidth - width - 8))
  const top = clamp(anchor.y, 8, Math.max(8, window.innerHeight - 320))
  const firstRef = useRef(null)
  const firstIndex = items.findIndex(item => item && !item.separator && !item.disabled)
  useEffect(() => {
    const timer = window.setTimeout(() => firstRef.current?.focus(), 10)
    return () => window.clearTimeout(timer)
  }, [])
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return h(Portal, null,
    h('div', {
      style: { position: 'fixed', inset: 0, zIndex: 88 },
      onMouseDown: onClose,
    }),
    h('div', {
      className: 'odk-floating', style: { left, top, width, padding: 4, zIndex: 89 },
      onMouseDown: stop,
    }, items.map((item, index) => item && item.separator
      ? h('div', { key: `sep-${index}`, className: 'odk-menu-sep' })
      : h('button', {
        key: item.key || `${item.label}-${index}`,
        ref: index === firstIndex ? firstRef : undefined,
        type: 'button',
        className: 'odk-menuitem',
        disabled: Boolean(item.disabled),
        onClick: () => { if (!item.disabled) { onClose(); item.onClick() } },
      },
      item.icon ? h(Icon, { name: item.icon, size: 15 }) : h('span', { style: { width: 15 } }),
      h('span', { style: { flex: 1 } }, item.label),
      item.hint ? h('span', { className: 'odk-kbd' }, item.hint) : null))))
}

function PageResult({ meta, imageUrl, scale, loading }) {
  if (!imageUrl) {
    return h('div', { className: 'odk-empty' },
      loading ? h(Spinner) : h(Icon, { name: 'file', size: 24 }),
      h('span', null, loading ? '文档渲染中…' : '尚未渲染'))
  }
  const width = meta?.pageW96 ? Math.max(40, meta.pageW96 * scale) : undefined
  return h('img', {
    className: 'odk-page',
    src: imageUrl,
    alt: '文档页面',
    draggable: false,
    style: width ? { width: `${width}px`, height: 'auto' } : { maxWidth: '100%' },
  })
}

function Panel(props) {
  const { sessionId } = props
  const useInfo = typeof props.useTabInfo === 'function' ? props.useTabInfo : () => null
  const info = useInfo()
  const tab = info?.tab
  const nav = tab?.navigation
  const address = (nav && nav.address) || tab?.contentId || ''
  const parsed = parseFileAddress(address)
  const parsedSession = parsed ? parsed.sessionId : ''
  const parsedPath = parsed ? parsed.path : ''
  const navPath = nav && nav.params && typeof nav.params.path === 'string' ? nav.params.path : ''
  const navRevision = (nav && nav.revision) || 0
  const tabId = tab?.id

  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const imageUrlRef = useRef(null)
  const busyControllerRef = useRef(null)
  const [file, setFile] = useState(null)
  const [treeOpen, setTreeOpen] = useState(() => !(parsedSession || navPath))
  const [page, setPage] = useState(1)
  const [fit, setFit] = useState(prefs.fit !== false)
  const [scale, setScale] = useState(prefs.scale || 1)
  const [searchOpen, setSearchOpen] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [refreshTree, setRefreshTree] = useState(0)
  const [imageUrl, setImageUrl] = useState(null)
  const [meta, setMeta] = useState(null)
  const [textState, setTextState] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(null)
  const [toasts, setToasts] = useState([])
  const [clipOpen, setClipOpen] = useState(false)
  const [moreAnchor, setMoreAnchor] = useState(null)
  const [presetAnchor, setPresetAnchor] = useState(null)
  const [modal, setModal] = useState(null)
  const [stageW, setStageW] = useState(420)
  const [compact, setCompact] = useState(false)
  const [capabilities, setCapabilities] = useState({ office: true, pdfTools: true })
  const clips = useClips()

  const fileKey = file ? `${file.sessionId}\u0000${file.path}` : ''
  const kind = file ? kindOf(file.path) : ''
  const isResourceTab = Boolean(parsedPath)
  const pageW96 = meta && meta.pageW96 ? meta.pageW96 : 0
  const fitScale = pageW96 > 0 ? clamp((stageW - 24) / pageW96, 0.1, 4) : 1
  const effectiveScale = fit ? fitScale : scale
  const textScale = fit ? 1 : scale
  const targetDpi = fit
    ? (stageW > 1200 ? 288 : 192)
    : bucketDpi(96 * scale * deviceRatio())

  const toast = useCallback((type, message, ttl) => {
    const id = uid('toast')
    setToasts((current) => [...current.slice(-3), { id, type, message }])
    window.setTimeout(() => setToasts((current) => current.filter(item => item.id !== id)), ttl || (type === 'err' ? 9000 : 4500))
  }, [])

  function beginBusy(message) {
    const controller = new AbortController()
    busyControllerRef.current = controller
    setBusy(message)
    return controller
  }

  function endBusy(controller) {
    if (busyControllerRef.current === controller) {
      busyControllerRef.current = null
      setBusy(null)
    }
  }

  function cancelBusy() {
    if (busyControllerRef.current) busyControllerRef.current.abort()
  }

  // Explain the one silent behavior of this plugin: Word/PPT previews route here
  // instead of DSH's built-in reader. Shown once per browser.
  useEffect(() => {
    const claimed = parsedPath || navPath
    if (!claimed || !['word', 'slides'].includes(kindOf(claimed))) return
    try {
      if (window.localStorage.getItem('dsh-office-desk:v1:takeover-hint')) return
      window.localStorage.setItem('dsh-office-desk:v1:takeover-hint', '1')
    } catch { /* private mode */ }
    toast('warn', 'Word/PPT 由 Office 侧栏打开；需要文字层或连续阅读时，点顶部「内置预览」。', 9000)
  }, [parsedPath, navPath, toast])

  // --- navigation ---------------------------------------------------------
  useEffect(() => {
    const normalize = value => String(value).replace(/\\/g, '/')
    if (parsedSession && parsedPath) {
      setFile({ sessionId: parsedSession, path: normalize(parsedPath) })
      setTreeOpen(false)
    } else if (navPath) {
      setFile({ sessionId, path: normalize(navPath) })
      setTreeOpen(false)
    }
  }, [parsedSession, parsedPath, navPath, navRevision, sessionId])

  useEffect(() => {
    setPage(1)
    setMeta(null)
    setTextState(null)
    setError(null)
    setSearchOpen(false)
    setFit(true)
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current)
      imageUrlRef.current = null
    }
    setImageUrl(null)
  }, [fileKey])

  useEffect(() => () => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current)
      imageUrlRef.current = null
    }
    if (busyControllerRef.current) busyControllerRef.current.abort()
  }, [])

  // --- geometry / capabilities -------------------------------------------
  useEffect(() => {
    const element = rootRef.current
    if (!element || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width
      if (width) setCompact(width < 318)
    })
    observer.observe(element)
    setCompact(element.clientWidth < 318)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = stageRef.current
    if (!element || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width
      if (width) setStageW(width)
    })
    observer.observe(element)
    setStageW(element.clientWidth)
    return () => observer.disconnect()
  }, [fileKey, treeOpen])

  useEffect(() => {
    if (!sessionId) return undefined
    const controller = new AbortController()
    getJson('/api/capabilities', { sessionId }, controller.signal)
      .then(data => setCapabilities({
        office: Boolean(data?.office),
        pdfTools: Boolean(data?.pdfTools),
      }))
      .catch(() => { /* keep optimistic defaults */ })
    return () => controller.abort()
  }, [sessionId])

  useEffect(() => {
    if (!tab?.actions?.bindCommands) return undefined
    return tab.actions.bindCommands({ refresh: () => { setRefreshTick(value => value + 1); setRefreshTree(value => value + 1) } })
  }, [tabId])

  // --- data loading -------------------------------------------------------
  useEffect(() => {
    if (!file || kind !== 'text') return undefined
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getJson('/api/text', { sessionId: file.sessionId, path: file.path }, controller.signal)
      .then((data) => {
        setTextState({ text: data.text || '', eof: Boolean(data.eof) })
        setMeta({ kind: 'text', pages: 0 })
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [fileKey, kind, refreshTick])

  useEffect(() => {
    if (!file || kind !== 'image') return undefined
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getBlob('/api/raw', { sessionId: file.sessionId, path: file.path }, controller.signal)
      .then(async ({ blob }) => {
        const url = URL.createObjectURL(blob)
        if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current)
        imageUrlRef.current = url
        setImageUrl(url)
        const size = await imageSize(url)
        setMeta({ kind: 'image', width: size.width, height: size.height, pageW96: size.width || 800, pages: 0 })
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [fileKey, kind, refreshTick])

  useEffect(() => {
    if (!file || !['pdf', 'word', 'slides'].includes(kind)) return undefined
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    getBlob('/api/page', {
      sessionId: file.sessionId, path: file.path, page, dpi: targetDpi,
    }, controller.signal)
      .then(({ blob, headers }) => {
        const url = URL.createObjectURL(blob)
        if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current)
        imageUrlRef.current = url
        setImageUrl(url)
        const pages = Number(headers.get('x-odk-pages')) || 0
        const width = Number(headers.get('x-odk-width')) || 0
        const height = Number(headers.get('x-odk-height')) || 0
        const dpi = Number(headers.get('x-odk-dpi')) || targetDpi
        let missing = []
        try { missing = JSON.parse(decodeURIComponent(headers.get('x-odk-missing-fonts') || '[]')) } catch { missing = [] }
        setMeta({
          kind, pages, width, height, dpi,
          pageW96: width > 0 ? (width * 96) / dpi : 0,
          missing: Array.isArray(missing) ? missing : [],
        })
        if (pages > 0 && page > pages) setPage(pages)
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [fileKey, kind, page, refreshTick, targetDpi])

  // --- zoom ---------------------------------------------------------------
  function setZoom(next) {
    setFit(false)
    setScale(clamp(next, 0.25, 4))
    savePrefs({ fit: false, scale: clamp(next, 0.25, 4) })
  }

  function zoomBy(direction) {
    setZoom((fit ? fitScale : scale) + direction * 0.25)
  }

  function chooseFit() {
    setFit(true)
    savePrefs({ fit: true })
  }

  async function onWheelZoom(event) {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    zoomBy(event.deltaY > 0 ? -1 : 1)
  }

  // Native wheel listener so preventDefault works reliably inside a scrollport.
  useEffect(() => {
    const element = stageRef.current
    if (!element) return undefined
    const listener = (event) => { onWheelZoom(event) }
    element.addEventListener('wheel', listener, { passive: false })
    return () => element.removeEventListener('wheel', listener)
  }, [fit, scale, fitScale, fileKey])

  // --- tools --------------------------------------------------------------
  function requireFile() {
    if (!file) { toast('warn', '先选择一个文件。'); return null }
    return file
  }

  async function runConvert(format) {
    const target = requireFile()
    if (!target) return
    setMoreAnchor(null)
    const controller = beginBusy(format === 'txt' ? '正在提取文字…' : '正在转换 PDF…')
    try {
      const data = await postJson('/api/convert', { sessionId: target.sessionId, path: target.path, format }, controller.signal)
      setRefreshTree(value => value + 1)
      if (format === 'txt') {
        setModal({
          type: 'text',
          title: `${basename(target.path)} · 文字`,
          text: data.textPreview || '',
          path: data.relativePath,
        })
        toast('ok', `已提取文字：${data.relativePath}`)
      } else {
        toast('ok', `已生成 PDF：${data.relativePath}`)
      }
    } catch (err) {
      if (err.name === 'AbortError') toast('warn', '已取消。')
      else toast('err', err.message || '转换失败')
    } finally {
      endBusy(controller)
    }
  }

  async function runExport(selection) {
    const target = requireFile()
    if (!target) return
    setMoreAnchor(null)
    const controller = beginBusy(selection === 'all' ? '正在导出全部页…' : '正在导出当前页…')
    try {
      const data = await postJson('/api/export', {
        sessionId: target.sessionId, path: target.path, selection, page, dpi: 150,
      }, controller.signal)
      setRefreshTree(value => value + 1)
      toast('ok', `已导出 ${data.files.length} 页到 ${data.relativeDirectory}`)
    } catch (err) {
      if (err.name === 'AbortError') toast('warn', '已取消。')
      else toast('err', err.message || '导出失败')
    } finally {
      endBusy(controller)
    }
  }

  async function runReveal(mode) {
    const target = requireFile()
    if (!target) return
    setMoreAnchor(null)
    try {
      await postJson('/api/reveal', { sessionId: target.sessionId, path: target.path, mode })
      toast('ok', mode === 'explorer' ? '已在资源管理器中定位。' : '已交给系统应用打开。')
    } catch (err) {
      toast('err', err.message || '打开失败')
    }
  }

  function openBuiltin() {
    const actions = tab?.actions
    if (!actions?.openResource) { toast('warn', '当前标签不能打开内置预览。'); return }
    const addressValue = String(address || '').startsWith('dsh-resource://')
      ? address
      : (file ? makeFileAddress(file.sessionId, file.path) : '')
    if (!addressValue) { toast('warn', '没有可用的文件地址。'); return }
    try {
      actions.openResource(addressValue, { kind: 'text', replaceTab: true })
    } catch (err) {
      toast('err', `打开内置预览失败：${err.message || err}`)
    }
  }

  function openSearch() {
    if (busy) return
    if (kind === 'text') {
      setSearchOpen(true)
      return
    }
    if (['word', 'slides'].includes(kind) && capabilities.office) {
      // Page images cannot be searched; extract the text and open the searchable panel.
      runConvert('txt')
      return
    }
    toast('warn', '页面是图像，不能直接查找；PDF 可用内置预览，或先导出/转换。')
  }

  function refresh() {
    setRefreshTick(value => value + 1)
    setRefreshTree(value => value + 1)
  }

  function pickFile(path) {
    setFile({ sessionId, path })
    setTreeOpen(false)
    setPage(1)
    chooseFit()
  }

  // --- render helpers -----------------------------------------------------
  const heading = file ? basename(file.path) : 'Office 侧栏'
  const subheading = file
    ? (compact ? kindLabel(kind) : file.path)
    : 'Word / PPT / PDF 预览与工具'

  const moreItems = file ? [
    { label: '转 PDF', icon: 'convert', disabled: !['word', 'slides', 'sheet'].includes(kind) || !capabilities.office, hint: !capabilities.office ? '引擎不可用' : undefined, onClick: () => runConvert('pdf') },
    { label: '导出当前页 PNG', icon: 'image', disabled: !['pdf', 'word', 'slides'].includes(kind) || !capabilities.office, hint: !capabilities.office ? '引擎不可用' : undefined, onClick: () => runExport('current') },
    { label: '导出全部页 PNG', icon: 'download', disabled: !['pdf', 'word', 'slides'].includes(kind) || !capabilities.office, hint: !capabilities.office ? '引擎不可用' : undefined, onClick: () => runExport('all') },
    { separator: true },
    { label: '提取文字', icon: 'text', disabled: !['word', 'slides'].includes(kind) || !capabilities.office, hint: !capabilities.office ? '引擎不可用' : undefined, onClick: () => runConvert('txt') },
    { label: '提取 PDF 页面…', icon: 'extract', disabled: kind !== 'pdf' || !capabilities.office || !capabilities.pdfTools, hint: !capabilities.pdfTools ? '需 Python' : undefined, onClick: () => setModal({ type: 'extract' }) },
    { label: '合并 PDF…', icon: 'merge', disabled: kind !== 'pdf' || !capabilities.pdfTools, hint: !capabilities.pdfTools ? '需 Python' : undefined, onClick: () => setModal({ type: 'merge' }) },
    { separator: true },
    { label: '在资源管理器中显示', icon: 'reveal', onClick: () => runReveal('explorer') },
    { label: '用系统应用打开', icon: 'external', onClick: () => runReveal('open') },
    ...(tab?.actions?.openResource ? [{ label: '用内置预览打开', icon: 'eye', onClick: openBuiltin }] : []),
    { separator: true },
    { label: '刷新', icon: 'refresh', onClick: refresh },
  ] : []

  const presetItems = [
    { label: '适应宽度', icon: 'fit', onClick: chooseFit },
    { separator: true },
    ...ZOOM_STEPS.map(value => ({
      label: `${Math.round(value * 100)}%`,
      hint: !fit && Math.abs(scale - value) < 0.001 ? '当前' : undefined,
      onClick: () => setZoom(value),
    })),
  ]

  let stage = null
  if (!file) {
    stage = h(InlineMessage, {
      title: '选择一个文件开始',
      action: h('button', { type: 'button', className: 'odk-secondary', onClick: () => setTreeOpen(true) }, '浏览工作区'),
    }, '从上方文件列表选择 Word、PPT、PDF、图片或文本。')
  } else if (error) {
    stage = h(InlineMessage, {
      title: kindLabel(kind) === '其他' ? '这个类型暂不支持预览' : '打开失败',
      action: h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' } },
        h('button', { type: 'button', className: 'odk-secondary', onClick: refresh }, '重试'),
        tab?.actions?.openResource ? h('button', { type: 'button', className: 'odk-secondary', onClick: openBuiltin }, '用内置预览打开') : null,
        ['word', 'slides'].includes(kind) ? h('button', {
          type: 'button', className: 'odk-secondary', onClick: () => runConvert('txt'),
        }, '提取文字') : null),
    }, error.message || '未知错误')
  } else if (kind === 'text') {
    stage = textState
      ? h(SearchableText, {
        text: textState.text,
        fontSize: Math.round(13 * textScale),
        searchOpen,
        onCloseSearch: () => setSearchOpen(false),
        onToast: toast,
      })
      : h('div', { className: 'odk-empty' }, loading ? h(Spinner) : null, h('span', null, loading ? '读取文本…' : '没有内容'))
  } else if (kind === 'image') {
    stage = imageUrl
      ? h('img', {
        className: 'odk-page',
        src: imageUrl,
        alt: basename(file.path),
        draggable: false,
        style: pageW96 ? { width: `${Math.max(40, pageW96 * effectiveScale)}px`, height: 'auto' } : { maxWidth: '100%' },
      })
      : h('div', { className: 'odk-empty' }, loading ? h(Spinner) : h(Icon, { name: 'image', size: 24 }), h('span', null, loading ? '加载图片…' : '没有图片'))
  } else if (['pdf', 'word', 'slides'].includes(kind)) {
    stage = h(PageResult, { meta, imageUrl, scale: effectiveScale, loading })
  } else {
    stage = h(InlineMessage, {
      title: '这个类型暂不支持预览',
      action: tab?.actions?.openResource
        ? h('button', { type: 'button', className: 'odk-secondary', onClick: openBuiltin }, '用内置预览打开')
        : h('button', { type: 'button', className: 'odk-secondary', onClick: () => setTreeOpen(true) }, '换一个文件'),
    }, kind === 'sheet' ? '表格建议用 DSH 自带的表格预览打开。' : '支持 Word、PPT、PDF、图片和常见文本。')
  }

  const pages = meta && meta.pages ? meta.pages : 0
  const missing = meta && Array.isArray(meta.missing) ? meta.missing : []
  const treeDir = file && !/^(?:[a-zA-Z]:[\\/]|[\\/])/.test(file.path) ? dirname(file.path) : ''

  return h('div', {
    ref: rootRef,
    className: cx('odk-root', compact && 'odk-compact'),
    tabIndex: 0,
    onKeyDown: (event) => {
      const tag = event.target && event.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        openSearch()
        return
      }
      if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomBy(1) }
      if (event.key === '-') { event.preventDefault(); zoomBy(-1) }
      if (event.key === '0') { event.preventDefault(); chooseFit() }
      if (event.key === 'Escape') {
        if (busy) { event.preventDefault(); cancelBusy(); return }
        setSearchOpen(false); setClipOpen(false); setModal(null); setMoreAnchor(null); setPresetAnchor(null)
      }
    },
  },
  h('div', { className: 'odk-head' },
    h('span', { className: 'odk-glyph' }, h(OfficeGlyph, { size: 18 })),
    h('div', { className: 'odk-titles' },
      h('div', { className: 'odk-title', title: heading }, heading),
      h('div', { className: 'odk-sub', title: file ? file.path : undefined }, subheading)),
    file && !isResourceTab ? h('button', {
      type: 'button', className: cx('odk-btn', treeOpen && 'on'), title: treeOpen ? '隐藏文件列表' : '显示文件列表',
      'aria-label': treeOpen ? '隐藏文件列表' : '显示文件列表',
      onClick: () => setTreeOpen(value => !value),
    }, h(Icon, { name: 'folder', size: 16 })) : null,
    tab?.actions?.openResource && file ? h('button', {
      type: 'button', className: 'odk-btn wide', title: '用 DSH 内置预览打开当前文件', 'aria-label': '用 DSH 内置预览打开当前文件',
      onClick: openBuiltin,
    }, h(Icon, { name: 'eye', size: 15 }), compact ? null : h('span', { className: 'odk-hide-compact' }, '内置预览')) : null,
    h('span', { className: 'odk-btnwrap' },
      h('button', {
        type: 'button', className: cx('odk-btn', clipOpen && 'on'), title: '剪贴板历史', 'aria-label': '剪贴板历史',
        onClick: () => setClipOpen(value => !value),
      }, h(Icon, { name: 'clipboard', size: 16 })),
      clips.length > 0 ? h('span', { className: 'odk-badge-dot' }, String(clips.length)) : null)),
  h('div', { className: 'odk-toolbar' },
    h('div', { className: 'odk-group' },
      h('button', { type: 'button', className: 'odk-btn', title: '缩小 (−)', 'aria-label': '缩小', disabled: !file, onClick: () => zoomBy(-1) }, h(Icon, { name: 'zoomOut', size: 17 })),
      h('span', { className: 'odk-btnwrap' },
        h('button', {
          type: 'button', className: 'odk-pct', disabled: !file, title: '选择缩放比例', 'aria-label': `当前缩放 ${Math.round(effectiveScale * 100)}%`,
          onClick: (event) => {
            if (!file) return
            const rect = event.currentTarget.getBoundingClientRect()
            setPresetAnchor({ x: rect.right, y: rect.bottom + 4 })
          },
        }, `${Math.round(effectiveScale * 100)}%`)),
      h('button', { type: 'button', className: 'odk-btn', title: '放大 (+)', 'aria-label': '放大', disabled: !file, onClick: () => zoomBy(1) }, h(Icon, { name: 'zoomIn', size: 17 })),
      h('button', { type: 'button', className: cx('odk-btn', fit && 'on'), title: '适应宽度 (0)', 'aria-label': '适应宽度', disabled: !file, onClick: chooseFit }, h(Icon, { name: 'fit', size: 17 }))),
    h('span', { className: 'odk-sep' }),
    h('div', { className: 'odk-group' },
      h('button', { type: 'button', className: 'odk-btn', title: '上一页', 'aria-label': '上一页', disabled: !file || pages <= 1 || page <= 1, onClick: () => setPage(value => Math.max(1, value - 1)) }, h(Icon, { name: 'prev', size: 17 })),
      h('span', { className: 'odk-pageind' }, pages ? `${page}/${pages}` : (file ? '—' : '')),
      h('button', { type: 'button', className: 'odk-btn', title: '下一页', 'aria-label': '下一页', disabled: !file || pages <= 1 || page >= pages, onClick: () => setPage(value => Math.min(pages, value + 1)) }, h(Icon, { name: 'next', size: 17 }))),
    h('span', { className: 'odk-sep' }),
    h('div', { className: 'odk-group' },
      h('button', {
        type: 'button', className: cx('odk-btn', searchOpen && 'on'), title: '查找 (Ctrl+F)', 'aria-label': '查找', disabled: !file,
        onClick: openSearch,
      }, h(Icon, { name: 'search', size: 16 }))),
    h('span', { className: 'odk-spacer' }),
    h('button', {
      type: 'button', className: 'odk-btn', title: '更多工具', 'aria-label': '更多工具', disabled: !file,
      onClick: (event) => {
        const rect = event.currentTarget.getBoundingClientRect()
        setMoreAnchor({ x: rect.right, y: rect.bottom + 4 })
      },
    }, h(Icon, { name: 'more', size: 17 }))),
  treeOpen && !isResourceTab ? h(FileTree, {
    key: treeDir || 'root',
    sessionId,
    initialDir: treeDir,
    activePath: file ? file.path : '',
    onPick: pickFile,
    refreshTick: refreshTree,
    onToast: toast,
  }) : null,
  h('div', { className: 'odk-body' },
    h('div', {
      ref: stageRef,
      className: cx('odk-stage', kind === 'text' && 'odk-stage-text'),
      onMouseDown: (event) => {
        const target = event.target
        if (target && (target.tagName === 'IMG' || target === event.currentTarget)) {
          event.preventDefault()
          rootRef.current?.focus()
        }
      },
    }, stage),
    loading && (imageUrl || textState) ? h('div', { className: 'odk-loading' }, h(Spinner), h('span', null, '正在更新画面…')) : null,
    clipOpen ? h(ClipboardDrawer, { onClose: () => setClipOpen(false), onToast: toast }) : null),
  h('div', { className: 'odk-status' },
    h('span', null, file ? kindLabel(kind) : '未选择文件'),
    pages > 0 ? h('span', null, `· ${page}/${pages} 页`) : null,
    missing.length > 0 ? h('span', {
      className: 'odk-warn', title: missing.join('、'),
    }, `· 缺字体 ${missing.length}`) : null,
    capabilities.office === false ? h('span', { className: 'odk-warn odk-hide-compact', title: '未找到 DSH Office/LibreOffice 引擎' }, '· Office 引擎不可用') : null,
    capabilities.pdfTools === false ? h('span', { className: 'odk-warn odk-hide-compact', title: '未找到 DSH 自带 Python + Pillow' }, '· PDF 页面工具不可用') : null,
    h('span', { className: 'odk-grow' }, busy || (textState && textState.eof === false ? '文本已截断显示' : ''))),
  busy ? h('div', { className: 'odk-busy', role: 'dialog', 'aria-modal': 'true', 'aria-label': busy },
    h('div', { className: 'odk-busy-label' }, h(Spinner), h('span', null, busy)),
    h('button', { type: 'button', className: 'odk-secondary', autoFocus: true, onClick: cancelBusy }, '取消')) : null,
  h(ToastStack, { items: toasts, onDismiss: (id) => setToasts(current => current.filter(item => item.id !== id)) }),
  moreAnchor ? h(PopupMenu, { anchor: moreAnchor, items: moreItems, onClose: () => setMoreAnchor(null) }) : null,
  presetAnchor ? h(PopupMenu, { anchor: presetAnchor, items: presetItems, onClose: () => setPresetAnchor(null) }) : null,
  modal && modal.type === 'extract' ? h(ExtractPagesModal, {
    file, onClose: () => setModal(null), onToast: toast, onDone: () => setRefreshTree(value => value + 1),
  }) : null,
  modal && modal.type === 'merge' ? h(MergePdfsModal, {
    file, onClose: () => setModal(null), onToast: toast, onDone: () => setRefreshTree(value => value + 1),
  }) : null,
  modal && modal.type === 'text' ? h(TextResultModal, {
    payload: modal, onClose: () => setModal(null), onToast: toast,
  }) : null)
}

function kindLabel(kind) {
  switch (kind) {
    case 'pdf': return 'PDF'
    case 'word': return 'Word'
    case 'slides': return 'PPT'
    case 'sheet': return '表格'
    case 'image': return '图片'
    case 'text': return '文本'
    default: return '文件'
  }
}

function imageSize(url) {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => resolve({ width: 0, height: 0 })
    image.src = url
  })
}
