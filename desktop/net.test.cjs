'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
process.env.CAVE_LOBBY_PORT ||= String(28000 + process.pid % 2000)
const { LanRoom, LanLobby, parse } = require('./lan.cjs')
const { CloudSaveStore } = require('./saves.cjs')
const { Steam, SteamRoom, SteamLobby, isLobby, mapSteamLanguage } = require('./steam.cjs')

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


test('CloudSaveStore: atomic JSON saves, prefs merge, migration and corruption resilience', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cave-saves-'))
  try {
    const store = new CloudSaveStore(dir)
    assert.deepEqual(store.loadAll(), {})
    assert.equal(store.setKey('wuguang_cave_slots_v3', JSON.stringify([{ seed: 2617 }])), true)
    assert.equal(store.setKey('wuguang_cave_active_slot_v3', '2'), true)
    assert.equal(store.setKey('wuguang_cave_profile_v1', JSON.stringify({ achievements: ['firstDive'], seconds: 90 })), true)
    assert.equal(store.setKey('wuguang_cave_settings_v1', JSON.stringify({ lang: 'en', quality: 'ultra' })), true)
    assert.equal(store.setKey('wuguang_cave_ocean_v1', '[{"v":1,"dives":2}]'), true)
    assert.equal(store.setKey('cave.chart.labels', 'off'), true)
    const sea = '[{"v":2,"home":2617,"dives":7}]'
    assert.equal(store.migrate({wuguang_cave_ocean_v2: sea}), 1)
    assert.equal(store.migrate({wuguang_cave_ocean_v2: '[]'}), 0)
    assert.equal(store.setKey('wuguang_coop_name_v1', 'DiverA'), true)
    assert.equal(store.setKey('wuguang_coop_public_v1', '1'), true)
    assert.equal(store.setKey('untracked_key', 'nope'), false)

    const loaded = new CloudSaveStore(dir).loadAll()
    assert.deepEqual(JSON.parse(loaded.wuguang_cave_slots_v3), [{ seed: 2617 }])
    assert.equal(loaded.wuguang_cave_active_slot_v3, '2')
    assert.equal(loaded.wuguang_cave_ocean_v2, sea)
    assert.equal(loaded.wuguang_cave_ocean_v1, '[{"v":1,"dives":2}]')
    assert.equal(loaded['cave.chart.labels'], 'off')
    assert.deepEqual(JSON.parse(loaded.wuguang_cave_profile_v1), { achievements: ['firstDive'], seconds: 90 })
    assert.deepEqual(JSON.parse(loaded.wuguang_cave_settings_v1), { lang: 'en', quality: 'ultra' })
    assert.equal(loaded.wuguang_coop_name_v1, 'DiverA')
    assert.equal(loaded.wuguang_coop_public_v1, '1')

    // Migration only fills missing keys, never overwrites cloud disk data
    const migrated = store.migrate({
      wuguang_cave_active_slot_v3: '0',
      'cave.chart.players': 'off',
    })
    assert.equal(migrated, 1)
    const afterMigrate = new CloudSaveStore(dir).loadAll()
    assert.equal(afterMigrate.wuguang_cave_active_slot_v3, '2')
    assert.equal(afterMigrate['cave.chart.players'], 'off')

    // Corrupted file does not crash startup
    fs.writeFileSync(path.join(dir, 'settings.json'), '{broken json', 'utf8')
    const safe = new CloudSaveStore(dir).loadAll()
    assert.equal(safe.wuguang_cave_settings_v1, undefined)
    assert.equal(safe.wuguang_cave_active_slot_v3, '2')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function createMockSteamNetwork() {
  const lobbies = new Map()
  const queues = new Map()
  let nextLobbyId = 109775240920000000n

  function makeClient(steamId64, displayName, language = 'english') {
    const id = BigInt(steamId64)
    queues.set(id, [])
    const unlocked = new Set()
    const presence = new Map()
    const callbacks = new Map()

    function lobbyView(state) {
      return {
        id: state.id,
        leave() {
          state.members = state.members.filter(m => m !== id)
          if (state.owner === id && state.members.length) state.owner = state.members[0]
          if (!state.members.length) lobbies.delete(state.id)
        },
        openInviteDialog() { state.inviteDialogOpened = true },
        getMemberCount() { return BigInt(state.members.length) },
        getMemberLimit() { return BigInt(state.limit) },
        getMembers() { return state.members.map(m => ({ steamId64: m })) },
        getOwner() { return { steamId64: state.owner } },
        setJoinable(v) { state.joinable = !!v; return true },
        getData(k) { return state.data[k] ?? null },
        setData(k, v) { state.data[k] = String(v); return true },
        deleteData(k) { delete state.data[k]; return true },
        getFullData() { return { ...state.data } },
        mergeFullData(obj) {
          for (const [k, v] of Object.entries(obj)) state.data[k] = String(v)
          return true
        },
      }
    }

    const api = {
      localplayer: {
        getSteamId: () => ({ steamId64: id }),
        getName: () => displayName,
        setRichPresence: (k, v) => { if (v == null) presence.delete(k); else presence.set(k, v) },
      },
      apps: { currentGameLanguage: () => language },
      utils: { isSteamRunningOnSteamDeck: () => false },
      cloud: { isEnabledForAccount: () => true, isEnabledForApp: () => true },
      achievement: {
        isActivated: name => unlocked.has(name),
        activate: name => { unlocked.add(name); return true },
      },
      callback: {
        SteamCallback: {
          GameLobbyJoinRequested: 8,
          P2PSessionRequest: 6,
          P2PSessionConnectFail: 7,
          LobbyChatUpdate: 5,
          LobbyDataUpdate: 4,
          SteamServersDisconnected: 2,
        },
        register: (type, fn) => {
          callbacks.set(type, fn)
          return { disconnect() { callbacks.delete(type) } }
        },
      },
      matchmaking: {
        LobbyType: { Private: 0, FriendsOnly: 1, Public: 2, Invisible: 3 },
        async createLobby(type, maxMembers) {
          const lid = nextLobbyId++
          const state = { id: lid, type, limit: maxMembers, owner: id, members: [id], data: {}, joinable: true }
          lobbies.set(lid, state)
          return lobbyView(state)
        },
        async joinLobby(lid) {
          const state = lobbies.get(lid)
          if (!state) throw Error('lobby not found')
          if (!state.members.includes(id)) state.members.push(id)
          return lobbyView(state)
        },
        async getLobbies() {
          return [...lobbies.values()].filter(s => s.type === 2).map(lobbyView)
        },
      },
      networking: {
        SendType: { Unreliable: 0, UnreliableNoDelay: 1, Reliable: 2, ReliableWithBuffering: 3 },
        sendP2PPacket(targetId, _type, bytes) {
          const q = queues.get(targetId)
          if (!q) return false
          q.push({ steamId: { steamId64: id }, data: Buffer.from(bytes), size: bytes.length })
          return true
        },
        isP2PPacketAvailable() {
          const q = queues.get(id)
          return q?.length ? q[0].size : 0
        },
        readP2PPacket() {
          return queues.get(id).shift()
        },
        acceptP2PSession() {},
      },
    }
    return { api, unlocked, presence }
  }
  return { makeClient }
}

test('Steam: lobby creation, world plan P2P sync, public lobby browse, achievements & language', async t => {
  assert.equal(isLobby('109775240920000000'), true)
  assert.equal(isLobby('192.168.1.2:9999-abcdef012345'), false)
  assert.equal(mapSteamLanguage('schinese'), 'zh')
  assert.equal(mapSteamLanguage('english'), 'en')

  const net = createMockSteamNetwork()
  const hostMock = net.makeClient(76561198000000001n, 'Captain', 'schinese')
  const guestMock = net.makeClient(76561198000000002n, 'Buddy', 'english')

  const cfg = { appId: 480, achievements: { firstDive: 'ACH_FIRST_DIVE', catfishHunter: 'ACH_CATFISH_HUNTER' } }
  const steamHost = new Steam(hostMock.api, null, 480, cfg)
  const steamGuest = new Steam(guestMock.api, null, 480, cfg)

  assert.equal(steamHost.getInfo().language, 'zh')
  assert.equal(steamGuest.getInfo().language, 'en')
  assert.deepEqual(steamHost.syncAchievements(['firstDive', 'unknown', 'catfishHunter']), ['firstDive', 'catfishHunter'])
  assert.ok(hostMock.unlocked.has('ACH_FIRST_DIVE'))
  assert.ok(hostMock.unlocked.has('ACH_CATFISH_HUNTER'))

  const hostEvents = [], guestEvents = []
  const hostRoom = new SteamRoom(steamHost, e => hostEvents.push(e))
  const guestRoom = new SteamRoom(steamGuest, e => guestEvents.push(e))
  t.after(() => { guestRoom.close(); hostRoom.close() })

  const world = {
    seed: 2617, difficulty: 'real', setup: { buoyancy: 'real', autoLevel: false },
    gen: [{ p: [0], n: 0 }], map: { v: 1, cells: [5, 11] }, markers: true,
  }
  const created = await hostRoom.open(undefined, {
    public: true, name: 'Captain', room: 'Abyss Run', capacity: 3, difficulty: 'real', world,
  })
  assert.equal(created.mode, 'steam')
  assert.equal(created.capacity, 3)
  assert.equal(created.plan.seed, 2617)

  // Public lobby discovery finds the Steam room
  let discovered = []
  const lobby = new SteamLobby(steamGuest, rooms => { discovered = rooms })
  lobby.start()
  t.after(() => lobby.stop())
  await until(() => discovered.some(r => r.id === created.id && r.name === 'Abyss Run' && r.mode === 'steam'))

  // Guest joins and receives locked world plan + name over P2P
  const joined = await guestRoom.open(created.id, { name: 'Buddy' })
  assert.equal(joined.mode, 'steam')
  assert.equal(joined.plan?.seed, 2617)
  assert.equal(joined.plan?.creator, steamHost.me)
  await until(() => hostRoom.room.members.some(m => m.name === 'Buddy'))

  // P2P game packet delivery + run/started slots metadata
  hostRoom.setMeta({ run: true })
  hostRoom.setMeta({ started: true })
  hostRoom.send(steamGuest.me, { type: 'pose', x: 1 }, true)
  await until(() => guestEvents.some(e => e.type === 'packet' && e.data.type === 'pose' && e.data.x === 1))
  guestRoom.refresh()
  assert.deepEqual(guestRoom.room.slots, [steamHost.me, steamGuest.me])
})
