'use strict'

const { contextBridge, ipcRenderer } = require('electron')

// Mirror Steam Auto-Cloud JSON save files <-> localStorage before any page scripts run.
// Context-isolated preload shares the same origin's localStorage with the renderer page.
const CLOUD_KEYS = [
  'wuguang_cave_slots_v3',
  'wuguang_cave_active_slot_v3',
  'wuguang_cave_profile_v1',
  'wuguang_cave_settings_v1',
  'wuguang_cave_ocean_v1',
  'wuguang_cave_ocean_v2',
  'wuguang_cave_region_v1',
  'wuguang_coop_name_v1',
  'wuguang_coop_public_v1',
  'cave.chart.players',
  'cave.chart.labels',
  'wuguang_cave_lang_v1',
]

try {
  const fromDisk = ipcRenderer.sendSync('cave:saves:load') || {}
  const toMigrate = {}
  for (const key of CLOUD_KEYS) {
    if (typeof fromDisk[key] === 'string') {
      try { localStorage.setItem(key, fromDisk[key]) } catch {}
    } else {
      try {
        const existing = localStorage.getItem(key)
        if (typeof existing === 'string') toMigrate[key] = existing
      } catch {}
    }
  }
  if (Object.keys(toMigrate).length) {
    ipcRenderer.send('cave:saves:migrate', toMigrate)
  }
} catch {
  // Never block startup if storage is unavailable
}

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
  desktop: true,
  isFullscreen: () => invoke('cave:fullscreen').then(r => !!r?.fullscreen),
  setFullscreen: on => invoke('cave:fullscreen', !!on).then(r => !!r?.fullscreen),
  quit: () => invoke('cave:quit'),
  relaunch: () => invoke('cave:relaunch'),
  openExternal: url => invoke('cave:openExternal', String(url || '')),
  onFullscreen(callback) {
    if (typeof callback === 'function') fsListeners.add(callback)
  },
})

contextBridge.exposeInMainWorld('caveSaves', {
  set(key, value) {
    if (typeof key === 'string' && typeof value === 'string') {
      ipcRenderer.send('cave:saves:set', key, value)
    }
  },
  remove(key) {
    if (typeof key === 'string') ipcRenderer.send('cave:saves:remove', key)
  },
})

contextBridge.exposeInMainWorld('caveSteam', {
  info: () => invoke('cave:steam:info'),
  unlockAchievement: id => invoke('cave:steam:unlock', String(id || '')),
  syncAchievements: ids => invoke('cave:steam:syncAchievements', Array.isArray(ids) ? ids.map(String) : []),
  setRichPresence: (statusText, connect) => invoke('cave:steam:presence', { status: statusText, connect }),
})

let selectedMode = 'auto'

contextBridge.exposeInMainWorld('caveNet', {
  status,
  setMode(mode) {
    if (mode === 'steam' || mode === 'lan' || mode === 'auto') selectedMode = mode
  },
  getMode: () => selectedMode,
  create: meta => {
    const payload = meta && typeof meta === 'object' ? { ...meta } : {}
    if (!payload.mode && selectedMode !== 'auto') payload.mode = selectedMode
    return roomRequest('cave:create', payload)
  },
  join: (code, name) => roomRequest('cave:join', { code: String(code), name: typeof name === 'string' ? name : '' }),
  invite: () => roomRequest('cave:invite'),
  leave: () => roomRequest('cave:leave'),
  browse: on => roomRequest('cave:browse', !!on),
  started: () => roomRequest('cave:meta', { started: true }),
  meta: value => roomRequest('cave:meta', { run: value?.run === true }),
  send(to, data, reliable) {
    if (typeof to !== 'string' || !data || typeof data !== 'object' || Array.isArray(data)) return
    try {
      const json = JSON.stringify(data)
      if (json.length <= 900000) ipcRenderer.send('cave:send', to, json, !!reliable)
    } catch { /* Cyclic or otherwise non-JSON data. */ }
  },
  onEvent(callback) {
    if (typeof callback === 'function') listeners.add(callback)
  },
})
