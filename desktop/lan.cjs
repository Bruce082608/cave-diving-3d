'use strict'

const net = require('node:net')
const os = require('node:os')
const dgram = require('node:dgram')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')

const local = ip => net.isIPv4(ip) && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.|169\.254\.)/.test(ip)
const portOK = port => Number.isInteger(port) && port > 1023 && port <= 65535
const idOK = id => typeof id === 'string' && /^[a-f0-9]{12}$/.test(id)
const token = () => randomBytes(6).toString('hex')
// Hosts of public rooms shout a beacon once a second. Browsers listen on one port.
const LOBBY_PORT = Number(process.env.CAVE_LOBBY_PORT) || 18742
const GROUP = '239.255.77.12'
const difficulties = new Set(['casual', 'normal', 'real'])
function clean(text, max) {
  if (typeof text !== 'string') return ''
  return [...text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, max).join('').trim()
}
const ipv4 = () => Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && local(a.address))
// Directed broadcast addresses reach Wi-Fi peers whose access point drops multicast.
function broadcasts() {
  const out = new Set(['255.255.255.255'])
  for (const a of ipv4()) {
    const ip = a.address.split('.').map(Number), mask = a.netmask.split('.').map(Number)
    out.add(ip.map((b, i) => (b & mask[i]) | (~mask[i] & 255)).join('.'))
  }
  return [...out]
}
function address() {
  const addresses = Object.values(os.networkInterfaces()).flat().filter(a => !a.internal && local(a.address))
  return addresses.find(a => a.address === process.env.CAVE_LAN_IP)?.address || addresses[0]?.address || '127.0.0.1'
}
const nameOf = (name, id) => clean(name, 12) || '潜水员 ' + id.slice(-4)
function parse(code) {
  const match = /^([\d.]+):(\d{4,5})-([a-f0-9]{12})$/i.exec(code)
  if (!match || !local(match[1]) || !portOK(+match[2])) throw Error('局域网加入码无效')
  return { ip: match[1], port: +match[2], key: match[3].toLowerCase() }
}

function write(socket, msg) {
  if (!socket?.writable) return
  if (socket.writableLength > 4000000) return socket.destroy()
  socket.write(JSON.stringify(msg) + '\n')
}

// All guests also listen on a standby port. The host relays targeted TCP
// messages and distributes an ordered list of successors with every roster.
class LanRoom {
  constructor(emit) {
    this.emit = emit
    this.me = token()
    this.sockets = new Set()
    this.guests = new Map()
    this.server = net.createServer(socket => this.accept(socket))
    this.server.maxConnections = 12
  }

  async open(code, meta = {}) {
    const target = code && parse(code)
    this.key = target ? target.key : token()
    this.name = nameOf(meta?.name, this.me)
    const capacity = meta.capacity === undefined ? 4 : meta.capacity
    if (![2,3,4].includes(capacity)) throw Error('人数上限应为 2、3 或 4 人')
    this.meta = { capacity, name: clean(meta?.room, 16) || this.name + '的远征', public: meta?.public === true,
      diff: difficulties.has(meta?.difficulty) ? meta.difficulty : 'normal', run: false }
    if (!target && meta.world) {
      const {seed,difficulty,setup,markers,gen,map}=meta.world
      if (!Number.isSafeInteger(seed) || !difficulties.has(difficulty) || !Array.isArray(gen) ||
          map?.v!==1 || JSON.stringify(meta.world).length>380*1024) throw Error('无法读取存档地图')
      this.meta.diff=difficulty
      this.meta.plan={creator:this.me,locked:true,seed,setup,markers:markers===true,gen,map}
    }
    this.server.listen(0, '0.0.0.0')
    await once(this.server, 'listening')
    this.server.on('error', () => this.close('局域网监听中断'))
    this.port = this.server.address().port
    this.heartbeat = setInterval(() => {
      for (const socket of this.sockets) {
        if (Date.now() - socket.lastRead > 10000) socket.destroy()
        else if (socket.ready) write(socket, { ping: true })
      }
    }, 2000)
    if (target) return this.connect(target)
    this.roster = [{ id: this.me, ip: address(), port: this.port, name: this.name }]
    return this.publish()
  }

  watch(socket, receive) {
    this.sockets.add(socket)
    socket.lastRead = Date.now()
    socket.setNoDelay().setEncoding('utf8')
    socket.on('error', () => socket.destroy())
    socket.on('close', () => this.sockets.delete(socket))
    let pending = ''
    socket.on('data', chunk => {
      pending += chunk
      let end
      while ((end = pending.indexOf('\n')) !== -1 && !socket.destroyed) {
        if (end > 1000000) return socket.destroy()
        try {
          const msg = JSON.parse(pending.slice(0, end))
          pending = pending.slice(end + 1)
          socket.lastRead = Date.now()
          if (!socket.ready || !msg.ping) receive(msg)
        } catch { return socket.destroy() }
      }
      if (pending.length > 1000000) socket.destroy()
    })
  }

