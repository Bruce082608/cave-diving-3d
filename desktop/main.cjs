'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, ipcMain, shell } = require('electron')
const { LanRoom, LanLobby, parse } = require('./lan.cjs')
const { connectSteam, SteamRoom, SteamLobby, isLobby } = require('./steam.cjs')
const { CloudSaveStore } = require('./saves.cjs')

// A launcher may close its output pipes while the game is still running.
// Only handle broken log streams, never unrelated process or network errors.
for (const stream of [process.stdout, process.stderr]) {
  stream.on('error', error => {
    if (error.code !== 'EPIPE') throw error
  })
}

const debug = process.argv.includes('--debug') || process.argv.includes('--cave-debug')
const profile = app.commandLine.getSwitchValue('user-data-dir')
if (profile) app.setPath('userData', path.resolve(profile))

const saveStore = new CloudSaveStore(path.join(app.getPath('userData'), 'saves'))
// 旁边有带第二水域的本地版就用它，公开仓库和玩家下载的包里没有这个文件
const page = ['洞穴潜水-本地版.html', '洞穴潜水.html'].map(name => path.join(__dirname, '..', name)).find(file => fs.existsSync(file))
const game = pathToFileURL(page || path.join(__dirname, '..', '洞穴潜水.html'))
const gameBase = game.href
if (debug) game.search = '?debug'

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'freesound.org',
  'www.freesound.org',
  'github.com',
  'www.fisheries.noaa.gov',
  'threejs.org',
  'cavediving3d.com',
  'store.steampowered.com',
])

let win, transport, lanLobby, steamLobby, steam, pendingInvite
let lanRooms = [], steamRooms = [], lanError = ''

function notify(event) {
  if (event.type === 'closed') transport = null
  if (win && !win.isDestroyed()) win.webContents.send('cave:event', event)
}

function invitation(code) {
  if (!isLobby(code)) return
  pendingInvite = code
  notify({ type: 'invite', code, source: 'steam' })
}

function inspectArgs(args) {
  const index = args.indexOf('+connect_lobby')
  if (index >= 0) invitation(args[index + 1])
}

function leave() {
  transport?.close()
  transport = null
}

function emitLobby() {
  const order = { open: 0, refill: 1, full: 2, run: 3 }
  const merged = [
    ...steamRooms.map(r => ({ ...r, mode: 'steam' })),
    ...lanRooms.map(r => ({ ...r, mode: 'lan' })),
  ].sort((a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9) || b.count - a.count)
  const error = !merged.length && !steam && lanError ? lanError : undefined
  notify({ type: 'lobby', rooms: merged, total: merged.length, error })
}

function browse(on) {
  if (!on) {
    lanLobby?.stop(); lanLobby = null
    steamLobby?.stop(); steamLobby = null
    lanRooms = []; steamRooms = []; lanError = ''
    return
  }
  if (!lanLobby) {
    lanLobby = new LanLobby(event => {
      if (event.type !== 'lobby') return
      lanRooms = Array.isArray(event.rooms) ? event.rooms : []
      lanError = event.error || ''
      emitLobby()
    })
    lanLobby.start()
  }
  if (steam && !steamLobby) {
    steamLobby = new SteamLobby(steam, rooms => {
      steamRooms = Array.isArray(rooms) ? rooms : []
      emitLobby()
    })
    steamLobby.start()
  }
}

// Both Steam and LAN hosts keep the same locked solo map snapshot schema.
function meta(arg) {
  const pick = (k, type) => typeof arg?.[k] === type ? arg[k] : undefined
  return {
    mode: pick('mode', 'string'),
    name: pick('name', 'string'),
    room: pick('room', 'string'),
    public: pick('public', 'boolean'),
    difficulty: pick('difficulty', 'string'),
    capacity: pick('capacity', 'number'),
    world: pick('world', 'object'),
  }
}

async function enter(code, info) {
  const infoMeta = meta(info)
  let mode
  if (code !== undefined) {
    mode = isLobby(code) ? 'steam' : 'lan'
    if (mode === 'lan') parse(code)
  } else {
    mode = infoMeta.mode === 'lan' ? 'lan' : (infoMeta.mode === 'steam' || steam ? 'steam' : 'lan')
  }
  if (mode === 'steam' && !steam) throw Error('Steam 不可用，请先登录 Steam 客户端 / Steam is unavailable')
  if (transport && !transport.room) throw Error('正在进入房间')
  if (code && transport?.room?.id === code) return transport.room
  leave()
  pendingInvite = undefined
  const next = mode === 'steam' ? new SteamRoom(steam, notify) : new LanRoom(notify)
  transport = next
  try {
    const room = await next.open(code, infoMeta)
    if (room && !room.mode) room.mode = mode
    return room
  } catch (error) {
    if (transport === next) leave()
    throw error
  }
}

function trusted(event) {
  if (!win || win.isDestroyed()) return false
  if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return false
  const url = event.senderFrame.url || ''
  return url === gameBase || url.startsWith(gameBase + '?') || url.startsWith(gameBase + '#')
}

function handle(name, action) {
  ipcMain.handle('cave:' + name, async (event, arg) => {
    if (!trusted(event)) return { roomError: '仅限游戏主窗口' }
    // Thrown IPC errors trigger Electron's console.error / replyWithError.
    // Return just the message; preload restores the rejected Promise.
    try { return await action(arg) } catch (error) {
      return { roomError: error?.message || '联机请求失败' }
    }
  })
}

