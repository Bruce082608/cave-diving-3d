// 在服务器上跑：不重启就给正在帕劳里的人发话。node notice.cjs <pid> <inspector 端口> say "文字"   只在聊天里提醒
//                                                node notice.cjs <pid> <inspector 端口> close "原因" 提示断开原因并关掉连接
const [pid, port, mode, text] = [+process.argv[2], +process.argv[3], process.argv[4], process.argv[5]];
if (!pid || !port || !['say', 'close', 'count'].includes(mode) || mode !== 'count' && !text) throw Error('用法见文件开头');
(async () => {
  if (process.platform === 'win32') process._debugProcess(pid); else process.kill(pid, 'SIGUSR1');
  let list; for (let i = 0; i < 40 && !list; i++) { await new Promise(r => setTimeout(r, 100)); list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json(), () => null); }
  if (!list?.length) throw Error('inspector 没有打开');
  const ws = new WebSocket(list[0].webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data), w = wait.get(m.id); if (!w) return; wait.delete(m.id); m.error || m.result.exceptionDetails ? w[1](Error(JSON.stringify(m.error || m.result.exceptionDetails))) : w[0](m.result); };
  const call = (method, params = {}) => new Promise((r, j) => { wait.set(++n, [r, j]); ws.send(JSON.stringify({id: n, method, params})); });
  try {
    if ((await call('Runtime.evaluate', {expression: 'process.pid'})).result.value !== pid) throw Error('连错进程');
    const proto = await call('Runtime.evaluate', {expression: "(f=>{const seen=new Set(),q=[process.mainModule];while(q.length){const m=q.pop();if(seen.has(m))continue;seen.add(m);if(typeof m.exports?.WebSocketServer==='function')return m.exports.WebSocketServer.prototype;q.push(...m.children)}})()"});
    const {objects} = await call('Runtime.queryObjects', {prototypeObjectId: proto.result.objectId});
    const r = await call('Runtime.callFunctionOn', {objectId: objects.objectId, returnByValue: true, arguments: [{value: mode}, {value: text || ''}], functionDeclaration: `function(mode,text){
      let n=0; for (const s of this) for (const c of s.clients||[]) if (c.readyState===1) { n++; if (mode==='count') continue;
        const now=Date.now(); c.send(JSON.stringify({type:'chat',msg:{id:now,from:'station',name:'岸站',text,at:now}}));
        if (mode==='close') { c.send(JSON.stringify({type:'closed',reason:text})); setTimeout(()=>c.close(1000),1500) } }
      return n }`});
    console.log(mode, '连接', r.result.value);
  } finally { await call('Runtime.evaluate', {expression: 'setTimeout(()=>process._debugEnd(),150);0'}).catch(() => {}); ws.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
