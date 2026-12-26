'use strict'
// 帕劳的开关：写在一个 JSON 文件里，改完几秒内生效，不用重启。
// {} 是常开。要临时关门就加上 "until":"2027-01-04T00:00:00+08:00"，"from" 同理。文件缺失或写坏按关闭处理。
const {readFileSync}=require('node:fs')
// 常开也要报一个截止时间：Steam 版没收到、或收到 4e12（2096 年）以后的，都当作没开放
const FOREVER=Date.parse('2090-01-01T00:00:00+08:00')

function event({file,base='/palau/',now=Date.now}) {
  let last=''
  function times() {
    try {
      const {from,until}=JSON.parse(readFileSync(file,'utf8'))
      const a=from===undefined?0:Date.parse(from), b=until===undefined?FOREVER:Math.min(FOREVER,Date.parse(until))
      last=''
      return Number.isFinite(a) && Number.isFinite(b) ? {from:a,until:b} : null
    } catch(e) {
      if (last!==e.message) console.error('读不到开放时间，按关闭处理：',last=e.message)
      return null
    }
  }
  const open=()=>{ const t=times(), n=now(); return !!t && n>=t.from && n<t.until }
  // 首页问它来决定显不显示帕劳；now 给联机的人对钟
  function handle(req,res,view) {
    res.setHeader('Cache-Control','no-store')
    if (req.url.split('?')[0]!==base+'event' || req.method!=='GET') return res.writeHead(404).end()
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.end(JSON.stringify(open()?{open:true,until:times().until,now:now(),...view()}:{open:false}))
  }
  return {times,open,handle,base}
}
module.exports={event}
