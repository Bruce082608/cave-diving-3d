// The static HTML stays offline on file://. HTTP players connect only when joining a room or browsing the lobby.
function browserRooms() {
  let socket, room, callback, lobby, lobbyRetry;
  const address=()=>{
    const url=new URL('/coop', location.href);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    return url;
  };
  function write(message) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }
  function connect(request) {
    return new Promise((resolve,reject)=>{
      const ws=socket=new WebSocket(address());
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
  // 大厅用单独的连接持续接收公开房间列表。断线后每 2 秒重连一次，直到关闭大厅。
  function browse(on) {
    clearTimeout(lobbyRetry);
    if (!on) {
      const ws=lobby; lobby=null;
      if (ws) { ws.onclose=null; ws.close(); }
      return;
    }
    if (lobby) return;
    const ws=lobby=new WebSocket(address());
    ws.onopen=()=>ws.send(JSON.stringify({type:'browse'}));
    ws.onmessage=({data})=>{
      if (lobby!==ws) return;
      const e=JSON.parse(data);
      if (e.type==='lobby') callback?.(e);
    };
    ws.onclose=()=>{
      if (lobby!==ws) return;
      lobby=null;
      callback?.({type:'lobby',rooms:[],total:0,error:'大厅连接中断，正在重新搜索…'});
      lobbyRetry=setTimeout(()=>browse(true),2000);
    };
  }
  return {
    web:true,
    async status(cfg) {
      if (cfg?.ticket) await connect({type:'resume',code:cfg.room,ticket:cfg.ticket});
      return {web:true,roomsReady:true,room};
    },
    onEvent(fn) { callback=fn; },
    // 大厅连接由界面开关：进房后关闭，加入失败时继续搜索。
    create(meta={}) {
      return connect({type:'create',name:meta.name||'',room:meta.room||'',public:meta.public===true,difficulty:meta.difficulty});
    },
    join(code,name='') {
      code=code.toUpperCase().replace(/[\s-]/g,'');
      if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) throw Error('请输入 8 位网页房间加入码');
      return connect({type:'join',code,name});
    },
    browse,
    chat:text=>write({type:'chat',text}),
    ready:yes=>write({type:'ready',yes}),
    launch:(seed,difficulty)=>write({type:'launch',seed,difficulty}),
    send:(to,data)=>write({type:'packet',to,data}),
    leave() {
      write({type:'leave'});
      socket?.close(); socket=null; room=null;
    }
  };
}