  accept(socket) {
    if (!local(socket.remoteAddress) || this.room?.host !== this.me) return socket.destroy()
    let id
    this.watch(socket, msg => {
      if (!id) {
        if (msg.key !== this.key || !idOK(msg.id) || msg.id === this.me || !portOK(msg.port) || this.guests.has(msg.id)) return socket.destroy()
        const existing = this.roster.find(p => p.id === msg.id)
        if (!existing && this.roster.length >= this.meta.capacity) return socket.end('{"full":true}\n')
        // 保留原队员的座位，载入期间只接受掉线重连。
        const slots = this.meta.slots
        if (slots && !slots.includes(msg.id)) {
          if (!this.meta.started) return socket.end('{"loading":true}\n')
          const vacant = slots.findIndex(old => !this.roster.some(p => p.id === old))
          if (vacant < 0) slots.push(msg.id)
          else slots[vacant] = msg.id
        }
        id = msg.id
        socket.ready = true
        this.guests.set(id, socket)
        if (!existing) this.roster.push({ id, ip: socket.remoteAddress, port: msg.port, name: nameOf(msg.name, id) })
        this.publish()
      } else this.route(id, msg.to, msg.data)
    })
    socket.on('close', () => {
      if (!this.stopped && this.guests.delete(id)) {
        this.roster = this.roster.filter(p => p.id !== id)
        this.publish()
      }
    })
  }

  connect(target, timeout = 5000) {
    return new Promise((resolve, reject) => {
      const socket = this.upstream = net.createConnection(target.port, target.ip)
      const timer = setTimeout(() => socket.destroy(), timeout)
      socket.on('connect', () => write(socket, { key: this.key, id: this.me, port: this.port, name: this.name }))
      this.watch(socket, msg => {
        if (msg.full || msg.loading) {
          reject(Error(msg.full ? '房间已满' : '队伍正在载入，请到达岸站后再加入'))
          return socket.destroy()
        }
        if (Array.isArray(msg.roster)) {
          const list = msg.roster, meta = msg.meta || {}
          const capacity = meta.capacity ?? 4, slots = meta.run ? meta.slots || list.map(p => p.id) : undefined
          if (![2,3,4].includes(capacity) || (slots && (!Array.isArray(slots) || slots.length > capacity ||
              !slots.every(idOK) || new Set(slots).size !== slots.length || !list.every(p => slots.includes(p.id))))) return socket.destroy()
          if (list.length < 2 || list.length > capacity || list[0].id === this.me || (target.id && list[0].id !== target.id) ||
              !list.some(p => p.id === this.me) || !list.every(p => idOK(p.id) && local(p.ip) && portOK(p.port)) ||
              new Set(list.map(p => p.id)).size !== list.length) return socket.destroy()
          clearTimeout(timer)
          socket.ready = true
          this.roster = list.map(p => ({ id: p.id, ip: p.ip, port: p.port, name: nameOf(p.name, p.id) }))
          this.meta = { capacity, slots, started: meta.started === true, name: clean(meta.name, 16) || this.roster[0].name + '的远征', public: meta.public === true,
            diff: difficulties.has(meta.diff) ? meta.diff : 'normal', run: meta.run === true, plan: meta.plan }
          resolve(this.publish())
        } else if (socket.ready) this.route(msg.from, this.me, msg.data)
      })
      socket.on('close', () => {
        clearTimeout(timer)
        if (!socket.ready) reject(Error('无法加入，请检查加入码、网络和防火墙'))
        else if (!this.stopped) this.recover()
      })
    })
  }

  publish() {
    const first = this.roster[0]
    const id = `${first.ip}:${first.port}-${this.key}`
    const members = this.roster.map(p => ({ id: p.id, name: p.name }))
    const { name, diff } = this.meta
    this.room = { id, me: this.me, host: first.id, members, name, capacity:this.meta.capacity, slots:this.meta.slots?.slice(), public: this.meta.public, diff, plan:this.meta.plan }
    for (const socket of this.guests.values()) write(socket, { roster: this.roster, meta: this.meta })
    if (first.id === this.me && this.meta.public) this.beacon()
    else this.quiet()
    this.emit({ type: 'room', room: this.room })
    return this.room
  }

  // The page marks the room as departed. Guests keep the flag for a later host migration.
  setMeta(meta) {
    if (!this.room || this.room.host!==this.me) return
    if (meta?.run === true && !this.meta.run) {
      this.meta.run = true
      this.meta.slots = this.roster.map(p => p.id)
    } else if (meta?.started === true && this.meta.run && !this.meta.started) {
      this.meta.started = true
    } else return
    this.publish()
  }

  beacon() {
    if (this.udp) return this.shout()
    const udp = this.udp = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    udp.on('error', () => this.quiet())
    udp.bind(0, () => {
      try { udp.setBroadcast(true); udp.setMulticastTTL(1); udp.setMulticastLoopback(true) } catch { /* best effort */ }
      this.shout()
    })
    this.beat = setInterval(() => this.shout(), 1000)
  }

