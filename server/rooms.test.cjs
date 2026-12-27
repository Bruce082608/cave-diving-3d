const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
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
        if (Array.isArray(type) ? type.includes(message.type) : message.type === type) return message
        assert.notEqual(message.type,'error',message.message)
      }
    }
    send(type,fields)
    return {send,read,close:()=>ws.close()}
  }
}
const config = {seed:2617, difficulty:'normal'}

test('共探只向支持合包且身边有多人的接收端合并姿态，顺序和语音保持独立', {timeout:7000}, async t=>{
  const enter=await setup(t), {terrain}=require('./common-world.cjs')
  const join=async (i,poseBatch)=>{
    const code='CAVEDEEP'
    const a=await enter('join',{code,recover:true,shared:1,name:'伴潜'+i})
    const {ticket,config:{run}}=await a.read('launch')
    const b=await enter('resume',{code,ticket,poseBatch})
    const {room}=await b.read('room')
    b.send('catchup',{terrain})
    while (!(await b.read('world')).done) {}
    const send=data=>b.send('packet',{to:'*',data:{v:1,run,...data}})
    const pose=n=>send({type:'pose',p:{p:[i,-6,0],f:[0,0,1],state:'diving',kit:[],n}})
    return {id:room.me,send,pose,read:b.read}
  }
  const [sender,modern,legacy,a,b]=await Promise.all([0,1,2,3,4].map(i=>join(i,i===1?1:undefined)))
  for (const p of [sender,modern,legacy,a,b]) p.pose(1)
  await new Promise(resolve=>setTimeout(resolve,400))
  for (let n=2;n<=9;n++) sender.pose(n)
  sender.send({type:'voice',n:1,audio:'A'.repeat(324)})
  const receive=async peer=>{
    const poses=[]
    let grouped=false
    for (;;) {
      const e=await peer.read(['poses','packet'])
      if (e.type==='packet' && e.data.type==='voice') break
      if (e.type==='poses') {
        grouped=true
        assert.equal(peer,modern)
        assert(e.list.length>=2 && e.list.length<=8)
        for (const [id,m] of e.list) {
          assert.equal(id,sender.id); assert.equal(m.type,'pose')
          poses.push(m.p.n)
        }
      } else poses.push(e.data.p.n)
    }
    assert.equal(grouped,peer===modern)
    assert.deepEqual(poses,[2,3,4,5,6,7,8,9])
  }
  await Promise.all([receive(modern),receive(legacy)])
})

test('已拿到出发票据但还没刷新时取消，立即释放共探席位', {timeout:5000}, async t=>{
  const enter=await setup(t,60000), lobby=await enter('browse')
  const {shared}=await lobby.read('lobby')
  const first=await enter('join',{code:shared.id,recover:true,shared:1})
  const {ticket}=await first.read('launch')
  assert.equal((await lobby.read('lobby')).shared.count,1)
  first.send('leave')
  first.close()
  await new Promise(resolve=>setTimeout(resolve,100))
  const next=await enter('browse')
  assert.equal((await next.read('lobby')).shared.count,0,'取消后不应继续显示正在下载的玩家')
  const expired=await enter('resume',{code:shared.id,ticket})
  assert.match((await expired.read('error')).message,/过期/)
})

