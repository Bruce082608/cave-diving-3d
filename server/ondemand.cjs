'use strict'
// 很少有人用的服务改为按需启动：监听口由 systemd 的 .socket 单元保管，有连接才拉起本进程，
// 连续空闲一段时间后退出、归还内存。退出后新来的连接仍排在同一个监听口上，会重新拉起服务。
// 服务可以提供 globalThis.caveBusy，返回真时不退出（例如还有房间，或有测绘结果等房主来领）。
// 用法：node -r ondemand.cjs 服务.cjs。不是由 socket 单元启动时什么也不做。
const net=require('node:net')
if (process.env.LISTEN_FDS==='1' && Number(process.env.LISTEN_PID)===process.pid) {
  const idle=Number(process.env.IDLE_EXIT_MS)||15*60000, {listen}=net.Server.prototype
  net.Server.prototype.listen=function(...args) {
    net.Server.prototype.listen=listen
    let open=0, last=Date.now()
    this.on('connection',socket=>{
      open++
      socket.once('close',()=>{ open--; last=Date.now() })
    })
    setInterval(()=>{ if (!open && Date.now()-last>=idle && !globalThis.caveBusy?.()) process.exit(0) },Math.min(idle/4,30000)).unref()
    return listen.call(this,{fd:3},args.find(a=>typeof a==='function'))
  }
}
