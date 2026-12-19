'use strict'
// 独立于房间进程。只把公开内容写进数据库，登录会话和限流记录留在内存。
const {createServer} = require('node:http')
const {randomBytes,timingSafeEqual} = require('node:crypto')
const {mkdirSync,readFileSync,writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {homedir} = require('node:os')
const {DatabaseSync} = require('node:sqlite')

const token = () => randomBytes(32).toString('hex')
function feedback({dir=join(homedir(),'.cave-feedback'),origin,proxy=false}={}) {
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=join(dir,'author.key')
  try { writeFileSync(file,token()+'\n',{flag:'wx',mode:0o600}) }
  catch (e) { if (e.code!=='EEXIST') throw e }
  const secret=Buffer.from(readFileSync(file,'utf8').trim())
  if (secret.length!==64) throw Error('反馈信箱作者密钥长度不正确')
  const db=new DatabaseSync(join(dir,'feedback.sqlite'))
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS posts(
      id INTEGER PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
      reply TEXT, replied INTEGER, hidden INTEGER NOT NULL DEFAULT 0, changed INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS feed_order ON posts(hidden,changed DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS revision ON posts(changed);`)
  const latest=db.prepare('SELECT coalesce(max(changed),0) AS rev FROM posts')
  const list=db.prepare(`SELECT id,kind,body,created,reply,replied,changed FROM posts
    WHERE hidden=0 AND changed<? AND (?='all' OR kind=? OR (?='pending' AND reply IS NULL))
    ORDER BY changed DESC LIMIT 21`)
  const insert=db.prepare('INSERT INTO posts(kind,body,created,changed) VALUES(?,?,?,?)')
  const answer=db.prepare('UPDATE posts SET reply=?,replied=?,changed=? WHERE id=? AND hidden=0 AND changed=?')
  const hide=db.prepare('UPDATE posts SET hidden=1,changed=? WHERE id=? AND hidden=0 AND changed=?')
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
        if (!Number.isSafeInteger(before) || !['all','bug','idea','pending'].includes(filter)) return fail(400,'筛选条件无效')
        const rows=list.all(before,filter,filter,filter)
        return json(200,{author,rev:latest.get().rev,more:rows.length>20,posts:rows.slice(0,20)})
      }
      if (req.method!=='POST' || !['/feedback','/feedback/login','/feedback/logout','/feedback/reply','/feedback/hide'].includes(path))
        return fail(404,'没有此操作')
      if ((!guest && from!==base) || req.headers['content-type']?.split(';')[0]!=='application/json')
        return fail(403,'请从游戏页面提交')
      if (path!=='/feedback' && (guest || (!login && !author))) return fail(403,'请先登录作者身份')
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
      if (login || path==='/feedback/logout') {
        let id=''
        if (login) {
          if (limit('login:'+ip,60000,6)) return fail(429,'请一分钟后再尝试登录')
          const input=Buffer.from(typeof data?.key==='string'?data.key:'')
          if (input.length!==secret.length || !timingSafeEqual(input,secret)) return fail(403,'作者密钥不正确')
          id=token()
          sessions.set(id,now+7*86400000)
        }
        sessions.delete(sid)
        res.setHeader('Set-Cookie','cave_author='+id+'; HttpOnly; SameSite=Strict; Path=/feedback; Max-Age='+
          (login?604800:0)+(base.startsWith('https:')?'; Secure':''))
        return json(200,{author:login})
      }
      const body=typeof data?.body==='string' ? data.body.normalize('NFC')
        .replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim() : ''
      if (path!=='/feedback/hide' && (!body || body.length>600)) return fail(400,'请输入 1 至 600 字')
      const rev=latest.get().rev+1
      if (path==='/feedback') {
        if (!['bug','idea'].includes(data.kind)) return fail(400,'请选择反馈类型')
        if (limit('post:'+ip,20000,1) || limit('hour:'+ip,3600000,30)) return fail(429,'留言过于频繁，请稍后再试')
        insert.run(data.kind,body,now,rev)
      } else {
        if (!Number.isSafeInteger(data?.id) || !Number.isSafeInteger(data.changed)) return fail(400,'留言编号无效')
        const result=path==='/feedback/hide'?hide.run(rev,data.id,data.changed):answer.run(body,now,rev,data.id,data.changed)
        if (!result.changes) return fail(409,'留言已变更，请刷新后重试')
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
    db.close()
  }
  return {handle,close}
}
module.exports={feedback}
if (require.main===module) {
  const app=feedback({dir:process.env.STATE_DIRECTORY, origin:process.env.CAVE_ORIGIN, proxy:true})
  createServer(app.handle).listen(Number(process.env.PORT||18746),'127.0.0.1')
}
