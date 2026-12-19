'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// Never expose Electron events, arbitrary channel names or IPC handles to the page.
const listeners = new Set()
ipcRenderer.on('cave:event', (_event, value) => {
  for (const callback of listeners) callback(value)
})

let roomsReady
async function invoke(channel, arg) {
  const result = await ipcRenderer.invoke(channel, arg)
  if (result?.roomError) throw Error(result.roomError)
  return result
}
async function status() {
  const info = await invoke('cave:status')
  roomsReady = info?.roomsReady === true
  return info
}
async function roomRequest(channel, arg) {
  if (roomsReady === undefined) await status()
  if (!roomsReady) throw Error('当前版本不支持联机，请从完整游戏目录启动 CaveDive.exe')
  return invoke(channel, arg)
}

const fsListeners = new Set()
ipcRenderer.on('cave:fullscreen', (_event, value) => {
  for (const callback of fsListeners) callback(!!value)
})

contextBridge.exposeInMainWorld('caveWindow', {
  isFullscreen: () => invoke('cave:fullscreen').then(r => !!r?.fullscreen),
  setFullscreen: on => invoke('cave:fullscreen', !!on).then(r => !!r?.fullscreen),
  onFullscreen(callback) {
    if (typeof callback === 'function') fsListeners.add(callback)
  }
})

contextBridge.exposeInMainWorld('caveNet', {
  status,
  create: meta => roomRequest('cave:create', meta && typeof meta === 'object' ? { ...meta } : undefined),
  join: (code, name) => roomRequest('cave:join', { code: String(code), name: typeof name === 'string' ? name : '' }),
  leave: () => roomRequest('cave:leave'),
  browse: on => roomRequest('cave:browse', !!on),
  meta: value => roomRequest('cave:meta', {run:value?.run===true, seed:value?.seed, difficulty:value?.difficulty, setup:value?.setup}),
  send(to, data) {
    if (typeof to !== 'string' || !data || typeof data !== 'object' || Array.isArray(data)) return
    try {
      const json = JSON.stringify(data)
      if (json.length <= 900000) ipcRenderer.send('cave:send', to, json)
    } catch { /* Cyclic or otherwise non-JSON data. */ }
  },
  onEvent(callback) {
    if (typeof callback === 'function') listeners.add(callback)
  }
})
