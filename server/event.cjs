'use strict'
// 限时地图：开放时间写在一个 JSON 文件里，改完立即生效，不用重启。
// {"from":"2026-12-24T00:00:00+08:00","until":"2027-01-04T00:00:00+08:00"}，没有 until 或文件缺失都按关闭处理。
// 地图的网页和素材只发给刚从大厅加入的玩家：凭归队票据换一张签名通行证，到期一并失效。
const {createHmac,randomBytes,timingSafeEqual}=require('node:crypto')
const {readFileSync}=require('node:fs')

const PASS='cave_event', HOURS=12*3600000
function event({file,base='/palau/',now=Date.now}) {
  const secret=randomBytes(32)
  let last=''
  function times() {
    try {
      const {from,until}=JSON.parse(readFileSync(file,'utf8'))
      const a=from===undefined?0:Date.parse(from), b=Date.parse(until)
      last=''
      return Number.isFinite(a) && Number.isFinite(b) ? {from:a,until:b} : null
    } catch(e) {
      if (last!==e.message) console.error('读不到开放时间，按关闭处理：',last=e.message)
      return null
    }
  }
  const open=()=>{ const t=times(), n=now(); return !!t && n>=t.from && n<t.until }
  const sign=at=>createHmac('sha256',secret).update(String(at)).digest('base64url')
  function allowed(cookie='') {
    const m=new RegExp('(?:^|; )'+PASS+'=(\\d{13})\\.([\\w-]{43})(?:;|$)').exec(cookie)
    return !!m && open() && +m[1]>now() && timingSafeEqual(Buffer.from(m[2]),Buffer.from(sign(m[1])))
  }
  // holds(ticket) 核对票据是否由本服务发出、还没用掉
  function handle(req,res,{view,holds}) {
    const route=req.url.split('?')[0]
    res.setHeader('Cache-Control','no-store')
    if (route===base+'event' && req.method==='GET') {
      res.setHeader('Content-Type','application/json; charset=utf-8')
      return res.end(JSON.stringify(open()?{open:true,until:times().until,now:now(),...view()}:{open:false}))
    }
    if (route===base+'pass' && req.method==='GET') return res.writeHead(allowed(req.headers.cookie)?204:403).end()
    if (route===base+'enter' && req.method==='POST') {
      let body=''
      req.setEncoding('utf8')
      req.on('data',d=>{ if ((body+=d).length>200) req.destroy() })
      req.on('end',()=>{
        if (!open() || !holds(body)) return res.writeHead(403).end()
        const at=Math.min(now()+HOURS,times().until), secure=req.headers['x-forwarded-proto']==='https'?'; Secure':''
        res.setHeader('Set-Cookie',`${PASS}=${at}.${sign(at)}; Path=${base}; Max-Age=${Math.max(1,Math.floor((at-now())/1000))}; HttpOnly; SameSite=Strict${secure}`)
        res.writeHead(204).end()
      })
      return
    }
    return res.writeHead(404).end()
  }
  return {times,open,allowed,handle,base}
}
module.exports={event}
