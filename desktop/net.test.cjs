'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const { LanRoom, parse } = require('./lan.cjs')
const { Steam, SteamRoom } = require('./steam.cjs')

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

test('Steam adapter: invitations, ownership, P2P admission, send type, sender and lobby filtering', async t => {
  const handlers = {}, sent = [], accepted = [], incoming = [], events = []
  const lobby = {
    id: 109775241000000001n, getData: () => 'cave-dive-1', leave() {},
    getMembers: () => [10n, 20n].map(steamId64 => ({ steamId64 })),
    getOwner: () => ({ steamId64: 10n })
  }
  const api = {
    callback: { SteamCallback: require('steamworks.js').SteamCallback, register: (type, fn) => { handlers[type] = fn } },
    localplayer: { getName: () => 'A', getSteamId: () => ({ steamId64: 10n }) },
    matchmaking: { joinLobby: async () => lobby },
    networking: {
      SendType: { Reliable: 2, Unreliable: 0 },
      sendP2PPacket: (...args) => sent.push(args), acceptP2PSession: id => accepted.push(id),
      isP2PPacketAvailable: () => incoming[0]?.data.length || 0, readP2PPacket: () => incoming.shift()
    }
  }
  const steam = new Steam(api, code => events.push(code))
  const room = new SteamRoom(steam, event => events.push(event))
  t.after(() => room.close())
  const trigger = (name, data) => handlers[api.callback.SteamCallback[name]](data)
  trigger('GameLobbyJoinRequested', { lobby_steam_id: lobby.id })
  assert.equal(events.shift(), String(lobby.id))
  await room.open(String(lobby.id))
  lobby.getOwner = () => ({ steamId64: 20n })
  trigger('LobbyChatUpdate', { lobby: lobby.id })
  assert.equal(events.at(-1).room.host, '20')
  for (const remote of [10n, 20n, 30n]) trigger('P2PSessionRequest', { remote })
  assert.deepEqual(accepted, [20n])
  sent.length = 0
  for (const id of ['10', '20', '30']) room.send(id, { n: 1 }, false)
  room.send('20', { n: 'x'.repeat(1201) }, false)
  room.send('20', { n: 2 }, true)
  assert.deepEqual(sent.map(([id, type]) => [id, type]), [[20n, 0], [20n, 2], [20n, 2]])
  for (const steamId64 of [10n, 20n, 30n]) {
    for (const code of ['wrong', String(lobby.id)]) {
      incoming.push({ steamId: { steamId64 }, data: Buffer.from(JSON.stringify({ lobby: code, data: { ok: 1 } })) })
    }
  }
  room.read()
  assert.deepEqual(events.filter(e => e.type === 'packet'), [{ type: 'packet', from: '20', data: { ok: 1 } }])
})
