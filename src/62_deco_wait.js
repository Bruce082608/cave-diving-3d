// 快进只压缩当前一站。物理仍逐帧运行；额外时间逐小步更新身体、灯具及实际呼吸气源。
const decoFF = {on:false,stop:0,est:1,el:0,t:0,dur:3,rate:0,stable:0,notice:0};
const DECO_NORMAL_RATE = TS/60;
function ffBlock(d,inp,stop=d.plan.firstStop) {
  if (!stop || Math.abs(d.depth-stop)>=1.6 || d.violation>0) return '不在停留层';
  if (game.paused || game.packOpen || game.mapOpen || game.corpseOpen || game.stagePickerOpen) return '操作中断';
  if (d.dead || d.hypoxia>.1 || d.co2>.65 || d.cns>=95 || d.vertigo>.35 || d.hpns>.65 || d.dcs>35 || d.sleepT>0 || d.jerk>.3) return '身体状态异常';
  if (d.outOfGas || d.bar<=5) return '气量不足';
  if (!gasSuits(d.gasDef.id,d.depth)) return '气体不匹配';
  const light=d.activeLightKind, L=d.light;
  if (light==='primary' && (L.failAt>0 || L.failed)) return '灯具异常';
  if (inp.f || inp.u || inp.s || inp.roll || inp.level || inp.boost || inp.inflate || inp.deflate || inp.twist || inp.twisting || Attitude.moving(d) || d.speed>.38 || d.squeezeFit?.blocked) return '悬停不稳';
  if (DIFF().id!=='casual' && (Math.abs(d.ascRate)>1.8 || d.speed>.14 || Math.abs(d.depth-stop)>.85 || d.exert>.18)) return '悬停不稳';
  const seconds=Math.max(0,decoFF.on ? decoFF.est-decoFF.el : Math.max(1,d.plan.firstTime))/DECO_NORMAL_RATE;
  const minGas=gasUse(d.sac||12,ambP(d.depth),seconds,d.ccrOn);
  if (d.gas-5*d.tanks[d.active].L<minGas) return '检查余气';
  if (light!=='off') {
    const bat=light==='dpv' ? d.dpvBat : L.bat[light==='backup' ? L.backupIdx : 0];
    const drain=seconds*100/((light==='backup' ? 16 : PRIMARY_MIN)*60);
    if (bat<=12+drain) return '检查灯具电量';
  }
  return '';
}
function stopDecoSkip(d,reason,success=false) {
  game.coop?.stopped();
  decoFF.on=game.timeWarp=false; decoFF.stable=0; decoFF.notice=2.5;
  d.ffStatus=reason; d.planTimer=0;
  if (success) audio.beep(1700,2,.04);
  UI.toast(reason,success?'':'warn',2600);
}
function toggleDecoSkip(d,fromRoom=false) {
  if (game.coop && !fromRoom) return;
  if (game.state!=='diving' || game.observer || game.paused) return;
  if (decoFF.on) { stopDecoSkip(d,'已取消快进'); return; }
  const reason=ffBlock(d,readSwimInput(game.keys));
  if (reason || (DIFF().id!=='casual' && decoFF.stable<.8)) {
    stopDecoSkip(d,reason||'请稳定悬停'); return;
  }
  const est=Math.max(1,d.plan.firstTime);
  Object.assign(decoFF,{on:true,stop:d.plan.firstStop,tank:d.tanks[d.active],ccr:d.ccrOn,light:d.activeLightKind,est,el:0,t:0,dur:clamp(3+est*.45,4,14),rate:0,notice:0});
  d.ffStatus='快进中'; game.timeWarp=true; audio.click(.14);
}
function updateDecoSkip(d,dt,inp,env,events) {
  const ff=decoFF;
  ff.notice=Math.max(0,ff.notice-dt);
  if (!ff.on) {
    const reason=env.stuck ? '身体受困' : ffBlock(d,inp);
    ff.stable=reason ? 0 : ff.stable+dt;
    const ready=!reason && (DIFF().id==='casual'||ff.stable>=.8);
    if (!ff.notice) d.ffStatus=ready?'可快进':d.plan.firstStop && Math.abs(d.depth-d.plan.firstStop)<1.6 ? reason||'稳定悬停中':'';
    return ready;
  }
  let reason=env.stuck ? '身体受困' : ffBlock(d,inp,ff.stop);
  if (ff.tank!==d.tanks[d.active] || ff.ccr!==d.ccrOn) reason='已切换气源';
  if (ff.light!==d.activeLightKind) reason='灯具状态变化';
  if (reason) { stopDecoSkip(d,reason); return false; }
  ff.t+=dt;
  ff.rate=ff.est/ff.dur*(.15+.85*smooth(0,.7,ff.t));
  let remaining=(game.coop ? game.coop.budget() : Math.min(2.5,dt*ff.rate))/DECO_NORMAL_RATE;
  const mix=d.gasDef, P=ambP(d.depth);
  const done=()=>Math.ceil(d.ceil/3)*3<ff.stop;
  while (remaining>1e-7 && !done()) {
    const step=Math.min(.2,remaining);
    remaining-=step; ff.el+=step*DECO_NORMAL_RATE;
    d.diveTime+=step*TS; d.realTime+=step;
    d.exert=damp(d.exert,0,1.2,step);
    const ev=d.tickBody(step,inp,env,P,mix,smooth(0,20,d.gasOver),d.speed,env.squeeze||0,0,d.dpvHeld,false,false,true);
    for (const key in ev) if (ev[key]===true && key!=='inhale' && key!=='exhale') events[key]=true;
    reason=ffBlock(d,inp,ff.stop);
    if (ev.lightFail||ev.lightDead||ev.dpvBatDead||ev.batLow||ev.dpvBatLow) reason='检查灯具电量';
    if (reason) break;
  }
  d.plan=Deco.plan(d.T,d.depth,d.anchor,mix); d.ndl=Deco.ndl(d.T,d.depth,mix); d.planTimer=.5;
  if (reason) stopDecoSkip(d,reason);
  else if (done() || d.plan.firstStop!==ff.stop) stopDecoSkip(d,'本站完成',true);
  else if (ff.el>ff.est+2) stopDecoSkip(d,'重新评估停留');
  return ff.on;
}
