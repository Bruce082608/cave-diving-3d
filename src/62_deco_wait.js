// 快进只压缩当前一站。物理仍逐帧运行；额外时间逐小步更新身体、灯具及实际呼吸气源。
const decoFF = {on:false,stop:0,est:1,el:0,t:0,dur:3,rate:0,notice:0};
const DECO_NORMAL_RATE = TS/60;
// 单人、联机和快进过程共用同一判定。移动和姿态不影响资格，离开停留层才算离站。
function ffBlock(d,stop=d.plan.firstStop) {
  if (casualDive()) return '休闲模式无需减压';
  if (!stop || d.violation>0 || d.depth<d.ceil || Math.abs(d.depth-stop)>=1.6) return '不在停留层';
  if (game.coop?.pending) return '正在交接装备';
  if (game.paused || game.packOpen || game.mapOpen || game.corpseOpen || game.stagePickerOpen) return '操作中断';
  if (d.dead || d.hypoxia>.1 || d.co2>.65 || d.cns>=95 || d.vertigo>.35 || d.hpns>.65 || d.dcs>35 || d.sleepT>0 || d.jerk>.3) return '身体状态异常';
  if (d.outOfGas || !d.gas) return '气瓶已空，请换气';
  if(d.ccrOn && ((!decoFF.on && (d.plan.pending||d.plan.invalid)) || CCR.predictionFault(d.loop))) return '检查 CCR 预测';
  if (!d.ccrOn && !gasSuits(d.gasDef.id,d.depth)) return '气体不匹配';
  const light=d.activeLightKind, L=d.light;
  if (d.squeezeFit?.blocked) return '身体受困';
  const seconds=Math.max(0,decoFF.on ? decoFF.est-decoFF.el : Math.max(1,d.plan.firstTime))/DECO_NORMAL_RATE;
  // 回路使用动态预测及实际状态，不再套用线性的剩余时间换算。
  if(d.ccrOn && (d.loopAlarm || d.loop.flushLeft)) return '检查 CCR';
  if (light!=='off') {
    const bat=light==='dpv' ? d.dpvBat : L.bat[light==='backup' ? L.backupIdx : 0];
    const drain=seconds*100/((light==='backup' ? 16 : PRIMARY_MIN)*60);
    if (bat<=12+drain) return '检查灯具电量';
  }
  return '';
}
function stopDecoSkip(d,reason,success=false) {
  decoFF.on=game.timeWarp=false; decoFF.notice=2.5;
  d.ffStatus=reason; d.planTimer=0;
  if (success) audio.beep(1700,2,.04);
  UI.toast(reason,success?'':'warn',2600);
}
function toggleDecoSkip(d) {
  if (game.state!=='diving' || game.observer || game.paused) return;
  if (decoFF.on) { stopDecoSkip(d,'已取消快进'); return; }
  const reason=ffBlock(d);
  if (reason) { stopDecoSkip(d,reason); return; }
  const est=Math.max(1,d.plan.firstTime);
  Object.assign(decoFF,{on:true,stop:d.plan.firstStop,tank:d.tanks[d.active],ccr:d.ccrOn,light:d.activeLightKind,est,el:0,t:0,dur:clamp(3+est*.45,4,14),rate:0,notice:0});
  d.ffStatus='快进中'; game.timeWarp=true; audio.click(.14);
}
function updateDecoSkip(d,dt,inp,env,events) {
  const ff=decoFF;
  ff.notice=Math.max(0,ff.notice-dt);
  if (!ff.on) {
    const reason=env.stuck ? '身体受困' : ffBlock(d);
    if (!reason) d.ffStatus='可快进';
    else if (!ff.notice) d.ffStatus=d.plan.firstStop && Math.abs(d.depth-d.plan.firstStop)<2.5?reason:'';
    return !reason;
  }
  let reason=env.stuck ? '身体受困' : ffBlock(d,ff.stop);
  if (ff.tank!==d.tanks[d.active] || ff.ccr!==d.ccrOn) reason='已切换气源';
  if (ff.light!==d.activeLightKind) reason='灯具状态变化';
  if (reason) { stopDecoSkip(d,reason); return false; }
  ff.t+=dt;
  ff.rate=ff.est/ff.dur*(.15+.85*smooth(0,.7,ff.t));
  let remaining=Math.min(2.5,dt*ff.rate)/DECO_NORMAL_RATE;
  const mix=d.gasDef, P=ambP(d.depth);
  const done=()=>Math.ceil(d.ceil/3)*3<ff.stop;
  while (remaining>1e-7 && !done()) {
    // 开放式允许只完成部分停留。临近耗尽时缩短最后一步，不把缺气后的时间也快进。
    const step=Math.min(.2,remaining,!d.ccrOn && d.bar<2 ? .02 : Infinity);
    remaining-=step; ff.el+=step*DECO_NORMAL_RATE;
    d.diveTime+=step*TS; d.realTime+=step;
    d.exert=damp(d.exert,0,1.2,step);
    const ev=d.tickBody(step,inp,env,P,mix,smooth(0,20,d.gasOver),d.speed,env.squeeze||0,0,d.dpvHeld,false,false,true);
    for (const key in ev) if (ev[key]===true && key!=='inhale' && key!=='exhale') events[key]=true;
    reason=ffBlock(d,ff.stop);
    if (ev.lightDead||ev.dpvBatDead||ev.batLow||ev.dpvBatLow) reason='检查灯具电量';
    if (reason) break;
  }
  if(d.ccrOn) {
    if(reason||done()) d.updatePrediction(0,true);
  } else {d.plan=Deco.plan(d.T,d.depth,d.anchor,mix); d.ndl=Deco.ndl(d.T,d.depth,mix); d.planTimer=.5;}
  if (reason) stopDecoSkip(d,reason);
  else if (done() || (!d.ccrOn && d.plan.firstStop!==ff.stop)) stopDecoSkip(d,'本站完成',true);
  else if (ff.el>ff.est+2) stopDecoSkip(d,'重新评估停留');
  return ff.on;
}
