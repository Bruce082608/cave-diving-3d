'use strict'

const net = require('node:net')
const os = require('node:os')
const { randomBytes } = require('node:crypto')
const { once } = require('node:events')

const local = ip => net.isIPv4(ip) && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|127\.|169\.254\.)/.test(ip)
const portOK = port => Number.isInteger(port) && port > 1023 && port <= 65535
const idOK = id => typeof id === 'string' && /^[a-f0-9]{12}$/.test(id)
const token = () => randomBytes(6).toString('hex')
function address() {
  const addresses = Object.values(os.networkInterfaces()).flat().filter(a => !a.internal && local(a.address))
  return addresses.find(a => a.address === process.env.CAVE_LAN_IP)?.address || addresses[0]?.address || '127.0.0.1'
}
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

  async open(code) {
    const target = code && parse(code)
    this.key = target ? target.key : token()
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
    this.roster = [{ id: this.me, ip: address(), port: this.port }]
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
        if (!existing && this.roster.length >= 4) return socket.end('{"full":true}\n')
        id = msg.id
        socket.ready = true
        this.guests.set(id, socket)
        if (!existing) this.roster.push({ id, ip: socket.remoteAddress, port: msg.port })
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

  connect(target) {
    return new Promise((resolve, reject) => {
      const socket = this.upstream = net.createConnection(target.port, target.ip)
      const timer = setTimeout(() => socket.destroy(), 5000)
      socket.on('connect', () => write(socket, { key: this.key, id: this.me, port: this.port }))
      this.watch(socket, msg => {
        if (msg.full) {
          reject(Error('房间已满'))
          return socket.destroy()
        }
        if (Array.isArray(msg.roster)) {
          const list = msg.roster
          if (list.length < 2 || list.length > 4 || list[0].id === this.me || (target.id && list[0].id !== target.id) ||
              !list.some(p => p.id === this.me) || !list.every(p => idOK(p.id) && local(p.ip) && portOK(p.port)) ||
              new Set(list.map(p => p.id)).size !== list.length) return socket.destroy()
          clearTimeout(timer)
          socket.ready = true
          this.roster = list
          resolve(this.publish())
        } else if (socket.ready) this.route(msg.from, this.me, msg.data)
      })
      socket.on('close', () => {
        clearTimeout(timer)
        if (!socket.ready) reject(Error('无法加入，请检查加入码、网络和防火墙'))
        else if (!this.stopped) this.migrate()
      })
    })
  }

  publish() {
    const first = this.roster[0]
    const id = `${first.ip}:${first.port}-${this.key}`
    const members = this.roster.map(p => ({ id: p.id, name: `潜水员 ${p.id.slice(-4)}` }))
    this.room = { id, me: this.me, host: first.id, members }
    for (const socket of this.guests.values()) write(socket, { roster: this.roster })
    this.emit({ type: 'room', room: this.room })
    return this.room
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
    for (const socket of this.sockets) socket.destroy()
    this.server.close()
    this.room = null
    if (reason) this.emit({ type: 'closed', reason })
  }
}

module.exports = { LanRoom, parse }
