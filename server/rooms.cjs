'use strict'
// One in-memory relay behind the game's same-origin WebSocket endpoint.
// It also keeps the public lobby list and each room's recent chat.
// 每个网页另开一条常驻连接：用于统计在线人数和接收全服组队邀请，不占房间座位。
const { randomBytes, randomInt } = require('node:crypto')
const { createServer } = require('node:http')
const { createReadStream } = require('node:fs')
const path = require('node:path')
const { WebSocketServer, WebSocket } = require('ws')

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => Array.from({length: 8}, () => alphabet[randomInt(alphabet.length)]).join('')
const token = () => randomBytes(16).toString('hex')
const packets = new Set(['loaded', 'go', 'pose', 'request', 'book', 'rope', 'glow', 'permit', 'survey'])
// 出发时房主附带的洞穴生成记录：每次打乱的排列和用掉的随机数个数，客机照此复现房主的单机洞穴
const validGen = gen => Array.isArray(gen) && gen.length <= 8 && gen.every(g => g === null ||
  (g && Array.isArray(g.p) && g.p.length <= 512 && g.p.every(Number.isSafeInteger) && Number.isSafeInteger(g.n)))
const difficulties = new Set(['casual', 'normal', 'real'])
// Strip control and bidi characters, fold whitespace and cut by code points.
function clean(text, max) {
  if (typeof text !== 'string') return ''
  return [...text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, max).join('').trim()
}

