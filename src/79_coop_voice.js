// 每包 40 ms，12 kHz 单声道，独立 IMA ADPCM 起始状态。丢包不影响下一包，也不回放过期语音。
const CoopVoice=(()=>{
  const steps=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,
    80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,
    724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,
    4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,
    18500,20350,22385,24623,27086,29794,32767];
  function codec(samples,bytes,encode) {
    const header=new DataView(bytes.buffer);
    if (encode) { header.setInt16(0,samples[0]*32767,true); bytes[2]=38; }
    let value=header.getInt16(0,true), index=Math.min(88,bytes[2]);
    for (let i=0;i<480;i++) {
      const step=steps[index], pos=3+(i>>1), shift=(i&1)*4;
      let code;
      if (encode) {
        const delta=samples[i]*32767-value;
        code=(delta<0?8:0)|Math.min(7,Math.floor(4*Math.abs(delta)/step));
        bytes[pos]|=code<<shift;
      } else code=(bytes[pos]>>shift)&15;
      const mag=code&7, diff=(step>>3)+(mag&4?step:0)+(mag&2?step>>1:0)+(mag&1?step>>2:0);
      value=Math.min(32767,Math.max(-32768,value+(code&8?-diff:diff)));
      index=Math.min(88,Math.max(0,index+(mag<4?-1:2*(mag-3))));
      if (!encode) samples[i]=value/32768;
    }
  }
  const processor=`class Capture extends AudioWorkletProcessor {
    constructor(){ super(); this.frame=new Float32Array(480); this.i=this.t=this.sum=this.n=0; }
    process(inputs) {
      const input=inputs[0]?.[0];
      if (!input) return true;
      for (const x of input) {
        this.sum+=x; this.n++; this.t+=12000;
        if (this.t<sampleRate) continue;
        this.t-=sampleRate;
        this.frame[this.i++]=this.sum/this.n; this.sum=this.n=0;
        if (this.i===480) { this.port.postMessage({pcm:this.frame,at:currentTime}); this.i=0; }
      }
      return true;
    }
  }
  registerProcessor('coop-capture',Capture);`;
  const speakers=new Map();
  let api,send,ctx,worklet,stream,node,src,seq=0,generation=0,pending=false,hear=true,held=false;
  let mic,listen,direct,info,badge,notice='',until=0;
  const live=()=>api?.room && !api.detached && !api.reconnecting && (!api.web || api.room.realtime);
  function unlock() {
    if (!live()) return;
    try {
      ctx ||= new AudioContext({latencyHint:'interactive'});
      if (ctx.state!=='running') ctx.resume().catch(()=>{});
    } catch {}
  }
  function tell(text) {
    notice=text; until=performance.now()+4500;
    CoopChat.system(text); render();
  }
  function stop() {
    generation++; held=pending=false;
    if (node) { node.port.onmessage=null; node.disconnect(); node=null; }
    src?.disconnect(); src=null;
    stream?.getTracks().forEach(t=>t.stop()); stream=null;
    render();
  }
  async function start(push=false) {
    if (stream || pending || !live() || document.hidden) return;
    unlock();
    if (!navigator.mediaDevices?.getUserMedia || !ctx?.audioWorklet) return tell('当前环境无法开麦，请使用新版浏览器和 HTTPS');
    const token=++generation;
    held=push; pending=true; render();
    let local;
    try {
      local=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
      if (token!==generation) return;
      stream=local;
      stream.getAudioTracks()[0].onended=()=>{ if (generation===token) { stop(); tell('麦克风已断开'); } };
      if (!worklet) {
        const url=URL.createObjectURL(new Blob([processor],{type:'text/javascript'}));
        worklet=ctx.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url));
      }
      await worklet;
      if (token!==generation) return;
      src=ctx.createMediaStreamSource(stream);
      node=new AudioWorkletNode(ctx,'coop-capture',{numberOfOutputs:0});
      let hang=0;
      node.port.onmessage=({data})=>{
        if (token!==generation || !live() || document.hidden || ctx.currentTime-data.at>.20) return;
        let energy=0;
        for (const x of data.pcm) energy+=x*x;
        if (energy>.003) hang=8;
        else if (--hang<0) return;
        const bytes=new Uint8Array(243);
        codec(data.pcm,bytes,true);
        send({type:'voice',n:++seq,audio:btoa(String.fromCharCode(...bytes))});
      };
      src.connect(node);
      pending=false; render();
    } catch(e) {
      if (token!==generation) return;
      stop();
      tell(e.name==='NotAllowedError'?'麦克风权限未开启，仍可听队友说话':'无法启用麦克风，请检查设备和浏览器权限');
    } finally {
      if (local!==stream) local?.getTracks().forEach(t=>t.stop());
    }
  }
  function clear(id) {
    const s=speakers.get(id);
    if (s) { s.gain.disconnect(); speakers.delete(id); }
  }
  function receive(id,m) {
    if (!live() || !hear || document.hidden || !Number.isSafeInteger(m.n) || typeof m.audio!=='string' ||
        !/^[A-Za-z0-9+/]{324}$/.test(m.audio)) return;
    if (!ctx || ctx.state!=='running') { if (performance.now()>until) tell('点「收听」播放队友语音'); return; }
    if (!speakers.has(id)) {
      const gain=ctx.createGain(); gain.gain.value=.85; gain.connect(ctx.destination);
      speakers.set(id,{gain,next:0,n:0,at:0});
    }
    const s=speakers.get(id), t=ctx.currentTime;
    if (m.n<=s.n) return;
    s.n=m.n;
    if (s.next>t+.18) return;
    const buffer=ctx.createBuffer(1,480,12000);
    codec(buffer.getChannelData(0),Uint8Array.from(atob(m.audio),c=>c.charCodeAt(0)),false);
    const player=ctx.createBufferSource();
    player.buffer=buffer; player.connect(s.gain);
    if (s.next<t) s.next=t+.055;
    player.start(s.next); s.next+=.04; s.at=performance.now();
  }
  function sync() {
    for (const id of speakers.keys()) if (!live() || !api.room.members.some(m=>m.id===id)) clear(id);
    if (!live()) stop(); else if (hear && !document.hidden) unlock();
    render();
  }
  function close() {
    stop();
    for (const id of speakers.keys()) clear(id);
    if (ctx) ctx.close().catch(()=>{});
    ctx=worklet=null; notice=''; until=0;
  }
  function render() {
    if (!mic) return;
    const time=performance.now(), names=[...speakers].filter(([,s])=>time-s.at<350).map(([id])=>api.nameOf(id));
    const on=!!stream&&!pending, text=names.length?'正在说话 · '+names.join('、'):'';
    const blocked=ctx && ctx.state!=='running';
    const set=(el,str)=>{if(el.textContent!==str) el.textContent=str;};
    mic.disabled=listen.disabled=!live();
    set(mic,pending?'取消开麦':on?'关麦':'开麦');
    mic.setAttribute('aria-pressed',String(on));
    set(listen,!hear || blocked?'收听':'静音队友');
    listen.setAttribute('aria-pressed',String(hear&&!blocked));
    direct.hidden=!api.web || !window.RTCPeerConnection;
    direct.disabled=!live();
    direct.setAttribute('aria-pressed',String(CoopDirect.enabled));
    const count=api.room?.members.filter(m=>CoopDirect.active(m.id)).length||0;
    set(direct,CoopDirect.enabled?'直连 '+count:'开启直连');
    const latency=api.room && api.latency?'服务器 '+api.latency+' ms':'';
    const help=!IS_TOUCH && !Keys.action({code:'KeyY',shiftKey:false})?'按住 Y 说话':'';
    set(info,time<until?notice:text || [latency,on?'麦克风已开':help].filter(Boolean).join(' · '));
    set(badge,[on?'● 开麦':pending?'请求开麦':null,time<until?notice:text].filter(Boolean).join('　'));
    badge.hidden=!api.started || !badge.textContent || api.detached;
  }
  function mount(session,broadcast) {
    api=session; send=broadcast;
    const row=document.createElement('div');
    row.id='voiceBar';
    row.innerHTML='<div><button id="voiceMic" type="button">开麦</button><button id="voiceListen" type="button">静音队友</button><button id="coopDirect" type="button">开启直连</button></div><span id="voiceInfo"></span>';
    $('chatForm').before(row);
    badge=document.createElement('div'); badge.id='voiceBadge'; badge.hidden=true; document.body.append(badge);
    const style=document.createElement('style');
    style.textContent=`
    #coopChat.game:not(.typing) #voiceBar{display:none}
    #voiceBar>div{display:flex;gap:5px}
    #coopChat #voiceBar button{margin:0;padding:5px 6px;min-height:32px;flex:1;font-size:13px;color:#cee5dc}
    #coopChat #voiceBar button[aria-pressed=true]{background:#18534c;border-color:#50a594;color:#acffe3}
    #coopChat #voiceMic[aria-pressed=true]{color:#102624;background:#6bedd0}
    #voiceInfo{display:block;color:#a9c7c3;font-size:12px;min-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #voiceBadge{position:fixed;z-index:48;left:50%;transform:translateX(-50%);bottom:max(10px,env(safe-area-inset-bottom));pointer-events:none;background:#031819e0;color:#a0ffe4;border-radius:12px;padding:4px 10px;font-size:13px;max-width:50vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    body.touch #voiceBadge{bottom:auto;top:4px;left:max(10px,env(safe-area-inset-left));transform:none;max-width:35vw;font-size:11px}
    @media(max-height:520px){#coopDialog #coopChatSlot{min-height:216px}body.touch #coopChat.game.typing #chatLog{min-height:60px}}
    `;
    document.head.append(style);
    mic=$('voiceMic'); listen=$('voiceListen'); direct=$('coopDirect'); info=$('voiceInfo');
    mic.onclick=()=>stream||pending?stop():start();
    listen.onclick=()=>{
      hear=!hear || !!ctx && ctx.state!=='running';
      if (hear) unlock(); else for (const id of speakers.keys()) clear(id);
      render();
    };
    direct.onclick=()=>{
      if (!CoopDirect.enabled && !confirm('与同样开启直连的队友直接传输动作和语音，可能降低延迟。队友（包括后续补位者）可获知你的网络 IP，Cloudflare STUN 用于寻找连接路径。仅对本房间生效，是否开启？')) return;
      CoopDirect.toggle(!CoopDirect.enabled); render();
    };
    addEventListener('pointerdown',unlock,true);
    addEventListener('keydown',e=>{
      if (!live()) return;
      unlock();
      if (e.code!=='KeyY'||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||
        Keys.action(e)||CoopChat.typing||e.target.closest?.('input,textarea,[contenteditable]')||
        document.querySelector('dialog[open]:not(#coopDialog)')) return;
      start(true);
    },true);
    addEventListener('keyup',e=>{if(e.code==='KeyY' && held) stop();},true);
    addEventListener('blur',()=>{if(held) stop();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden) stop();});
    addEventListener('pagehide',close);
    setInterval(()=>{if(api.room) render();},200);
    render();
  }
  return {mount,sync,close,stop,receive};
})();
