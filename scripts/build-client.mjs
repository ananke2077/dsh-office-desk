// Build dist/client.js from the hand-written sources. No esbuild, no npm
// dependencies: the sources are concatenated inside the host ModuleLoader
// closure and validated against the browser bundle contract.

import { readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const PLUGIN_ID = pkg.name

const SOURCES = [
  'src/client.js',
  'src/floating.js',
]

const CLIENT_EXTERNALS = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime']

const banner = `window.__ModuleLoader__.load({
  id: ${JSON.stringify(PLUGIN_ID)},
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
`
const footer = `
    return module.exports;
  }
});
`

const source = SOURCES.map((file) => {
  const code = readFileSync(join(root, file), 'utf8')
  return `// ---- ${file} ----\n${code}`
}).join('\n\n')

const output = `${banner}${source}${footer}`

// 1) Only host platform modules may be required.
const requires = [...output.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)].map(match => match[1])
const bad = requires.filter(spec => !CLIENT_EXTERNALS.includes(spec))
if (bad.length) throw new Error(`client bundle requires non-whitelisted modules: ${bad.join(', ')}`)

// 2) No dynamic import / node builtins in the browser half.
if (/\bimport\s*\(/.test(output)) throw new Error('client bundle contains a dynamic import()')
if (/\brequire\(\s*["']node:/.test(output)) throw new Error('client bundle requires a node builtin')

// 3) The plugin contract must be present exactly once.
if (!output.includes('exports.isPlugin = true')) throw new Error('client bundle is missing exports.isPlugin')
if (!output.includes('exports.apply = apply')) throw new Error('client bundle is missing exports.apply')

// 4) Single artifact.
const dist = join(root, 'dist')
rmSync(dist, { recursive: true, force: true })
mkdirSync(dist, { recursive: true })
const target = join(dist, 'client.js')
writeFileSync(target, output, 'utf8')

const size = (Buffer.byteLength(output) / 1024).toFixed(1)
console.log(`[build] dist/client.js ${size} KB (id=${PLUGIN_ID}, sources=${SOURCES.length})`)
