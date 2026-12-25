'use strict'
// 全服共探的遗体回收：遇难玩家留下的遗体，加上岸站定期发布的搜寻委托。谁先找到，谁就能带回岸上。
const {randomBytes}=require('node:crypto')
const cave=require('./rescue-sites.json'), {terrain}=cave
// 委托人物只有代号和一句话。[称呼, 出发前留下的话]
const PEOPLE=[
  ['测绘员 K-07','说过要把最后一段水道的走向补完。'],
  ['水下摄影师 F-12','想拍一面从没见过光的方解石墙。'],
  ['布线员 R-03','绳包里还剩半卷绳，线却在这里断了。'],
  ['生物调查员 B-21','追着一条没有眼睛的鱼，忘了看压力表。'],
  ['救援潜水员 S-05','进去找人，自己也没有出来。'],
  ['地质学者 G-18','背包里装满了岩样，浮力一直没有调好。'],
  ['气瓶管理员 T-09','下去取一只忘在绳上的侧挂瓶。'],
  ['水文观测员 H-14','流速计的读数停在下午三点。'],
  ['洞潜学员 C-26','结业前的最后一次练习。'],
  ['录音师 A-11','想录下整座洞穴安静下来的声音。'],
  ['考古队员 D-08','说在岩壁上看见了人画的线条。'],
  ['独行潜水员 X-01','没有登记姓名，只在签到簿上画了一条鱼。'],
]
const OPEN=3, DIVERS=24, DAY=86400000

