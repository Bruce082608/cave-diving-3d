'use strict'

const fs = require('node:fs')
const path = require('node:path')
const { clean } = require('./lan.cjs')

// steamworks.js 0.4 pumps callbacks internally at 30 Hz. Keep callback handles
// alive across renderer reloads. Only one Steam lobby owns the P2P receive queue.
const PROTOCOL = 'cave-dive-2'
const DIFFICULTIES = new Set(['casual', 'normal', 'real'])
const MAX_PACKET_BYTES = 950000
const idOf = player => String(player.steamId64)
const isLobby = code => typeof code === 'string' && /^\d{16,20}$/.test(code) && BigInt(code) < 2n ** 64n

function loadSteamConfig() {
  const file = path.join(__dirname, 'steam.config.json')
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return { appId: 480, achievements: {} }
  }
}

function resolveAppId(config = loadSteamConfig()) {
  const raw = process.env.CAVE_STEAM_APP_ID || process.env.SteamAppId || config.appId || 480
  const n = Number(raw)
  return Number.isInteger(n) && n > 0 ? n : 480
}

function mapSteamLanguage(steamLang) {
  const s = String(steamLang || '').toLowerCase()
  if (s === 'schinese' || s === 'tchinese' || s.startsWith('zh')) return 'zh'
  if (s) return 'en'
  return ''
}

function validWorldInput(world) {
  if (!world || typeof world !== 'object') return false
  const { seed, difficulty, gen, map } = world
  return Number.isSafeInteger(seed) && DIFFICULTIES.has(difficulty) &&
    Array.isArray(gen) && map?.v === 1 && JSON.stringify(world).length <= 380 * 1024
}

function validPlanPacket(plan) {
  if (!plan || typeof plan !== 'object') return false
  const { seed, gen, map, creator } = plan
  return typeof creator === 'string' && creator.length > 0 && Number.isSafeInteger(seed) &&
    Array.isArray(gen) && map?.v === 1 && JSON.stringify(plan).length <= 380 * 1024
}

function connectSteam(onInvite, { debug = false, config = loadSteamConfig() } = {}) {
  if (process.argv.includes('--no-steam')) return null
  const appId = resolveAppId(config)
  try {
    const sdk = require('steamworks.js')
    // Only enforce Steam relaunch for real release AppIDs (never Spacewar 480 or debug mode).
    if (!debug && appId !== 480 && !process.argv.includes('--allow-no-steam')) {
      try {
        if (sdk.restartAppIfNecessary(appId)) {
          return { restarted: true }
        }
      } catch {
        // Ignore if steam_appid.txt is present during local testing
      }
    }
    const api = sdk.init(appId)
    try {
      sdk.electronEnableSteamOverlay(true)
    } catch (err) {
      console.warn('Steam Overlay hook skipped:', err.message)
    }
    return new Steam(api, onInvite, appId, config)
  } catch (error) {
    console.warn('Steam 不可用，仍可单机或局域网游戏:', error.message)
    return null
  }
}

