'use strict'
// 全服下水与遇难人次。只存每天的合计，不存玩家身份、位置和死因。
// 每次下水发一张只在内存里的凭证，遇难必须对应一次下水，同一次下水最多计一次。
const {DatabaseSync}=require('node:sqlite')
const {randomBytes}=require('node:crypto')

const DAY=86400000
const day=now=>new Date(now+8*3600000).toISOString().slice(0,10)   // 按北京时间分日
const worlds=['solo','coop','shared']
function stats(file) {
  const db=new DatabaseSync(file)
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS dives(day TEXT NOT NULL, world TEXT NOT NULL, dives INTEGER NOT NULL DEFAULT 0,
      deaths INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day,world)) WITHOUT ROWID;`)
  const add=db.prepare(`INSERT INTO dives VALUES(?,?,?,?) ON CONFLICT(day,world) DO UPDATE SET
    dives=dives+excluded.dives, deaths=deaths+excluded.deaths`)
  const sum=db.prepare(`SELECT coalesce(sum(dives),0) AS dives, coalesce(sum(deaths),0) AS deaths FROM dives
    WHERE (?1='' OR day=?1) AND (?2='' OR world=?2)`)
  const pending=new Map()
  function dive(world,now=Date.now()) {
    if (!worlds.includes(world)) return
    for (const [id,p] of pending) {
      if (pending.size<20000 && now-p.at<DAY) break
      pending.delete(id)
    }
    const id=randomBytes(12).toString('hex')
    pending.set(id,{world,at:now})
    add.run(day(now),world,1,0)
    return id
  }
  function death(id,now=Date.now()) {
    const p=pending.get(id)
    if (!p) return false
    pending.delete(id)
    add.run(day(now),p.world,0,1)
    return true
  }
  function totals(now=Date.now()) {
    const pick=(d,w)=>({...sum.get(d,w)})
    return {today:pick(day(now),''),total:pick('',''),shared:pick('','shared')}
  }
  return {dive,death,totals,close:()=>db.close()}
}
module.exports={stats}
