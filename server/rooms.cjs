'use strict'
// Ordinary rooms live in memory. The public world persists independently in SQLite.
// It also keeps the public lobby list and each room's recent chat.
// 每个网页另开一条常驻连接：用于统计在线人数和接收全服组队邀请，不占房间座位。
const { randomBytes, randomInt } = require('node:crypto')
const { createServer } = require('node:http')
const { createReadStream, mkdtempSync, rmSync } = require('node:fs')
const path = require('node:path')
const { WebSocketServer, WebSocket } = require('ws')

const maxPlayers = 4
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () => Array.from({length: 8}, () => alphabet[randomInt(alphabet.length)]).join('')
const token = () => randomBytes(16).toString('hex')
const packets = new Set(['loaded', 'go', 'pose', 'request', 'book', 'rope', 'unrope', 'glow', 'unglow', 'sign', 'unsign', 'permit', 'survey', 'sync'])
// 出发时房主附带的洞穴生成记录：每次打乱的排列和用掉的随机数个数，客机照此复现房主的单机洞穴
const validGen = gen => Array.isArray(gen) && gen.length <= 8 && gen.every(g => g === null ||
  (g && Array.isArray(g.p) && g.p.length <= 512 && g.p.every(Number.isSafeInteger) && Number.isSafeInteger(g.n)))
const difficulties = new Set(['casual', 'normal', 'real'])
// 建房人只提供复现洞穴和草图所需的字段。接任房主只能发起出发，不能替换它们。
function lockedWorld(m) {
  if (!Number.isSafeInteger(m.seed) || !difficulties.has(m.difficulty) ||
      !['easy','real'].includes(m.setup?.buoyancy) || typeof m.setup.autoLevel!=='boolean' ||
      !validGen(m.gen) || !m.gen.length || m.map?.v!==1) return
  const setup={buoyancy:m.difficulty==='real'?'real':m.setup.buoyancy,
    autoLevel:m.difficulty==='casual' || (m.difficulty==='normal' && m.setup.autoLevel)}
  return {seed:m.seed,difficulty:m.difficulty,setup,markers:m.markers===true,gen:m.gen,map:m.map}
}