test('creation fixes world across leadership changes and only creator can collect the final map', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const world={...config,setup:{buoyancy:'easy',autoLevel:true},markers:true,
    gen:[{p:[0,1],n:1}],map:{v:1,cells:[12,5],disc:[0],sq:[],laid:[[100,-200,300,150,0,0]],signs:[[1,-9,2,0,0,1,0,'旧牌'],[5,-9,2,0,0,1,1,'留着']],trails:[]}}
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
  // 只报编号等于收自己的绳；带完整编号可收队友的绳、建房地图里的旧绳和荧光棒。
  send(guest,{type:'rope',id:2,index:0,pts:[[4,0,0],[5,2,3]]})
  send(guest,{type:'rope',id:3,index:0,pts:[[7,0,0],[8,2,3]]})
  while ((await host.read('packet')).data.id!==3) {}
  const mate=lb.config.ids.find(id=>id!==la.config.ids[0])
  send(host,{type:'unrope',id:1})
  send(host,{type:'unrope',key:mate+':2'})
  for (const key of ['base:0','base:0','base:9','nobody:1']) send(host,{type:'unrope',key})
  // 告示牌同样谁都能收：建房地图里的旧牌、队友新立的牌
  for (const m of [{id:mate+':1',text:' 往左\n走 '},{id:mate+':2',text:'拆掉'},{id:'nobody:3',text:'x'},{id:mate+':4',text:'  '}])
    send(guest,{type:'sign',p:[1,-9,8],f:[0,0,1],wall:true,...m})
  while ((await host.read('packet')).data.id!==mate+':4') {}
  for (const id of ['base:0',mate+':2','bad']) send(host,{type:'unsign',id})
  send(host,{type:'unglow',id:mate+':1'})
  assert.equal((await guest.read('packet')).data.type,'unrope')
  while ((await guest.read('packet')).data.type!=='unglow') {}
  // 作者归队时重发的绳不会复活
  send(guest,{type:'rope',id:2,index:0,pts:[[4,0,0],[5,2,3]]})
  send(guest,{type:'unrope',id:3})
  while ((await host.read('packet')).data.type!=='unrope') {}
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
  assert.deepEqual(map.cut,[[mate+':2',[[4,0,0],[5,2,3]]],['base:0',[[1,-2,3],[2.5,-2,3]]],[mate+':3',[[7,0,0],[8,2,3]]]])
  assert.deepEqual(map.taken,[mate+':1'])
  assert.deepEqual(map.signs,[[mate+':1',[1,-9,8,0,0,1,1,'往左 走']]])
  assert.deepEqual(map.unposted,[['base:0',world.map.signs[0]],[mate+':2',[1,-9,8,0,0,1,1,'拆掉']]])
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

test('certificate titles reach the room and the lobby, and malformed ones are dropped', {timeout:5000}, async t=>{
  const enter=await setup(t)
  const host=await enter('create',{public:true,name:'甲',title:'ow'})
  const {room}=await host.read('room')
  assert.equal(room.members[0].title,'ow')
  const guest=await enter('join',{code:room.id,title:'<b>x</b>'})
  const seen=(await guest.read('room')).room.members
  assert.equal(seen[0].title,'ow')
  assert(!('title' in seen[1]))
  const lobby=await enter('browse')
  assert.equal((await lobby.read('lobby')).rooms[0].title,'ow')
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

test('全服共探：空服常驻、50 人直接出发、附近动作与语音、全图测绘、并发取瓶', {timeout:15000},async t=>{
  const enter=await setup(t)
  const watcher=await enter('browse')
  const {shared}=await watcher.read('lobby')
  assert.equal(shared.count,0)
  assert.equal(shared.diff,'normal')
  const code=shared.id, {terrain}=require('./common-world.cjs')
  const legacy=await enter('join',{code,recover:true})
  assert.match((await legacy.read('error')).message,/新版/)
  async function join(i) {
    const a=await enter('join',{code,recover:true,shared:1,name:'队员'+i})
    const {room}=await a.read('room'), {config,ticket}=await a.read('launch')
    assert.equal(room.host,null)
    assert.equal(config.difficulty,'normal')
    assert.equal(config.shared,true)
    assert(config.ids.includes(room.me))
    const b=await enter('resume',{code,ticket})
    const {room:r}=await b.read('room')
    assert.equal(r.me,room.me)
    b.send('catchup',{terrain})
    const tanks=[]
    for (;;) {
      const e=await b.read('world')
      if (e.tanks) tanks.push(...e.tanks)
      if (e.done) break
    }
    const packet=(type,fields)=>b.send('packet',{to:'*',data:{type,run:config.run,v:1,...fields}})
    return {...b,packet,id:r.me,tanks}
  }
  const group=await Promise.all(Array.from({length:50},(_,i)=>join(i)))
  const [a,b]=group
  while ((await watcher.read('lobby')).shared.count!==50) {}
  const poses=n=>group.forEach((p,i)=>p.packet('pose',{p:{p:[i===49?200:i,0,0],f:[1,0,0],at:1,n,state:'diving',kit:[]}}))
  poses(1)
  await new Promise(resolve=>setTimeout(resolve,600))
  poses(2)
  const near=new Set()
  while (near.size<8) {
    const {from,data}=await a.read('packet')
    if (data.p.n===2) near.add(from)
  }
  const closest=new Set(group.slice(1,9).map(p=>p.id))
  assert.deepEqual(near,closest)
  for (const member of group) member.packet('voice',{n:1,audio:'A'.repeat(324)})
  const heard=new Set()
  while (heard.size<8) {
    const {from,data}=await a.read('packet')
    assert.equal(data.type,'voice')
    heard.add(from)
  }
  assert.deepEqual(heard,closest)
  a.packet('survey',{seq:1,cells:[-12,87],disc:[4],sq:[2],trails:[]})
  assert.equal((await a.read('surveyAck')).seq,1)
  const seen=(await group[49].read('world')).map
  assert.deepEqual([seen.cells,seen.disc,seen.sq],[[-12,87],[4],[2]])
  const st=a.tanks[0]
  for (const p of [a,b]) p.packet('request',{op:{kind:'take',key:st.key,version:1,seq:1},p:{kit:[],p:st.np,state:'diving',stages:0}})
  async function receipt(p){
    for (;;) {
      const {book}=await p.read('world')
      if (book?.receipts.length) return book.receipts[0]
    }
  }
  const replies=await Promise.all([receipt(a),receipt(b)])
  assert.equal(replies.filter(r=>!r.error).length,1)
  const next=await join(51)
  assert.equal(next.tanks.filter(t=>t.owner===null).length,2)
  assert.equal(next.tanks.find(t=>t.key===st.key).owner,replies.find(r=>!r.error).id)
  for (const p of [...group,next]) p.send('leave')
  while ((await watcher.read('lobby')).shared.count!==0) {}
  const late=await join(52)
  assert(!late.tanks.some(t=>t.key===st.key))
})

test('常驻图分批回放超过普通远征容量的测绘和布线，重传不会复制放置物', {timeout:5000},async t=>{
  const {commonWorld,terrain}=require('./common-world.cjs')
  const received=[]
  const room=commonWorld(':memory:','test',(_,event)=>received.push(event))
  t.after(()=>room.close())
  const p={id:'012345abcdef',synced:true,socket:{bufferedAmount:0,readyState:1}}
  const put=m=>room.packet(p,{...m,v:1},128)
  const pts=Array.from({length:36},(_,i)=>[i,-2,3])
  for (let id=1;id<=620;id++) put({type:'rope',id,index:0,pts})
  put({type:'rope',id:1,index:0,pts})
  put({type:'rope',id:1,index:35,pts:[[35,-2,3],[36,-2,3]]})
  for (let i=0;i<2;i++) put({type:'glow',id:p.id+':1',p:[0,-10,0]})
  put({type:'glow',id:'123456abcdef:2',p:[0,-10,0]})
  const cells=Array(16000).fill(1)
  cells[0]=-14000
  put({type:'survey',seq:1,cells,disc:[1],sq:[0],trails:[]})
  room.catchup(p,'wrong')
  assert.equal(received.at(-1).type,'error')
  room.catchup(p,terrain)
  while(!received.at(-1).done) await new Promise(resolve=>setTimeout(resolve,30))
  const maps=received.filter(e=>e.map).map(e=>e.map)
  const ropes=new Map(maps.flatMap(m=>m.ropes||[]))
  assert.equal(ropes.size,620)
  assert.equal(ropes.get(p.id+':1').length,37)
  assert.equal(maps.flatMap(m=>m.glows||[]).length,1)
  // 谁都能收别人的绳和荧光棒，但要游到跟前；作者重发也不会复活，删完不再回放
  const other={...p,id:'fedcba543210',pose:{state:'diving',p:[18,-60,3],at:Date.now()}}
  room.players.push(p,other)
  const clear=m=>room.packet(other,{...m,v:1},64)
  clear({type:'unrope',id:2}); clear({type:'unrope',key:p.id+':2'})
  other.pose.p=[18.5,-6,3]
  received.length=0
  clear({type:'unrope',key:p.id+':4'}); clear({type:'unrope',key:p.id+':4'}); clear({type:'unglow',id:p.id+':1'})
  assert.deepEqual(received.map(e=>e.map),[{unrope:[p.id+':4']}])
  other.pose.p=[0,-10,1]
  clear({type:'unglow',id:p.id+':1'}); clear({type:'unglow',id:'gx'})
  assert.deepEqual(received.at(-1).map,{unglow:[p.id+':1']})
  put({type:'unrope',id:3})
  put({type:'rope',id:4,index:0,pts}); put({type:'glow',id:p.id+':1',p:[0,-10,0]})
  received.length=0
  room.catchup(p,terrain)
  while(!received.at(-1)?.done) await new Promise(resolve=>setTimeout(resolve,30))
  const left=new Map(received.flatMap(e=>e.map?.ropes||[]))
  assert(left.has(p.id+':2') && !left.has(p.id+':3') && !left.has(p.id+':4') && left.size===618)
  assert(!received.some(e=>e.map?.glows?.length))
  assert.deepEqual(received[0].map,{unrope:[p.id+':4',p.id+':3'],unglow:[p.id+':1']})
  assert.deepEqual(maps.flatMap(m=>{
    let k=0
    return (m.cells||[]).map(d=>k+=d)
  }),Array.from({length:16000},(_,i)=>i-14000))
})

test('全服共探的告示牌：清洗文字、限量、任何人可就近收走，重启后还在', {timeout:8000},async t=>{
  const {commonWorld,terrain}=require('./common-world.cjs')
  const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'cave-signs-')),'w.sqlite')
  const sent=[]
  let room=commonWorld(file,'test',(socket,event)=>sent.push([socket,event]))
  const player=(id,name,p)=>({id,name,synced:true,socket:{bufferedAmount:0,readyState:1,id},pose:{state:'diving',p,at:Date.now()}})
  const a=player('aaaaaaaaaaaa','甲',[0,-10,0]), b=player('bbbbbbbbbbbb','乙',[200,-10,0])
  room.players.push(a,b)
  const say=(p,m)=>room.packet(p,{...m,v:1},200), heard=p=>sent.filter(([s])=>s===p.socket).map(([,e])=>e.map).filter(Boolean)
  say(a,{type:'sign',id:a.id+':1',p:[1,-10,1],f:[0,0,1],wall:true,text:'  往\u202e左\n走  '})
  assert.deepEqual(heard(b).at(-1).signs,[{id:a.id+':1',p:[1,-10,1],f:[0,0,1],wall:true,text:'往 左 走',by:'甲'}])
  // 别人的编号、空文字、离得太远、坏坐标都不收
  for (const m of [{id:b.id+':1'},{id:a.id+':2',text:' \u200b '},{id:a.id+':2',p:[400,-10,0]},{id:a.id+':2',f:[0,0,0]},{id:a.id+':2',p:[1,NaN,1]}])
    say(a,{type:'sign',p:[1,-10,1],f:[0,0,1],text:'x',...m})
  assert.equal(heard(b).filter(m=>m.signs).length,1)
  for (let i=2;i<=9;i++) say(a,{type:'sign',id:a.id+':'+i,p:[i,-10,1],f:[0,0,1],text:'字'.repeat(60)})
  assert.deepEqual(heard(b).filter(m=>m.unsign).at(-1).unsign,[a.id+':1'],'第九块立起时撤下自己最早的一块')
  assert.equal(heard(b).at(-1).signs[0].text.length,40)
  say(b,{type:'unsign',id:a.id+':5'})
  assert(!heard(a).some(m=>m.unsign?.includes(a.id+':5')),'离得远收不走')
  b.pose.p=[5,-10,3]
  say(b,{type:'unsign',id:a.id+':5'})
  assert.deepEqual(heard(a).at(-1).unsign,[a.id+':5'])
  say(a,{type:'sign',id:a.id+':5',p:[5,-10,1],f:[0,0,1],text:'重发'})
  room.close()
  room=commonWorld(file,'test',(socket,event)=>sent.push([socket,event]))
  t.after(()=>room.close())
  room.players.push(a); sent.length=0
  room.catchup(a,terrain)
  while (!sent.at(-1)?.[1].done) await new Promise(resolve=>setTimeout(resolve,20))
  const all=heard(a).find(m=>m.allSigns).allSigns.map(s=>s.id)
  assert.deepEqual(all,[2,3,4,6,7,8,9].map(i=>a.id+':'+i))
})

