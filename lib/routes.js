// The plugin's HTTP surface. Every route resolves the Session, pins the path
// inside its workspace, and returns one JSON envelope on failure.

import { spawn } from 'node:child_process'
import path from 'node:path'
import { httpError } from './errors.js'
import { absolutePath, kindOfPath, readBytes, readText, statFile, listDir } from './files.js'
import {
  sendBuffer, sendError, sendJson, readJson, requestRejection, stringParam,
} from './http.js'
import { mimeOf } from './kinds.js'
import { resolveSession } from './session.js'
import { officeKitOf, renderPage } from './render.js'
import { convertDocument, exportImages, extractPdfPages, mergePdfs } from './convert.js'
import { pdfToolsAvailable } from './python.js'
import { lookupWord } from './dictionary.js'
import { askModel, listAskModels } from './ask.js'
import { captureScreen, readCapture, isLocalRequest } from './capture.js'
import { listSessionFiles, saveSessionFiles, listSessionArchives, renameSessionArchive, deleteSessionArchive, createSessionArchiveCategory, moveSessionArchive, deleteSessionArchiveCategory } from './session-files.js'

export const BASE = '/office-desk'
const TIMEOUT_MS = 300_000

function sessionOf(ctx, value) {
  return resolveSession(ctx, stringParam(value, 'sessionId', 200))
}

function dpiOf(value, fallback = 144) {
  if (value === undefined || value === null || value === '') return fallback
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 72 || parsed > 300) {
    throw httpError(400, 'bad-request', 'DPI 需要在 72–300 之间。')
  }
  return parsed
}

function pageOf(value) {
  if (value === undefined || value === null || value === '') return 1
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 10000) {
    throw httpError(400, 'bad-request', '页码无效。')
  }
  return parsed
}

function signalFor(res) {
  const controller = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) controller.abort(new Error('client closed the request'))
  })
  return AbortSignal.any([controller.signal, AbortSignal.timeout(TIMEOUT_MS)])
}

function pageHeaders(rendered) {
  return {
    'x-odk-kind': rendered.kind,
    'x-odk-pages': String(rendered.pageCount || 0),
    'x-odk-width': String(rendered.width || 0),
    'x-odk-height': String(rendered.height || 0),
    'x-odk-dpi': String(rendered.dpi || 0),
    'x-odk-missing-fonts': encodeURIComponent(JSON.stringify(rendered.missingFonts || [])),
    'cache-control': 'private, max-age=30',
  }
}

function launch(filePath, mode) {
  if (process.platform === 'win32') {
    if (mode === 'explorer') {
      spawn('explorer.exe', ['/select,', filePath], { detached: true, stdio: 'ignore' }).unref()
    } else {
      // No cmd.exe / start: a file name may contain '&', which cmd would treat as a separator.
      spawn('rundll32.exe', ['url.dll,FileProtocolHandler', filePath], {
        detached: true, stdio: 'ignore',
      }).unref()
    }
    return
  }
  if (process.platform === 'darwin') {
    const args = mode === 'explorer' ? ['-R', filePath] : [filePath]
    spawn('open', args, { detached: true, stdio: 'ignore' }).unref()
    return
  }
  spawn('xdg-open', [mode === 'explorer' ? path.dirname(filePath) : filePath], {
    detached: true, stdio: 'ignore',
  }).unref()
}

