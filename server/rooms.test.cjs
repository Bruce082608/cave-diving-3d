const {test} = require('node:test')
const assert = require('node:assert/strict')
const {once, on} = require('node:events')
const {WebSocket} = require('ws')
const {start} = require('./rooms.cjs')

async function setup(t, grace, recovery, heartbeat) {
  const server = start({port:0, grace, recovery, heartbeat})
  await once(server,'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  const clients = []
  t.after(() => {
    clients.forEach(ws => ws.terminate())
    server.close()
  })
  return async (type, fields={}, autoPong=true) => {
    const ws = new WebSocket(origin.replace('http:', 'ws:') + '/coop', {origin,autoPong})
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

test('creation fixes world across leadership changes and only creator can collect the final map', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const world={...config,setup:{buoyancy:'easy',autoLevel:true},markers:true,
    gen:[{p:[0,1],n:1}],map:{v:1,cells:[12,5],disc:[0],sq:[],laid:[],trails:[]}}
  const creator=await enter('create',{world,public:true,recover:true})
  const {key,code}=await creator.read('receipt')
  const original=(await creator.read('room')).room
  const a=await enter('join',{code,recover:true}), b=await enter('join',{code,recover:true})
  await a.read('room'); await a.read('room'); await b.read('room')
  creator.send('leave')
  const next=(await a.read('room')).room
  assert.equal(next.host,next.me)
  assert.deepEqual(next.plan,original.plan)
  assert(!JSON.stringify(next).includes(key))
  await b.read('room')
  a.send('plan',{...world,seed:7,markers:false})
  for (const p of [a,b]) p.send('ready',{yes:true})
  for (const p of [a,b]) {
    await p.read('room')
    const {room}=await p.read('room')
    assert.deepEqual(room.plan,original.plan)
    assert.equal(room.ready.length,2)
  }
  a.send('launch',{...world,seed:7,difficulty:'real',map:null,markers:false})
  const [la,lb]=await Promise.all([a.read('launch'),b.read('launch')])
  for (const m of [la,lb]) {
    for (const [k,v] of Object.entries(world)) assert.deepEqual(m.config[k],v)
  }
  const [host,guest]=await Promise.all([la,lb].map(m=>enter('resume',{code,ticket:m.ticket})))
  await host.read('room'); await guest.read('room')
  const run=la.config.run
  host.send('started')
  const send=(p,data)=>p.send('packet',{to:'*',data:{v:1,run,...data}})
  for (let i=0;i<2;i++) {
    send(guest,{type:'survey',seq:1,cells:[-3,12],disc:[5],trails:[[0,0,0,1,1,1]]})
    assert.equal((await guest.read('surveyAck')).seq,1)
  }
  send(guest,{type:'rope',id:1,index:0,pts:[[0,0,0],[1,2,3]]})
  guest.send('leave')
  await host.read('room')
  const replacement=await enter('join',{code,recover:true})
  const lr=await replacement.read('launch')
  assert.deepEqual(lr.config.map,world.map)
  assert.equal(lr.config.markers,true)
  const diver=await enter('resume',{code,ticket:lr.ticket})
  diver.send('catchup')
  const {map}=await diver.read('catchup')
  assert.deepEqual(map.cells,[-3,12])
  assert.equal(map.trails.length,1)
  assert.equal(map.ropes.length,1)
  send(diver,{type:'survey',cells:[9,2],sq:[7]})
  diver.send('leave')
  await host.read('packet')
  host.send('leave')
  const probe=await enter('join',{code})
  assert.match((await probe.read('error')).message,/已关闭/)
  const menu=await enter('hello')
  menu.send('result',{key:'wrong',code})
  assert.equal((await menu.read('result')).map,undefined)
  menu.send('result',{key,code})
  const final=await menu.read('result')
  assert.equal(final.seed,world.seed)
  assert.deepEqual(final.map.cells,[-3,12,2])
  assert.deepEqual(final.map.disc,[5])
  assert.deepEqual(final.map.sq,[7])
  menu.send('received',{key})
  menu.send('result',{key,code})
  assert.equal((await menu.read('result')).map,undefined)
})

test('compact snapshots require all peers, including reconnecting clients', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const host=await enter('create',{fastPose:1,recover:true})
  const {room}=await host.read('room')
  assert.equal(room.fastPose,true)
  const guest=await enter('join',{code:room.id,recover:true})
  const {reconnect:key}=await guest.read('room')
  assert.equal((await host.read('room')).room.fastPose,false)
  const back=await enter('reconnect',{code:room.id,key,fastPose:1})
  assert.equal((await back.read('room')).room.fastPose,true)
  assert.equal((await host.read('room')).room.fastPose,true)
})

test('only host sets the map, clears ready and carries assistance into departure', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const a=await enter('create')
  const code=(await a.read('room')).room.id
  const b=await enter('join',{code})
  await b.read('room'); await a.read('room')
  const plan={...config,setup:{buoyancy:'easy',autoLevel:true}}
  b.send('plan',plan)
  b.send('ready',{yes:true})
  const before=(await a.read('room')).room
  assert(!before.plan && before.ready.length===1)
  await b.read('room')
  a.send('plan',plan)
  for (const p of [a,b]) {
    const {room}=await p.read('room')
    assert.deepEqual(room.plan,{seed:2617,setup:plan.setup})
    assert.deepEqual(room.ready,[])
    p.send('ready',{yes:true})
  }
  await a.read('room'); await a.read('room')
  a.send('launch',{...config,setup:{buoyancy:'real',autoLevel:false}})
  assert.deepEqual((await b.read('launch')).config.setup,plan.setup)
})

