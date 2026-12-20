'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
process.env.CAVE_LOBBY_PORT ||= String(28000 + process.pid % 2000)
const { LanRoom, LanLobby, parse } = require('./lan.cjs')

async function until(predicate) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return
    await wait(20)
  }
  assert.fail('timed out waiting for network event')
}

test('LAN: a successor inherits the locked solo map before departure', async t=>{
  const host=new LanRoom(()=>{}), peer=new LanRoom(()=>{})
  t.after(()=>{ peer.close(); host.close() })
  const world={seed:2617,difficulty:'real',setup:{buoyancy:'real',autoLevel:false},gen:[{p:[0],n:0}],
    map:{v:1,cells:[5,11]},markers:true}
  const {id,plan}=await host.open(undefined,{world})
  await peer.open(id)
  assert.deepEqual(peer.room.plan,plan)
  host.close()
  await until(()=>peer.room.host===peer.me)
  peer.setMeta({...world,seed:88,markers:false})
  assert.equal(peer.room.diff,'real')
  assert.equal(peer.room.plan.creator,host.me)
  assert.deepEqual(peer.room.plan,plan)
})

test('LAN: capacity, targeted delivery, lost host, new code and continued play', async t => {
  const peers = Array.from({ length: 5 }, () => {
    const peer = new LanRoom(event => { if (event.type === 'packet') peer.inbox.push(event) })
    peer.inbox = []
    t.after(() => peer.close())
    return peer
  })
  const [host, a, b, c, extra] = peers
  const { id } = await host.open()
  assert.ok(parse(id).port)
  for (const peer of [a, b, c]) await peer.open(id)
  await assert.rejects(extra.open(id), /房间已满/)
  extra.close()
  await until(() => a.room.members.length === 4)
  a.send(a.me, { echo: true })
  a.send(b.me, { n: 42, nested: ['水'] })
  await until(() => b.inbox.length === 1)
  assert.deepEqual(b.inbox[0], { type: 'packet', from: a.me, data: { n: 42, nested: ['水'] } })
  assert.equal(host.inbox.length + a.inbox.length + c.inbox.length, 0)
  host.close()
  await until(() => [a, b, c].every(peer => peer.room.host === a.me))
  assert.notEqual(b.room.id, id)
  assert.equal(b.room.id, a.room.id)
  c.send(a.me, { n: 99 })
  await until(() => a.inbox.length === 1)
  assert.equal(a.inbox[0].from, c.me)
  const replacement = new LanRoom(() => {})
  t.after(() => replacement.close())
  assert.equal((await replacement.open(b.room.id)).members.length, 4)
  b.close()
  await until(() => replacement.room.members.length === 3)
})

test('LAN: two start, late join by code, capacity and seats survive migration', async t=>{
  const peers=Array.from({length:7},()=>new LanRoom(()=>{}))
  const [host,peer,early,late,extra,replacement,invalid]=peers
  t.after(()=>peers.forEach(p=>p.close()))
  await assert.rejects(invalid.open(undefined,{capacity:5}),/人数上限/)
  const {id}=await host.open(undefined,{capacity:3})
  await peer.open(id)
  host.setMeta({run:true})
  await assert.rejects(early.open(id),/载入/)
  host.setMeta({started:true})
  const third=await late.open(id)
  assert.equal(third.capacity,3)
  assert.deepEqual(third.slots,[host.me,peer.me,late.me])
  await assert.rejects(extra.open(id),/已满/)
  await until(()=>peer.room.slots?.length===3)
  host.close()
  await until(()=>peer.room.host===peer.me && late.room.host===peer.me)
  const fourth=await replacement.open(peer.room.id)
  assert.equal(fourth.capacity,3)
  assert.deepEqual(fourth.slots,[replacement.me,peer.me,late.me])
})

test('LAN: a dropped guest rejoins the existing host with the same identity', async t => {
  const events = []
  const host = new LanRoom(() => {}), guest = new LanRoom(e => events.push(e))
  t.after(() => { guest.close(); host.close() })
  const {id} = await host.open(undefined,{public:true})
  await guest.open(id)
  guest.upstream.destroy()
  await until(() => host.room.members.length === 1)
  await until(() => events.some(e => e.type === 'reconnected'))
  assert.equal(guest.room.id,id)
  assert.equal(guest.room.host,host.me)
  assert.deepEqual(host.room.members.map(p => p.id),[host.me,guest.me])
  host.send(guest.me,{n:1})
  await until(() => events.some(e => e.type === 'packet' && e.data.n === 1))
})

test('LAN lobby: public beacons reach every listener, names and departure sync', async t => {
  const heard = [[], []]
  const lobbies = heard.map(list => {
    const lobby = new LanLobby(event => { if (event.type === 'lobby') list.push(event) })
    lobby.start()
    t.after(() => lobby.stop())
    return lobby
  })
  const host = new LanRoom(() => {}), shy = new LanRoom(() => {}), guest = new LanRoom(() => {})
  t.after(() => { host.close(); shy.close(); guest.close() })
  const room = await host.open(undefined, { public: true, name: '阿澄', room: '周末\u202e深潜', capacity: 3, difficulty: 'casual' })
  assert.equal(room.name, '周末 深潜')
  await shy.open(undefined, { public: false, name: '暗' })
  const latest = i => heard[i].at(-1)?.rooms || []
  await until(() => [0, 1].every(i => latest(i).some(r => r.id === room.id)))
  for (const i of [0, 1]) {
    const seen = latest(i)
    assert.deepEqual(seen.filter(r => r.id === room.id).map(r => [r.name, r.host, r.count, r.capacity, r.diff, r.state]),
      [['周末 深潜', '阿澄', 1, 3, 'casual', 'open']])
    assert(!seen.some(r => r.id === shy.room.id))
  }
  const joined = await guest.open(room.id, { name: '' })
  assert.deepEqual(joined.members.map(m => m.name), ['阿澄', '潜水员 ' + guest.me.slice(-4)])
  assert.equal(joined.name, '周末 深潜')
  await until(() => latest(0).find(r => r.id === room.id)?.count === 2)
  host.setMeta({ run: true })
  await until(() => latest(1).find(r => r.id === room.id)?.state === 'run')
  host.setMeta({ started: true })
  await until(() => latest(1).find(r => r.id === room.id)?.state === 'refill')
  host.close()
  await until(() => guest.room.host === guest.me)
  assert.equal(guest.meta.run, true)
  await until(() => latest(0).some(r => r.id === guest.room.id && r.capacity === 3 && r.state === 'refill'))
})