test('共探同时收取一件物品只给一个人，重发只补回执，旧网页仍能收到移除消息', t=>{
  const {commonWorld}=require('./common-world.cjs')
  const room=commonWorld(':memory:','trip',(socket,m)=>socket.push(m))
  t.after(()=>room.close())
  const [a,b,c]=['a','b','c'].map(k=>({id:k.repeat(12),name:k,synced:true,socket:[],
    pose:{state:'diving',at:Date.now(),p:[0,-10,0]}}))
  room.players.push(a,b,c)
  const send=(p,m)=>room.packet(p,{...m,v:1},140)
  const id=a.id+':1', p=[1,-10,1]
  send(a,{type:'sign',id,p,f:[0,0,1],text:'往左'})
  send(a,{type:'glow',id,p})
  send(a,{type:'rope',id:1,index:0,pts:[p,[2,-10,2]]})
  let seq=0
  for (const type of ['unsign','unglow','unrope']) {
    const msg=type==='unrope'?{type,key:id}:{type,id}
    const take=(who,result)=>{
      send(who,{...msg,pickup:seq})
      assert.deepEqual(who.socket.at(-1),{type:'pickupAck',run:'trip',seq,result})
    }
    b.pose.p=[0,-80,0]; seq++; take(b,'far')
    assert(!a.socket.some(x=>x.map?.[type]))
    b.pose.p=[0,-10,0]; seq++; take(b,'ok'); take(c,'gone')
    take(b,'ok')
    assert.deepEqual(a.socket.filter(x=>x.map?.[type]).map(x=>x.map[type]),[[id]])
  }
})

