// Small LRU used for rendered page PNGs. officeKit already caches conversions,
// but painting one page again for the same zoom bucket is pure waste.

export class LruCache {
  constructor(maxEntries = 64, maxBytes = 48 * 1024 * 1024) {
    this.maxEntries = maxEntries
    this.maxBytes = maxBytes
    this.bytes = 0
    this.map = new Map()
  }

  get(key) {
    const hit = this.map.get(key)
    if (!hit) return undefined
    this.map.delete(key)
    this.map.set(key, hit)
    return hit.value
  }

  set(key, value, size) {
    const weight = Number.isFinite(size) && size > 0 ? size : 1
    const existing = this.map.get(key)
    if (existing) {
      this.bytes -= existing.size
      this.map.delete(key)
    }
    while (this.map.size > 0 && (this.map.size >= this.maxEntries || this.bytes + weight > this.maxBytes)) {
      const oldest = this.map.keys().next().value
      const dropped = this.map.get(oldest)
      this.map.delete(oldest)
      this.bytes -= dropped.size
    }
    if (weight > this.maxBytes) return
    this.map.set(key, { value, size: weight })
    this.bytes += weight
  }

  clear() {
    this.map.clear()
    this.bytes = 0
  }
}
