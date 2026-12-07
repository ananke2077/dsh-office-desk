// Build the authorized source object officeKit needs: identity, version, and a
// deferred bounded read through the Session's file service.

import { httpError } from './errors.js'
import { statFile } from './files.js'
import { scopeOf } from './session.js'

export async function officeSource(resolved, requested, signal) {
  const stat = await statFile(resolved, requested, signal)
  const abs = stat.absolutePath
  const key = `${resolved.id}:${abs}`
  const source = {
    key,
    version: stat.version,
    ...(typeof stat.bytes === 'number' ? { bytes: stat.bytes } : {}),
    async read(readSignal, maxBytes) {
      const page = await resolved.ctx.workspaceFiles.readBytes(scopeOf(resolved), abs, {}, readSignal)
      if (!page || !(page.data instanceof Uint8Array)) {
        throw httpError(500, 'internal', '文件读取结果无效。')
      }
      if (Number.isFinite(maxBytes) && page.data.byteLength > maxBytes) {
        throw httpError(413, 'output-too-large', '源文件超过转换大小限制。')
      }
      return { bytes: page.data, version: page.version }
    },
  }
  return { stat, absolutePath: abs, key, source }
}
