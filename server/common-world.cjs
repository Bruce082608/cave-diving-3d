'use strict'
// 每张常驻图只允许一个房间进程写入，各有自己的存档。换图必须迁移存档。
const {DatabaseSync}=require('node:sqlite')
const {mkdirSync}=require('node:fs')
const path=require('node:path')
const R=require('../src/79_coop_rules.js')
const Motion=require('../src/79_coop_motion.js')
const {rescue}=require('./rescue.cjs')
// 默认的洞穴按联机洗牌 #2617 固定。其他地图由 options.map 给出同样的字段，见 rooms.cjs 的 CAVE_MAP_FILE。
const cave={id:'CAVEDEEP',name:'全服共探',terrain:'contact-v2:1:36276:3005511883',seed:2617,reach:600,places:79,squeezes:11,
  tanks:[0,1,2].map(i=>({np:[-5.5784493,-2.34-i*1.12,-6.7189815],dir:[0,-1,0]}))}
const {terrain}=cave
const keyOK=k=>typeof k==='string' && /^(?:[a-f0-9]{12}|station):\d{1,12}$/.test(k)
// 自配气编号见 src/60_player.js 的 mixGas：m氧-氦，两者合计不超过 100。
const gas=id=>{
  if (['air','tx','deep','ean','o2'].includes(id)) return true
  const m=typeof id==='string' && /^m(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/.exec(id)
  return !!m && +m[1]+ +m[2]<=100
}
const tank=t=>t && keyOK(t.key) && t.L===11 && Number.isFinite(t.bar) && t.bar>=0 && t.bar<=207 &&
  gas(t.gas)
const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]))
const ints=(a,max)=>Array.isArray(a) && a.length<=max && a.every(Number.isSafeInteger)
function validItem(i) {
  if (i.type==='tank') return tank(i)
  if (!/^gear:\d+$/.test(i.key) || !Number.isFinite(i.amount)) return false
  return i.type==='dpv'?i.amount>=0 && i.amount<=100:i.type==='reel'?i.amount>0 && i.amount<=50:
    i.type==='glow'?Number.isInteger(i.amount) && i.amount>0 && i.amount<=10:i.type==='bat' && i.amount===1
}
function fits({space:c},i) {
  return c && Number.isInteger(c.free) && c.free>=0 && c.free<=16 && (i.type==='dpv'? !c.dpv && c.free>=4:
    c.free>=1 || (i.type==='reel' && c.reel>=i.amount))
}
// 告示牌全服可见，数量封顶：每人 8 块，全图 300 块，超出时撤下最早的一块。
const SIGNS=300, OWN_SIGNS=8
function commonWorld(file,run,send,{map=cave,...options}={}) {
  const {terrain,seed,reach,places,squeezes}=map
  const point=p=>R.vector(p) && p.every(v=>Math.abs(v)<reach)
  const {clean}=require('./rooms.cjs')
  if (file!==':memory:') mkdirSync(path.dirname(file),{recursive:true})
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS world(terrain TEXT PRIMARY KEY,seed INTEGER);
    CREATE TABLE IF NOT EXISTS survey(kind TEXT,k INTEGER,UNIQUE(kind,k));
    CREATE TABLE IF NOT EXISTS objects(key TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE IF NOT EXISTS tanks(key TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE IF NOT EXISTS trails(data TEXT UNIQUE);
    CREATE TABLE IF NOT EXISTS signs(id TEXT PRIMARY KEY,data TEXT);`)
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try { fn(); db.exec('COMMIT') } catch(e) { db.exec('ROLLBACK'); throw e }
  }
  const putTank=db.prepare('INSERT OR REPLACE INTO tanks VALUES(?,?)')
  const takeTank=db.prepare('DELETE FROM tanks WHERE key=?')
  const meta=db.prepare('SELECT * FROM world').get()
  if (meta && (meta.terrain!==terrain || meta.seed!==seed)) throw Error('常驻图地形与存档不一致')
  if (!meta) transaction(()=>{
    db.prepare('INSERT INTO world VALUES(?,?)').run(terrain,seed)
    map.tanks.forEach(({np,dir},i)=>{
      const key='station:'+i
      putTank.run(key,JSON.stringify({key,version:1,owner:null,gas:'air',L:11,bar:207,np,dir}))
    })
  })
  const room={id:map.id,name:map.name,public:true,shared:true,players:[],returning:new Map(),
    chat:[],seq:0,run,diff:'normal',started:true,allowRefill:true,capacity:Infinity,
    config:{run,shared:true,...(map.key?{region:map.key}:{}),seed,difficulty:'normal',setup:{buoyancy:'real',autoLevel:false},markers:true,ids:[]}}
  let book={...R.empty(),rev:1,tanks:db.prepare('SELECT data FROM tanks').all().map(r=>JSON.parse(r.data))}
  const mark=db.prepare('INSERT OR IGNORE INTO survey VALUES(?,?)')
  const saveTrail=db.prepare('INSERT OR IGNORE INTO trails VALUES(?)')
  const getObject=db.prepare('SELECT data FROM objects WHERE key=?')
  const takeObject=db.prepare('DELETE FROM objects WHERE key=?')
  const saveObject=db.prepare('INSERT INTO objects VALUES(?,?) ON CONFLICT(key) DO UPDATE SET data=excluded.data')
  function survey(p,m) {
    if (!Number.isSafeInteger(m.seq) || m.seq<1 || !ints(m.cells,16000) || !ints(m.disc,4096) || !ints(m.sq,4096)) return
    if (m.seq>(p.surveySeq||0)) {
      const map={cells:[],disc:[],sq:[],trails:[]}
      transaction(()=>{
        let k=0,last=0
        for (const d of m.cells) {
          k+=d
          if (k>=-16777216 && k<33554432 && mark.run('cells',k).changes) { map.cells.push(k-last); last=k }
        }
        for (const [kind,n] of [['disc',places],['sq',squeezes]]) for (const i of m[kind])
          if (i>=0 && i<n && mark.run(kind,i).changes) map[kind].push(i)
        if (Array.isArray(m.trails)) for (const t of m.trails.slice(-60)) {
          if (!ints(t,60000) || t.length<6 || t.length%3) continue
          const data=JSON.stringify(t)
          if (data.length<=128*1024 && saveTrail.run(data).changes) map.trails.push(t)
        }
        if (map.trails.length) db.exec('DELETE FROM trails WHERE rowid NOT IN (SELECT rowid FROM trails ORDER BY rowid DESC LIMIT 60)')
      })
      p.surveySeq=m.seq
      if (Object.values(map).some(a=>a.length)) share(p,map)
    }
    send(p.socket,{type:'surveyAck',run,seq:m.seq})
  }
  function share(p,map) {
    for (const other of room.players) if (other!==p && other.synced) send(other.socket,{type:'world',run,from:p?.id,map})
  }
  // 谁布的绳和荧光棒都能收，但要亲自游到跟前。自己这次放的不查距离。
  function beside(p,pts) {
    const pose=p.pose
    if (pose?.state!=='diving' || Date.now()-pose.at>5000) return false
    return pts.some((b,i)=>{
      const a=pts[i-1]||b, ab=b.map((v,k)=>v-a[k]), ap=pose.p.map((v,k)=>v-a[k])
      const len=ab.reduce((s,v)=>s+v*v,0), t=len?Math.max(0,Math.min(1,ap.reduce((s,v,k)=>s+v*ab[k],0)/len)):0
      return Math.hypot(...ap.map((v,k)=>v-ab[k]*t))<12
    })
  }
  // 作者断线归队时会重发自己的布设。记下已被收走的编号，直到作者彻底离开。
  const gone=new Set()
  function clear(p,m) {
    const glow=m.type==='unglow', id=glow?m.id:m.key ?? p.id+':'+m.id
    if (!keyOK(id)) return
    const key=(glow?'g':'')+id, row=getObject.get(key)
    if (!row) return 'gone'
    const data=JSON.parse(row.data)
    if (!id.startsWith(p.id+':') && !beside(p,glow?[data.p]:data)) return 'far'
    takeObject.run(key)
    if ([...room.players,...room.returning.values()].some(q=>id.startsWith(q.id+':'))) gone.add(key)
    share(p,glow?{unglow:[id]}:{unrope:[id]})
    return 'ok'
  }
  function place(p,m) {
    if (m.type==='glow') {
      if (!keyOK(m.id) || !m.id.startsWith(p.id+':') || !point(m.p)) return
      const key='g'+m.id
      if (gone.has(key) || getObject.get(key)) return
      const glow={id:m.id,p:m.p}
      saveObject.run(key,JSON.stringify(glow))
      share(p,{glows:[glow]})
      return
    }
    if (!Number.isSafeInteger(m.id) || m.id<=0 || !Number.isInteger(m.index) || m.index<0 ||
        !Array.isArray(m.pts) || !m.pts.length || m.pts.length>64 || !m.pts.every(point)) return
    const key=p.id+':'+m.id
    if (gone.has(key)) return
    const row=getObject.get(key), pts=row?JSON.parse(row.data):[]
    if (m.index>pts.length || m.index+m.pts.length<=pts.length || m.index+m.pts.length>8192) return
    const index=pts.length
    for (const a of m.pts.slice(index-m.index)) {
      if (pts.length && distance(pts.at(-1),a)>50) return
      pts.push(a.map(v=>Math.round(v*100)/100))
    }
    saveObject.run(key,JSON.stringify(pts))
    share(p,{ropes:[[key,pts.slice(index),index]]})
  }
  const signs=new Map(db.prepare('SELECT data FROM signs ORDER BY rowid').all().map(r=>JSON.parse(r.data)).map(s=>[s.id,s]))
  const saveSign=db.prepare('INSERT INTO signs VALUES(?,?)'), takeSign=db.prepare('DELETE FROM signs WHERE id=?')
  function sign(p,m) {
    if (typeof m.id!=='string' || !keyOK(m.id)) return
    if (m.type==='unsign') {
      const s=signs.get(m.id)
      if (!s) return 'gone'
      if (!m.id.startsWith(p.id+':') && !beside(p,[s.p])) return 'far'
      signs.delete(m.id); takeSign.run(m.id)
      if ([...room.players,...room.returning.values()].some(q=>m.id.startsWith(q.id+':'))) gone.add('s'+m.id)
      share(p,{unsign:[m.id]})
      return 'ok'
    }
    const text=clean(m.text,40), {pose}=p
    if (!text || !m.id.startsWith(p.id+':') || signs.has(m.id) || gone.has('s'+m.id) || !point(m.p) || !R.vector(m.f) ||
        !(Math.hypot(...m.f)>.5) || pose?.state!=='diving' || distance(pose.p,m.p)>12) return
    const own=[...signs.values()].filter(s=>s.id.startsWith(p.id+':'))
    const old=own.length>=OWN_SIGNS?own[0]:signs.size>=SIGNS?signs.values().next().value:null
    if (old) {
      signs.delete(old.id); takeSign.run(old.id)
      share(null,{unsign:[old.id]})
    }
    const s={id:m.id,p:m.p.map(v=>Math.round(v*100)/100),f:m.f.map(v=>Math.round(v*1000)/1000),wall:m.wall===true,text,by:clean(p.name,16)}
    signs.set(s.id,s); saveSign.run(s.id,JSON.stringify(s))
    share(p,{signs:[s]})
  }
  // 同时收同一样东西时只有先到者能装进背包。每个玩家一次只等一笔确认，
  // 断线重发同一序号只补发回执，不再删第二次。旧版页面不请求回执。
  function pickup(p,m) {
    const seq=m.pickup
    if (seq==null) return m.type==='unsign'?sign(p,m):clear(p,m)
    if (!Number.isSafeInteger(seq) || seq<1 || p.pickup?.seq>seq) return
    if (p.pickup?.seq!==seq) {
      const result=m.type==='unsign'?sign(p,m):clear(p,m)
      if (!result) return
      p.pickup={type:'pickupAck',run,seq,result}
    }
    send(p.socket,p.pickup)
  }
  // 分页读取，加载期间仍接收增量。引导绳按行读取后立刻发送，后续增量按下标续接。
  const page=db.prepare('SELECT rowid,* FROM objects WHERE rowid>? ORDER BY rowid LIMIT 8')
  function* snapshot(p) {
    let cursor=0
    const lost=[...gone].filter(k=>k.replace(/^[gs]/,'').startsWith(p.id+':'))
    if (lost.length) yield {unrope:lost.filter(k=>!/^[gs]/.test(k)),unglow:lost.filter(k=>k[0]==='g').map(k=>k.slice(1))}
    const cells=db.prepare('SELECT rowid,* FROM survey WHERE rowid>? ORDER BY rowid LIMIT 8000')
    for (;;) {
      const rows=cells.all(cursor)
      if (!rows.length) break
      const map={cells:[],disc:[],sq:[]}
      let last=0
      for (const {kind,k} of rows) {
        map[kind].push(kind==='cells'?k-last:k)
        if (kind==='cells') last=k
      }
      cursor=rows.at(-1).rowid
      yield map
    }
    for (const {data} of db.prepare('SELECT data FROM trails ORDER BY rowid').all()) yield {trails:[JSON.parse(data)]}
    // 告示牌和失联名单直接给出当前全量，客户端据此去掉已撤下的。
    yield {allSigns:[...signs.values()],...squad.snapshot()}
    cursor=0
    for (;;) {
      const rows=page.all(cursor)
      if (!rows.length) break
      const ropes=[],glows=[]
      let bytes=0
      for (const {rowid,key,data} of rows) {
        if (bytes && bytes+data.length>192*1024) break
        bytes+=data.length
        cursor=rowid
        if (key.startsWith('g')) glows.push(JSON.parse(data))
        else ropes.push([key,JSON.parse(data)])
      }
      yield {ropes,glows}
    }
  }
  function catchup(p,hash) {
    if (hash!==terrain) return send(p.socket,{type:'error',message:'常驻地图版本不一致，请刷新游戏后重试'})
    const socket=p.socket, it=snapshot(p)
    p.loading=true
    let initial,offset=0
    p.synced=true
    function pump() {
      if (socket!==p.socket || socket.readyState!==1) return
      try {
        let budget=24
        while (budget-- && socket.bufferedAmount<192*1024) {
          const {done,value}=it.next()
          if (done) {
            // 以同一版气瓶清单结束载入。跨批次发生取放则从新版重新读。
            if (initial!==book.tanks) { initial=book.tanks; offset=0 }
            if (offset<initial.length) {
              send(socket,{type:'world',run,reset:offset===0,tanks:initial.slice(offset,offset+256)})
              offset+=256
              continue
            }
            p.loading=false
            send(socket,{type:'world',run,book:personal(p),reset:!offset,done:true})
            return
          }
          send(socket,{type:'world',run,map:value})
        }
        setTimeout(pump,25).unref()
      } catch(e) { console.error(e); socket.terminate() }
    }
    pump()
  }
  function clearCarried(p) {
    if (!p.carried) return
    p.carried=false
    book.tanks=book.tanks.filter(t=>t.owner!==p.id)
    for (const q of room.players) if (q.synced) send(q.socket,{type:'world',run,clearOwner:p.id})
  }
  function forget(p) {
    clearCarried(p)
    squad.leave(p)
    for (const k of gone) if (k.replace(/^[gs]/,'').startsWith(p.id+':')) gone.delete(k)
    book.receipts=book.receipts.filter(r=>r.id!==p.id)
    book.moves=book.moves.filter(r=>r.id!==p.id)
  }
  // 客户端只用自己的回执与交接结果。取放时向其他人只发送发生变化的气瓶。
  function personal(p) {
    return {rev:book.rev,moves:book.moves.filter(m=>m.id===p.id),receipts:book.receipts.filter(r=>r.id===p.id)}
  }
  function request(p,{op,p:pose}) {
    if (!op || !pose || !Array.isArray(pose.kit) || pose.kit.length>5 || !pose.kit.every(tank)) return
    if (pose.offer) {
      const {type,key,amount,dented}=pose.offer
      pose.offer={type,key,amount,dented:dented===true}
    }
    const peer=room.players.find(x=>x.id===op.peer)?.pose
    const next=R.decide(book,p.id,op,{...pose,at:Date.now()},Date.now(),5,
      np=>point(np) && point(op.dir) && book.tanks.every(t=>t.owner!==null || distance(t.np,np)>=1),
      {peer,clear:()=>true,valid:validItem,fits})
    const t=next.tanks!==book.tanks ? next.tanks.at(-1) : null
    if (t) {
      if (t.owner===null) putTank.run(t.key,JSON.stringify(t))
      else {
        takeTank.run(t.key)
        room.players.find(x=>x.id===t.owner).carried=true
      }
    }
    const changed=next!==book
    book=next
    for (const other of room.players) {
      if (!other.synced || other.loading) continue
      if (other!==p && !t && (!changed || other.id!==op.peer)) continue
      send(other.socket,{type:'world',run,book:personal(other),tank:t})
    }
  }
  // 只把高频包投递给选中该玩家的观察者。每 250ms 重算一次，每人最多接收八路。
  let nextChart=0
  const timer=setInterval(()=>{
    const active=room.players.filter(p=>p.synced && p.pose && Date.now()-p.pose.at<2000)
    // 地图只发低频位置，不把远处潜水员加入动作、碰撞、交接或语音的附近列表。
    const time=Date.now()
    let chart
    for (const p of room.players) {
      p.listeners=[]
      if (!p.synced || !p.chart || (time<nextChart && !p.chartNew) || p.socket.bufferedAmount>12288) continue
      chart??={type:'chart',run,points:active.filter(q=>!q.pose.bye &&
        ['shore','entering','diving','exiting','surface'].includes(q.pose.state))
        .map(q=>[q.id,...q.pose.p.map(x=>Math.round(x*10))])}
      send(p.socket,chart)
      p.chartNew=false
    }
    if (time>=nextChart) nextChart=time+750
    for (const p of active) {
      const near=[]
      for (const q of active) if (q!==p) {
        const a=p.pose.p,b=q.pose.p,d=(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2
        if (d<80**2) near.push({q,d})
      }
      p.crowded=near.length>=4
      for (const {q} of near.sort((a,b)=>a.d-b.d).slice(0,8)) q.listeners.push(p)
    }
  },250).unref()
  function relay(p,m) {
    if (!p.synced || m.v!==1) return
    if (m.type==='pose') {
      const a=Motion.unpack(m.p)
      if (!a || !point(a.p) || !R.vector(a.f) || !Array.isArray(a.kit) || a.kit.length>5 || !a.kit.every(tank)) return
      p.pose={...a,at:Date.now()}
      if (a.state==='shore') clearCarried(p)
      squad.pose(p)
    }
    for (const q of p.listeners||[]) if (q.synced) send(q.socket,{type:'packet',from:p.id,data:m},q.crowded)
  }
  function packet(p,m,size) {
    if (!p.synced || m.v!==1) return
    if (m.type==='chart') {
      p.chartNew=!p.chart && m.on===true
      p.chart=m.on===true
      return
    }
    if (m.type==='pose' && size<8192) return relay(p,m)
    if (m.type==='survey') return survey(p,m)
    if (['unrope','unglow','unsign'].includes(m.type)) return pickup(p,m)
    if (m.type==='rope' || m.type==='glow') return place(p,m)
    if (m.type==='sign') return sign(p,m)
    if (m.type==='body' && size<4096) return squad.packet(p,m)
    if (m.type==='request' && size<8192) request(p,m)
  }
  const squad=rescue({db,room,run,send,point,clean,sites:map.sites,...options})
  return Object.assign(room,{pickupAck:1,catchup,forget,packet,relay,squad,close(){clearInterval(timer);squad.close();db.close()}})
}
module.exports={commonWorld,terrain}