  shout() {
    const room = this.room, udp = this.udp
    if (!room || !udp || room.host !== this.me) return
    const count = room.members.length
    const { capacity, run, started } = this.meta
    const state = count >= capacity ? 'full' : run ? started ? 'refill' : 'run' : 'open'
    const data = Buffer.from(JSON.stringify({ cave: 'lobby-v1', id: room.id, name: this.meta.name,
      host: room.members[0].name, count, capacity, diff: this.meta.diff, state }))
    for (const target of [GROUP, ...broadcasts()]) {
      try { udp.send(data, LOBBY_PORT, target, () => {}) } catch { /* socket closed */ }
    }
  }

  quiet() {
    clearInterval(this.beat)
    this.beat = null
    try { this.udp?.close() } catch { /* already closed */ }
    this.udp = null
  }

  // 单个客机闪断时，先尝试原房主，避免队伍被拆成两个同名房间。
  async recover() {
    const host = this.roster[0]
    this.emit({ type: 'reconnecting' })
    for (let i = 0; i < 2 && !this.stopped; i++) {
      await new Promise(resolve => setTimeout(resolve, 250))
      if (this.stopped) return
      try {
        const room = await this.connect(host, 1000)
        return this.emit({ type: 'reconnected', room })
      } catch (error) {
        if (error.message === '房间已满') return this.close('房间已满，空位已被补上')
      }
    }
    if (!this.stopped) await this.migrate()
    if (!this.stopped) this.emit({ type: 'reconnected', room: this.room })
  }

  async migrate() {
    this.roster.shift()
    const next = this.roster[0]
    if (next.id === this.me) {
      this.publish()
      this.grace = setTimeout(() => {
        this.roster = this.roster.filter(p => p.id === this.me || this.guests.has(p.id))
        this.publish()
      }, 8000)
      return
    }
    // The successor may learn about the disconnect slightly later.
    for (let i = 0; i < 8 && !this.stopped; i++) {
      await new Promise(resolve => setTimeout(resolve, 300))
      if (this.stopped) return
      try { await this.connect(next); return } catch { /* retry */ }
    }
    this.close('房主已离线，未能连接新房主')
  }

  route(from, to, data) {
    if (!this.room || from === to || !data || typeof data !== 'object' || Array.isArray(data)) return
    if (!this.roster.some(p => p.id === from) || !this.roster.some(p => p.id === to)) return
    if (to === this.me) this.emit({ type: 'packet', from, data })
    else if (this.room.host === this.me) write(this.guests.get(to), { from, data })
    else if (this.upstream.ready) write(this.upstream, { to, data })
  }

  send(to, data) { this.route(this.me, to, data) }

  close(reason) {
    if (this.stopped) return
    this.stopped = true
    clearInterval(this.heartbeat)
    clearTimeout(this.grace)
    this.quiet()
    for (const socket of this.sockets) socket.destroy()
    this.server.close()
    this.room = null
    if (reason) this.emit({ type: 'closed', reason })
  }
}

// Listens for beacons and reports the public rooms heard in the last 3.5 seconds.
class LanLobby {
  constructor(emit) {
    this.emit = emit
    this.rooms = new Map()
  }

  start() {
    if (this.socket) return this.flush()
    const socket = this.socket = dgram.createSocket({ type: 'udp4', reuseAddr: true })
    socket.on('error', () => {
      this.stop()
      this.emit({ type: 'lobby', rooms: [], total: 0, error: '无法搜索局域网房间，请检查防火墙后重试' })
    })
    socket.on('message', (buf, info) => this.hear(buf, info))
    socket.bind(LOBBY_PORT, () => {
      try { socket.addMembership(GROUP) } catch { /* no default route */ }
      for (const a of ipv4()) { try { socket.addMembership(GROUP, a.address) } catch { /* joined already */ } }
    })
    this.timer = setInterval(() => this.flush(), 1000)
    this.flush()
  }

  hear(buf, info) {
    if (buf.length > 2048 || !local(info.address)) return
    let m
    try { m = JSON.parse(buf) } catch { return }
    if (m?.cave !== 'lobby-v1' || typeof m.id !== 'string') return
    try { parse(m.id) } catch { return }
    const fresh = !this.rooms.has(m.id)
    const capacity = [2,3,4].includes(m.capacity) ? m.capacity : 4
    this.rooms.set(m.id, { id: m.id, name: clean(m.name, 16) || '局域网房间', host: clean(m.host, 12) || '潜水员',
      capacity, count: Math.min(capacity, Math.max(1, Math.trunc(m.count) || 1)), diff: difficulties.has(m.diff) ? m.diff : 'normal',
      state: ['open', 'refill', 'full', 'run'].includes(m.state) ? m.state : 'open', at: Date.now() })
    if (fresh) this.flush()
  }

  flush() {
    const now = Date.now(), order = { open: 0, refill: 1, full: 2, run: 3 }
    for (const [id, r] of this.rooms) if (now - r.at > 3500) this.rooms.delete(id)
    const rooms = [...this.rooms.values()].sort((a, b) => order[a.state] - order[b.state] || b.count - a.count)
    this.emit({ type: 'lobby', rooms, total: rooms.length })
  }

  stop() {
    clearInterval(this.timer)
    try { this.socket?.close() } catch { /* already closed */ }
    this.socket = null
    this.rooms.clear()
  }
}

module.exports = { LanRoom, LanLobby, parse, clean }