test('遗体回收：委托自动补足，先到者拖带，放下、断线、送回岸上各有记录', {timeout:8000},async t=>{
  const {commonWorld,terrain}=require('./common-world.cjs')
  const file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'cave-rescue-')),'w.sqlite')
  let sent=[]
  const open=()=>commonWorld(file,'test',(socket,event)=>sent.push([socket,event]),{gap:120})
  let room=open()
  const player=(id,name,p)=>({id,name,synced:true,socket:{bufferedAmount:0,readyState:1,id},pose:{state:'diving',p,at:Date.now()}})
  const a=player('aaaaaaaaaaaa','甲',[0,-30,0]), b=player('bbbbbbbbbbbb','乙',[3,-30,0])
  room.players.push(a,b)
  const say=(p,m)=>{ p.pose.at=Date.now(); room.packet(p,{type:'body',v:1,...m},200) }, last=p=>sent.filter(([s])=>s===p.socket).map(([,e])=>e.map).filter(Boolean).at(-1)
  assert.equal(room.squad.open,3); assert.equal(terrain,require('./rescue-sites.json').terrain)
  const posts=room.squad.snapshot().allBodies
  assert(posts.every(p=>p.kind==='post' && p.note && p.p[1]<-9) && new Set(posts.map(p=>p.name)).size===3)
  // 活着的人不能登记遇难；位置要在身边
  say(a,{op:'lost',p:[0,-34,0],ref:1})
  assert.equal(room.squad.open,3)
  a.pose.state='dying'
  say(a,{op:'lost',p:[0,-90,0],ref:1})
  assert.equal(room.squad.open,3)
  say(a,{op:'lost',p:[0,-34,0],yaw:1,ref:77})
  const body=last(b).bodies[0]
  assert.deepEqual([body.name,body.author,body.ref,body.kind,body.by],['甲',a.id,77,'diver',null])
  assert(!('depth' in body) && !('cause' in body),'不公布死因')
  say(a,{op:'lost',p:[0,-34,0],ref:78})
  assert.equal(room.squad.open,4,'短时间内不重复登记')
  // 先到先得，太远不行，一次一位
  a.pose.state='diving'
  b.pose.p=[40,-30,0]; say(b,{op:'take',id:body.id}); assert.equal(last(b).bodies[0].by,null)
  b.pose.p=[1,-33,0]; say(b,{op:'take',id:body.id}); assert.equal(last(a).bodies[0].by,b.id)
  say(a,{op:'take',id:body.id}); assert.equal(last(a).bodies[0].by,b.id)
  say(a,{op:'bring',id:body.id}); say(a,{op:'drop',id:body.id,p:[0,-30,0]})
  assert.equal(room.squad.bodies.get(body.id).p[1],-34)
  // 深处不能直接送达；放下后记在新位置
  say(b,{op:'bring',id:body.id}); assert.equal(room.squad.open,4)
  b.pose.p=[20,-20,0]; say(b,{op:'drop',id:body.id,p:[19,-24,0]})
  assert.deepEqual(last(a).bodies[0].p,[19,-24,0])
  // 拖带途中离开，留在最后的位置
  say(b,{op:'take',id:body.id}); b.pose.p=[26,-15,0]; room.squad.pose(b)
  room.forget(b)
  assert.deepEqual([last(a).bodies[0].by,last(a).bodies[0].p],[null,[26,-15,0]])
  // 送到水面
  say(b,{op:'take',id:body.id}); b.pose.p=[26,-.6,0]; sent=[]
  say(b,{op:'bring',id:body.id})
  const maps=sent.filter(([s])=>s===a.socket).map(([,e])=>e.map)
  assert.deepEqual(maps[0].unbody,[{id:body.id,why:'home',by:'乙'}])
  assert.equal(maps[1].rescued.total,1); assert.deepEqual([maps[1].rescued.recent[0].name,{...maps[1].rescued.best[0]}],['甲',{by:'乙',n:1}])
  // 委托被带回后，过一段时间补上新的。出水瞬间断线、没发出送达消息，也算送到
  const p=posts[0]
  a.pose.p=p.p; say(a,{op:'take',id:p.id}); a.pose.p=[0,-1,0]; room.squad.pose(a)
  a.pose.state='surface'; room.squad.pose(a); a.pose.state='diving'
  assert.equal(room.squad.open,2)
  await new Promise(resolve=>setTimeout(resolve,320))
  assert.equal(room.squad.open,3)
  assert(!room.squad.snapshot().allBodies.some(x=>x.name===p.name),'新委托换了人')
  room.close(); room=open(); t.after(()=>room.close())
  assert.equal(room.squad.open,3); assert.equal(room.squad.snapshot().rescued.total,2)
})

