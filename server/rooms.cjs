'use strict'
// One in-memory relay behind the game's same-origin WebSocket endpoint.
const { randomBytes, randomInt } = require('node:crypto')
const { createServer } = require('node:http')
const { createReadStream } = require('node:fs')
const path = require('node:path')
const { WebSocketServer, WebSocket } = require('ws')

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => Array.from({length: 8}, () => alphabet[randomInt(alphabet.length)]).join('')
const token = () => randomBytes(16).toString('hex')
const packets = new Set(['loaded', 'go', 'pose', 'request', 'book', 'rope', 'glow', 'permit'])

function start({ port = 18741, origin, grace = 90000 } = {}) {
  const rooms = new Map()
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url.split('?')[0] !== '/') return res.writeHead(404).end()
    res.setHeader('Content-Type','text/html; charset=utf-8')
    createReadStream(path.join(__dirname,'../洞穴潜水.html'))
      .on('error', () => res.writeHead(404).end()).pipe(res)
  })
  const ws = new WebSocketServer({
    server, path: '/coop', maxPayload: 128 * 1024, perMessageDeflate: false,
    verifyClient: ({origin: from, req}) => ws.clients.size < 256 &&
      from === (origin || 'http://' + req.headers.host)
  })
  function send(socket, data) {
    if (socket?.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > 1024 * 1024) return socket.terminate()
    socket.send(JSON.stringify(data))
  }
  function publish(room) {
    const members = room.players.map(({id}) => ({id, name: '潜水员 ' + id.slice(-4)}))
    const ready = room.players.filter(p => p.ready).map(p => p.id)
    for (const p of room.players) {
      send(p.socket, {type:'room', room:{id:room.id, me:p.id, host:members[0].id, members, ready}})
    }
  }
  function remove(room, p) {
    clearTimeout(p.timer)
    room.players = room.players.filter(other => other !== p)
    if (!room.players.length) rooms.delete(room.id)
    else publish(room)
  }
  ws.on('connection', socket => {
    let room, player, bytes = 0, frames = 0, epoch = Date.now()
    socket.alive = true
    socket.on('pong', () => { socket.alive = true })
    socket.on('error', () => socket.terminate())
    const deadline = setTimeout(() => socket.terminate(), 10000)
    function fail(message) {
      send(socket, {type:'error', message})
      socket.close(1008)
    }
    function enter(m) {
      if (m.type === 'create') {
        let id = code()
        while (rooms.has(id)) id = code()
        room = {id, players:[]}
        rooms.set(id, room)
      } else {
        room = rooms.get(m.code)
        if (!room) return fail('房间不存在或已关闭，请核对加入码')
      }
      if (m.type === 'resume') {
        player = room.players.find(p => p.ticket && p.ticket === m.ticket)
        if (!player) return fail('远征载入已过期，请重新组队')
        clearTimeout(player.timer)
        player.ticket = null
        player.socket?.close()
      } else {
        if (m.type !== 'create' && m.type !== 'join') return fail('请求无效')
        if (room.run) return fail('远征已出发，请等待下一局')
        if (room.players.length >= 4) return fail('房间已满')
        player = {id:token().slice(0,12), ready:false}
        room.players.push(player)
      }
      clearTimeout(deadline)
      player.socket = socket
      publish(room)
    }
    function launch(m) {
      if (room.players[0] !== player || room.players.length < 2 || !room.players.every(p => p.ready) ||
          !Number.isSafeInteger(m.seed) || !['casual','normal','real'].includes(m.difficulty)) {
        return send(socket, {type:'error', message:'请等待所有队员准备好后再出发'})
      }
      room.run = token()
      const config = {run:room.run, seed:m.seed, difficulty:m.difficulty, ids:room.players.map(p => p.id)}
      // Only the departure reload can reclaim a seat. Never include tickets in the roster.
      for (const p of room.players) {
        p.ticket = token()
        send(p.socket, {type:'launch', config, ticket:p.ticket})
        p.timer = setTimeout(() => {
          p.socket?.terminate()
          remove(room, p)
        }, grace).unref()
      }
    }
    socket.on('message', (buf, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (Date.now() - epoch >= 1000) { epoch = Date.now(); frames = bytes = 0 }
      if (binary || ++frames > 240 || (bytes += buf.length) > 512 * 1024) return socket.terminate()
      let m
      try { m = JSON.parse(buf) } catch { return fail('请求无效') }
      if (!m || typeof m.type !== 'string') return fail('请求无效')
      if (!player) return enter(m)
      if (player.socket !== socket || player.ticket) return
      if (m.type === 'leave') return socket.close()
      if (!room.run) {
        if (m.type === 'ready' && typeof m.yes === 'boolean' && player.ready !== m.yes) {
          player.ready = m.yes
          publish(room)
        }
        if (m.type === 'launch') launch(m)
        return
      }
      if (m.type !== 'packet' || m.data?.run !== room.run || !packets.has(m.data.type)) return
      const target = room.players.find(p => p.id === m.to)
      if (target && target !== player && !target.ticket) {
        // A malformed, deeply nested packet must not take down other rooms.
        try { send(target.socket, {type:'packet', from:player.id, data:m.data}) }
        catch { socket.terminate() }
      }
    })
    socket.on('close', () => {
      clearTimeout(deadline)
      if (!player || player.socket !== socket) return
      player.socket = null
      if (!player.ticket) remove(room, player)
    })
  })
  const pulse = setInterval(() => {
    for (const socket of ws.clients) {
      if (!socket.alive) socket.terminate()
      else { socket.alive = false; socket.ping() }
    }
  }, 15000)
  server.on('close', () => clearInterval(pulse))
  return server.listen(port, '127.0.0.1')
}
module.exports = { start }
if (require.main === module) start({origin:process.env.CAVE_ORIGIN, port:Number(process.env.PORT || 18741)})
