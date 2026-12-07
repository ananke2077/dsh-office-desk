// Locate the Python + Pillow that ships with DSH and use it to assemble a PDF
// from page PNGs. This is only used for the image-based PDF tools.

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { httpError } from './errors.js'
import { dshHome, makeTempDir, removeDir } from './outputs.js'

const run = promisify(execFile)
const SCRIPT = path.join(import.meta.dirname, 'pdf-from-images.py')

let pythonPromise
let pythonFailure

function candidates() {
  const home = dshHome()
  const list = [
    process.env.DSH_PYTHON_EXECUTABLE,
    path.join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe'),
    path.join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'bin', 'python3'),
  ]
  const nodeExe = process.env.DSH_NODE_EXECUTABLE
  if (nodeExe) {
    const install = path.dirname(nodeExe)
    list.push(path.join(install, 'resources', 'runtime', 'primary-runtime', 'dependencies', 'python', 'python.exe'))
  }
  list.push('python', 'python3')
  return list.filter((value, index) => value && list.indexOf(value) === index)
}

async function probe(candidate) {
  await run(candidate, ['-c', 'import PIL; print(PIL.__version__)'], {
    timeout: 10_000,
    windowsHide: true,
    maxBuffer: 64 * 1024,
  })
}

async function discover() {
  for (const candidate of candidates()) {
    if (candidate !== 'python' && candidate !== 'python3' && !existsSync(candidate)) continue
    try {
      await probe(candidate)
      return candidate
    } catch {
      // Try the next candidate.
    }
  }
  throw httpError(503, 'pdf-tools-unavailable', '未找到带 Pillow 的 Python，PDF 页面提取/合并暂不可用。')
}

export function ensurePython() {
  if (pythonFailure && Date.now() - pythonFailure.at < 60_000) {
    return Promise.reject(pythonFailure.error)
  }
  if (!pythonPromise) {
    pythonPromise = discover().then((found) => {
      pythonFailure = undefined
      return found
    }).catch((error) => {
      pythonPromise = undefined
      pythonFailure = { at: Date.now(), error }
      throw error
    })
  }
  return pythonPromise
}

export async function pdfToolsAvailable() {
  try {
    await ensurePython()
    return true
  } catch {
    return false
  }
}

/**
 * Assemble one PDF from ordered PNG files.
 * @param {string[]} imagePaths absolute PNG paths in page order
 * @param {string} outputPath absolute output PDF path
 * @param {number} dpi resolution used for page sizing
 */
export async function imagesToPdf(imagePaths, outputPath, dpi, signal) {
  if (!Array.isArray(imagePaths) || imagePaths.length === 0) {
    throw httpError(400, 'bad-request', '没有可合成的页面。')
  }
  if (imagePaths.length > 500) {
    throw httpError(413, 'output-too-large', '一次最多合成 500 页。')
  }
  const python = await ensurePython()
  const dir = path.dirname(outputPath)
  const manifestPath = path.join(dir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify({
    images: imagePaths.map(file => ({ path: file })),
    output: outputPath,
    dpi: Number.isFinite(dpi) ? dpi : 150,
  }), 'utf8')

  try {
    const { stdout } = await run(python, [SCRIPT, manifestPath], {
      timeout: 180_000,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      ...(signal ? { signal } : {}),
    })
    const info = await stat(outputPath)
    if (!info.isFile() || info.size === 0) {
      throw httpError(500, 'render-failed', 'Python 没有生成有效的 PDF。')
    }
    return { bytes: info.size, stdout: String(stdout || '').trim() }
  } catch (error) {
    if (error && typeof error.status === 'number') throw error
    if (error && (error.name === 'AbortError' || error.code === 'ABORT_ERR')) {
      throw httpError(499, 'aborted', '合成已取消。')
    }
    const detail = String(error?.stderr || error?.message || '').trim().slice(0, 400)
    const wrapped = httpError(500, 'render-failed', `PDF 合成失败${detail ? `：${detail}` : '。'}`)
    wrapped.cause = error
    throw wrapped
  }
}

/** Scratch directory + the PNG files already written there. */
export async function makePdfScratch() {
  return makeTempDir()
}

export async function cleanupScratch(dir) {
  await removeDir(dir)
}

export async function readTextFile(filePath, maxBytes = 256 * 1024) {
  const raw = await readFile(filePath)
  const slice = raw.subarray(0, maxBytes)
  return { text: slice.toString('utf8'), truncated: raw.byteLength > maxBytes }
}