test('room voice and ping timing exclude legacy signalling, malformed and stale frames', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const a=await enter('create')
  const {room}=await a.read('room')
  assert(room.realtime)
  const b=await enter('join',{code:room.id})
  const id=(await b.read('room')).room.me
  const c=await enter('join',{code:room.id})
  await c.read('room')
  const voice={v:1,type:'voice',run:'',audio:'A'.repeat(324),n:8}
  const rtc={v:1,type:'rtc',run:'',kind:'hello'}
  for (const data of [{...voice,audio:'bad'},{...voice,run:'old'},rtc]) a.send('packet',{to:'*',data})
  a.send('packet',{to:id,data:rtc})
  a.send('packet',{to:'*',data:voice})
  for(const p of [b,c]) assert.deepEqual(await p.read('packet'),{type:'packet',from:room.me,data:voice})
  a.send('ping',{at:123.5})
  assert.equal((await a.read('pong')).at,123.5)
})

test('a silent connection frees its seat without a close frame', {timeout:5000}, async t => {
  const enter=await setup(t,1000,2000,150)
  const host=await enter('create',{public:true,recover:true})
  const code=(await host.read('room')).room.id
  const silent=await enter('join',{code,recover:true},false)
  const {room,reconnect:key}=await silent.read('room')
  assert.equal((await host.read('room')).room.members.length,2)
  assert.equal((await host.read('room')).room.members.length,1)
  const restored=await enter('reconnect',{code,key})
  assert.equal((await restored.read('room')).room.me,room.me)
})

test('lost players do not reserve seats, even if their socket has not noticed a takeover', {timeout:5000}, async t => {
  const enter=await setup(t)
  const host=await enter('create',{public:true,recover:true})
  const {room,reconnect}=await host.read('room'), code=room.id
  const watcher=await enter('browse')
  const guest=await enter('join',{code,recover:true})
  const original=await guest.read('room')
  assert(original.reconnect && original.reconnect!==reconnect)
  assert(!JSON.stringify(await host.read('room')).includes(original.reconnect))
  assert(!JSON.stringify(await watcher.read('lobby')).includes(reconnect))
  const key=original.reconnect
  const restored=await enter('reconnect',{code,key})
  assert.deepEqual((await restored.read('room')).room,original.room)
  for (let i=0;i<2;i++) await (await enter('join',{code})).read('room')
  while ((await watcher.read('lobby')).rooms[0]?.state!=='full') {}
  restored.close()
  const free=(await watcher.read('lobby')).rooms[0]
  assert.equal(free.count,3)
  assert.equal(free.state,'open')
  const other=await enter('join',{code})
  assert.equal((await other.read('room')).room.members.length,4)
  assert.match((await (await enter('reconnect',{code,key})).read('error')).message,/已满/)
  other.close()
  while ((await watcher.read('lobby')).rooms[0]?.count!==3) {}
  const back=await enter('reconnect',{code,key})
  assert.equal((await back.read('room')).room.me,original.room.me)
  back.send('leave')
  while ((await watcher.read('lobby')).rooms[0]?.count!==3) {}
  assert.match((await (await enter('reconnect',{code,key})).read('error')).message,/失效/)
})

test('empty rooms disappear, with a bounded window for the original team to return', {timeout:5000}, async t => {
  const enter=await setup(t,1000,500)
  const a=await enter('create',{public:true,recover:true})
  const {room,reconnect:key}=await a.read('room'), code=room.id
  const watcher=await enter('browse')
  assert.equal((await watcher.read('lobby')).total,1)
  a.close()
  assert.equal((await watcher.read('lobby')).total,0)
  assert.match((await (await enter('join',{code})).read('error')).message,/关闭/)
  const back=await enter('reconnect',{code,key})
  assert.equal((await back.read('room')).room.me,room.me)
  back.close()
  await new Promise(r=>setTimeout(r,600))
  assert.match((await (await enter('reconnect',{code,key})).read('error')).message,/不存在/)
})

