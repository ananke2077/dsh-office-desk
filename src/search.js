// Search across the rendered preview DOM, including the PDF text layer.
//
// Kept free of `import`/`export` so the build script can concatenate it into the
// browser bundle factory; tests evaluate this file inside a Function with a
// stubbed DOM.
//
// PDF text layers split one visual line into many spans (and sometimes a word
// into several nodes) and are usually transparent / aria-hidden, so we ignore
// the generic chrome filters there and map matches back across nodes.

let lastFlatText = ''
let lastSeenText = 0

function flattenTextNodes(roots) {
  const list = Array.isArray(roots) ? roots : [roots]
  const segments = []
  let flat = ''
  let seen = 0
  const blocked = 'script, style, noscript, [aria-hidden="true"], [data-files-navigator-row], [data-sidebar-files], [data-files-navigator], [data-document-zoom-controls], [data-textpreview-path], [role="tablist"], [role="status"], button, input, select, textarea'
  const layerSelector = '[data-pdf-text]'
  const visit = (element) => {
    for (const child of element.childNodes || []) {
      if (child.nodeType === 3) {
        seen += 1
        const value = child.nodeValue
        if (!value || !value.trim()) continue
        const parent = child.parentElement
        if (!parent) continue
        const inPdfLayer = typeof parent.closest === 'function' && Boolean(parent.closest(layerSelector))
        if (!inPdfLayer) {
          if (parent.closest(blocked)) continue
          if (parent.getClientRects().length === 0) continue
        }
        const text = value.replace(/\u00a0/g, ' ')
        segments.push({ node: child, start: flat.length, length: text.length })
        flat += text
      } else if (child.nodeType === 1) {
        visit(child)
      }
    }
  }
  for (const root of list) visit(root)
  return { flat, segments, seen }
}

function segmentAt(segments, offset) {
  let low = 0
  let high = segments.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const seg = segments[mid]
    if (offset < seg.start) high = mid - 1
    else if (offset >= seg.start + seg.length) low = mid + 1
    else return seg
  }
  return null
}

function searchRanges(roots, query) {
  const needle = String(query || '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!roots || !needle) return []
  const { flat, segments, seen } = flattenTextNodes(roots)
  lastFlatText = flat
  lastSeenText = seen
  if (!segments.length) return []
  const haystack = flat.toLowerCase()
  const ranges = []
  let from = 0
  while (ranges.length < 400) {
    const at = haystack.indexOf(needle, from)
    if (at === -1) break
    const startSeg = segmentAt(segments, at)
    const endSeg = segmentAt(segments, at + needle.length - 1)
    if (startSeg && endSeg) {
      try {
        const range = document.createRange()
        range.setStart(startSeg.node, Math.min(at - startSeg.start, startSeg.length - 1))
        range.setEnd(endSeg.node, Math.min(at + needle.length - endSeg.start, endSeg.length))
        ranges.push(range)
      } catch { /* ignore malformed mapping */ }
    }
    from = at + Math.max(1, needle.length)
  }
  return ranges
}