// 只累计本次远征的新增内容，初始地图始终保持不变。用于补位、断线和建房人提前离开。
function surveyLog(laid, posted) {
  const cells=new Set(), disc=new Set(), sq=new Set(), trails=[], ropes=new Map(), cut=new Map(), taken=new Set()
  // 新立的告示牌按编号留存。建房存档带来的旧牌以序号指认，拆下后记下位置，供结算时核对。
  const signs=new Map(), unposted=new Map()
  let trailBytes=0, points=0
  const ints=(a,n)=>Array.isArray(a) && a.length<=n && a.every(Number.isSafeInteger)
  // 建房存档带来的旧绳以序号指认。坐标是 0.01 米精度的逐点差分。
  function base(key) {
    const a=/^base:\d{1,3}$/.test(key) && Array.isArray(laid) && laid[key.slice(5)]
    if (!ints(a,60000) || a.length<6 || a.length%3) return
    const p=[0,0,0], pts=[]
    a.forEach((d,i)=>{ p[i%3]+=d; if (i%3===2) pts.push(p.map(v=>v/100)) })
    return pts
  }
  function record(from,m) {
    if (m.type==='rope') {
      if (!Number.isSafeInteger(m.id) || !Number.isInteger(m.index) || !Array.isArray(m.pts) ||
          m.pts.length>64 || !m.pts.every(p=>Array.isArray(p) && p.length===3 && p.every(v=>Number.isFinite(v) && Math.abs(v)<20000))) return
      const key=from+':'+m.id, line=ropes.get(key)||[]
      if (cut.has(key)) return
      if (m.index<0 || m.index>line.length || (!line.length && ropes.size>=600)) return
      for (const p of m.pts.slice(line.length-m.index)) {
        if (points>=20000 || line.length>=8192) break
        line.push(p.map(v=>Math.round(v*100)/100))
        points++
      }
      if (line.length) ropes.set(key,line)
      return
    }
    // 全队都能收绳和荧光棒。留一份记录，归队者和提前离开的建房人据此删掉。
    if (m.type==='unrope') {
      const key=typeof m.key==='string'?m.key:from+':'+m.id
      if (cut.has(key)) return
      const laying=ropes.get(key), line=laying||base(key)
      if (!line) return
      if (laying) { ropes.delete(key); points-=line.length }
      if (cut.size<1200) cut.set(key,line)
      return
    }
    if (m.type==='unglow') {
      if (typeof m.id==='string' && /^[a-f0-9]{12}:\d{1,12}$/.test(m.id) && taken.size<4000) taken.add(m.id)
      return
    }
    if (m.type==='sign') {
      const text=clean(m.text,40)
      if (!text || typeof m.id!=='string' || !m.id.startsWith(from+':') || signs.size>=400 || signs.has(m.id) || unposted.has(m.id) ||
          ![m.p,m.f].every(a=>Array.isArray(a) && a.length===3 && a.every(v=>Number.isFinite(v) && Math.abs(v)<20000))) return
      signs.set(m.id,[...m.p,...m.f].map(v=>Math.round(v*1000)/1000).concat(m.wall===true?1:0,text))
      return
    }
    if (m.type==='unsign') {
      if (typeof m.id!=='string' || !/^(?:base|[a-f0-9]{12}):\d{1,12}$/.test(m.id) || unposted.size>=800) return
      unposted.set(m.id,signs.get(m.id) || (m.id.startsWith('base:') && Array.isArray(posted) && posted[m.id.slice(5)]) || null)
      signs.delete(m.id)
      return
    }
    if (m.type!=='survey') return
    let k=0
    if (ints(m.cells,20000)) for (const d of m.cells) {
      k+=d
      if (k>=-16777216 && k<33554432 && cells.size<400000) cells.add(k)
    }
    for (const [set,a] of [[disc,m.disc],[sq,m.sq]])
      if (ints(a,4096)) for (const id of a) if (id>=0 && id<4096) set.add(id)
    if (Array.isArray(m.trails)) for (const t of m.trails.slice(-60)) {
      if (!ints(t,60000) || t.length<6 || t.length%3) continue
      const bytes=JSON.stringify(t).length
      trails.push({t,bytes})
      trailBytes+=bytes
      while (trails.length>60 || trailBytes>300*1024) trailBytes-=trails.shift().bytes
    }
  }
  function snapshot() {
    const sorted=[...cells].sort((a,b)=>a-b)
    return {cells:sorted.map((v,i)=>i?v-sorted[i-1]:v),disc:[...disc],sq:[...sq],
      trails:trails.map(x=>x.t),ropes:[...ropes],cut:[...cut],taken:[...taken],signs:[...signs],unposted:[...unposted]}
  }
  return {record,snapshot}
}
// Strip control and bidi characters, fold whitespace and cut by code points.
function clean(text, max) {
  if (typeof text !== 'string') return ''
  return [...text.normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, max).join('').trim()
}