test('room limits apply to direct joins, invitations and the lobby', {timeout:5000}, async t=>{
  const enter=await setup(t)
  for (const capacity of [1,2.5,5,'3',null]) {
    assert.match((await (await enter('create',{capacity})).read('error')).message,/人数上限/)
  }
  const host=await enter('create',{capacity:2,public:true})
  const {room}=await host.read('room')
  const join=()=>enter('join',{code:room.id,capacity:4,recover:true})
  const guest=await join()
  assert.equal((await guest.read('room')).room.capacity,2)
  assert.match((await (await join()).read('error')).message,/已满/)
  host.send('invite')
  assert.match((await host.read('invited')).error,/已满/)
  const [listed]=(await (await enter('browse')).read('lobby')).rooms
  assert.deepEqual([listed.count,listed.capacity,listed.state],[2,2,'full'])
})

test('two depart in a private three-seat room, third joins by code after loading', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const a=await enter('create',{capacity:3,recover:true})
  const {room}=await a.read('room'), code=room.id
  const join=()=>enter('join',{code,recover:true})
  const b=await join()
  await b.read('room')
  for (const p of [a,b]) p.send('ready',{yes:true})
  while ((await a.read('room')).room.ready.length<2) {}
  a.send('launch',config)
  const la=await a.read('launch')
  assert.equal(la.config.ids.length,2)
  const host=await enter('resume',{code,ticket:la.ticket})
  await host.read('room')
  assert.match((await (await join()).read('error')).message,/已出发/)
  host.send('started')
  assert.deepEqual((await (await enter('browse')).read('lobby')).rooms,[])
  const c=await join()
  const late=(await c.read('room')).room
  assert.deepEqual(late.slots,[...la.config.ids,late.me])
  assert.equal(late.capacity,3)
  const trip=(await c.read('launch')).config
  assert(trip.refill && trip.run===la.config.run)
  assert.match((await (await join()).read('error')).message,/暂无补位|已满/)
})

for (const visible of [false,true]) test('legacy expedition recovery, public refill only: '+visible, {timeout:5000}, async t => {
  const enter=await setup(t)
  const a=await enter('create',{public:visible,recover:true})
  const {room}=await a.read('room'), code=room.id
  const b=await enter('join',{code,recover:true})
  const original=await b.read('room')
  for (const p of [a,b]) p.send('ready',{yes:true})
  while ((await a.read('room')).room.ready.length<2) {}
  a.send('launch',config)
  const [la,lb]=await Promise.all([a.read('launch'),b.read('launch')])
  const host=await enter('resume',{code,ticket:la.ticket})
  await host.read('room')
  host.send('started')
  const key=lb.reconnect
  const guest=await enter('reconnect',{code,key,run:lb.config.run})
  assert.equal((await guest.read('room')).room.me,original.room.me)
  guest.close()
  while ((await host.read('room')).room.members.length!==1) {}
  const back=await enter('reconnect',{code,key})
  assert.equal((await back.read('room')).room.me,original.room.me)
  const data={run:lb.config.run,type:'pose'}
  back.send('packet',{to:'*',data})
  assert.deepEqual((await host.read('packet')).data,data)
  back.close()
  while ((await host.read('room')).room.members.length!==1) {}
  const replacement=await enter('join',{code,recover:true})
  if (!visible) return assert.match((await replacement.read('error')).message,/已出发/)
  const next=(await replacement.read('room')).room
  assert.notEqual(next.me,original.room.me)
  assert.deepEqual(next.slots,[room.me,next.me])
  const launch=await replacement.read('launch')
  assert.equal(launch.config.run,lb.config.run)
  assert.deepEqual(launch.config.ids,next.slots)
  assert.match((await (await enter('reconnect',{code,key})).read('error')).message,/失效/)
  // 原来只有两人，已有队员不用离开也能继续加入第三、第四人。
  const ids=[...next.slots]
  for (const n of [2,3,4]) {
    const browser=await enter('browse')
    const [listed]=(await browser.read('lobby')).rooms
    assert.deepEqual([listed.count,listed.capacity,listed.state],[n,4,n<4?'refill':'full'])
    browser.close()
    if (n===4) break
    const late=await enter('join',{code,recover:true})
    const joined=(await late.read('room')).room
    ids.push(joined.me)
    assert.deepEqual(joined.slots,ids)
    const {config:trip}=await late.read('launch')
    assert.deepEqual(trip.ids,ids)
    assert(trip.refill && trip.run===launch.config.run && trip.seed===launch.config.seed)
  }
  assert.match((await (await enter('join',{code,recover:true})).read('error')).message,/已出发/)
})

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
  const host = await enter('create',{public:true, name:'阿澄', room:'夜潜', capacity:3, difficulty:'casual'})
  const {room} = await host.read('room')
  const mate = await enter('join',{code:room.id, name:'小林'})
  await mate.read('room')
  mate.send('invite')
  for (const p of [a,b]) {
    const m = await p.read('invite')
    assert.equal(m.from,'小林')
    assert.equal(m.ttl,45000)
    assert.deepEqual(m.room,{id:room.id, name:'夜潜', host:'阿澄', count:2, capacity:3, diff:'casual'})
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
