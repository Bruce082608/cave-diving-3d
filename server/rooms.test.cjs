const {test} = require('node:test')
const assert = require('node:assert/strict')
const {once, on} = require('node:events')
const {WebSocket} = require('ws')
const {start} = require('./rooms.cjs')

async function setup(t, grace) {
  const server = start({port:0, grace})
  await once(server,'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const clients = []
  t.after(() => {
    clients.forEach(ws => ws.terminate())
    server.close()
  })
  return async (type, fields={}) => {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/coop', {origin})
    clients.push(ws)
    const events = on(ws, 'message', {close:['close']})
    await once(ws,'open')
    const send = (type, fields) => ws.send(JSON.stringify({type,...fields}))
    const read = async type => {
      for (;;) {
        const {value,done} = await events.next()
        assert(!done,'连接意外关闭')
        const message = JSON.parse(value[0])
        if (message.type === type) return message
        assert.notEqual(message.type,'error',message.message)
      }
    }
    send(type,fields)
    return {send,read,close:()=>ws.close()}
  }
}
const config = {seed:2617, difficulty:'normal'}

test('4 seats, host and readiness checks, private reload tickets and targeted packets', {timeout:5000}, async t => {
  const enter = await setup(t)
  const host = await enter('create')
  const {room} = await host.read('room')
  const code = room.id
  const team = [host]
  for (let i=1;i<4;i++) {
    const p = await enter('join',{code})
    const roster = (await p.read('room')).room
    assert.equal(roster.members.length,i+1)
    assert.equal(roster.host,room.me)
    team.push(p)
  }
  assert.match((await (await enter('join',{code})).read('error')).message,/已满/)
  host.send('launch',config)
  await host.read('error')
  for (const p of team) p.send('ready',{yes:true})
  while ((await host.read('room')).room.ready.length<4) {}
  team[1].send('launch',config)
  await team[1].read('error')
  host.send('launch',config)
  const launch = await Promise.all(team.map(p=>p.read('launch')))
  assert.equal(new Set(launch.map(m=>m.ticket)).size,4)
  for (const p of team) p.close()
  assert.match((await (await enter('join',{code})).read('error')).message,/已出发/)
  const [a,b] = await Promise.all(launch.map(({ticket})=>enter('resume',{code,ticket})))
  const me = (await a.read('room')).room.me
  assert.equal(me,room.me)
  assert.match((await (await enter('resume',{code,ticket:launch[0].ticket})).read('error')).message,/过期/)
  const second = (await b.read('room')).room.me
  const data = {type:'pose',run:launch[0].config.run,v:1,p:{n:17}}
  a.send('packet',{to:second,from:second,data})
  assert.deepEqual(await b.read('packet'),{type:'packet',from:me,data})
  a.close()
  while ((await b.read('room')).room.host!==second) {}
})

test('launch carries the host world record and map; survey packets are relayed', {timeout:5000}, async t => {
  const enter = await setup(t)
  const host = await enter('create')
  const {room} = await host.read('room')
  const guest = await enter('join',{code:room.id})
  await guest.read('room')
  for (const p of [host,guest]) p.send('ready',{yes:true})
  while ((await host.read('room')).room.ready.length<2) {}
  const gen = [{p:[2,0,1],n:5},{p:[0],n:0},null]
  const map = {v:1,cells:[3,1,512],laid:[[0,0,0,10,0,0]],big:'x'.repeat(200*1024)}
  host.send('launch',{...config,gen,map})
  const [a,b] = await Promise.all([host.read('launch'),guest.read('launch')])
  assert.deepEqual(b.config.gen,gen)
  assert.deepEqual(b.config.map,map)
  assert.equal(a.config.map.big.length,200*1024)
  const [h,g] = await Promise.all([a,b].map(({ticket})=>enter('resume',{code:room.id,ticket})))
  const hostId=(await h.read('room')).room.me, guestId=(await g.read('room')).room.me
  const data={type:'survey',run:a.config.run,v:1,cells:[1,2]}
  g.send('packet',{to:hostId,data})
  assert.deepEqual(await h.read('packet'),{type:'packet',from:guestId,data})
})

test('a malformed world record drops the map', {timeout:5000}, async t => {
  const enter = await setup(t)
  const host = await enter('create')
  const {room} = await host.read('room')
  const guest = await enter('join',{code:room.id})
  await guest.read('room')
  for (const p of [host,guest]) p.send('ready',{yes:true})
  while ((await host.read('room')).room.ready.length<2) {}
  host.send('launch',{...config,gen:[{p:['a'],n:1}],map:{cells:[1]}})
  const {config:c} = await guest.read('launch')
  assert.equal(c.gen,undefined)
  assert.equal(c.map,undefined)
})

test('unclaimed seat expires and an empty room closes', {timeout:5000}, async t => {
  const enter = await setup(t,300)
  const a = await enter('create')
  const code = (await a.read('room')).room.id
  const b = await enter('join',{code})
  await b.read('room')
  a.send('ready',{yes:true})
  b.send('ready',{yes:true})
  while ((await a.read('room')).room.ready.length<2) {}
  a.send('launch',config)
  const {ticket} = await a.read('launch')
  a.close(); b.close()
  const c = await enter('resume',{code,ticket})
  assert.equal((await c.read('room')).room.members.length,2)
  assert.equal((await c.read('room')).room.members.length,1)
  c.close()
  assert.match((await (await enter('join',{code})).read('error')).message,/不存在/)
})

test('public lobby lists named rooms live, hides private ones and relays chat with history', {timeout:5000}, async t => {
  const enter = await setup(t)
  const watcher = await enter('browse')
  assert.deepEqual((await watcher.read('lobby')).rooms, [])
  const host = await enter('create',{public:true, name:' 阿\u202e澄\n ', room:'深渊夜潜 · 新手友好的长长长长房间名', difficulty:'real'})
  const room = (await host.read('room')).room
  assert.equal(room.name,'深渊夜潜 · 新手友好的长长长长')
  assert.deepEqual(room.members.map(m=>m.name),['阿 澄'])
  const hidden = await enter('create',{public:false, name:'暗'})
  const secret = (await hidden.read('room')).room
  let list
  while (!(list = (await watcher.read('lobby')).rooms).length) {}
  assert.deepEqual(list.map(r=>[r.id,r.host,r.count,r.diff,r.state]),[[room.id,'阿 澄',1,'real','open']])
  assert(!list.some(r=>r.id===secret.id))
  host.send('chat',{text:'  先在\u0007平台集合  '})
  assert.deepEqual((await host.read('chat')).msg.text,'先在 平台集合')
  host.send('chat',{text:'太快了'})
  const guest = await enter('join',{code:room.id, name:''})
  const seated = (await guest.read('room')).room
  const log = await guest.read('chatlog')
  assert.deepEqual(log.list.map(m=>[m.name,m.text]),[['阿 澄','先在 平台集合']])
  assert.match(seated.members[1].name,/^潜水员 [a-f0-9]{4}$/)
  while ((await watcher.read('lobby')).rooms[0]?.count!==2) {}
  await new Promise(r=>setTimeout(r,420))
  guest.send('chat',{text:'收到'})
  assert.equal((await host.read('chat')).msg.from,seated.me)
  host.send('ready',{yes:true}); guest.send('ready',{yes:true})
  while ((await host.read('room')).room.ready.length<2) {}
  host.send('launch',{seed:7,difficulty:'normal'})
  await host.read('launch')
  while ((await watcher.read('lobby')).rooms[0]?.state!=='run') {}
})

test('online pages are counted; a public room invites everyone with room and server cooldowns', {timeout:5000}, async t => {
  const enter = await setup(t)
  const watcher = await enter('browse')
  assert.equal((await watcher.read('lobby')).online, 0)
  const a = await enter('hello'), b = await enter('hello')
  while ((await watcher.read('lobby')).online!==2) {}
  // 常驻连接收大厅、收邀请，但不能占座位
  a.send('create',{public:true})
  a.send('browse')
  assert.equal((await a.read('lobby')).total, 0)
  const host = await enter('create',{public:true, name:'阿澄', room:'夜潜', difficulty:'casual'})
  const {room} = await host.read('room')
  const mate = await enter('join',{code:room.id, name:'小林'})
  await mate.read('room')
  mate.send('invite')
  for (const p of [a,b]) {
    const m = await p.read('invite')
    assert.equal(m.from,'小林')
    assert.equal(m.ttl,45000)
    assert.deepEqual(m.room,{id:room.id, name:'夜潜', host:'阿澄', count:2, diff:'casual'})
  }
  for (const p of [host,mate]) {
    const m = await p.read('invited')
    assert.equal(m.name,'小林')
    assert.equal(m.count,0)
    assert.equal(m.wait,60000)
  }
  host.send('invite')
  const again = await host.read('invited')
  assert.match(again.error,/秒后可再次邀请/)
  assert(again.wait>55000 && again.wait<=60000)
  const other = await enter('create',{public:true})
  await other.read('room')
  other.send('invite')
  const busy = await other.read('invited')
  assert.match(busy.error,/其他房间/)
  assert(busy.wait>0 && busy.wait<=5000)
  const hidden = await enter('create',{public:false})
  await hidden.read('room')
  hidden.send('invite')
  assert.match((await hidden.read('invited')).error,/私密/)
  a.close()
  while ((await watcher.read('lobby')).online!==1) {}
})
