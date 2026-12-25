'use strict'
// 独立于房间进程。只把公开内容写进数据库，登录会话和限流记录留在内存。
const {createServer} = require('node:http')
const {randomBytes,timingSafeEqual,scryptSync,createHash} = require('node:crypto')
const {mkdirSync,readFileSync,writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {homedir} = require('node:os')
const {DatabaseSync} = require('node:sqlite')
const {stats} = require('./stats.cjs')

const token = () => randomBytes(32).toString('hex')
// 作者密钥由作者自定，仓库是公开的，所以密钥只放在服务器的数据目录，并且只存加盐摘要。
const MIN_KEY=8, MAX_KEY=128
const cleanKey = v => typeof v==='string' ? v.normalize('NFC').trim() : ''
function hashKey(key,salt=randomBytes(16).toString('hex')) {
  return 'scrypt:'+salt+':'+scryptSync(key,salt,32).toString('hex')
}
function setKey(dir,raw) {
  const key=cleanKey(raw)
  if (key.length<MIN_KEY || key.length>MAX_KEY) throw Error(`作者密钥需要 ${MIN_KEY} 至 ${MAX_KEY} 个字符`)
  mkdirSync(dir,{recursive:true,mode:0o700})
  // 原地覆盖，沿用服务账号对文件的所有权。
  writeFileSync(join(dir,'author.key'),hashKey(key)+'\n',{mode:0o600})
}
// 旧版服务器存的是 64 位明文密钥，继续认。
function keyChecker(file) {
  return raw => {
    const key=cleanKey(raw), saved=readFileSync(file,'utf8').trim()
    if (!key || key.length>MAX_KEY || saved.length<MIN_KEY) return false
    const [kind,salt,hash]=saved.split(':')
    const [a,b]=kind==='scrypt' && hash ? [scryptSync(key,salt,32),Buffer.from(hash,'hex')] :
      [createHash('sha256').update(key).digest(),createHash('sha256').update(saved).digest()]
    return a.length===b.length && timingSafeEqual(a,b)
  }
}
const STATUS=['accepted','done','declined']
function feedback({dir=join(homedir(),'.cave-feedback'),origin,proxy=false,door}={}) {
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=join(dir,'author.key')
  try { writeFileSync(file,token()+'\n',{flag:'wx',mode:0o600}) }
  catch (e) { if (e.code!=='EEXIST') throw e }
  const isAuthor=keyChecker(file)
  const db=new DatabaseSync(join(dir,'feedback.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS posts(
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
      reply TEXT, replied INTEGER, hidden INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS feed_order ON posts(hidden,changed DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS revision ON posts(changed);
    CREATE TABLE IF NOT EXISTS votes(post INTEGER NOT NULL, voter TEXT NOT NULL, PRIMARY KEY(post,voter)) WITHOUT ROWID;`)
  const columns=db.prepare('PRAGMA table_info(posts)').all().map(c=>c.name)
  if (!columns.includes('status')) db.exec('ALTER TABLE posts ADD COLUMN status TEXT')
  if (!columns.includes('votes')) db.exec('ALTER TABLE posts ADD COLUMN votes INTEGER NOT NULL DEFAULT 0')
  const latest=db.prepare('SELECT coalesce(max(changed),0) AS rev FROM posts')
  const fields='id,kind,body,created,reply,replied,changed,status,votes'
  const matching=`hidden=0 AND (?1='all' OR kind=?1 OR (?1='pending' AND kind<>'notice' AND reply IS NULL AND status IS NULL)
    OR status=?1) AND id<>?2`
  const list=db.prepare(`SELECT ${fields} FROM posts WHERE ${matching} AND changed<?3 ORDER BY changed DESC LIMIT 21`)
  // 支持数会随时变化，按热度读取时用条数翻页，网页按编号去重。
  const hottest=db.prepare(`SELECT ${fields} FROM posts WHERE ${matching} AND kind<>'notice' ORDER BY votes DESC,id DESC LIMIT 21 OFFSET ?3`)
  // 最新一条公告固定在顶部，不受筛选影响。
  const pinned=db.prepare(`SELECT ${fields} FROM posts WHERE hidden=0 AND kind='notice' ORDER BY id DESC LIMIT 1`)
  const insert=db.prepare('INSERT INTO posts(kind,body,created,changed) VALUES(?,?,?,?)')
  const answer=db.prepare(`UPDATE posts SET reply=coalesce(?,reply),replied=CASE WHEN ?1 IS NULL THEN replied ELSE ? END,
    status=?,changed=? WHERE id=? AND hidden=0 AND changed=? AND kind<>'notice'`)
  const open=db.prepare("SELECT votes FROM posts WHERE id=? AND hidden=0 AND kind<>'notice'")
  const support=db.prepare('INSERT OR IGNORE INTO votes VALUES(?,?)')
  const withdraw=db.prepare('DELETE FROM votes WHERE post=? AND voter=?')
  const tally=db.prepare('UPDATE posts SET votes=(SELECT count(*) FROM votes WHERE post=id) WHERE id=?')
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE')
    try { const value=fn(); db.exec('COMMIT'); return value } catch(e) { db.exec('ROLLBACK'); throw e }
  }
  const hide=db.prepare('UPDATE posts SET hidden=1,changed=? WHERE id=? AND hidden=0 AND changed=?')
  // 全服统计与信箱同进程、分库存放，更新时不影响正在联机的房间。
  const census=stats(join(dir,'stats.sqlite'))
  const sessions=new Map(), rates=new Map(), streams=new Set()
  const heartbeat=setInterval(()=>{
    for (const s of streams) s.write(': ping\n\n')
    for (const [id,until] of sessions) if (until<=Date.now()) sessions.delete(id)
    for (const [ip,r] of rates) if (r.until<=Date.now()) rates.delete(ip)
  },25000)
  heartbeat.unref()
  function limit(key,ms,n) {
    const now=Date.now()
    let r=rates.get(key)
    if (!r || now>=r.until) {
      if (rates.size>=20000) return true
      r={count:0,until:now+ms}
      rates.set(key,r)
    }
    return ++r.count>n
  }
  async function handle(req,res) {
    const json=(code,data)=>res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data))
    const fail=(code,error)=>json(code,{error})
    try {
      const base=origin || 'http://'+req.headers.host, from=req.headers.origin
      const url=new URL(req.url,base), path=url.pathname
      const guest=from==='null' || (origin==='https://cavediving3d.com' && from==='http://43.129.24.162:8080')
      const ip=proxy && req.headers['x-real-ip'] || req.socket.remoteAddress
      const login=path==='/feedback/login'
      res.setHeader('Cache-Control','no-store')
      res.setHeader('X-Content-Type-Options','nosniff')
      // 离线 HTML 和 Windows 版仅能读写公开留言，不接受跨域作者凭据。
      if (guest) {
        res.setHeader('Access-Control-Allow-Origin',from)
        res.setHeader('Access-Control-Allow-Headers','Content-Type')
        res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
        if (req.method==='OPTIONS') return res.writeHead(204).end()
      } else if (from && from!==base) return fail(403,'请从游戏页面访问信箱')
      const sid=/(?:^|;\s*)cave_author=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1]
      const author=!guest && sessions.get(sid)>Date.now()
      // nginx 发送受限页面之前先来这里核对，不对外开放。
      if (req.method==='GET' && path==='/feedback/pass') return res.writeHead(author?204:403).end()
      if (req.method==='GET' && path==='/stats') {
        if (limit('read:'+ip,60000,300)) return fail(429,'读取过于频繁，请稍候')
        return json(200,census.totals())
      }
      if (req.method==='GET' && path==='/feedback/events') {
        if (streams.size>=1024 || limit('stream:'+ip,60000,90)) return fail(429,'请稍后再连接')
        res.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
        res.write('retry: 5000\ndata: '+latest.get().rev+'\n\n')
        streams.add(res)
        res.on('close',()=>streams.delete(res))
        return
      }
      if (req.method==='GET' && path==='/feedback') {
        if (limit('read:'+ip,60000,300)) return fail(429,'读取过于频繁，请稍候')
        const filter=url.searchParams.get('filter') || 'all'
        const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER)
        const skip=Number(url.searchParams.get('skip')||0), hot=url.searchParams.get('sort')==='hot'
        if (!Number.isSafeInteger(before) || !Number.isSafeInteger(skip) || skip<0 ||
            !['all','bug','idea','pending',...STATUS].includes(filter)) return fail(400,'筛选条件无效')
        const notice=pinned.get()||null, rows=(hot?hottest:list).all(filter,notice?.id??0,hot?skip:before)
        return json(200,{author,...(author && door?{door}:{}),rev:latest.get().rev,notice,more:rows.length>20,posts:rows.slice(0,20)})
      }
      if (req.method!=='POST' || !['/feedback','/feedback/login','/feedback/logout','/feedback/reply','/feedback/hide','/feedback/vote','/feedback/notice','/stats'].includes(path))
        return fail(404,'没有此操作')
      if ((!guest && from!==base) || req.headers['content-type']?.split(';')[0]!=='application/json')
        return fail(403,'请从游戏页面提交')
      const anyone=path==='/feedback' || path==='/feedback/vote' || path==='/stats'
      if (!anyone && (guest || (!login && !author))) return fail(403,'请先登录作者身份')
      if (limit('write:'+ip,60000,60)) return fail(429,'操作过于频繁，请稍候')
      let raw=''
      req.setEncoding('utf8')
      for await (const part of req) {
        raw+=part
        if (raw.length>8192) return fail(413,'内容过长')
      }
      let data
      try { data=JSON.parse(raw) } catch { return fail(400,'提交格式错误') }
      const now=Date.now()
      if (path==='/stats') {
        // 离线版不计入，备用网址算在线版。同一来源每分钟最多 6 次下水，够全家同网，也挡住刷数。
        if (from==='null') return fail(403,'离线版不计入全服统计')
        if (data?.type==='death') return json(200,{counted:census.death(String(data.id))})
        if (limit('dive:'+ip,60000,6) || limit('dives:'+ip,3600000,60)) return fail(429,'统计过于频繁')
        const id=census.dive(data?.world,now)
        return id ? json(200,{id}) : fail(400,'统计类型无效')
      }
      if (login || path==='/feedback/logout') {
        let id=''
        if (login) {
          // 自定密钥比随机密钥短，除了按来源限流，全站每小时也只允许有限次尝试。
          if (limit('login:'+ip,60000,6) || limit('login',3600000,120)) return fail(429,'尝试次数过多，请稍后再登录')
          if (!isAuthor(data?.key)) return fail(403,'作者密钥不正确')
          id=token()
          sessions.set(id,now+7*86400000)
        }
        sessions.delete(sid)
        res.setHeader('Set-Cookie','cave_author='+id+'; HttpOnly; SameSite=Strict; Path=/feedback; Max-Age='+
          (login?604800:0)+(base.startsWith('https:')?'; Secure':''))
        return json(200,{author:login})
      }
      if (path==='/feedback/vote') {
        // 点赞不改变留言版本，也不推送给所有网页。只存浏览器随机标识的摘要。
        const post=Number.isSafeInteger(data?.id) && open.get(data.id)
        if (!post || !/^[a-f0-9]{32}$/.test(data.voter)) return fail(400,'这条留言不能点赞')
        if (limit('vote:'+ip,3600000,120) || (data.on===true && limit('vote:'+ip+':'+data.id,86400000,12))) return fail(429,'点赞过于频繁，请稍后再试')
        const voter=createHash('sha256').update(data.id+':'+data.voter).digest('hex').slice(0,32)
        transaction(()=>{ (data.on===true?support:withdraw).run(data.id,voter); tally.run(data.id) })
        return json(200,{id:data.id,on:data.on===true,votes:open.get(data.id).votes})
      }
      const body=typeof data?.body==='string' ? data.body.normalize('NFC')
        .replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim() : ''
      const status=data?.status || null
      if (status && !STATUS.includes(status)) return fail(400,'处理状态无效')
      // 作者可以只改处理状态，不写回复。
      const wordless=path==='/feedback/hide' || (path==='/feedback/reply' && status && !body)
      if (!wordless && (!body || body.length>600)) return fail(400,'请输入 1 至 600 字')
      let rev=latest.get().rev+1
      if (path==='/feedback' || path==='/feedback/notice') {
        const kind=path==='/feedback'?data.kind:'notice'
        if (path==='/feedback') {
          if (!['bug','idea'].includes(kind)) return fail(400,'请选择反馈类型')
          if (limit('post:'+ip,20000,1) || limit('hour:'+ip,3600000,30)) return fail(429,'留言过于频繁，请稍后再试')
        }
        insert.run(kind,body,now,rev)
      } else {
        // 统一回复一次可选多条。任何一条已变更就整批不写，避免只回了一半。
        const items=Array.isArray(data?.items) && path==='/feedback/reply'?data.items:[data]
        if (!items.length || items.length>100 || new Set(items.map(i=>i?.id)).size!==items.length ||
            !items.every(i=>Number.isSafeInteger(i?.id) && Number.isSafeInteger(i.changed))) return fail(400,'留言编号无效')
        try {
          transaction(()=>items.forEach((item,i)=>{
            const result=path==='/feedback/hide'?hide.run(rev+i,item.id,item.changed):answer.run(body||null,now,status,rev+i,item.id,item.changed)
            if (!result.changes) throw Object.assign(Error('留言已变更，请刷新后重试'),{conflict:true})
          }))
        } catch(e) {
          if (e.conflict) return fail(409,e.message)
          throw e
        }
        rev+=items.length-1
      }
      for (const s of streams) {
        if (s.writableLength>65536) s.destroy()
        else s.write('data: '+rev+'\n\n')
      }
      json(200,{rev})
    } catch (e) {
      console.error('feedback:',e.code||e.name)
      if (!res.headersSent) fail(500,'信箱暂时不可用，请稍后重试')
    }
  }
  function close() {
    clearInterval(heartbeat)
    for (const s of streams) s.end()
    census.close()
    db.close()
  }
  return {handle,close}
}
module.exports={feedback,setKey}
if (require.main===module && process.argv[2]==='set-key') {
  // node feedback.cjs set-key 数据目录，然后输入新密钥。也可以从管道传入。密钥不经过命令行参数，不留在进程列表里。
  const save=key=>{
    setKey(process.argv[3]||process.env.STATE_DIRECTORY||join(homedir(),'.cave-feedback'),key)
    console.log('作者密钥已更新，无需重启服务')
  }
  if (process.stdin.isTTY) {
    const ask=require('node:readline').createInterface({input:process.stdin,output:process.stdout})
    ask.question('新的作者密钥：',key=>{ ask.close(); save(key) })
  } else save(readFileSync(0,'utf8'))
} else if (require.main===module) {
  const app=feedback({dir:process.env.STATE_DIRECTORY, origin:process.env.CAVE_ORIGIN, proxy:true, door:process.env.CAVE_DOOR})
  createServer(app.handle).listen(Number(process.env.PORT||18746),'127.0.0.1')
}
