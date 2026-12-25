'use strict'
// 限时地图的下载配速。每位玩家首次要下载约 70 MB，服务器带宽有限，不能挤占正在联机的人。
// 夹在 Nginx 和限时服务之间：核对通行证时按正在下载的人数平分带宽，人满时请后来的稍后再进。
// 单独一个进程，更新它不影响任何房间。
const http=require('node:http')
const {createHash}=require('node:crypto')
const STREAMS=12          // 网页同时下载的素材数，见 SeaPack.queue
const PAGE=8.5e6          // 压缩后的网页大小，决定下载网页时占位多久

function pace({port=18745,target=18744,budget=1.5e6,seats=6,now=Date.now}={}) {
  const active=new Map()
  function count(key,until) {
    const t=now()
    for (const [k,at] of active) if (at<=t) active.delete(k)
    if (key) active.set(key,Math.max(active.get(key)||0,until))
    return active.size
  }
  function ask(req,path,done) {
    const headers={cookie:req.headers.cookie||'','x-forwarded-proto':req.headers['x-forwarded-proto']||''}
    if (req.headers['content-length']) headers['content-length']=req.headers['content-length']
    const up=http.request({host:'127.0.0.1',port:target,path,method:req.method,headers,timeout:8000},done)
    up.on('timeout',()=>up.destroy(Error('限时服务没有响应')))
    return up
  }
  const server=http.createServer((req,res)=>{
    const down=()=>{ if (!res.headersSent) res.writeHead(503); res.end() }
    const route=req.url.split('?')[0]
    if (route==='/palau/enter' && req.method==='POST') {
      if (count()>=seats) { req.resume(); return res.writeHead(503,{'Cache-Control':'no-store','Retry-After':'30'}).end() }
      return void req.pipe(ask(req,route,r=>{ res.writeHead(r.statusCode,r.headers); r.pipe(res) }).on('error',down))
    }
    if (route!=='/palau/pass' || req.method!=='GET') return res.writeHead(404).end()
    ask(req,route,r=>{
      r.resume()
      if (r.statusCode!==204) return res.writeHead(403).end()
      const pack=(req.headers['x-original-uri']||'').startsWith('/palau/pack/')
      const pass=/(?:^|; )cave_event=([^;]+)/.exec(req.headers.cookie||'')?.[1]||''
      const key=createHash('sha256').update(pass).digest('base64'), t=now()
      const n=count(key,t+15000), rate=Math.floor(budget/n/(pack?STREAMS:1))
      if (!pack) count(key,t+Math.min(180000,PAGE/rate*1000+15000))
      res.writeHead(204,{'X-Rate':String(rate)}).end()
    }).on('error',down).end()
  })
  return server.listen(port,'127.0.0.1')
}
module.exports={pace}
if (require.main===module) pace({budget:Number(process.env.PACE_BUDGET||1.5e6),seats:Number(process.env.PACE_SEATS||6)})