function openSafeExternal(rawUrl) {
  if (typeof rawUrl !== 'string') return false
  let parsed
  try { parsed = new URL(rawUrl) } catch { return false }
  if (parsed.protocol !== 'https:' || !ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)) return false
  if (steam?.openOverlayWebPage(parsed.href)) return true
  shell.openExternal(parsed.href).catch(() => {})
  return true
}

function start() {
  inspectArgs(process.argv)
  steam = connectSteam(invitation, { debug })
  if (steam?.restarted) {
    app.quit()
    return
  }

  app.on('second-instance', (_event, args) => {
    inspectArgs(args)
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })

  // Synchronous cloud-save bootstrap & persistence IPC (plain JSON files for Steam Auto-Cloud)
  ipcMain.on('cave:saves:load', event => {
    event.returnValue = trusted(event) ? saveStore.loadAll() : {}
  })
  ipcMain.on('cave:saves:set', (event, key, value) => {
    if (!trusted(event)) return
    try { saveStore.setKey(key, value) } catch (err) { console.warn('Save write error:', err.message) }
  })
  ipcMain.on('cave:saves:remove', (event, key) => {
    if (!trusted(event)) return
    try { saveStore.removeKey(key) } catch {}
  })
  ipcMain.on('cave:saves:migrate', (event, entries) => {
    if (!trusted(event)) return
    try { saveStore.migrate(entries) } catch {}
  })

  // Co-op networking (Steam Lobby P2P + LAN)
  handle('create', info => enter(undefined, info))
  handle('join', value => {
    const code = typeof value === 'string' ? value : value?.code
    if (typeof code !== 'string' || !code.trim()) throw Error('请输入加入码')
    return enter(code.trim(), typeof value === 'object' ? value : undefined)
  })
  handle('invite', () => {
    if (!(transport instanceof SteamRoom) || !transport.room) throw Error('请先创建或加入 Steam 房间')
    transport.invite()
    return { ok: true }
  })
  handle('leave', leave)
  handle('browse', on => browse(on === true))
  handle('meta', value => transport?.setMeta(value))
  ipcMain.on('cave:send', (event, to, json, reliable) => {
    if (!trusted(event) || !transport?.room || typeof to !== 'string' || typeof json !== 'string' || Buffer.byteLength(json) > 900000) return
    let data
    try { data = JSON.parse(json) } catch { return }
    if (data && typeof data === 'object' && !Array.isArray(data)) transport.send(to, data, reliable === true)
  })
  // Advertise room support only after every room channel is registered.
  handle('status', () => ({
    roomsReady: true,
    steam: !!steam,
    steamName: steam?.name || '',
    invite: pendingInvite,
    room: transport?.room || undefined,
  }))

  // Window controls
  handle('fullscreen', value => {
    if (typeof value === 'boolean') win.setFullScreen(value)
    return { fullscreen: win.isFullScreen() }
  })
  handle('quit', () => {
    leave()
    browse(false)
    app.quit()
    return { ok: true }
  })
  handle('relaunch', () => {
    leave()
    browse(false)
    if (win && !win.isDestroyed()) win.reload()
    return { ok: true }
  })
  handle('openExternal', url => ({ ok: openSafeExternal(url) }))

  // Steamworks info, achievements & Rich Presence
  handle('steam:info', () => steam ? steam.getInfo() : { available: false, language: '' })
  handle('steam:unlock', id => ({ ok: !!(steam && typeof id === 'string' && steam.unlockAchievement(id)) }))
  handle('steam:syncAchievements', ids => ({ synced: steam ? steam.syncAchievements(ids) : [] }))
  handle('steam:presence', arg => {
    if (steam && arg && typeof arg === 'object') steam.setRichPresence(arg.status, arg.connect)
    return { ok: !!steam }
  })

  app.on('before-quit', () => { leave(); browse(false) })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(() => {
    const iconFile = path.join(__dirname, 'icon.png')
    const hasIcon = fs.existsSync(iconFile)
    win = new BrowserWindow({
      width: 1280, height: 800, minWidth: 800, minHeight: 540,
      backgroundColor: '#030e16', autoHideMenuBar: true,
      icon: hasIcon ? iconFile : undefined,
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        nodeIntegration: false, contextIsolation: true, sandbox: true,
        backgroundThrottling: false, devTools: debug
      }
    })
    win.removeMenu()
    const sendFullscreen = on => {
      if (win && !win.isDestroyed()) win.webContents.send('cave:fullscreen', !!on)
    }
    win.on('enter-full-screen', () => sendFullscreen(true))
    win.on('leave-full-screen', () => sendFullscreen(false))
    const contents = win.webContents
    contents.setWindowOpenHandler(({ url }) => {
      openSafeExternal(url)
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event, url) => {
      if (url !== gameBase && !url.startsWith(gameBase + '?') && !url.startsWith(gameBase + '#')) {
        event.preventDefault()
      }
    })
    contents.session.setPermissionRequestHandler((wc, permission, callback, details) => {
      const current = wc.getURL() || ''
      const isGame = current === gameBase || current.startsWith(gameBase + '?') || current.startsWith(gameBase + '#')
      const microphone = permission === 'media' && wc === contents && isGame &&
        details.isMainFrame && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio'
      callback(permission === 'fullscreen' || permission === 'pointerLock' || !!microphone)
    })
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.isAutoRepeat) return
      if (input.key === 'F11') win.setFullScreen(!win.isFullScreen())
      if (debug && input.key === 'F12') contents.toggleDevTools()
    })
    return win.loadURL(game.href)
  }).catch(error => { console.error(error); app.quit() })
}

if (app.requestSingleInstanceLock()) start()
else app.quit()
