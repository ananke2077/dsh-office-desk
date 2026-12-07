// Office sidebar — Host half.
// Mounts one prefix route; all resources live for exactly this plugin lifetime.

import { LruCache } from './lib/cache.js'
import { createHandler } from './lib/routes.js'

export const inject = ['webServer', 'connection', 'sessions', 'workspaceFiles']

export function apply(ctx) {
  const cache = new LruCache()
  ctx.effect(() => {
    const dispose = ctx.webServer.register({
      kind: 'prefix',
      path: '/office-desk',
      handler: createHandler(ctx, cache),
    })
    return () => {
      try { dispose() } catch { /* already disposed */ }
      cache.clear()
    }
  }, 'office-desk: routes')
}