test('帕劳：独立的说明文件和范围，平时常开，关门时停止加入并请人离开', {timeout:8000},async t=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cave-event-')), eventFile=path.join(dir,'event.json')
  const until=ms=>fs.writeFileSync(eventFile,JSON.stringify(ms?{until:new Date(Date.now()+ms).toISOString()}:{}))
  until(0)
  const map={id:'PALAUSEA',key:'demo',name:'示例',terrain:'demo-v1',seed:7,reach:1300,places:3,squeezes:1,tanks:[],sites:[[900,-20,5],[0,-20,5],[-900,-20,5]]}
  const server=start({port:0,map,eventFile,eventTick:30})
  await once(server,'listening')
  const at='127.0.0.1:'+server.address().port
  t.after(()=>{ server.closeAllConnections(); server.close(); fs.rmSync(dir,{recursive:true,force:true}) })
  const get=(u,o)=>fetch('http://'+at+u,o)
  async function dial(first){
    const ws=new WebSocket('ws://'+at+'/coop',{origin:'http://'+at}), got=[]
    ws.on('message',d=>got.push(JSON.parse(d)))
    await once(ws,'open'); ws.send(JSON.stringify(first))
    return {ws,async read(type){ for(;;){ const m=got.find(m=>m.type===type); if(m) return m; await new Promise(r=>setTimeout(r,10)) } }}
  }
  const join={type:'join',code:'PALAUSEA',shared:1,recover:true}
  const said=async()=>(await get('/palau/event')).json()
  const steam=e=>e.open===true && e.until>e.now && e.until<4e12      // Steam 版认得出的范围，见它的 CoopLimited.cs
  assert(steam(await said()),'常开时 Steam 版认不出')
  fs.writeFileSync(eventFile,'{"until":"2099-12-31T23:59:59+08:00"}'); assert(steam(await said()),'日期写得太晚时 Steam 版认不出')
  until(3600000); assert(Math.abs((await said()).until-Date.now()-3600000)<5000); until(0)
  assert.match((await (await dial({type:'create',recover:true})).read('error')).message,/只开放全服共探/)
  const a=await dial(join), {ticket,config}=await a.read('launch')
  assert.deepEqual([config.region,config.seed],['demo',7])
  const b=await dial({type:'resume',code:'PALAUSEA',ticket,recover:true})
  await b.read('room')
  until(-1000)
  assert.match((await b.read('ended')).message,/暂时关闭/)
  assert.deepEqual(await (await get('/palau/event')).json(),{open:false})
  assert.match((await (await dial(join)).read('error')).message,/暂时关闭/)
})

