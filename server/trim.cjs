// 不重启地深度回收内存：node trim.cjs <pid> <调试端口> [info|hold]。info 只读取数字。
// hold 在回收后把新生代的增长倍数设为 1，运行中不再膨胀。进程重启后自然消失，由启动参数接手。
const [pid,port]=[+process.argv[2],+process.argv[3]], info=process.argv[4]==='info', hold=process.argv[4]==='hold'
const M=`(()=>{const m=process.memoryUsage(),o={};for(const k in m)o[k]=+(m[k]/1048576).toFixed(1);const v8=process.getBuiltinModule('node:v8');o.spaces=Object.fromEntries(v8.getHeapSpaceStatistics().filter(s=>s.space_size>1048576).map(s=>[s.space_name,(s.space_used_size/1048576).toFixed(1)+'/'+(s.space_size/1048576).toFixed(1)]));o.malloced=+(v8.getHeapStatistics().malloced_memory/1048576).toFixed(1);return JSON.stringify(o)})()`
;(async()=>{
  const list=()=>fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json(),()=>null)
  if (await list()) throw Error('调试端口已被占用，可能有别的会话在操作')
  process.kill(pid,'SIGUSR1')
  let l; for (let i=0;i<40&&!l;i++) { await new Promise(r=>setTimeout(r,100)); l=await list() }
  if (!l?.length) throw Error('inspector did not open')
  const ws=new WebSocket(l[0].webSocketDebuggerUrl); await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
  let n=0; const wait=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data);wait.get(m.id)?.(m);wait.delete(m.id)}
  const call=(method,params={})=>new Promise(r=>{wait.set(++n,r);ws.send(JSON.stringify({id:n,method,params}))})
  const ev=async x=>(await call('Runtime.evaluate',{expression:x,returnByValue:true})).result?.result?.value
  try { if (await ev('process.pid')!==pid) throw Error('wrong process')
    console.log('before',await ev(M))
    if (!info) { const t=Date.now(); await call('HeapProfiler.collectGarbage'); console.log('gc ms',Date.now()-t); console.log('after',await ev(M)); if (hold) console.log('hold',await ev(`process.getBuiltinModule('node:v8').setFlagsFromString('--semi-space-growth-factor=1');'on'`)) } }
  finally { await ev('setTimeout(()=>process._debugEnd(),150);0'); ws.close() }
})().catch(e=>{console.error(e.message);process.exitCode=1})