class Steam {
  constructor(api, onInvite, appId = 480, config = loadSteamConfig()) {
    this.api = api
    this.appId = appId
    this.config = config
    this.achievementMap = config?.achievements || {}
    this.me = idOf(api.localplayer.getSteamId())
    this.name = clean(api.localplayer.getName(), 24) || `Diver ${this.me.slice(-4)}`
    this.handles = []
    this.active = null

    const register = (type, fn) => {
      try {
        const cb = api.callback.SteamCallback[type]
        if (cb !== undefined) this.handles.push(api.callback.register(cb, fn))
      } catch { /* ignore unsupported callback */ }
    }
    register('GameLobbyJoinRequested', event => {
      const code = String(event.lobby_steam_id ?? event.lobbySteamId ?? '')
      if (isLobby(code)) onInvite?.(code)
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
    register('SteamServersDisconnected', () => this.active?.close('Steam 连接已断开 / Disconnected from Steam'))
  }

  getLanguage() {
    try {
      return mapSteamLanguage(this.api.apps.currentGameLanguage())
    } catch {
      return ''
    }
  }

  getInfo() {
    let steamDeck = false
    let cloudEnabled = false
    try { steamDeck = !!this.api.utils?.isSteamRunningOnSteamDeck?.() } catch {}
    try {
      cloudEnabled = !!(this.api.cloud?.isEnabledForAccount?.() && this.api.cloud?.isEnabledForApp?.())
    } catch {}
    return {
      available: true,
      appId: this.appId,
      steamId: this.me,
      name: this.name,
      language: this.getLanguage(),
      steamDeck,
      cloudEnabled,
    }
  }

  unlockAchievement(localId) {
    const apiName = this.achievementMap[localId]
    if (!apiName || !this.api?.achievement) return false
    try {
      if (this.api.achievement.isActivated(apiName)) return true
      return !!this.api.achievement.activate(apiName)
    } catch {
      return false
    }
  }

  syncAchievements(localIds) {
    if (!Array.isArray(localIds)) return []
    const synced = []
    for (const id of localIds) {
      if (this.unlockAchievement(id)) synced.push(id)
    }
    return synced
  }

  setRichPresence(status, connect) {
    try {
      if (status) this.api.localplayer.setRichPresence('status', String(status).slice(0, 128))
      if (connect !== undefined) {
        this.api.localplayer.setRichPresence('connect', connect ? String(connect) : null)
      }
    } catch { /* optional */ }
  }

  openOverlayWebPage(url) {
    try {
      this.api.overlay?.activateToWebPage?.(url)
      return true
    } catch {
      return false
    }
  }
}

class SteamRoom {
  constructor(steam, emit) {
    this.steam = steam
    this.emit = emit
    this.mode = 'steam'
    this.names = new Map([[steam.me, steam.name]])
    this.net = steam.api.networking
    this.plan = undefined
    this.planWaiters = []
    this.stopped = false
  }

  async open(code, meta = {}) {
    const mm = this.steam.api.matchmaking
    const isHostCreate = !code
    let capacity = meta.capacity === undefined ? 4 : meta.capacity
    if (isHostCreate && ![2, 3, 4].includes(capacity)) throw Error('人数上限应为 2、3 或 4 人')

    const customName = clean(meta?.name, 16)
    if (customName) this.names.set(this.steam.me, customName)
    const myName = this.names.get(this.steam.me) || this.steam.name

    let hostPlan
    if (isHostCreate && meta.world) {
      if (!validWorldInput(meta.world)) throw Error('无法读取存档地图')
      const { seed, difficulty, setup, markers, gen, map } = meta.world
      hostPlan = { creator: this.steam.me, locked: true, seed, setup, markers: markers === true, gen, map }
    }

    const lobbyType = meta.public === true ? mm.LobbyType.Public : mm.LobbyType.FriendsOnly
    const lobby = code ? await mm.joinLobby(BigInt(code)) : await mm.createLobby(lobbyType, capacity)
    if (this.stopped) {
      lobby.leave()
      throw Error('已取消进入房间')
    }
    this.lobby = lobby

    if (isHostCreate) {
      const diff = hostPlan ? meta.world.difficulty : (DIFFICULTIES.has(meta?.difficulty) ? meta.difficulty : 'normal')
      const roomName = clean(meta?.room, 16) || `${myName}的远征`
      this.plan = hostPlan
      const ok = lobby.mergeFullData({
        protocol: PROTOCOL,
        name: roomName,
        host: myName,
        diff,
        capacity: String(capacity),
        public: meta.public === true ? '1' : '0',
        run: '0',
        started: '0',
        slots: '',
        state: 'open',
        hasPlan: hostPlan ? '1' : '0',
      })
      if (!ok) {
        lobby.leave()
        throw Error('无法写入 Steam 房间信息')
      }
    } else {
      if (lobby.getData('protocol') !== PROTOCOL) {
        lobby.leave()
        throw Error('Steam 大厅不是兼容的洞潜房间')
      }
      if (lobby.getData('run') === '1' && lobby.getData('started') !== '1') {
        const slots = (lobby.getData('slots') || '').split(',').filter(Boolean)
        if (slots.length && !slots.includes(this.steam.me)) {
          lobby.leave()
          throw Error('队伍正在载入，请到达岸站后再加入')
        }
      }
    }

    this.steam.active = this
    this.steam.setRichPresence(lobby.getData('name') || 'Cave Dive', `+connect_lobby ${lobby.id}`)
    this.poll = setInterval(() => this.read(), 15)
    // Steam can reassign ownership separately from the membership callback.
    this.sync = setInterval(() => this.refresh(), 1000)
    this.refresh()
    if (!this.room) throw Error('无法取得 Steam 房间信息')

    // If joining a lobby with a locked host world snapshot, wait briefly for host P2P sync.
    if (!isHostCreate && lobby.getData('hasPlan') === '1' && !this.plan) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 3000)
        this.planWaiters.push(() => { clearTimeout(timer); resolve() })
      })
    }
    return this.room
  }

  refresh() {
    if (!this.lobby || this.stopped) return
    const me = this.steam.me
    const ids = this.lobby.getMembers().map(idOf)
    const rawCap = Number(this.lobby.getData('capacity'))
    const capacity = [2, 3, 4].includes(rawCap) ? rawCap : 4
    if (ids.length > capacity || !ids.includes(me)) return this.close('已离开 Steam 大厅')
    const host = idOf(this.lobby.getOwner())
    if (!ids.includes(host)) return

    for (const id of this.names.keys()) if (!ids.includes(id)) this.names.delete(id)
    const run = this.lobby.getData('run') === '1'
    const started = this.lobby.getData('started') === '1'
    let slots = run ? (this.lobby.getData('slots') || '').split(',').filter(Boolean) : undefined

    // If I am the owner, keep lobby metadata (host name, slots for late joiners, state) up to date.
    if (host === me) {
      if (run && slots) {
        let changedSlots = false
        for (const id of ids) {
          if (!slots.includes(id)) {
            const vacant = slots.findIndex(old => !ids.includes(old))
            if (vacant >= 0) slots[vacant] = id
            else if (slots.length < capacity) slots.push(id)
            changedSlots = true
          }
        }
        if (changedSlots) this.lobby.setData('slots', slots.join(','))
      }
      const nextState = ids.length >= capacity ? 'full' : run ? (started ? 'refill' : 'run') : 'open'
      if (this.lobby.getData('state') !== nextState) this.lobby.setData('state', nextState)
      const myName = this.names.get(me) || this.steam.name
      if (this.lobby.getData('host') !== myName) this.lobby.setData('host', myName)
      const shouldBeJoinable = ids.length < capacity && (!run || started)
      try { this.lobby.setJoinable(shouldBeJoinable) } catch {}
    }

    const members = ids.map(id => ({ id, name: this.names.get(id) || `Diver ${id.slice(-4)}` }))
    const rawDiff = this.lobby.getData('diff')
    const diff = DIFFICULTIES.has(rawDiff) ? rawDiff : 'normal'
    const name = clean(this.lobby.getData('name'), 16) || `${members[0]?.name || 'Steam'}'s Dive`
    const isPublic = this.lobby.getData('public') === '1'
    const room = {
      id: String(this.lobby.id),
      mode: 'steam',
      me,
      host,
      members,
      name,
      capacity,
      slots: slots?.slice(),
      public: isPublic,
      diff,
      plan: this.plan,
    }
    const changed = JSON.stringify(room) !== JSON.stringify(this.room)
    this.room = room
    if (changed) this.emit({ type: 'room', room })

    // Exchange display names & locked world plan directly over Steam P2P.
    for (const id of ids) {
      if (id === me) continue
      if (!this.names.has(id)) this.hello(id)
    }
  }

  setMeta(meta) {
    if (!this.room || !this.lobby || this.room.host !== this.steam.me) return
    if (meta?.run === true && this.lobby.getData('run') !== '1') {
      this.lobby.mergeFullData({
        run: '1',
        slots: this.room.members.map(m => m.id).join(','),
        state: 'run',
      })
      this.refresh()
    } else if (meta?.started === true && this.lobby.getData('run') === '1' && this.lobby.getData('started') !== '1') {
      this.lobby.setData('started', '1')
      this.refresh()
    }
  }

  peer(id) {
    return this.room && this.room.me !== id && this.room.members.some(member => member.id === id)
  }

  hello(to) {
    const payload = { name: this.names.get(this.steam.me) || this.steam.name }
    if (this.room?.host === this.steam.me && this.plan) payload.plan = this.plan
    this.write(to, payload, true)
  }

  send(to, data, reliable) {
    this.write(to, { data }, reliable)
  }

  write(to, fields, reliable) {
    if (!this.peer(to)) return
    const bytes = Buffer.from(JSON.stringify({ lobby: this.room.id, ...fields }))
    if (bytes.length > MAX_PACKET_BYTES) return
    const types = this.net.SendType
    const isVolatile = fields.data?.type === 'pose' && !fields.data?.p?.bye
    const type = (reliable || !isVolatile || bytes.length > 1100) ? types.Reliable : types.Unreliable
    if (!this.net.sendP2PPacket(BigInt(to), type, bytes)) {
      // Transient P2P handshake drop; ignore noisy logs for volatile frames.
      if (type === types.Reliable) console.warn('Steam P2P 发送失败')
    }
  }

  read() {
    for (let i = 0; i < 128; i++) {
      const size = this.net.isP2PPacketAvailable()
      if (!size) break
      const packet = this.net.readP2PPacket(size)
      const from = idOf(packet.steamId)
      if (!this.peer(from)) this.refresh()
      if (!this.peer(from) || size > MAX_PACKET_BYTES) continue
      let msg
      try { msg = JSON.parse(packet.data.toString('utf8')) } catch { continue }
      if (msg?.lobby !== this.room.id) continue
      let dirty = false
      if (typeof msg.name === 'string' && msg.name && !this.names.has(from)) {
        this.names.set(from, clean(msg.name, 24) || `Diver ${from.slice(-4)}`)
        this.hello(from)
        dirty = true
      }
      if (msg.plan && !this.plan && from === this.room.host && validPlanPacket(msg.plan)) {
        this.plan = msg.plan
        dirty = true
        while (this.planWaiters.length) this.planWaiters.shift()()
      }
      if (dirty) this.refresh()
      if (msg.data && typeof msg.data === 'object' && !Array.isArray(msg.data)) {
        this.emit({ type: 'packet', from, data: msg.data })
      }
    }
  }

  invite() {
    if (!this.lobby) return
    try {
      this.lobby.openInviteDialog()
    } catch {
      this.steam.api.overlay?.activateInviteDialog?.(this.lobby.id)
    }
  }

  close(reason) {
    if (this.stopped) return
    this.stopped = true
    clearInterval(this.poll)
    clearInterval(this.sync)
    while (this.planWaiters.length) this.planWaiters.shift()()
    if (this.steam.active === this) this.steam.active = null
    this.steam.setRichPresence('', null)
    this.room = null
    try { this.lobby?.leave() } catch {}
    if (reason) this.emit({ type: 'closed', reason })
  }
}

