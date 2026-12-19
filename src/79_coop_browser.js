// The static HTML stays offline on file://. 网页版打开后挂一条常驻连接：统计在线人数、接收全服邀请，开着大厅时也用它收房间列表。
// 进房间另开一条连接。
function browserRooms() {
  let socket, room, callback, hub, hubRetry, hubDelay=2000, watching=false;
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
  // 常驻连接断线后重连：开着大厅时每 2 秒一次，否则逐次加长到 1 分钟
  function presence() {
    clearTimeout(hubRetry);
    if (hub) return;
    const ws=hub=new WebSocket(address());
    ws.onopen=()=>{
      hubDelay=2000;
      ws.send(JSON.stringify({type:'hello'}));
      if (watching) ws.send(JSON.stringify({type:'browse'}));
    };
    ws.onmessage=({data})=>{
      if (hub!==ws) return;
      let e;
      try { e=JSON.parse(data); } catch { return; }
      if (e && (e.type==='lobby' || e.type==='invite')) callback?.(e);
    };
    ws.onclose=()=>{
      if (hub!==ws) return;
      hub=null;
      if (watching) callback?.({type:'lobby',rooms:[],total:0,error:'大厅连接中断，正在重新搜索…'});
      hubRetry=setTimeout(presence,watching?2000:hubDelay);
      hubDelay=Math.min(hubDelay*2,60000);
    };
  }
  function browse(on) {
    watching=!!on;
    if (hub?.readyState===WebSocket.OPEN) hub.send(JSON.stringify({type:watching?'browse':'unbrowse'}));
    else if (watching && !hub) presence();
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
    browse,presence,
    invite:()=>write({type:'invite'}),
    chat:text=>write({type:'chat',text}),
    ready:yes=>write({type:'ready',yes}),
    // extra：房主单机洞穴的生成记录和存档地图
    launch:(seed,difficulty,extra)=>write({type:'launch',seed,difficulty,...extra}),
    send:(to,data)=>write({type:'packet',to,data}),
    leave() {
      write({type:'leave'});
      socket?.close(); socket=null; room=null;
    }
  };
}
