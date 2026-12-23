'use strict'

const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const out = path.join(__dirname, 'out', 'win-x64')
const runtime = path.dirname(require('electron'))
const appDir = path.join(out, 'resources', 'app')
const steamConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'steam.config.json'), 'utf8'))
const releaseMode = process.argv.includes('--release')
// 加上 --with-sea 才把第二水域一起打包。平时发给玩家的局域网版不带
const withSea = process.argv.includes('--with-sea')

const native = 'dist/win64/'
const sdk = 'node_modules/steamworks.js/'
const dll = 'steam_api64.dll'
const KEEP_LOCALES = new Set(['en-US.pak', 'zh-CN.pak', 'zh-TW.pak'])

const files = [
  'package.json',
  withSea ? '洞穴潜水-本地版.html' : '洞穴潜水.html',
  ...['main', 'preload', 'lan', 'steam', 'saves'].map(name => `desktop/${name}.cjs`),
  'desktop/steam.config.json',
  'desktop/icon.png',
  ...['package.json', 'LICENSE', 'index.js', native + dll, native + 'steamworksjs.win32-x64-msvc.node'].map(file => sdk + file),
]

async function main() {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw Error('需要 Windows x64 Node.js 和 Electron')
  }
  for (const file of files) fs.accessSync(path.join(root, file))
  fs.accessSync(path.join(runtime, 'electron.exe'))

  fs.rmSync(out, { recursive: true, force: true })
  fs.cpSync(runtime, out, {
    recursive: true,
    filter: src => {
      const base = path.basename(src)
      if (base === 'default_app.asar') return false
      if (path.basename(path.dirname(src)) === 'locales' && base.endsWith('.pak')) {
        return KEEP_LOCALES.has(base)
      }
      return true
    },
  })

  const exeName = steamConfig.exeName || 'CaveDive.exe'
  const exePath = path.join(out, exeName)
  fs.renameSync(path.join(out, 'electron.exe'), exePath)

  for (const file of files) {
    const dest = path.join(appDir, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(path.join(root, file), dest)
  }
  // Place steam_api64.dll right beside the executable as required by Steamworks.
  fs.copyFileSync(path.join(appDir, sdk, native, dll), path.join(out, dll))

  // Dev builds include steam_appid.txt for launching outside Steam; SteamPipe --release omits it.
  if (!releaseMode) {
    fs.writeFileSync(path.join(out, 'steam_appid.txt'), String(steamConfig.appId || 480) + '\n', 'utf8')
  }

  // Stamp custom game icon and Windows EXE version/product metadata via rcedit.
  const icoPath = path.join(__dirname, 'icon.ico')
  if (fs.existsSync(icoPath)) {
    const { rcedit } = await import('rcedit')
    await rcedit(exePath, {
      icon: icoPath,
      'file-version': steamConfig.version || '1.0.0',
      'product-version': steamConfig.version || '1.0.0',
      'version-string': {
        CompanyName: steamConfig.companyName || 'Cave Diving 3D',
        FileDescription: steamConfig.productName || "I'll Handle the Panicking",
        ProductName: steamConfig.productName || "I'll Handle the Panicking",
        OriginalFilename: exeName,
        LegalCopyright: steamConfig.copyright || 'Copyright (c) 2026',
      },
    })
  }

  console.log(exePath, releaseMode ? '(SteamPipe release — no steam_appid.txt)' : `(dev — appId ${steamConfig.appId})`)
}

main().catch(err => {
  console.error(err)
  process.exitCode = 1
})
