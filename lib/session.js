// Resolve the browser's Session id into an authorized workspace root.
// The client can only name a Session; it never supplies a root path.

import path from 'node:path'
import { httpError } from './errors.js'

/**
 * @returns {{ session: object, id: string, root: string }}
 */
export function resolveSession(ctx, sessionId) {
  if (typeof sessionId !== 'string' || sessionId.length === 0) {
    throw httpError(400, 'bad-request', '缺少 sessionId。')
  }
  const sessions = ctx.get ? ctx.get('sessions') : ctx.sessions
  if (!sessions || typeof sessions.get !== 'function') {
    throw httpError(503, 'internal', '会话服务不可用。')
  }
  const session = sessions.get(sessionId)
  if (!session) throw httpError(404, 'session-not-found', '会话不存在或已经关闭。')

  let root
  const workingDirectory = ctx.get ? ctx.get('workingDirectory') : undefined
  if (workingDirectory && typeof workingDirectory.get === 'function') {
    try { root = workingDirectory.get(session) } catch { root = undefined }
  }
  if (!root) root = session.header?.cwd
  if (typeof root !== 'string' || !path.isAbsolute(root)) {
    throw httpError(400, 'workspace-not-found', '这个会话没有绝对路径工作目录。')
  }
  return { ctx, session, id: sessionId, root: path.resolve(root) }
}

export function scopeOf(resolved) {
  return { sessionId: resolved.id, workspaceRoot: resolved.root }
}
