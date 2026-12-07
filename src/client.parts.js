// Reusable panels: file navigator, searchable text, clipboard drawer, modals.

function Portal({ children }) {
  if (typeof document === 'undefined') return null
  return ReactDOM.createPortal(h('div', { className: 'odk-portal' }, children), document.body)
}

function stop(event) {
  event.stopPropagation()
}

// ---------------------------------------------------------------------------
// File navigator (one directory at a time, lazy, filtered by name)
// ---------------------------------------------------------------------------

function FileTree({ sessionId, initialDir, activePath, onPick, refreshTick, onToast }) {
  const [cwd, setCwd] = useState(initialDir || '')
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [filter, setFilter] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => { setCwd(initialDir || '') }, [initialDir])

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    setLoading(true)
    setError(null)
    getJson('/api/tree', { sessionId, path: cwd || '.' }, controller.signal)
      .then((data) => {
        if (!alive) return
        const list = Array.isArray(data?.entries) ? data.entries.slice() : []
        list.sort((a, b) => {
          if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
          return String(a.name).localeCompare(String(b.name), 'zh-Hans-CN')
        })
        setEntries(list)
      })
      .catch((err) => {
        if (!alive || err?.name === 'AbortError') return
        setError(err.message || '读取目录失败')
        setEntries([])
      })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false; controller.abort() }
  }, [sessionId, cwd, refreshTick, reloadTick])

  const visible = useMemo(() => {
    const query = filter.trim().toLowerCase()
    if (!query) return entries
    return entries.filter(entry => String(entry.name).toLowerCase().includes(query))
  }, [entries, filter])

  const crumbs = useMemo(() => {
    const parts = String(cwd || '').replace(/\\/g, '/').split('/').filter(Boolean)
    return parts
  }, [cwd])

  const activeKey = String(activePath || '').replace(/\\/g, '/')

  function openEntry(entry) {
    if (entry.type === 'directory') {
      setCwd(joinPath(cwd, entry.name))
      setFilter('')
      return
    }
    if (entry.type !== 'file') {
      if (onToast) onToast('warn', '这不是普通文件。')
      return
    }
    onPick(joinPath(cwd, entry.name))
  }

  return h('div', { className: 'odk-tree' },
    h('div', { className: 'odk-treehead' },
      h('button', {
        type: 'button', className: 'odk-btn', title: '工作区根目录',
        onClick: () => { setCwd(''); setFilter('') },
      }, h(Icon, { name: 'folder', size: 15 })),
      h('button', {
        type: 'button',
        className: 'odk-crumbs',
        title: cwd ? `工作区 / ${cwd}（点击回到根目录）` : '工作区根目录',
        'aria-label': '回到工作区根目录',
        onClick: () => setCwd(''),
      }, cwd ? `工作区 / ${cwd}` : '工作区根目录'),
      h('input', {
        className: 'odk-input',
        style: { flex: '0 1 90px', height: 22 },
        placeholder: '筛选文件',
        value: filter,
        onChange: event => setFilter(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Escape') { event.preventDefault(); setFilter('') } },
        'aria-label': '按文件名筛选',
      }),
      filter ? h('button', {
        type: 'button', className: 'odk-btn', title: '退出筛选', 'aria-label': '退出筛选',
        onClick: () => setFilter(''),
      }, h(Icon, { name: 'close', size: 13 })) : null),
    h('div', { className: 'odk-list' },
      loading && entries.length === 0 ? h('div', { className: 'odk-empty' }, h(Spinner), h('span', null, '读取目录…'))
        : error ? h('div', { className: 'odk-empty' },
          h('div', { className: 'odk-errtext' }, error),
          h('button', { type: 'button', className: 'odk-secondary', onClick: () => setReloadTick(value => value + 1) }, '重试'))
          : null,
      !error && cwd ? h('div', {
        className: 'odk-row dir', role: 'button', tabIndex: 0,
        onClick: () => setCwd(parentPath(cwd)),
        onKeyDown: event => { if (event.key === 'Enter') setCwd(parentPath(cwd)) },
      }, h('span', { className: 'odk-badge' }, '..'), h('span', { className: 'odk-name' }, '上一级')) : null,
      !error && visible.map((entry) => {
        const path = joinPath(cwd, entry.name)
        const kind = entry.type === 'directory' ? 'other' : kindOf(entry.name)
        return h('div', {
          key: `${entry.type}:${entry.name}`,
          className: cx('odk-row', entry.type === 'directory' && 'dir', path === activeKey && 'active'),
          role: 'button', tabIndex: 0,
          title: path,
          onClick: () => openEntry(entry),
          onKeyDown: (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openEntry(entry) } },
        },
        entry.type === 'directory'
          ? h('span', { className: 'odk-badge', style: { color: 'var(--odk-brand)' } }, 'DIR')
          : h(FileBadge, { kind, name: entry.name }),
        h('span', { className: 'odk-name' }, entry.name),
        entry.type === 'file' && entry.size !== undefined ? h('span', { className: 'odk-size' }, fmtBytes(entry.size)) : null)
      }),
      !error && !loading && visible.length === 0 ? h('div', { className: 'odk-empty' },
        h('span', null, filter ? '没有匹配的文件。' : '这个目录是空的。')) : null))
}