// 邀请：弹窗显示 45 秒；同一房间 60 秒最多发一次，全服任意两次之间至少隔 5 秒
const INVITE_TTL = 45000
function start({ port = 18741, origin, grace = 90000, inviteRoom = 60000, inviteGap = 5000 } = {}) {
  const rooms = new Map(), watchers = new Set(), presence = new Set()
  let lobbyTimer = null, invitedAt = -Infinity, inviteSeq = 0
  const server = createServer((req, res) => {
    if (req.method !== 'GET' || req.url.split('?')[0] !== '/') return res.writeHead(404).end()
    res.setHeader('Content-Type','text/html; charset=utf-8')
    createReadStream(path.join(__dirname,'../洞穴潜水.html'))
      .on('error', () => res.writeHead(404).end()).pipe(res)
  })
  const ws = new WebSocketServer({
    // 出发消息带着房主的存档地图，上限放宽到 384 KB；每秒总量仍受下方 512 KB 限制
    server, path: '/coop', maxPayload: 384 * 1024, perMessageDeflate: false,
    // 在线的网页都挂着一条常驻连接，上限放宽到 1024
    verifyClient: ({origin: from, req}) => ws.clients.size < 1024 &&
      from === (origin || 'http://' + req.headers.host)
  })
  function send(socket, data) {
    if (socket?.readyState !== WebSocket.OPEN) return
    if (socket.bufferedAmount > 1024 * 1024) return socket.terminate()
    socket.send(JSON.stringify(data))
  }
  // Public rooms only. A joinable room comes first, then full and departed ones.
  function lobby() {
    const order = {open: 0, full: 1, run: 2}
    const list = [...rooms.values()].filter(r => r.public && r.players.length).map(r => ({
      id: r.id, name: r.name, host: r.players[0].name, count: r.players.length, diff: r.diff,
      state: r.run ? 'run' : r.players.length >= 4 ? 'full' : 'open', at: r.at
    })).sort((a, b) => order[a.state] - order[b.state] || b.count - a.count || b.at - a.at)
    return {type: 'lobby', rooms: list.slice(0, 60), total: list.length, online: presence.size}
  }
  function lobbyChanged(room) {
    if (room && !room.public) return
    if (lobbyTimer || !watchers.size) return
    lobbyTimer = setTimeout(() => {
      lobbyTimer = null
      const data = lobby()
      for (const socket of watchers) send(socket, data)
    }, 250)
  }
  function publish(room) {
    const members = room.players.map(({id, name}) => ({id, name}))
    const ready = room.players.filter(p => p.ready).map(p => p.id)
    for (const p of room.players) {
      send(p.socket, {type:'room', room:{id:room.id, me:p.id, host:members[0].id, members, ready,
        name:room.name, public:room.public, diff:room.diff}})
    }
    lobbyChanged(room)
  }
  function remove(room, p) {
    clearTimeout(p.timer)
    room.players = room.players.filter(other => other !== p)
    if (!room.players.length) { rooms.delete(room.id); lobbyChanged(room) }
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
      const nick = clean(m.name, 12)
      if (m.type === 'create') {
        let id = code()
        while (rooms.has(id)) id = code()
        room = {id, players:[], chat:[], seq:0, at:Date.now(), public:m.public === true, invitedAt:-Infinity,
          diff: difficulties.has(m.difficulty) ? m.difficulty : 'normal'}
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
        const id = token().slice(0,12)
        player = {id, ready:false, name:nick || '潜水员 ' + id.slice(-4), said:[]}
        room.players.push(player)
        if (m.type === 'create') room.name = clean(m.room, 16) || player.name + '的远征'
      }
      clearTimeout(deadline)
      player.socket = socket
      publish(room)
      if (room.chat.length) send(socket, {type:'chatlog', list:room.chat})
    }
    // At most one line every 0.4 s and five lines in any five seconds.
    function chat(m) {
      const text = clean(m.text, 120), now = Date.now()
      player.said = player.said.filter(t => now - t < 5000)
      if (!text || player.said.length >= 5 || now - (player.said.at(-1) || 0) < 400) return
      player.said.push(now)
      const line = {id:++room.seq, from:player.id, name:player.name, text, at:now}
      room.chat.push(line)
      if (room.chat.length > 40) room.chat.shift()
      for (const p of room.players) if (!p.ticket) send(p.socket, {type:'chat', msg:line})
    }
    // 一键邀请：只有公开、未满、未出发的房间能发，送给所有在线网页；全队共用冷却
    function invite() {
      const now = Date.now(), reply = fields => send(socket, {type:'invited', ...fields})
      if (!room.public) return reply({error:'私密房间不向全服发邀请，请把加入码发给好友'})
      if (room.players.length >= 4) return reply({error:'房间已满'})
      const mine = room.invitedAt + inviteRoom - now, all = invitedAt + inviteGap - now
      if (mine > 0) return reply({error:`邀请已发出，${Math.ceil(mine / 1000)} 秒后可再次邀请`, wait:mine})
      if (all > 0) return reply({error:`刚有其他房间发出邀请，请 ${Math.ceil(all / 1000)} 秒后再试`, wait:all})
      room.invitedAt = invitedAt = now
      const data = {type:'invite', id:++inviteSeq, from:player.name, ttl:INVITE_TTL,
        room:{id:room.id, name:room.name, host:room.players[0].name, count:room.players.length, diff:room.diff}}
      for (const other of presence) send(other, data)
      // 队员自己的网页也在名单里，人数里扣掉
      const count = Math.max(0, presence.size - room.players.length)
      for (const p of room.players) send(p.socket, {type:'invited', by:player.id, name:player.name, count, wait:inviteRoom})
    }
    function launch(m) {
      if (room.players[0] !== player || room.players.length < 2 || !room.players.every(p => p.ready) ||
          !Number.isSafeInteger(m.seed) || !difficulties.has(m.difficulty)) {
        return send(socket, {type:'error', message:'请等待所有队员准备好后再出发'})
      }
      room.run = token()
      room.diff = m.difficulty
      lobbyChanged(room)
      const config = {run:room.run, seed:m.seed, difficulty:m.difficulty, ids:room.players.map(p => p.id)}
      // 地图只有和生成记录一起才有意义；内容由各客户端自行校验
      if (validGen(m.gen)) {
        config.gen = m.gen
        if (m.map && typeof m.map === 'object' && !Array.isArray(m.map)) config.map = m.map
      }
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
      if (!player) {
        if (m.type === 'hello') {
          clearTimeout(deadline)
          if (!presence.has(socket)) { presence.add(socket); lobbyChanged() }
          return
        }
        if (m.type === 'browse') {
          // A lobby watcher holds no seat. It may still create or join later.
          clearTimeout(deadline)
          if (watchers.has(socket)) return
          watchers.add(socket)
          return send(socket, lobby())
        }
        if (m.type === 'unbrowse') return void watchers.delete(socket)
        // 常驻连接只看大厅、收邀请，进房间另开连接
        if (presence.has(socket)) return
        watchers.delete(socket)
        return enter(m)
      }
      if (player.socket !== socket || player.ticket) return
      if (m.type === 'leave') return socket.close()
      if (m.type === 'chat') return chat(m)
      if (!room.run) {
        if (m.type === 'ready' && typeof m.yes === 'boolean' && player.ready !== m.yes) {
          player.ready = m.yes
          publish(room)
        }
        if (m.type === 'launch') launch(m)
        if (m.type === 'invite') invite()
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
      watchers.delete(socket)
      if (presence.delete(socket)) lobbyChanged()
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
  server.on('close', () => { clearInterval(pulse); clearTimeout(lobbyTimer) })
  return server.listen(port, '127.0.0.1')
}
module.exports = { start, clean }
if (require.main === module) start({origin:process.env.CAVE_ORIGIN, port:Number(process.env.PORT || 18741)})