// 邀请：弹窗显示 45 秒；同一房间 60 秒最多发一次，全服任意两次之间至少隔 5 秒
const INVITE_TTL = 45000
// 潜水证书头衔只转发编号，名称由各客户端按自己的语言显示。
const certificate = t => typeof t === 'string' && /^[a-z]{2,8}$/.test(t) ? t : undefined
function start({ port = 18741, origin, grace = 90000, recovery = 60000, heartbeat = 5000, inviteRoom = 60000, inviteGap = 5000, feedbackDir, rescueGap, map, eventFile, eventTick = 5000, worldFile = process.env.CAVE_WORLD_FILE || (port===0 ? ':memory:' : path.join(__dirname,'../data/common.sqlite')) } = {}) {
  const rooms = new Map(), watchers = new Set(), presence = new Set()
  const shared=require('./common-world.cjs').commonWorld(worldFile,token(),send,{...(rescueGap?{gap:rescueGap}:{}),...(map?{map}:{})})
  rooms.set(shared.id,shared)
  // 帕劳单独一个进程，只有这一间常驻房，不建好友房。关门后不再放人进来，已在水下的玩家转为离线返程。
  const event=eventFile && require('./event.cjs').event({file:eventFile})
  const ENDED='帕劳的共探暂时关闭，请稍后再来'
  // 凭证只下发给建房人。结算后短暂保留，成功写盘后客户端确认领取。
  const results = new Map()
  let resultBytes=0
  function forget(key) {
    const result=results.get(key)
    if (!result) return
    clearTimeout(result.timer)
    resultBytes-=result.bytes
    results.delete(key)
  }
  function settle(room) {
    if (!room.log) return
    const key=room.receipt, data=JSON.stringify({type:'result',key,seed:room.world.seed,map:room.log.snapshot()})
    const bytes=Buffer.byteLength(data)
    results.set(key,{data,bytes,timer:setTimeout(()=>forget(key),86400000).unref()})
    resultBytes+=bytes
    while (results.size>512 || resultBytes>64*1024*1024) forget(results.keys().next().value)
  }
  let lobbyTimer = null, invitedAt = -Infinity, inviteSeq = 0
  let mailbox
  const server = createServer((req, res) => {
    // 本机开发服共用端口。线上由 Nginx 直连独立信箱，不跟随房间滚动重启。
    if (!origin && /^\/(?:feedback|stats)(?:[/?]|$)/.test(req.url)) {
      if (!mailbox) {
        // 端口 0 的临时试玩服务不读写开发者自己的信箱和在线统计，多项测试也不争同一个数据库。
        const temp=port===0 && !feedbackDir ? mkdtempSync(path.join(require('node:os').tmpdir(),'cave-mail-')) : null
        mailbox=require('./feedback.cjs').feedback({dir:temp||feedbackDir})
        server.once('close',()=>{
          mailbox.close()
          if (temp) rmSync(temp,{recursive:true,force:true,maxRetries:3})
        })
      }
      return mailbox.handle(req,res)
    }
    if (event && req.url.startsWith(event.base)) return event.handle(req,res,()=>({id:shared.id,name:shared.name,count:shared.players.length,rescue:shared.squad.open}))
    const route=req.url.split('?')[0]
    if (!origin && !event && route==='/palau/event') return res.setHeader('Content-Type','application/json').end('{"open":false}')
    const track=/^\/music\/(?:menu|calm|tense|death|free)-[0-9a-f]{12}\.mp3$/.test(route)
    if (req.method !== 'GET' || (!track && route !== '/')) return res.writeHead(404).end()
    res.setHeader('Content-Type',track ? 'audio/mpeg' : 'text/html; charset=utf-8')
    if (track) res.setHeader('Cache-Control','public, max-age=31536000, immutable')
    createReadStream(path.join(__dirname,'../web',track ? route.slice(1) : 'index.html'))
      .on('error', () => res.writeHead(404).end()).pipe(res)
  })
  const ws = new WebSocketServer({
    // 出发消息带着房主的存档地图，上限放宽到 384 KB；每秒总量仍受下方 512 KB 限制
    // 压缩高频姿态和大块测绘数据。名单、凭证、语音不进入压缩上下文。
    server, path: '/coop', maxPayload: 384 * 1024,
    perMessageDeflate: {serverMaxWindowBits:11, clientNoContextTakeover:true,
      concurrencyLimit:4, zlibDeflateOptions:{level:1,memLevel:4}},
    // 在线的网页都挂着一条常驻连接，上限放宽到 1024
    verifyClient: ({origin: from, req}) => ws.clients.size < 1024 &&
      from === (origin || 'http://' + req.headers.host)
  })
  // 共探中一人最多同时收到八名潜水员的动作。只给支持合包的接收端短暂攒一批，
  // 仍按收到的顺序投递。其他消息先冲掉暂存的动作，不让交接、离队或语音越过先前的姿态。
  function flushPoses(socket) {
    const poses=socket.poses
    if (!poses) return
    socket.poses=null
    clearTimeout(socket.poseTimer)
    if (socket.readyState!==WebSocket.OPEN) return
    const msg=poses.length===1 ? poses[0] : {type:'poses',list:poses.map(p=>[p.from,p.data])}
    // 定时发送已离开接收消息的 try 块。单批发送异常不能中断别的房间。
    try { socket.send(JSON.stringify(msg),{compress:true}) }
    catch { socket.terminate() }
  }
  function send(socket, data, crowded=false) {
    if (socket?.readyState !== WebSocket.OPEN) return
    // 慢连接优先保留名单、装备与布线。下一帧会带来最新姿态。
    if (socket.bufferedAmount > 1024 * 1024) return socket.terminate()
    const kind = data.type === 'packet' && data.data.type
    if (socket.bufferedAmount > 12 * 1024 &&
        (kind === 'voice' || kind === 'permit' || (kind === 'pose' && !data.data.p?.bye))) return
    if (crowded && socket.poseBatch && kind==='pose' && !data.data.p?.bye) {
      if (!socket.poses) {
        socket.poses=[data]
        socket.poseTimer=setTimeout(flushPoses,4,socket).unref()
      } else if (socket.poses.push(data)>=8) flushPoses(socket)
      return
    }
    if (socket.poses) flushPoses(socket)
    socket.send(JSON.stringify(data),{compress:kind === 'pose' || kind === 'survey'})
  }
  // 等原队进入岸站再开放补位，加载期间不改变出发名单。
  // 旧版私密房主没有选择过补位规则，仍只允许原队员归队。
  const refill = room => room.allowRefill && room.started && room.players.length > 0 && room.players.length < room.capacity
  function lobby() {
    const order = {open: 0, refill: 1, full: 2, run: 3}
    const list = [...rooms.values()].filter(r => !r.shared && r.public && r.players.length).map(r => ({
      id: r.id, name: r.name, host: r.players[0].name, witness:r.players[0].witness, title:r.players[0].title, count: r.players.length, diff: r.diff,
      state: r.players.length >= r.capacity ? 'full' : r.run ? refill(r) ? 'refill' : 'run' : 'open',
      capacity: r.capacity, at: r.at
    })).sort((a, b) => order[a.state] - order[b.state] || b.count - a.count || b.at - a.at)
    return {type: 'lobby', shared:{shared:true,id:shared.id,name:shared.name,diff:shared.diff,count:shared.players.length,rescue:shared.squad.open,state:'open'}, rooms: list.slice(0, 60), total: list.length, online: presence.size}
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
    const members = room.players.map(({id, name, witness, title}) => ({id, name, ...(witness ? {witness:true} : {}), ...(title ? {title} : {})}))
    if (room.shared) room.config.ids=members.map(m=>m.id)
    const ready = room.players.filter(p => p.ready).map(p => p.id)
    const fastPose = room.players.every(p=>p.fastPose)
    for (const p of room.players) {
      send(p.socket, {type:'room', reconnect:p.key, room:{id:room.id, me:p.id, shared:room.shared, host:room.shared?null:members[0].id, members, ready, slots:room.config?.ids,
        name:room.name, public:room.public, capacity:room.shared?undefined:room.capacity, diff:room.diff, plan:room.plan, realtime:true, fastPose, pickupAck:room.pickupAck}})
    }
    lobbyChanged(room)
  }
  function discard(room, p) {
    clearTimeout(p.timer)
    room.returning.delete(p.key)
    if (room.shared) {
      if (!room.players.includes(p)) room.forget(p)
      return
    }
    if (!room.players.length && !room.returning.size && rooms.delete(room.id)) settle(room)
  }
  function remove(room, p, lost = false) {
    clearTimeout(p.timer)
    p.synced=false; p.chart=false; p.pose=null; p.listeners=[]
    p.socket = null
    room.players = room.players.filter(other => other !== p)
    // 只记身份，不留座位。空房从大厅消失，整队同时掉线也可以凭各自凭证回来。
    if (lost && p.key) {
      room.returning.set(p.key,p)
      if (room.returning.size > (room.shared ? 1024 : room.capacity)) discard(room,room.returning.values().next().value)
      p.timer = setTimeout(() => discard(room,p), recovery).unref()
    } else discard(room,p)
    publish(room)
  }
  function departure(room,p) {
    return {type:'launch', config:{...room.config,refill:p.refill}, ticket:p.ticket, reconnect:p.key}
  }
  function board(room,p) {
    p.ticket = token()
    send(p.socket, departure(room,p))
    p.timer = setTimeout(() => {
      p.socket?.terminate()
      remove(room,p)
    }, grace).unref()
  }
  ws.on('connection', (socket, request) => {
    let room, player, caughtUp = false, bytes = 0, frames = 0, voices = 0, writes = 0, epoch = Date.now()
    request.socket.setNoDelay(true)
    socket.lastSeen = Date.now()
    socket.on('pong', () => { socket.lastSeen = Date.now() })
    socket.on('error', () => socket.terminate())
    const deadline = setTimeout(() => socket.terminate(), 10000)
    function fail(message) {
      send(socket, {type:'error', message})
      socket.close(1008)
    }
    function enter(m) {
      if (event && !event.open()) return fail(ENDED)
      if (event && m.type === 'create') return fail('帕劳只开放全服共探')
      const nick = clean(m.name, 12)
      if (m.type === 'create') {
        const capacity = m.capacity === undefined ? maxPlayers : m.capacity
        if (!Number.isInteger(capacity) || capacity < 2 || capacity > maxPlayers) return fail('人数上限应为 2、3 或 4 人')
        let id = code()
        while (rooms.has(id)) id = code()
        room = {id, capacity, allowRefill:m.public === true || m.capacity !== undefined, players:[], returning:new Map(), chat:[], seq:0, at:Date.now(), public:m.public === true, invitedAt:-Infinity,
          diff: difficulties.has(m.difficulty) ? m.difficulty : 'normal'}
        if (m.world) {
          const w=lockedWorld(m.world)
          if (!w) return fail('存档地图不完整，请重新选择')
          room.world=w
          room.diff=w.difficulty
          room.plan={seed:w.seed,setup:w.setup,markers:w.markers,locked:true}
          room.receipt=token()
        }
        rooms.set(id, room)
      } else {
        room = rooms.get(m.code)
        if (!room) return fail('房间不存在或已关闭，请核对加入码')
      }
      if (m.type === 'reconnect') {
        player = room.players.find(p => p.key && p.key === m.key) || room.returning.get(m.key)
        if (!player) return fail('归队凭证已失效或空位已被补上，请重新加入')
        if (room.returning.has(m.key)) {
          if (room.players.length >= room.capacity) return fail('房间已满')
          room.players.push(player)
          discard(room,player)
        }
        player.socket?.terminate()
        // 出发包或刷新后的首个响应可能刚好丢在断线时。
        if (player.ticket && m.run === room.run) {
          clearTimeout(player.timer)
          player.ticket = null
        }
      } else if (m.type === 'resume') {
        player = room.players.find(p => p.ticket && p.ticket === m.ticket)
        if (!player) return fail('远征载入已过期，请重新组队')
        clearTimeout(player.timer)
        player.ticket = null
        player.socket?.close()
      } else {
        if (m.type !== 'create' && m.type !== 'join') return fail('请求无效')
        if (room.shared && (!m.recover || m.shared!==1)) return fail('请从新版大厅进入全服共探')
        if (!room.shared && room.run && !(refill(room) && m.recover)) return fail('远征已出发，暂无补位名额')
        if (!room.shared && !room.players.length && m.type !== 'create') return fail('房间已关闭')
        if (room.players.length >= room.capacity) return fail('房间已满')
        const id = token().slice(0,12)
        player = {id, witness:m.witness===true, title:certificate(m.title), key:m.recover ? token() : undefined, ready:false, name:nick || '潜水员 ' + id.slice(-4), said:[]}
        if (room.shared) player.refill=true
        else if (room.run) {
          // 先复用离队者的座位，否则追加新座位。现有队员的颜色和岸站站位不变。
          const ids = room.config.ids
          const slot = ids.findIndex(old => !room.players.some(p => p.id === old))
          if (slot < 0) ids.push(id)
          else {
            const previous = [...room.returning.values()].find(p => p.id === ids[slot])
            if (previous) discard(room,previous)
            ids[slot] = id
          }
          player.refill = true
        }
        room.players.push(player)
        if (m.type==='create' && room.world) {
          room.plan.creator=id
          send(socket,{type:'receipt',key:room.receipt,code:room.id})
        }
        if (m.type === 'create') room.name = clean(m.room, 16) || player.name + '的远征'
      }
      clearTimeout(deadline)
      player.synced=false
      player.socket = socket
      socket.poseBatch = !!room.shared && m.poseBatch===1
      player.fastPose = m.fastPose===1
      publish(room)
      if (room.chat.length) send(socket, {type:'chatlog', list:room.chat})
      if (m.type === 'join' && player.refill) board(room,player)
      else if (player.ticket) send(socket, departure(room,player))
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
      if (room.players.length >= room.capacity) return reply({error:'房间已满'})
      const mine = room.invitedAt + inviteRoom - now, all = invitedAt + inviteGap - now
      if (mine > 0) return reply({error:`邀请已发出，${Math.ceil(mine / 1000)} 秒后可再次邀请`, wait:mine})
      if (all > 0) return reply({error:`刚有其他房间发出邀请，请 ${Math.ceil(all / 1000)} 秒后再试`, wait:all})
      room.invitedAt = invitedAt = now
      const data = {type:'invite', id:++inviteSeq, from:player.name, ttl:INVITE_TTL,
        room:{id:room.id, name:room.name, host:room.players[0].name, count:room.players.length, capacity:room.capacity, diff:room.diff}}
      for (const other of presence) send(other, data)
      // 队员自己的网页也在名单里，人数里扣掉
      const count = Math.max(0, presence.size - room.players.length)
      for (const p of room.players) send(p.socket, {type:'invited', by:player.id, name:player.name, count, wait:inviteRoom})
    }
    function launch(m) {
      if (room.world) m=room.world
      if (room.players[0] !== player || room.players.length < 2 || !room.players.every(p => p.ready) ||
          !Number.isSafeInteger(m.seed) || !difficulties.has(m.difficulty)) {
        return send(socket, {type:'error', message:'请等待所有队员准备好后再出发'})
      }
      if (room.plan && (m.seed!==room.plan.seed || m.difficulty!==room.diff))
        return send(socket,{type:'error',message:'地图已变更，请房主重新选择'})
      room.run = token()
      room.diff = m.difficulty
      lobbyChanged(room)
      const config = {run:room.run, seed:m.seed, difficulty:m.difficulty, ids:room.players.map(p => p.id)}
      if (room.world) {
        config.markers=room.world.markers
        room.log=surveyLog(room.world.map.laid,room.world.map.signs)
      }
      if (room.plan) config.setup=room.plan.setup
      else if (['easy','real'].includes(m.setup?.buoyancy) && typeof m.setup.autoLevel==='boolean')
        config.setup={buoyancy:m.setup.buoyancy,autoLevel:m.setup.autoLevel}
      // 地图只有和生成记录一起才有意义；内容由各客户端自行校验
      if (validGen(m.gen)) {
        config.gen = m.gen
        if (m.map && typeof m.map === 'object' && !Array.isArray(m.map)) config.map = m.map
      }
      for (const p of room.returning.values()) discard(room,p)
      room.config = config
      for (const p of room.players) board(room,p)
    }
    socket.on('message', (buf, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (Date.now() - epoch >= 1000) { epoch = Date.now(); frames = bytes = voices = writes = 0 }
      if (binary || ++frames > 240 || (bytes += buf.length) > 512 * 1024) return socket.terminate()
      let m
      try { m = JSON.parse(buf) } catch { return fail('请求无效') }
      if (!m || typeof m.type !== 'string') return fail('请求无效')
      socket.lastSeen = Date.now()
      if (m.type === 'ping') return send(socket,{type:'pong',at:Number.isFinite(m.at)?m.at:undefined})
      if (!player) {
        if (presence.has(socket) && m.type==='result' && typeof m.key==='string') {
          const result=results.get(m.key)
          if (result && !socket.bufferedAmount) socket.send(result.data)
          else if (!result && rooms.get(m.code)?.receipt!==m.key) send(socket,{type:'result',key:m.key})
          return
        }
        if (presence.has(socket) && m.type==='received') return forget(m.key)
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
      if (player.socket !== socket) return
      // 拿到票据后，普通的页面刷新仍保留座位；只有明确取消才立即撤销票据。
      if (m.type === 'leave') { remove(room,player); return socket.close() }
      if (player.ticket) return
      if (m.type === 'witness' && !player.witness) {
        player.witness=true
        publish(room)
        return
      }
      if (m.type === 'chat') return chat(m)
      // 只在同一房间、同一次远征中实时转发，不进入聊天历史。
      if (m.type === 'packet' && m.data?.run === (room.run || '') && m.data?.type === 'voice') {
        const d = m.data
        if (++voices > 45 || buf.length > 640 || !Number.isSafeInteger(d.n) ||
            typeof d.audio !== 'string' || !/^[A-Za-z0-9+/]{324}$/.test(d.audio)) return
        if (room.shared) return room.relay(player,d)
        for (const target of room.players) {
          if (target === player || target.ticket || (m.to !== '*' && target.id !== m.to)) continue
          try { send(target.socket,{type:'packet',from:player.id,data:d}) } catch { socket.terminate() }
        }
        return
      }
      if (room.shared) {
        try {
          if (m.type==='catchup' && !caughtUp) {
            caughtUp=true
            room.catchup(player,m.terrain)
          } else if (m.type==='packet' && m.data?.run===room.run) {
            // 常驻图额外限制写盘频率，动作包与语音独立计数。
            if (m.data.type!=='pose' && ++writes>32) return socket.terminate()
            room.packet(player,m.data,buf.length)
          }
        } catch (err) {
          console.error('常驻图同步失败',err)
          socket.terminate()
        }
        return
      }
      if (!room.run) {
        if (!room.plan && m.type==='plan' && player===room.players[0] && Number.isSafeInteger(m.seed) &&
            difficulties.has(m.difficulty) && ['easy','real'].includes(m.setup?.buoyancy) && typeof m.setup.autoLevel==='boolean') {
          room.diff=m.difficulty
          room.plan={seed:m.seed,setup:{
            buoyancy:room.diff==='real'?'real':m.setup.buoyancy,
            autoLevel:room.diff==='casual' || (room.diff==='normal' && m.setup.autoLevel)
          }}
          for (const member of room.players) member.ready=false
          return publish(room)
        }
        if (m.type === 'ready' && typeof m.yes === 'boolean' && player.ready !== m.yes) {
          player.ready = m.yes
          publish(room)
        }
        if (m.type === 'launch') launch(m)
        if (m.type === 'invite') invite()
        return
      }
      if (m.type === 'started' && room.players[0] === player && !room.started) {
        room.started = true
        return lobbyChanged(room)
      }
      // 每条新连接都能取一次本局累计测绘，连续闪断也不会漏掉第二次归队。
      if (m.type==='catchup' && room.log && !caughtUp) {
        caughtUp=true
        return send(socket,{type:'catchup',run:room.run,map:room.log.snapshot()})
      }
      if (m.type !== 'packet' || m.data?.run !== room.run || !packets.has(m.data.type)) return
      if (room.log && m.to==='*' && m.data.v===1) {
        const {type,seq}=m.data
        if (type==='survey' && Number.isSafeInteger(seq)) {
          send(socket,{type:'surveyAck',run:room.run,seq})
          if (seq<=(player.surveySeq||0)) return
          player.surveySeq=seq
        }
        room.log.record(player.id,m.data)
      }
      for (const target of room.players) {
        if (target === player || target.ticket || (m.to !== '*' && target.id !== m.to)) continue
        // A malformed, deeply nested packet must not take down other rooms.
        try { send(target.socket, {type:'packet', from:player.id, data:m.data}) }
        catch { socket.terminate() }
      }
    })
    socket.on('close', () => {
      clearTimeout(deadline)
      clearTimeout(socket.poseTimer)
      socket.poses=null
      watchers.delete(socket)
      if (presence.delete(socket)) lobbyChanged()
      if (!player || player.socket !== socket) return
      player.socket = null
      if (!player.ticket) remove(room, player, true)
    })
  })
  // 关门前在聊天里提醒三次。每次只在跨过那个时刻时发。
  let left = Infinity
  const closing = event && setInterval(() => {
    const t = event.times(), now = Date.now(), rest = t ? t.until-now : -1
    for (const min of [30, 10, 2]) if (left > min*60000 && rest <= min*60000 && rest > 0 && left !== Infinity) {
      const line = {id:++shared.seq, from:'station', name:'岸站', text:`帕劳的共探还有 ${min} 分钟关闭，请准备返程`, at:now}
      shared.chat.push(line)
      if (shared.chat.length > 40) shared.chat.shift()
      for (const p of shared.players) if (!p.ticket) send(p.socket,{type:'chat',msg:line})
    }
    left = rest
    if (event.open()) return
    for (const p of [...shared.players]) { send(p.socket,{type:'ended',message:ENDED}); p.socket?.close(1008) }
  }, eventTick)
  const pulse = setInterval(() => {
    for (const socket of ws.clients) {
      if (Date.now()-socket.lastSeen >= heartbeat*3) socket.terminate()
      else if (socket.readyState === WebSocket.OPEN) socket.ping()
    }
  }, heartbeat)
  server.on('close', () => { shared.close(); clearInterval(pulse); clearInterval(closing); clearTimeout(lobbyTimer); for (const key of results.keys()) forget(key) })
  return server.listen(port, '127.0.0.1')
}
module.exports = { start, clean }
if (require.main === module) start({origin:process.env.CAVE_ORIGIN, port:Number(process.env.PORT || 18741),
  ...(process.env.CAVE_MAP_FILE ? {map:JSON.parse(require('node:fs').readFileSync(process.env.CAVE_MAP_FILE,'utf8')), eventFile:process.env.CAVE_EVENT_FILE,
    grace:300000} : {})})