// ---------------------------------------------------------------------------
// Searchable text with a right-click menu
// ---------------------------------------------------------------------------

function findMatches(text, query) {
  const needle = String(query || '').toLowerCase()
  if (!needle) return []
  const haystack = String(text || '').toLowerCase()
  const matches = []
  let position = haystack.indexOf(needle)
  while (position >= 0 && matches.length < 500) {
    matches.push({ start: position, end: position + needle.length })
    position = haystack.indexOf(needle, position + Math.max(1, needle.length))
  }
  return matches
}

function renderMarked(text, matches, active) {
  if (!matches.length) return [text]
  const nodes = []
  let position = 0
  matches.forEach((match, index) => {
    if (match.start > position) nodes.push(text.slice(position, match.start))
    nodes.push(h('mark', {
      key: `m-${index}`,
      className: cx('odk-mark', index === active && 'on'),
      'data-odk-mark': index,
    }, text.slice(match.start, match.end)))
    position = match.end
  })
  if (position < text.length) nodes.push(text.slice(position))
  return nodes
}

function TextMenu({ x, y, text, onClose, onToast }) {
  const [position, setPosition] = useState({ left: x, top: y })
  useEffect(() => {
    const left = clamp(x, 8, Math.max(8, window.innerWidth - 190))
    const top = clamp(y, 8, Math.max(8, window.innerHeight - 150))
    setPosition({ left, top })
  }, [x, y])
  useEffect(() => {
    const onDown = (event) => { if (!event.target.closest('.odk-floating')) onClose() }
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  const word = String(text || '').trim()
  if (!word) return null
  return h(Portal, null, h('div', {
    className: 'odk-floating', style: { left: position.left, top: position.top },
    onMouseDown: stop,
  },
  h('button', {
    type: 'button', className: 'odk-menuitem',
    onClick: () => { onClose(); copyText(word).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制。' : '复制失败。')) },
  }, h(Icon, { name: 'copy', size: 15 }), '复制'),
  h('button', {
    type: 'button', className: 'odk-menuitem',
    onClick: () => { onClose(); openDictionary(word) },
  }, h(Icon, { name: 'book', size: 15 }), '查词典'),
  h('button', {
    type: 'button', className: 'odk-menuitem',
    onClick: () => { onClose(); addClip(word); onToast('ok', '已存入剪贴板。') },
  }, h(Icon, { name: 'clipboard', size: 15 }), '存入剪贴板')))
}

function SearchableText({ text, fontSize, searchOpen, onCloseSearch, onToast, autoFocus }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [menu, setMenu] = useState(null)
  const inputRef = useRef(null)
  const preRef = useRef(null)
  const matches = useMemo(() => findMatches(text, query), [text, query])

  useEffect(() => { setActive(0) }, [query, text])
  useEffect(() => {
    if (!searchOpen) return
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [searchOpen])
  useEffect(() => {
    if (!matches.length) return
    const mark = preRef.current?.querySelector(`[data-odk-mark="${active}"]`)
    if (mark && typeof mark.scrollIntoView === 'function') mark.scrollIntoView({ block: 'center' })
  }, [active, matches])

  function step(direction) {
    if (!matches.length) return
    setActive(current => (current + direction + matches.length) % matches.length)
  }

  function onContextMenu(event) {
    const selection = window.getSelection()
    const selected = selection ? selection.toString().trim() : ''
    if (!selected) return
    const anchor = selection.anchorNode
    const element = anchor && (anchor.nodeType === 1 ? anchor : anchor.parentElement)
    if (!element || !preRef.current?.contains(element)) return
    event.preventDefault()
    setMenu({ x: event.clientX, y: event.clientY, text: selected })
  }

  return h('div', { className: 'odk-textwrap' },
    searchOpen ? h('div', { className: 'odk-searchbar' },
      h('input', {
        ref: inputRef,
        className: 'odk-input',
        placeholder: '在文本中查找',
        value: query,
        onChange: event => setQuery(event.target.value),
        onKeyDown: (event) => {
          if (event.key === 'Enter') { event.preventDefault(); step(event.shiftKey ? -1 : 1) }
          if (event.key === 'Escape') { event.preventDefault(); if (onCloseSearch) onCloseSearch() }
        },
        'aria-label': '查找文本',
      }),
      h('span', { className: 'odk-count' }, `${matches.length ? active + 1 : 0}/${matches.length}`),
      h('button', { type: 'button', className: 'odk-btn', title: '上一个 (Shift+Enter)', onClick: () => step(-1), disabled: !matches.length }, h(Icon, { name: 'up', size: 14 })),
      h('button', { type: 'button', className: 'odk-btn', title: '下一个 (Enter)', onClick: () => step(1), disabled: !matches.length }, h(Icon, { name: 'chevronDown', size: 14 })),
      onCloseSearch ? h('button', { type: 'button', className: 'odk-btn', title: '关闭查找', onClick: onCloseSearch }, h(Icon, { name: 'close', size: 14 })) : null) : null,
    h('pre', {
      ref: preRef,
      className: 'odk-text',
      style: fontSize ? { fontSize: `${fontSize}px` } : undefined,
      onContextMenu,
      onMouseUp: () => { /* selection pill is installed globally */ },
    }, renderMarked(text, matches, active)),
    menu ? h(TextMenu, {
      x: menu.x, y: menu.y, text: menu.text,
      onClose: () => setMenu(null), onToast,
    }) : null)
}

// ---------------------------------------------------------------------------
// Clipboard drawer
// ---------------------------------------------------------------------------

function ClipboardDrawer({ onClose, onToast }) {
  const items = useClips()
  const [query, setQuery] = useState('')
  const [menu, setMenu] = useState(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const paused = prefs.clipboardPaused

  function clearHistory() {
    if (!confirmClear) {
      setConfirmClear(true)
      onToast('warn', '再点一次「清空」确认。')
      window.setTimeout(() => setConfirmClear(false), 3000)
      return
    }
    setConfirmClear(false)
    clearClips()
    onToast('ok', '已清空剪贴板历史。')
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return items
    return items.filter(item => item.text.toLowerCase().includes(needle))
  }, [items, query])

  async function addFromSystem() {
    try {
      const text = await navigator.clipboard.readText()
      if (!text || !text.trim()) { onToast('warn', '系统剪贴板里没有文本。'); return }
      addClip(text)
      onToast('ok', '已加入剪贴板历史。')
    } catch {
      onToast('err', '读取系统剪贴板失败，请检查浏览器权限。')
    }
  }

  return h('div', { className: 'odk-drawer' },
    h('div', { className: 'odk-drawerhead' },
      h(Icon, { name: 'clipboard', size: 16 }),
      h('div', { className: 'odk-drawertitle' }, `剪贴板${items.length ? ` · ${items.length}` : ''}`),
      h('button', {
        type: 'button', className: cx('odk-btn', paused && 'on'), title: paused ? '恢复捕获' : '暂停捕获',
        onClick: () => { setClipboardPaused(!paused); onToast('ok', paused ? '已恢复复制捕获。' : '已暂停复制捕获。') },
      }, h(Icon, { name: paused ? 'play' : 'pause', size: 14 })),
      h('button', {
        type: 'button', className: 'odk-btn', title: '从系统剪贴板添加', onClick: addFromSystem,
      }, h(Icon, { name: 'plus', size: 15 })),
      h('button', {
        type: 'button', className: 'odk-btn', title: confirmClear ? '再次点击确认清空' : '清空', 'aria-label': '清空剪贴板历史', disabled: !items.length,
        onClick: clearHistory,
      }, h(Icon, { name: 'trash', size: 14 })),
      h('button', { type: 'button', className: 'odk-btn', title: '关闭', 'aria-label': '关闭剪贴板', onClick: onClose }, h(Icon, { name: 'close', size: 14 }))),
    h('div', { style: { padding: '6px 8px 0' } },
      h('input', {
        className: 'odk-input', placeholder: '搜索剪贴板', value: query,
        onChange: event => setQuery(event.target.value),
        onKeyDown: (event) => { if (event.key === 'Escape') onClose() },
        'aria-label': '搜索剪贴板',
      })),
    h('div', { className: 'odk-hint', style: { padding: '4px 9px 0' } }, '复制文本会自动记录在本机；可暂停或清空。'),
    h('div', { className: 'odk-drawerbody' },
      visible.length === 0 ? h('div', { className: 'odk-empty' },
        h(Icon, { name: 'clipboard', size: 22 }),
        h('span', null, items.length ? '没有匹配的条目。' : '复制任意文字后会自动出现在这里。')) : null,
      visible.map(item => h('div', {
        key: item.id,
        className: cx('odk-clip', item.pinned && 'pinned'),
        title: '点击复制',
        role: 'button',
        tabIndex: 0,
        'aria-label': `复制剪贴板内容：${item.text.slice(0, 40)}`,
        onClick: () => { copyText(item.text).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制。' : '复制失败。')) },
        onKeyDown: (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            copyText(item.text).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制。' : '复制失败。'))
          }
        },
        onContextMenu: (event) => {
          event.preventDefault()
          setMenu({ x: event.clientX, y: event.clientY, text: item.text })
        },
      },
      h('div', { className: 'odk-cliptext' }, item.text.slice(0, 400)),
      h('div', { className: 'odk-clipfoot' },
        h('span', { className: 'odk-grow' }, fmtTime(item.time)),
        h('button', {
          type: 'button', className: 'odk-iconbtn', title: item.pinned ? '取消置顶' : '置顶',
          onClick: (event) => { stop(event); togglePin(item.id) },
        }, h(Icon, { name: 'pin', size: 13 })),
        h('button', {
          type: 'button', className: 'odk-iconbtn', title: '删除',
          onClick: (event) => { stop(event); removeClip(item.id) },
        }, h(Icon, { name: 'trash', size: 13 })))))),
    menu ? h(TextMenu, { x: menu.x, y: menu.y, text: menu.text, onClose: () => setMenu(null), onToast }) : null)
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------

function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return h(Portal, null, h('div', {
    className: 'odk-overlay',
    onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() },
  },
  h('div', { className: 'odk-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: wide ? { width: 'min(760px, 96vw)' } : undefined, onMouseDown: stop },
    h('div', { className: 'odk-modalhead' },
      h('div', { className: 'odk-modaltitle' }, title),
      h('button', { type: 'button', className: 'odk-btn', title: '关闭', 'aria-label': '关闭', onClick: onClose }, h(Icon, { name: 'close', size: 15 }))),
    h('div', { className: 'odk-modalbody' }, children),
    footer ? h('div', { className: 'odk-modalfoot' }, footer) : null)))
}

function ExtractPagesModal({ file, onClose, onToast, onDone }) {
  const [range, setRange] = useState('')
  const [dpi, setDpi] = useState(150)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)
  const controllerRef = useRef(null)

  useEffect(() => { const timer = window.setTimeout(() => inputRef.current?.focus(), 40); return () => window.clearTimeout(timer) }, [])
  useEffect(() => () => { if (controllerRef.current) controllerRef.current.abort() }, [])

  function close() {
    if (controllerRef.current) controllerRef.current.abort()
    onClose()
  }

  async function run() {
    if (busy) return
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const data = await postJson('/api/extract-pages', {
        sessionId: file.sessionId, path: file.path, range, dpi,
      }, controller.signal)
      onToast('ok', `已生成 ${data.pages} 页 PDF：${data.relativePath}`)
      if (onDone) onDone()
      onClose()
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || '提取失败')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }

  return h(Modal, {
    title: '提取 PDF 页面', onClose: close,
    footer: [
      h('button', { key: 'c', type: 'button', className: 'odk-secondary', onClick: close }, busy ? '取消请求' : '取消'),
      h('button', { key: 'r', type: 'button', className: 'odk-primary', onClick: run, disabled: busy || !range.trim() }, busy ? '生成中…' : '生成 PDF'),
    ],
  },
  h('div', { className: 'odk-field' },
    h('label', { className: 'odk-label', htmlFor: 'odk-extract-range' }, '页码（支持 1-3,5）'),
    h('input', {
      id: 'odk-extract-range',
      ref: inputRef, className: 'odk-input', value: range, placeholder: '例如 1-3,5',
      onChange: event => setRange(event.target.value),
      onKeyDown: (event) => { if (event.key === 'Enter' && range.trim() && !busy) run() },
    })),
  h('div', { className: 'odk-field' },
    h('label', { className: 'odk-label', htmlFor: 'odk-extract-dpi' }, '渲染 DPI'),
    h('select', { id: 'odk-extract-dpi', className: 'odk-input', value: dpi, onChange: event => setDpi(Number(event.target.value)) },
      [120, 150, 200, 250].map(value => h('option', { key: value, value }, `${value} DPI`)))),
  h('div', { className: 'odk-hint' }, '页面会按图像合成新 PDF：外观保留，但文字不可选、体积略大。'),
  error ? h('div', { className: 'odk-errtext', style: { marginTop: 8 } }, error) : null)
}

function MergePdfsModal({ file, onClose, onToast, onDone }) {
  const [entries, setEntries] = useState([])
  const [selected, setSelected] = useState(() => new Set(file ? [file.path] : []))
  const [dpi, setDpi] = useState(150)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const controllerRef = useRef(null)
  const directory = dirname(file?.path || '')

  useEffect(() => () => { if (controllerRef.current) controllerRef.current.abort() }, [])

  function close() {
    if (controllerRef.current) controllerRef.current.abort()
    onClose()
  }

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    getJson('/api/tree', { sessionId: file.sessionId, path: directory || '.' }, controller.signal)
      .then((data) => {
        const pdfs = (data.entries || [])
          .filter(entry => entry.type === 'file' && /\.pdf$/i.test(entry.name))
          .map(entry => joinPath(directory, entry.name))
        setEntries(pdfs)
        setSelected(new Set(pdfs.includes(file.path) ? [file.path] : (pdfs[0] ? [pdfs[0]] : [])))
      })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message || '读取目录失败') })
      .finally(() => setLoading(false))
    return () => controller.abort()
  }, [file.sessionId, directory])

  function toggle(path) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  async function run() {
    const paths = entries.filter(path => selected.has(path))
    if (paths.length < 2) { setError('至少选择两个 PDF。'); return }
    if (busy) return
    const controller = new AbortController()
    controllerRef.current = controller
    setBusy(true)
    setError(null)
    try {
      const data = await postJson('/api/merge', { sessionId: file.sessionId, paths, dpi }, controller.signal)
      onToast('ok', `已合并 ${data.files} 个 PDF（${data.pages} 页）：${data.relativePath}`)
      if (onDone) onDone()
      onClose()
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || '合并失败')
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null
      setBusy(false)
    }
  }

  return h(Modal, {
    title: '合并 PDF', onClose: close,
    footer: [
      h('span', { key: 'n', className: 'odk-hint', style: { marginRight: 'auto' } }, `已选 ${entries.filter(path => selected.has(path)).length} / ${entries.length}`),
      h('button', { key: 'c', type: 'button', className: 'odk-secondary', onClick: close }, busy ? '取消请求' : '取消'),
      h('button', { key: 'r', type: 'button', className: 'odk-primary', onClick: run, disabled: busy || selected.size < 2 }, busy ? '合并中…' : '合并'),
    ],
  },
  h('div', { className: 'odk-hint', style: { marginBottom: 8 } }, `目录：${directory || '工作区根目录'}`),
  loading ? h('div', { className: 'odk-empty' }, h(Spinner), h('span', null, '读取 PDF 列表…'))
    : entries.length === 0 ? h('div', { className: 'odk-empty' }, '这个目录里没有 PDF。')
      : h('div', { className: 'odk-checklist' }, entries.map(path => h('label', { key: path, className: 'odk-checkrow' },
        h('input', { type: 'checkbox', checked: selected.has(path), onChange: () => toggle(path) }),
        h(FileBadge, { kind: 'pdf', name: basename(path) }),
        h('span', { style: { flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, basename(path))))),
  h('div', { className: 'odk-field', style: { marginTop: 12 } },
    h('label', { className: 'odk-label', htmlFor: 'odk-merge-dpi' }, '渲染 DPI'),
    h('select', { id: 'odk-merge-dpi', className: 'odk-input', value: dpi, onChange: event => setDpi(Number(event.target.value)) },
      [120, 150, 200, 250].map(value => h('option', { key: value, value }, `${value} DPI`)))),
  h('div', { className: 'odk-hint' }, '合并结果按列表顺序拼页；图像版，文字不可选。'),
  error ? h('div', { className: 'odk-errtext', style: { marginTop: 8 } }, error) : null)
}

function TextResultModal({ payload, onClose, onToast }) {
  const text = payload?.text || ''
  return h(Modal, {
    title: payload?.title || '提取文字', onClose, wide: true,
    footer: [
      h('span', { key: 'p', className: 'odk-hint', style: { marginRight: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, payload?.path || ''),
      h('button', {
        key: 'c', type: 'button', className: 'odk-secondary',
        onClick: () => copyText(text).then(ok => onToast(ok ? 'ok' : 'err', ok ? '已复制全文。' : '复制失败。')),
      }, '复制全文'),
      h('button', { key: 'x', type: 'button', className: 'odk-primary', onClick: onClose }, '关闭'),
    ],
  }, h('div', { style: { height: 'min(56vh, 520px)', display: 'flex' } },
    h(SearchableText, { text, fontSize: 13, searchOpen: true, onToast })))
}

// ---------------------------------------------------------------------------
// Selection pill: dictionary for any selectable text inside the right sidebar
// ---------------------------------------------------------------------------

function SelectionPill() {
  const selection = useSelection()
  if (!selection.visible || !selection.text) return null
  return h('button', {
    type: 'button',
    className: 'odk-pill odk-portal',
    style: { left: `${selection.x}px`, top: `${selection.y}px`, pointerEvents: 'auto' },
    title: '查词典',
    onMouseDown: (event) => event.preventDefault(),
    onClick: () => { openDictionary(selection.text); hideSelection() },
  }, h(Icon, { name: 'book', size: 14 }), '查词')
}