export function createHandler(ctx, cache) {
  return async function handler(req, res) {
    try {
      const rejection = requestRejection(ctx, req)
      if (typeof rejection === 'number') {
        sendJson(res, rejection, { error: { code: 'unauthorized', message: '未授权。' } })
        return
      }
      const url = new URL(req.url || '/', 'http://localhost')
      const route = url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length) || '/' : ''
      const signal = signalFor(res)

      if (route === '/api/capabilities' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        sendJson(res, 200, {
          office: Boolean(officeKitOf(ctx)),
          pdfTools: await pdfToolsAvailable(),
          platform: process.platform,
          limits: {
            dpiMin: 72, dpiMax: 300, maxExportPages: 100, maxMergeFiles: 20, maxMergePages: 200,
          },
        })
        return
      }

      if (route === '/api/dict' && req.method === 'GET') {
        const word = stringParam(url.searchParams.get('word'), 'word', 80)
        sendJson(res, 200, await lookupWord(word, signal))
        return
      }

      if (route === '/api/ask' && req.method === 'POST') {
        const body = await readJson(req, 9 * 1024 * 1024)
        const resolved = sessionOf(ctx, body.sessionId)
        sendJson(res, 200, await askModel(ctx, resolved, body, signal))
        return
      }

      if (route === '/api/ask-models' && req.method === 'GET') {
        sendJson(res, 200, await listAskModels(ctx))
        return
      }

      if (route === '/api/capture' && req.method === 'POST') {
        sendJson(res, 200, await captureScreen(req, signal))
        return
      }

      if (route === '/api/capture' && req.method === 'GET') {
        if (!isLocalRequest(req)) throw httpError(403, 'capture-local-only', '只能从本机读取截图。')
        const captured = await readCapture(url.searchParams.get('id'))
        sendBuffer(res, captured.data, 'image/png', { 'cache-control': 'no-store' })
        return
      }

      if (route === '/api/session-files' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        sendJson(res, 200, await listSessionFiles(ctx, resolved, signal))
        return
      }

      if (route === '/api/save-session-files' && req.method === 'POST') {
        const body = await readJson(req, 2 * 1024 * 1024)
        const resolved = sessionOf(ctx, body.sessionId)
        const paths = Array.isArray(body.paths) ? body.paths.map(value => stringParam(value, 'paths[]')) : undefined
        sendJson(res, 200, await saveSessionFiles(ctx, resolved, paths, signal))
        return
      }

      if (route === '/api/session-archive' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        sendJson(res, 200, await listSessionArchives(resolved))
        return
      }

      if (route === '/api/rename-session-archive' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        sendJson(res, 200, await renameSessionArchive(resolved, {
          manifestRelativePath: stringParam(body.manifestRelativePath, 'manifestRelativePath', 2000),
          savedRelative: stringParam(body.savedRelative, 'savedRelative', 2000),
          alias: typeof body.alias === 'string' ? body.alias : '',
        }))
        return
      }

      if (route === '/api/delete-session-archive' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        sendJson(res, 200, await deleteSessionArchive(resolved, {
          manifestRelativePath: stringParam(body.manifestRelativePath, 'manifestRelativePath', 2000),
          savedRelative: stringParam(body.savedRelative, 'savedRelative', 2000),
        }))
        return
      }

      if (route === '/api/session-archive-category' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        sendJson(res, 200, await createSessionArchiveCategory(resolved, stringParam(body.name, 'name', 120)))
        return
      }

      if (route === '/api/delete-session-archive-category' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        sendJson(res, 200, await deleteSessionArchiveCategory(resolved, stringParam(body.name, 'name', 120)))
        return
      }

      if (route === '/api/move-session-archive' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        sendJson(res, 200, await moveSessionArchive(resolved, {
          manifestRelativePath: stringParam(body.manifestRelativePath, 'manifestRelativePath', 2000),
          savedRelative: stringParam(body.savedRelative, 'savedRelative', 2000),
          category: typeof body.category === 'string' ? body.category : '',
        }))
        return
      }

      if (route === '/api/tree' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        const requested = url.searchParams.get('path') || '.'
        const listing = await listDir(resolved, requested, signal)
        sendJson(res, 200, { path: listing.path, entries: listing.entries, truncated: listing.truncated })
        return
      }

      if (route === '/api/page' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        const requested = stringParam(url.searchParams.get('path'), 'path')
        const page = pageOf(url.searchParams.get('page'))
        const dpi = dpiOf(url.searchParams.get('dpi'))
        const rendered = await renderPage(resolved, requested, page, dpi, cache, signal)
        sendBuffer(res, rendered.png, 'image/png', pageHeaders(rendered))
        return
      }

      if (route === '/api/text' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        const requested = stringParam(url.searchParams.get('path'), 'path')
        const kind = kindOfPath(requested)
        if (kind !== 'text') throw httpError(415, 'unsupported', '这个文件不是文本预览类型。')
        const page = await readText(resolved, requested, signal)
        sendJson(res, 200, { text: page.text, lines: page.lines, eof: page.eof })
        return
      }

      if (route === '/api/raw' && req.method === 'GET') {
        const resolved = sessionOf(ctx, url.searchParams.get('sessionId'))
        const requested = stringParam(url.searchParams.get('path'), 'path')
        const kind = kindOfPath(requested)
        if (kind !== 'image') throw httpError(415, 'unsupported', '这个文件不是图片。')
        const bytes = await readBytes(resolved, requested, signal)
        sendBuffer(res, Buffer.from(bytes.data), mimeOf(requested))
        return
      }

      if (route === '/api/convert' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        const requested = stringParam(body.path, 'path')
        const format = body.format === 'txt' ? 'txt' : 'pdf'
        sendJson(res, 200, await convertDocument(resolved, requested, format, signal))
        return
      }

      if (route === '/api/export' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        const requested = stringParam(body.path, 'path')
        const selection = body.selection === 'all' ? 'all' : 'current'
        sendJson(res, 200, await exportImages(
          resolved, requested, selection, pageOf(body.page), dpiOf(body.dpi, 150), signal, cache,
        ))
        return
      }

      if (route === '/api/extract-pages' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        const requested = stringParam(body.path, 'path')
        const range = stringParam(body.range, 'range', 200)
        sendJson(res, 200, await extractPdfPages(
          resolved, requested, range, dpiOf(body.dpi, 150), signal, cache,
        ))
        return
      }

      if (route === '/api/merge' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        if (!Array.isArray(body.paths)) throw httpError(400, 'bad-request', 'paths 需要是数组。')
        const paths = body.paths.map((value) => stringParam(value, 'paths[]'))
        sendJson(res, 200, await mergePdfs(resolved, paths, dpiOf(body.dpi, 150), signal, cache))
        return
      }

      if (route === '/api/reveal' && req.method === 'POST') {
        const body = await readJson(req)
        const resolved = sessionOf(ctx, body.sessionId)
        const requested = stringParam(body.path, 'path')
        const mode = body.mode === 'open' ? 'open' : 'explorer'
        const stat = await statFile(resolved, requested, signal)
        const abs = absolutePath(resolved, stat.absolutePath)
        launch(abs, mode)
        sendJson(res, 200, { ok: true, mode })
        return
      }

      sendJson(res, 404, { error: { code: 'not-found', message: '未知接口。' } })
    } catch (error) {
      sendError(res, error)
    }
  }
}
