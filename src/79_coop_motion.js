// 每帧都是完整快照，慢连接跳过一帧也不影响下一帧。只有全员支持时才走紧凑格式。
const CoopMotion=(()=>{
  const flags=['towLead','towActive','dpv','ccr','loopOn','leak','kick','jet','still','climb','torch','busy'];
  const floats=['roll','speed','light','wet','jump','cycle','stride','along','across','stroke','strokeL','strokeR','watch'];
  const fields=['state','n','lampKind','towTo','stages','kit','ack','seen','space','breathing','diluting','flow','mud'];
  const round=x=>Math.round(x*10000)/10000;
  function pack(p) {
    let bits=0;
    for (let i=0;i<flags.length;i++) if (p[flags[i]]) bits|=1<<i;
    return [bits,Math.round(p.at),p.p.map(round),p.f.map(round),
      ...floats.map(k=>round(p[k]||0)),...fields.map(k=>p[k])];
  }
  function unpack(a) {
    if (!Array.isArray(a)) return a;
    if (a.length!==4+floats.length+fields.length || !Number.isInteger(a[0]) || !Number.isFinite(a[1])) return null;
    const p={at:a[1],p:a[2],f:a[3]};
    for (let i=0;i<flags.length;i++) p[flags[i]]=!!(a[0]&(1<<i));
    let i=4;
    for (const key of floats) {
      if (!Number.isFinite(a[i])) return null;
      p[key]=a[i++];
    }
    for (const key of fields) p[key]=a[i++];
    return p;
  }
  // 用发送端的连续采样估算速度，网络包成批到达时不会因接收间隔太短而飞出去。
  function velocity(prev,p) {
    if (!prev || p.state!=='diving' || prev.state!==p.state || p.still || prev.still ||
        p.towActive || !Number.isFinite(p.at) || !Number.isFinite(prev.sentAt)) return null;
    const dt=(p.at-prev.sentAt)/1000;
    if (dt<.015 || dt>.16 || p.n-prev.n>3) return null;
    const v=p.p.map((x,i)=>(x-prev.p[i])/dt);
    const speed=Math.hypot(...v);
    if (speed<.08 || speed>5) return null;
    return v;
  }
  // 只用于画面。预测最多 140 ms、28 cm，丢包时停住，避免跟随虚假的位置继续前进。
  function lead(v,rtt,age) {
    if (!v || age<0 || age>300) return 0;
    const horizon=Math.min(140,Math.max(0,rtt)*.5+age+20);
    return Math.min(horizon/1000,.28/Math.hypot(...v))*Math.min(1,(300-age)/150);
  }
  return {pack,unpack,velocity,lead};
})();

if (typeof module!=='undefined' && module.exports) module.exports=CoopMotion;
