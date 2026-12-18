'use strict'

const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { app, BrowserWindow, ipcMain } = require('electron')
const { LanRoom, parse } = require('./lan.cjs')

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
const game = pathToFileURL(path.join(__dirname, '..', '洞穴潜水.html'))
if (debug) game.search = '?debug'
let win, transport

function notify(event) {
  if (event.type === 'closed') transport = null
  if (win && !win.isDestroyed()) win.webContents.send('cave:event', event)
}

function leave() {
  transport?.close()
  transport = null
}

async function enter(code) {
  if (code !== undefined) parse(code)
  if (transport && !transport.room) throw Error('正在进入房间')
  if (code && transport?.room?.id === code) return transport.room
  leave()
  const next = new LanRoom(notify)
  transport = next
  try { return await next.open(code) } catch (error) {
    if (transport === next) leave()
    throw error
  }
}

function trusted(event) {
  return win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame && event.senderFrame.url === game.href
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

function start() {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  handle('create', () => enter())
  handle('join', value => {
    if (typeof value !== 'string' || !value.trim()) throw Error('请输入加入码')
    return enter(value.trim())
  })
  handle('leave', leave)
  ipcMain.on('cave:send', (event, to, json) => {
    if (!trusted(event) || !transport?.room || typeof to !== 'string' || typeof json !== 'string' || Buffer.byteLength(json) > 900000) return
    let data
    try { data = JSON.parse(json) } catch { return }
    if (data && typeof data === 'object' && !Array.isArray(data)) transport.send(to, data)
  })
  // Advertise room support only after every room channel is registered.
  handle('status', () => ({ roomsReady: true, room: transport?.room || undefined }))
  handle('fullscreen', value => {
    if (typeof value === 'boolean') win.setFullScreen(value)
    return { fullscreen: win.isFullScreen() }
  })
  app.on('before-quit', leave)
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(() => {
    win = new BrowserWindow({
      width: 1280, height: 800, minWidth: 800, minHeight: 540,
      backgroundColor: '#030e16', autoHideMenuBar: true,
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
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event, url) => { if (url !== game.href) event.preventDefault() })
    contents.session.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen' || permission === 'pointerLock'))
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
