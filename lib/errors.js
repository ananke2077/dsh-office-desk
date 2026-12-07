// Error helpers: every route failure becomes one JSON envelope the panel can show.

/** An error with an HTTP status and a stable machine code. */
export function httpError(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.expose = true
  return error
}

const OFFICE_STATUS = {
  'unavailable': [503, 'office-unavailable', 'Office 引擎不可用，Word/PPT 预览与转换暂时无法使用。'],
  'timeout': [504, 'timeout', 'Office 转换超时，请稍后重试或换一份文件。'],
  'output-too-large': [413, 'output-too-large', '结果超出大小或页数限制，请减少页数或降低 DPI。'],
  'input-too-large': [413, 'output-too-large', '源文件超过大小限制。'],
  'invalid-document': [415, 'unsupported', '无法解析这份文档，文件可能已损坏或格式不受支持。'],
  'unsupported-format': [415, 'unsupported', '不支持这种文件格式。'],
  'invalid-request': [400, 'render-failed', '渲染参数不被接受，请换一页或降低 DPI。'],
  'invalid-output': [500, 'render-failed', '转换结果无效。'],
  'source-changed': [409, 'file-changed', '文件在操作过程中发生变化，请刷新后重试。'],
  'failed': [500, 'render-failed', '文档处理失败，请查看 DSH 日志了解详情。'],
}

/** Map arbitrary thrown values (officeKit errors, aborts, fs errors) to an HTTP error. */
export function asHttpError(error) {
  if (error && typeof error.status === 'number') return error
  if (error && (error.name === 'AbortError' || error.code === 'ABORT_ERR')) {
    return httpError(499, 'aborted', '请求已取消。')
  }
  const office = error && typeof error.code === 'string' ? OFFICE_STATUS[error.code] : undefined
  if (office) return httpError(office[0], office[1], office[2])
  if (error && typeof error.code === 'string' && (error.code.startsWith('document-render/') || error.code.startsWith('office'))) {
    return httpError(500, 'render-failed', '文档处理失败，请查看 DSH 日志了解详情。')
  }
  const mapped = httpError(500, 'internal', '插件内部错误，请查看 DSH 日志。')
  mapped.cause = error
  return mapped
}