test('帕劳的下载按人数平分带宽，满员时请后来的稍后再进', {timeout:5000},async t=>{
  const {pace}=require('./pace.cjs')
  let clock=1e6
  const front=pace({port:0,budget:1200000,seats:2,now:()=>clock})
  await once(front,'listening')
  t.after(()=>{ front.closeAllConnections(); front.close() })
  const url='http://127.0.0.1:'+front.address().port+'/palau/'
  const pass=(ip,uri='/palau/pack/a.bin',more={})=>fetch(url+'pass',{headers:{'x-real-ip':ip,'x-original-uri':uri,...more}}).then(r=>[r.status,r.headers.get('x-rate')])
  const enter=ip=>fetch(url+'enter',{method:'POST',headers:{'x-real-ip':ip}}).then(r=>r.status)
  assert.deepEqual(await pass('p1'),[204,'100000'])
  assert.deepEqual(await pass('p1'),[204,'100000'])
  assert.equal(await enter('p2'),204)
  assert.deepEqual(await pass('p2'),[204,'50000'])
  assert.equal(await enter('p3'),503)
  assert.equal(await enter('p1'),204,'已经在下载的人不用排队')
  clock+=16000
  assert.deepEqual(await pass('p3','/palau/'),[204,'1200000'])
  clock+=16000
  assert.deepEqual(await pass('p1'),[204,'50000'],'网页还在下载的人要算在内')
  clock+=200000
  assert.deepEqual(await pass('p3','/palau/',{'if-none-match':'"x"'}),[204,'1200000'])
  clock+=16000
  assert.deepEqual(await pass('p1'),[204,'100000'],'网页没更新、不用下载的人不该占位')
  clock+=16000
  const rush=await Promise.all(['a','b','c','d'].map(enter))
  assert.deepEqual(rush.sort(),[204,204,503,503],'同时点进帕劳，下载名额只分给前两人')
  clock+=16000
  assert.equal(await enter('late'),204,'没开始下载的人只短暂占位')
})
