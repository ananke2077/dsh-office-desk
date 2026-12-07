// Outputs written into the workspace. Names are unique, never overwrite, and
// stay under <workspace>/office-desk-out.

import { mkdir, writeFile, copyFile, stat, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'
import { httpError } from './errors.js'
import { resolveInside, relativeDisplay, sanitizeName, uniquePath } from './paths.js'

export const OUT_DIR = 'office-desk-out'

export function dshHome() {
  return process.env.DSH_HOME || path.join(homedir(), '.dsh')
}

export function tempRoot() {
  return path.join(dshHome(), 'office-desk', 'tmp')
}

export async function ensureDir(dir) {
  await mkdir(dir, { recursive: true })
}

export function outRoot(root) {
  return path.join(root, OUT_DIR)
}

/** `<root>/office-desk-out/<sub>`; sub is sanitized and confined. */
export async function ensureOut(root, sub = '') {
  const base = outRoot(root)
  const dir = sub ? resolveInside(base, sanitizeName(sub)) : base
  await ensureDir(dir)
  resolveInside(root, dir)
  return dir
}

/** First free directory name under base, appending -1, -2 ... when needed. */
export function uniqueDir(base, stem) {
  let candidate = path.join(base, stem)
  let index = 1
  while (existsSync(candidate)) {
    candidate = path.join(base, `${stem}-${index}`)
    index += 1
    if (index > 999) throw httpError(409, 'output-too-large', '同名输出过多，请清理输出目录。')
  }
  return candidate
}

/** Write bytes to a fresh path under the workspace output directory. */
export async function writeBufferOut(root, buffer, stem, ext, sub = '') {
  const dir = await ensureOut(root, sub)
  const target = uniquePath(dir, sanitizeName(stem), ext)
  await writeFile(target, buffer)
  const info = await stat(target)
  return { absolutePath: target, relativePath: relativeDisplay(root, target), bytes: info.size }
}

/** Copy an officeKit-owned output file into the workspace. */
export async function copyFileOut(root, sourcePath, stem, ext, sub = '') {
  const dir = await ensureOut(root, sub)
  const target = uniquePath(dir, sanitizeName(stem), ext)
  await copyFile(sourcePath, target)
  const info = await stat(target)
  return { absolutePath: target, relativePath: relativeDisplay(root, target), bytes: info.size }
}

/** Write one folder of PNG pages, returning every file written. */
export async function writeImageSet(root, images, stem) {
  const base = await ensureOut(root)
  const dir = uniqueDir(base, `${sanitizeName(stem)}-png-${timestampToken()}`)
  await mkdir(dir, { recursive: true })
  resolveInside(root, dir)
  const files = []
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index]
    const target = path.join(dir, `page-${String(index + 1).padStart(3, '0')}.png`)
    await writeFile(target, image.png)
    files.push({
      absolutePath: target,
      relativePath: relativeDisplay(root, target),
      bytes: image.png.byteLength,
      page: image.page ?? index + 1,
    })
  }
  return { directory: dir, relativeDirectory: relativeDisplay(root, dir), files }
}

/** A fresh scratch directory for PNGs consumed by the Python PDF writer. */
export async function makeTempDir() {
  const dir = path.join(tempRoot(), randomUUID())
  await mkdir(dir, { recursive: true })
  return dir
}

export async function removeDir(dir) {
  if (!dir) return
  try { await rm(dir, { recursive: true, force: true }) } catch { /* best effort */ }
}

export function timestampToken() {
  const now = new Date()
  const pad = value => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}