class SteamLobby {
  constructor(steam, onRooms) {
    this.steam = steam
    this.onRooms = onRooms
    this.timer = null
    this.busy = false
    this.running = false
  }

  start() {
    if (this.running) return
    this.running = true
    this.scan()
    this.timer = setInterval(() => this.scan(), 3500)
  }

  async scan() {
    if (!this.running || this.busy || !this.steam?.api?.matchmaking) return
    this.busy = true
    try {
      const list = await this.steam.api.matchmaking.getLobbies()
      if (!this.running) return
      const rooms = []
      for (const lobby of list || []) {
        try {
          if (lobby.getData('protocol') !== PROTOCOL) continue
          if (lobby.getData('public') !== '1') continue
          const cap = Number(lobby.getData('capacity'))
          const capacity = [2, 3, 4].includes(cap) ? cap : 4
          const count = Math.min(capacity, Math.max(1, Number(lobby.getMemberCount()) || 1))
          const rawDiff = lobby.getData('diff')
          const rawState = lobby.getData('state')
          rooms.push({
            id: String(lobby.id),
            mode: 'steam',
            name: clean(lobby.getData('name'), 16) || 'Steam Expedition',
            host: clean(lobby.getData('host'), 16) || 'Diver',
            capacity,
            count,
            diff: DIFFICULTIES.has(rawDiff) ? rawDiff : 'normal',
            state: ['open', 'refill', 'full', 'run'].includes(rawState) ? rawState : (count >= capacity ? 'full' : 'open'),
          })
        } catch { /* skip unreadable lobby */ }
      }
      this.onRooms(rooms)
    } catch {
      if (this.running) this.onRooms([])
    } finally {
      this.busy = false
    }
  }

  stop() {
    this.running = false
    clearInterval(this.timer)
    this.timer = null
  }
}

module.exports = {
  PROTOCOL,
  loadSteamConfig,
  resolveAppId,
  mapSteamLanguage,
  connectSteam,
  Steam,
  SteamRoom,
  SteamLobby,
  isLobby,
}
