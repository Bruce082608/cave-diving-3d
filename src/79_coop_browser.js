// The static HTML stays offline on file://. 网页版打开后挂一条常驻连接：统计在线人数、接收全服邀请，开着大厅时也用它收房间列表。
// 进房间另开一条连接。
function browserRooms() {
  let socket, room, callback, hub, hubRetry, hubDelay=2000, watching=false;
  let retry, heartbeat, connected=false, multicast=false, pingAt=0, latency=0;
  // 滚动更新期间，出发刷新和断线重连都要回到发放票据的房间进程。
  const currentRelay='39';
  let relayVersion=currentRelay;
  const address=(version=relayVersion)=>{
    const url=new URL('/coop', location.href);
    if (version) url.searchParams.set('client',version);
    url.protocol=location.protocol==='https:'?'wss:':'ws:';
    return url;
  };
  function write(message) {
    // 避免把已过时的动作、语音堆在大包后面。交易、退队和重连数据照常发送。
    const pose=message.data?.type==='pose' && !message.data.p?.bye;
    if (socket?.bufferedAmount>8192 && (pose || message.data?.type==='voice')) return;
    if (pose && room?.fastPose) message.data.p=CoopMotion.pack(message.data.p);
    if (connected && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }
  function ping() { pingAt=performance.now(); write({type:'ping',at:pingAt}); }
  function connect(request,key,run) {
    return new Promise((resolve,reject)=>{
      let until=0, delay=500;
      function dial() {
        const ws=socket=new WebSocket(address());
        let last=Date.now(), missed=0;
        const timer=setTimeout(()=>fail('连接房间超时，请重试'),10000);
        function fail(message,final=false) {
          clearTimeout(timer);
          if (socket!==ws) return;
          clearInterval(heartbeat);
          connected=false; socket=null; ws.close();
          if (!final && key) {
            if (!until) {
              until=Date.now()+60000;
              if (room) callback?.({type:'reconnecting'});
            }
            if (Date.now()<until) {
              request={type:'reconnect',code:room?.id||request.code,key,run};
              retry=setTimeout(dial,delay);
              delay=Math.min(4000,delay*2);
              return;
            }
          }
          if (room) { room=null; callback?.({type:'closed',reason:message}); }
          else reject(Error(message));
        }
        ws.onopen=()=>{ if (socket===ws) ws.send(JSON.stringify({...request,fastPose:1})); };
        ws.onclose=()=>fail('房间服务连接中断，请检查网络后重试');
        ws.onmessage=({data})=>{
          if (socket!==ws) return;
          last=Date.now(); missed=0;
          const e=JSON.parse(data);
          if (e.type==='pong') {
            if (e.at===pingAt) latency=Math.round(performance.now()-pingAt);
            return;
          }
          if ((e.type==='error' && !connected) || e.type==='ended') return fail(e.message,true);     // 限时地图到点，不再尝试归队
          if (e.type==='room') {
            if (!connected) {
              clearTimeout(timer);
              connected=true; key=e.reconnect; multicast=!!key; until=0; delay=500;
              // 切换网络时浏览器可能一直不报 close。连续探测失败才重连，避免切后台暂停计时器造成误判。
              latency=0;
              if (key) {
                ping();
                heartbeat=setInterval(()=>{
                  if (Date.now()-last>=4000 && missed++>=3) fail('房间连接超时');
                  else ping();
                },5000);
              }
              const first=!room;
              room=e.room;
              if (first) resolve(room);
              else callback?.({type:'reconnected',room});
              return;
            }
            room=e.room;
          }
          callback?.(e);
        };
      }
      dial();
    });
  }
  // 大厅可见时优先恢复，后台逐次延长到 15 秒。
  let hubDeadline, hubPulse, presenceStarted=false;
  function presence() {
    presenceStarted=true;
    clearTimeout(hubRetry);
    if (hub) return;
    const ws=hub=new WebSocket(address(currentRelay));     // 限时地图的玩家也计入同一个大厅的在线人数
    // 移动网络切换后旧连接可能仍报告 OPEN，主动确认大厅还能双向传输。
    function lost() {
      if (hub!==ws) return;
      clearTimeout(hubDeadline); clearInterval(hubPulse);
      hub=null; ws.close();
      if (watching) callback?.({type:'lobby',rooms:[],total:0,error:'大厅连接中断，正在重新搜索…'});
      hubRetry=setTimeout(presence,watching?1500:hubDelay);
      hubDelay=Math.min(hubDelay*2,15000);
    }
    hubDeadline=setTimeout(lost,10000);
    ws.onopen=()=>{
      if (hub!==ws) return;
      clearTimeout(hubDeadline); hubDeadline=null;
      hubPulse=setInterval(probeHub,12000);
      hubDelay=2000;
      ws.send(JSON.stringify({type:'hello'}));
      if (watching) ws.send(JSON.stringify({type:'browse'}));
    };
    ws.onmessage=({data})=>{
      if (hub!==ws) return;
      clearTimeout(hubDeadline); hubDeadline=null;
      let e;
      try { e=JSON.parse(data); } catch { return; }
      if (e && (e.type==='lobby' || e.type==='invite' || e.type==='result')) callback?.(e);
    };
    ws.onclose=lost;
  }
  function probeHub() {
    if (hub?.readyState!==WebSocket.OPEN || hubDeadline) return;
    hub.send(JSON.stringify({type:'ping'}));
    hubDeadline=setTimeout(hub.onclose,6000);
  }
  function wakeHub() {
    if (!presenceStarted) return;
    if (!hub) presence(); else probeHub();
  }
  addEventListener('online',wakeHub);
  document.addEventListener('visibilitychange',()=>{ if (!document.hidden) wakeHub(); });
  // 旧进程持有的结算只能向旧进程领取。短连接只收本批凭证的回执，不转发旧大厅通知。
  function legacyResults(version,entries,receive) {
    if (!entries.length) return;
    const ws=new WebSocket(address(version)), pending=new Map(entries);
    const timer=setTimeout(()=>ws.close(),6000);
    ws.onclose=()=>clearTimeout(timer);
    ws.onopen=()=>{
      ws.send(JSON.stringify({type:'hello'}));
      for (const [key,item] of entries) ws.send(JSON.stringify({type:'result',key,code:item.code}));
    };
    ws.onmessage=({data})=>{
      let e;
      try { e=JSON.parse(data); } catch { return; }
      if (e?.type!=='result' || !pending.delete(e.key)) return;
      if (receive(e) && ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify({type:'received',key:e.key}));
      if (!pending.size) ws.close();
    };
  }
  function browse(on) {
    watching=!!on;
    if (hub?.readyState===WebSocket.OPEN) hub.send(JSON.stringify({type:watching?'browse':'unbrowse'}));
    if (watching) wakeHub();
  }
  return {
    web:true,
    get relayVersion(){return relayVersion;},
    get multicast(){return multicast;},
    get latency(){return latency;},
    async status(cfg) {
      if (cfg?.ticket) {
        relayVersion=cfg.relayVersion||'';
        try { await connect({type:'resume',code:cfg.room,ticket:cfg.ticket},cfg.reconnect,cfg.run); }
        catch (err) { relayVersion=currentRelay; throw err; }
      }
      return {web:true,roomsReady:true,room};
    },
    onEvent(fn) { callback=fn; },
    create(meta={}) {
      relayVersion=currentRelay;
      return connect({type:'create',witness:DiveProfile.witness(),title:SchoolRecord.title()||undefined,recover:true,name:meta.name||'',room:meta.room||'',public:meta.public===true,capacity:meta.capacity,world:meta.world});
    },
    join(code,name='') {
      code=code.normalize('NFKC').toUpperCase().replace(/[\s\u200b-\u200f\u2010-\u2015-]/g,'');
      if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) throw Error('请输入 8 位网页房间加入码');
      relayVersion=code===LIMITED_MAP.id?LIMITED_MAP.relay:currentRelay;
      return connect({type:'join',witness:DiveProfile.witness(),title:SchoolRecord.title()||undefined,shared:1,recover:true,code,name});
    },
    browse,presence,legacyResults,
    // 限时地图的开放状态。没有这项服务的站点当作没开放。
    async limited() {
      const r=await fetch(LIMITED_MAP.base+'event',{cache:'no-store',signal:AbortSignal.timeout(6000)});
      const e=r.ok && await r.json();
      return e?.open===true && Number.isFinite(e.until) && Number.isFinite(e.now) ? {...e,skew:e.now-Date.now()} : null;
    },
    async enter(ticket) {
      const r=await fetch(LIMITED_MAP.base+'enter',{method:'POST',body:ticket,signal:AbortSignal.timeout(10000)});
      if (!r.ok) throw Error('限时地图暂时进不去，请回到大厅重试');
      return LIMITED_MAP.base+location.search;
    },
    invite:()=>write({type:'invite'}),
    chat:text=>write({type:'chat',text}),
    result:(key,code,received=false)=>{
      if (hub?.readyState===WebSocket.OPEN) hub.send(JSON.stringify({type:received?'received':'result',key,code}));
    },
    catchup:terrain=>write({type:'catchup',terrain}),
    witness:()=>write({type:'witness'}),
    ready:yes=>write({type:'ready',yes}),
    started:()=>write({type:'started'}),
    launch:()=>write({type:'launch'}),
    send:(to,data)=>write({type:'packet',to,data}),
    leave() {
      write({type:'leave'});
      clearTimeout(retry); clearInterval(heartbeat); connected=false;
      socket?.close(); socket=null; room=null;
    }
  };
}
