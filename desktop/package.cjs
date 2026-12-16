'use strict'

const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const out = path.join(__dirname, 'out', 'win-x64')
const runtime = path.dirname(require('electron'))
const app = path.join(out, 'resources', 'app')
const native = 'dist/win64/'
const sdk = 'node_modules/steamworks.js/'
const dll = 'steam_api64.dll'
const files = [
  'package.json', '洞穴潜水.html',
  ...['main', 'preload', 'lan', 'steam'].map(name => `desktop/${name}.cjs`),
  ...['package.json', 'LICENSE', 'index.js', native + dll, native + 'steamworksjs.win32-x64-msvc.node'].map(file => sdk + file)
]
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('需要 Windows x64 Node.js 和 Electron')
for (const file of files) fs.accessSync(path.join(root, file))
fs.accessSync(path.join(runtime, 'electron.exe'))
fs.rmSync(out, { recursive: true, force: true })
fs.cpSync(runtime, out, { recursive: true, filter: src => path.basename(src) !== 'default_app.asar' })
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'CaveDive.exe'))
for (const file of files) {
  const dest = path.join(app, file)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(path.join(root, file), dest)
}
fs.copyFileSync(path.join(app, sdk, native, dll), path.join(out, dll))
console.log(path.join(out, 'CaveDive.exe'))
