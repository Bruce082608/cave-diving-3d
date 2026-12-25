// 全服下水与遇难人次。只上报“下了一次水”和“这次没回来”，不带身份、位置和死因。
// 离线版不上报也不读取。服务不可用时整行隐藏，不影响单机。
const Census = (() => {
  const mirror=location.origin==='http://43.129.24.162:8080';
  const url=(mirror?'https://cavediving3d.com':'')+'/stats';
  const online=/^https?:$/.test(location.protocol);
  // 在正式站点打开调试模式时只看不计。
  const counted=online && !(DEBUG && (mirror || location.hostname==='cavediving3d.com'));
  const num=n=>n.toLocaleString('en-US');
  const valid=t=>t && Number.isSafeInteger(t.dives) && Number.isSafeInteger(t.deaths);
  let ticket=null, data=null, asked=-Infinity;
  async function api(body) {
    const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(8000),
      ...(body?{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if (!r.ok) throw Error(r.status);
    return r.json();
  }
  function dive() {
    if (!counted || game.observer) return;
    const world=game.coop?.trip?.shared && !game.coop.trip.region?'shared':game.coop?.trip?'coop':'solo';
    ticket=api({type:'dive',world}).then(r=>r.id).catch(()=>null);
  }
  function death() {
    const t=ticket;
    ticket=null;
    t?.then(id=>id && api({type:'death',id})).catch(()=>{});
  }
  function paint() {
    const menu=$('census'), total=$('censusTotal');
    menu.hidden=total.hidden=!data?.total.dives;
    if (menu.hidden) return;
    menu.textContent=data.today.dives?`今日全服 ${num(data.today.dives)} 次下水　${num(data.today.deaths)} 人没回来`
      :`全服累计 ${num(data.total.dives)} 次下水　${num(data.total.deaths)} 人没回来`;
    total.innerHTML=`全服累计下水 <b>${num(data.total.dives)}</b> 次　遇难 <b>${num(data.total.deaths)}</b> 人次`+
      `<br>其中全服共探 <b>${num(data.shared.dives)}</b> 次　遇难 <b>${num(data.shared.deaths)}</b> 人次`;
    CoopUI.lobbyChanged?.();
  }
  // 回到菜单或打开大厅时更新，一分钟内不重复读取。
  async function refresh() {
    if (!online || performance.now()-asked<60000) return paint();
    asked=performance.now();
    try {
      const r=await api();
      if (valid(r.today) && valid(r.total) && valid(r.shared)) data=r;
    } catch { asked=performance.now()-45000; }
    paint();
  }
  return {dive,death,refresh,get shared(){ return data?.shared; },text:t=>`累计 ${num(t.dives)} 次下水 · ${num(t.deaths)} 人没回来`};
})();