function rescue({db,room,run,send,point,clean,sites=cave.sites,gap=20*60000}) {
  db.exec(`CREATE TABLE IF NOT EXISTS bodies(id TEXT PRIMARY KEY,data TEXT);
    CREATE TABLE IF NOT EXISTS recovered(at INTEGER,name TEXT,by TEXT,kind TEXT);`)
  const put=db.prepare('INSERT OR REPLACE INTO bodies VALUES(?,?)'), take=db.prepare('DELETE FROM bodies WHERE id=?')
  const honour=db.prepare('INSERT INTO recovered VALUES(?,?,?,?)')
  const recent=db.prepare('SELECT at,name,by FROM recovered ORDER BY rowid DESC LIMIT 12')
  const total=db.prepare('SELECT COUNT(*) n FROM recovered')
  const best=db.prepare('SELECT by,COUNT(*) n FROM recovered GROUP BY by ORDER BY n DESC,MAX(at) DESC LIMIT 5')
  const bodies=new Map(db.prepare('SELECT data FROM bodies').all().map(r=>JSON.parse(r.data)).map(b=>[b.id,b]))
  // 正在拖带的人只记在内存里。服务重启后，遗体留在上一次放下的位置。
  const carried=new Map()
  const near=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))
  const save=b=>put.run(b.id,JSON.stringify(b))
  const view=b=>({...b,by:carried.get(b.id)?.id||null})
  const everyone=map=>{ for (const q of room.players) if (q.synced) send(q.socket,{type:'world',run,map}) }
  const show=b=>everyone({bodies:[view(b)]})
  const board=()=>({total:total.get().n,recent:recent.all(),best:best.all()})
  const load=p=>[...carried].find(([,q])=>q===p)?.[0]
  function drop(id,why,by) {
    bodies.delete(id); carried.delete(id); take.run(id)
    everyone({unbody:[{id,why,by}]})
  }
  // 委托不足时补一处。避开已有遗体，也尽量不重复最近用过的人和地点。
  const used=[]
  function post() {
    const list=[...bodies.values()], people=PEOPLE.filter(p=>!list.some(b=>b.name===p[0]) && !used.includes(p[0]))
    const spots=sites.filter((p,i)=>!used.includes(i) && list.every(b=>near(b.p,p)>45))
    if (!people.length || !spots.length) return
    const [name,note]=people[Math.floor(Math.random()*people.length)], p=spots[Math.floor(Math.random()*spots.length)]
    used.push(name,sites.indexOf(p))
    if (used.length>14) used.splice(0,2)
    const b={id:'n'+randomBytes(5).toString('hex'),kind:'post',name,note,p,yaw:Math.round(Math.random()*628)/100,at:Date.now()}
    bodies.set(b.id,b); save(b); show(b)
  }
  let posted=0
  function tend() {
    const time=Date.now(), list=[...bodies.values()]
    for (const b of list) if (b.kind==='diver' && !carried.has(b.id) && time-b.at>7*DAY) drop(b.id,'expired')
    const open=list.filter(b=>b.kind==='post').length
    if (open<OPEN && time-posted>=gap) { posted=time; post() }
  }
  for (let i=bodies.size?OPEN:0;i<OPEN;i++) post()
  posted=Date.now()
  const timer=setInterval(tend,Math.min(60000,gap)).unref()

  function release(id,p) {
    const b=bodies.get(id)
    carried.delete(id)
    if (!b) return
    if (p) b.p=p.map(v=>Math.round(v*100)/100)
    save(b); show(b)
  }
  function packet(p,m) {
    const pose=p.pose, time=Date.now()
    if (!pose || time-pose.at>6000) return
    if (m.op==='lost') {
      // 遇难后留下遗体。位置贴着洞底，可能比最后的姿态低一些。
      if (!['dying','dead'].includes(pose.state) || !point(m.p) || m.p[1]>-1 || near(m.p,pose.p)>25 || time-(p.lostAt||0)<8000) return
      p.lostAt=time
      const b={id:'d'+randomBytes(5).toString('hex'),kind:'diver',name:clean(p.name,16)||'潜水员',author:p.id,
        ref:Number.isSafeInteger(m.ref)?m.ref:0,p:m.p.map(v=>Math.round(v*100)/100),yaw:Number.isFinite(m.yaw)?m.yaw%6.2832:0,at:time}
      bodies.set(b.id,b); save(b); show(b)
      const own=[...bodies.values()].filter(x=>x.author===p.id && !carried.has(x.id)), all=[...bodies.values()].filter(x=>x.kind==='diver' && !carried.has(x.id))
      if (own.length>2) drop(own[0].id,'expired')
      else if (all.length>DIVERS) drop(all[0].id,'expired')
      return
    }
    const b=bodies.get(m.id)
    if (!b) return
    if (m.op==='take') {
      if (carried.has(b.id) || load(p) || pose.state!=='diving' || near(pose.p,b.p)>7) return send(p.socket,{type:'world',run,map:{bodies:[view(b)]}})
      carried.set(b.id,p); p.haulAt=pose.p
      return show(b)
    }
    if (carried.get(b.id)!==p) return
    if (m.op==='drop') return release(b.id,point(m.p) && near(m.p,pose.p)<15 ? m.p : pose.p)
    if (m.op==='bring' && (pose.p[1]>=-3 || p.haulAt?.[1]>=-3)) bring(b,p)
  }
  function bring(b,p) {
    const by=clean(p.name,16)||'潜水员'
    honour.run(Date.now(),b.name,by,b.kind)
    drop(b.id,'home',by)
    everyone({rescued:board()})
  }
  // 拖带途中遇难、放弃潜水或离开时，遗体留在最后经过的地方。
  function pose(p) {
    const id=load(p)
    if (!id) return
    if (p.pose.state==='diving') p.haulAt=p.pose.p
    // 出水时恰好断线会丢掉送达消息。从水面离开就算送到。
    else if (p.haulAt?.[1]>=-1.3 && ['exiting','surface','shore'].includes(p.pose.state)) bring(bodies.get(id),p)
    else if (['dying','dead','shore'].includes(p.pose.state)) release(id,p.haulAt)
  }
  function leave(p) { const id=load(p); if (id) release(id,p.haulAt) }
  return {packet,pose,leave,tend,bodies,snapshot:()=>({allBodies:[...bodies.values()].map(view),rescued:board()}),
    get open(){return bodies.size;},close(){clearInterval(timer);}}
}
module.exports={rescue,terrain}
