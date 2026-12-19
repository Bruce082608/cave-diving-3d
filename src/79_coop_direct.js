// 只有双方主动开启才进行 ICE 协商。通过原房间校验身份和传递信令，直连只收无须重传的数据。
const CoopDirect=(()=>{
  let api, relay, receive, enabled=false;
  const paths=new Map();
  const allowed=m=>m?.type==='voice' || m?.type==='pose';
  function signal(id,fields) {
    relay(id,{type:'rtc',...fields});
  }
  function drop(id) {
    const path=paths.get(id);
    if (!path) return;
    paths.delete(id);
    path.dc.close(); path.pc.close();
  }
  function reset() { for (const id of paths.keys()) drop(id); }
  function mount(session,send,onMessage) {
    api=session; relay=send; receive=onMessage;
    enabled=!!api.trip?.direct;
    setInterval(()=>{
      for (const [id,p] of paths) {
        if (p.dc.readyState==='open') ping(p);
        if (performance.now()-p.last>15000) drop(id);
      }
    },1000);
  }
  function sync() {
    if (!enabled || !api.room || api.reconnecting || api.detached) return reset();
    const team=api.room.members.map(m=>m.id);
    for (const id of paths.keys()) if(!team.includes(id)) drop(id);
    for (const id of team) if(id!==api.room.me && !paths.has(id)) signal(id,{kind:'hello'});
  }
  function toggle(on) {
    enabled=on;
    if (!on && api.room) for (const m of api.room.members) signal(m.id,{kind:'bye'});
    sync();
  }
  function ping(p) {
    if (p.dc.bufferedAmount<4096) p.dc.send(JSON.stringify({type:'ping',at:performance.now()}));
  }
  function create(id,nonce) {
    drop(id);
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'}]});
    const dc=pc.createDataChannel('dive',{negotiated:true,id:0,ordered:false,maxRetransmits:0});
    const p={pc,dc,nonce,last:performance.now(),rtt:null,ice:[]};
    paths.set(id,p);
    pc.onicecandidate=e=>{
      if (e.candidate && paths.get(id)===p) signal(id,{kind:'ice',nonce,ice:e.candidate.toJSON()});
    };
    dc.onopen=()=>ping(p);
    dc.onclose=()=>{if(paths.get(id)===p) drop(id);};
    dc.onmessage=e=>{
      if (paths.get(id)!==p || typeof e.data!=='string' || e.data.length>16384 || dc.readyState!=='open') return;
      let m;
      try { m=JSON.parse(e.data); } catch { return; }
      if (m?.type==='ping' && Number.isFinite(m.at)) {
        dc.send(JSON.stringify({type:'pong',at:m.at}));
      } else if (m?.type==='pong' && Number.isFinite(m.at)) {
        const now=performance.now(), rtt=now-m.at;
        if (rtt>=0 && rtt<2500) { p.last=now; p.rtt=p.rtt===null?rtt:.7*p.rtt+.3*rtt; }
      } else if (allowed(m)) receive({type:'packet',from:id,data:m});
    };
    return p;
  }
  // 字典序小的一端发起。先交换 hello，单方打开时不会发送网络地址。
  async function hear(id,m) {
    if (!enabled || !api.web || !api.room?.realtime || api.reconnecting || !window.RTCPeerConnection) return;
    const caller=api.room.me<id;
    let p=paths.get(id);
    try {
      if (m.kind==='bye') return drop(id);
      if (m.kind==='hello') {
        if (!caller) return signal(id,{kind:'ready'});
        if (p && p.dc.readyState!=='open') return;
      } else if (m.kind==='ready') {
        if (!caller || p) return;
      } else if (typeof m.nonce!=='string' || m.nonce.length>64) return;
      if (m.kind==='hello' || m.kind==='ready') {
        p=create(id,crypto.getRandomValues(new Uint32Array(4)).join('-'));
        const offer=await p.pc.createOffer();
        signal(id,{kind:'offer',nonce:p.nonce,sdp:offer.sdp});
        await p.pc.setLocalDescription(offer);
      } else if (m.kind==='offer' && !caller && typeof m.sdp==='string') {
        p=create(id,m.nonce);
        await p.pc.setRemoteDescription({type:'offer',sdp:m.sdp});
        const answer=await p.pc.createAnswer();
        signal(id,{kind:'answer',nonce:p.nonce,sdp:answer.sdp});
        await p.pc.setLocalDescription(answer);
      } else if (p && m.nonce===p.nonce) {
        if (m.kind==='answer' && caller && typeof m.sdp==='string')
          await p.pc.setRemoteDescription({type:'answer',sdp:m.sdp});
        else if (m.kind==='ice' && m.ice && p.ice.length<32) p.ice.push(m.ice);
      }
      if (p?.pc.remoteDescription) while(p.ice.length) await p.pc.addIceCandidate(p.ice.shift()).catch(()=>{});
    } catch { if (paths.get(id)===p) drop(id); }
  }
  function active(id) {
    const p=paths.get(id);
    return !!p && p.rtt!==null && p.rtt<600 && performance.now()-p.last<2400 &&
      p.dc.readyState==='open' && p.pc.connectionState==='connected' && p.dc.bufferedAmount<8192;
  }
  function deliver(id,m) {
    if (!active(id) || !allowed(m)) return false;
    try { paths.get(id).dc.send(JSON.stringify(m)); return true; } catch { return false; }
  }
  return {mount,sync,reset,toggle,hear,deliver,active,get enabled(){return enabled;}};
})();
