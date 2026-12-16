'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const { LanRoom, parse } = require('./lan.cjs')

async function until(predicate) {
  for (let i = 0; i < 200; i++) {
    if (predicate()) return
    await wait(20)
  }
  assert.fail('timed out waiting for network event')
}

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
