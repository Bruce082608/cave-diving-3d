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
