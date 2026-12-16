'use strict'

// steamworks.js 0.4 pumps callbacks internally at 30 Hz. Keep the callback
// handles alive across renderer reloads. Only one lobby can own the P2P queue.
const PROTOCOL = 'cave-dive-1'
const idOf = player => String(player.steamId64)
const isLobby = code => typeof code === 'string' && /^\d{16,20}$/.test(code) && BigInt(code) < 2n ** 64n

function connectSteam(onInvite) {
  if (process.argv.includes('--no-steam')) return null
  try {
    const sdk = require('steamworks.js')
    const appId = Number(process.env.CAVE_STEAM_APP_ID || process.env.SteamAppId || 480)
    const api = sdk.init(appId)
    sdk.electronEnableSteamOverlay(true)
    return new Steam(api, onInvite)
  } catch (error) {
    console.warn('Steam 不可用，仍可单机或局域网游戏:', error.message)
    return null
  }
}

class Steam {
  constructor(api, onInvite) {
    this.api = api
    this.me = idOf(api.localplayer.getSteamId())
    this.handles = []
    const register = (type, fn) => this.handles.push(api.callback.register(api.callback.SteamCallback[type], fn))
    register('GameLobbyJoinRequested', event => {
      const code = String(event.lobby_steam_id ?? event.lobbySteamId)
      if (isLobby(code)) onInvite(code)
    })
    register('P2PSessionRequest', ({ remote }) => {
      this.active?.refresh()
      if (this.active?.peer(String(remote))) api.networking.acceptP2PSession(remote)
    })
    register('P2PSessionConnectFail', ({ remote }) => {
      if (this.active?.peer(String(remote))) this.active.names.delete(String(remote))
    })
    for (const type of ['LobbyChatUpdate', 'LobbyDataUpdate']) {
      register(type, ({ lobby }) => {
        if (this.active?.lobby?.id === lobby) this.active?.refresh()
      })
    }
    register('SteamServersDisconnected', () => this.active?.close('Steam 连接已断开'))
  }
}

class SteamRoom {
  constructor(steam, emit) {
    this.steam = steam
    this.emit = emit
    this.names = new Map([[steam.me, steam.api.localplayer.getName()]])
    this.net = steam.api.networking
  }

  async open(code) {
    const mm = this.steam.api.matchmaking
    const lobby = code ? await mm.joinLobby(BigInt(code)) : await mm.createLobby(mm.LobbyType.FriendsOnly, 4)
    if (this.stopped) {
      lobby.leave()
      throw Error('已取消进入房间')
    }
    this.lobby = lobby
    if (code ? lobby.getData('protocol') !== PROTOCOL : !lobby.setData('protocol', PROTOCOL)) {
      throw Error('Steam 大厅不是兼容的洞潜房间')
    }
    this.steam.active = this
    this.refresh()
    if (!this.room) throw Error('无法取得 Steam 房间信息')
    this.poll = setInterval(() => this.read(), 15)
    // Steam can reassign ownership separately from the membership callback.
    this.sync = setInterval(() => this.refresh(), 1000)
    return this.room
  }

  refresh() {
    if (!this.lobby || this.stopped) return
    const me = this.steam.me
    const ids = this.lobby.getMembers().map(idOf)
    if (ids.length > 4 || !ids.includes(me)) return this.close('已离开 Steam 大厅')
    const host = idOf(this.lobby.getOwner())
    if (!ids.includes(host)) return
    for (const id of this.names.keys()) if (!ids.includes(id)) this.names.delete(id)
    const members = ids.map(id => ({ id, name: this.names.get(id) || `潜水员 ${id.slice(-4)}` }))
    const room = { id: String(this.lobby.id), me, host, members }
    const changed = JSON.stringify(room) !== JSON.stringify(this.room)
    this.room = room
    if (changed) this.emit({ type: 'room', room })
    // The binding does not expose remote persona lookups. Exchange display
    // names directly, retrying until the peer has accepted the session.
    for (const id of ids) if (!this.names.has(id)) this.hello(id)
  }

  peer(id) {
    return this.room && this.room.me !== id && this.room.members.some(member => member.id === id)
  }

  hello(to) {
    this.write(to, { name: this.names.get(this.steam.me) || '潜水员' }, true)
  }

  send(to, data, reliable) {
    this.write(to, { data }, reliable)
  }

  write(to, fields, reliable) {
    if (!this.peer(to)) return
    const bytes = Buffer.from(JSON.stringify({ lobby: this.room.id, ...fields }))
    if (bytes.length > 1000000) return
    const types = this.net.SendType
    const type = reliable || bytes.length > 1200 ? types.Reliable : types.Unreliable
    if (!this.net.sendP2PPacket(BigInt(to), type, bytes)) console.warn('Steam P2P 发送失败')
  }

  read() {
    for (let i = 0; i < 128; i++) {
      const size = this.net.isP2PPacketAvailable()
      if (!size) break
      const packet = this.net.readP2PPacket(size)
      const from = idOf(packet.steamId)
      if (!this.peer(from) || size > 1000000) continue
      let msg
      try { msg = JSON.parse(packet.data.toString('utf8')) } catch { continue }
      if (msg?.lobby !== this.room.id) continue
      if (typeof msg.name === 'string' && msg.name && !this.names.has(from)) {
        this.names.set(from, msg.name.slice(0, 64))
        this.hello(from)
        this.refresh()
      } else if (msg.data && typeof msg.data === 'object' && !Array.isArray(msg.data)) {
        this.emit({ type: 'packet', from, data: msg.data })
      }
    }
  }

  invite() {
    this.lobby.openInviteDialog()
  }

  close(reason) {
    if (this.stopped) return
    this.stopped = true
    clearInterval(this.poll)
    clearInterval(this.sync)
    if (this.steam.active === this) this.steam.active = null
    this.room = null
    this.lobby?.leave()
    if (reason) this.emit({ type: 'closed', reason })
  }
}

module.exports = { connectSteam, SteamRoom, isLobby, Steam }
