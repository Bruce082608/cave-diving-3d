'use strict'
// 帕劳的下载配速。每位玩家首次要下载约 70 MB，服务器带宽有限，不能挤占正在联机的人。
// Nginx 发送网页和素材之前先来问一次：按正在下载的人数平分带宽，人满时请后来的稍后再进。
// 单独一个进程，更新它不影响任何房间。
const http=require('node:http')
const STREAMS=12          // 网页同时下载的素材数，见 SeaPack.queue
const PAGE=8.5e6          // 压缩后的网页大小，决定下载网页时占位多久

function pace({port=18745,budget=1.5e6,seats=6,now=Date.now}={}) {
  const active=new Map()
  // 同一个网络出口后面可能有好几个人，再看一眼浏览器
  const who=req=>(req.headers['x-real-ip']||'')+' '+(req.headers['user-agent']||'')
  function count(key,until) {
    const t=now()
    for (const [k,at] of active) if (at<=t) active.delete(k)
    if (key) active.set(key,Math.max(active.get(key)||0,until))
    return active.size
  }
  const server=http.createServer((req,res)=>{
    const route=req.url.split('?')[0], key=who(req)
    if (route==='/palau/enter' && req.method==='POST') {
      req.resume()
      const full=count()>=seats && !active.has(key)
      // 检查通过到浏览器真正请求页面之间有一次往返。先短暂占位，避免同时进来的几人都拿到最后一席。
      if (!full) count(key,now()+15000)
      return res.writeHead(full?503:204,{'Cache-Control':'no-store',...(full?{'Retry-After':'30'}:{})}).end()
    }
    if (route!=='/palau/pass' || req.method!=='GET') return res.writeHead(404).end()
    const pack=(req.headers['x-original-uri']||'').startsWith('/palau/pack/'), t=now()
    const n=count(key,t+15000), rate=Math.floor(budget/n/(pack?STREAMS:1))
    // 带着上次的版本号来问网页的，多半没有更新、不用下载
    if (!pack && !req.headers['if-none-match']) count(key,t+Math.min(180000,PAGE/rate*1000+15000))
    res.writeHead(204,{'X-Rate':String(rate)}).end()
  })
  return server.listen(port,'127.0.0.1')
}
module.exports={pace}
if (require.main===module) pace({budget:Number(process.env.PACE_BUDGET||1.5e6),seats:Number(process.env.PACE_SEATS||6)})
