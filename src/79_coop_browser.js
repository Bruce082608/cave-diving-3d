// The static HTML stays offline on file://. HTTP players connect only when joining a room.
function browserRooms() {
  let socket, room, callback;
  function write(message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }
  function connect(request) {
    return new Promise((resolve,reject)=>{
      const url=new URL('/coop', location.href);
      url.protocol=location.protocol==='https:'?'wss:':'ws:';
      const ws=socket=new WebSocket(url);
      const fail=message=>{
        clearTimeout(timer);
        if (socket!==ws) return;
        socket=null;
        ws.close();
        if (room) { room=null; callback?.({type:'closed',reason:message}); }
        else reject(Error(message));
      };
      const timer=setTimeout(()=>fail('连接房间超时，请重试'),10000);
      ws.onopen=()=>ws.send(JSON.stringify(request));
      ws.onclose=()=>fail('房间服务连接中断，请检查网络后重试');
      ws.onmessage=({data})=>{
        if (socket!==ws) return;
        const e=JSON.parse(data);
        if (e.type==='error' && !room) return fail(e.message);
        if (e.type==='room') {
          clearTimeout(timer);
          const first=!room;
          room=e.room;
          if (first) return resolve(room);
        }
        callback?.(e);
      };
    });
  }
  return {
    web:true,
    async status(cfg) {
      if (cfg?.ticket) await connect({type:'resume',code:cfg.room,ticket:cfg.ticket});
      return {web:true,roomsReady:true,room};
    },
    onEvent(fn) { callback=fn; },
    create:()=>connect({type:'create'}),
    join(code) {
      code=code.toUpperCase().replace(/[\s-]/g,'');
      if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) throw Error('请输入 8 位网页房间加入码');
      return connect({type:'join',code});
    },
    ready:yes=>write({type:'ready',yes}),
    launch:(seed,difficulty)=>write({type:'launch',seed,difficulty}),
    send:(to,data)=>write({type:'packet',to,data}),
    leave() {
      write({type:'leave'});
      socket?.close(); socket=null; room=null;
    }
  };
}
