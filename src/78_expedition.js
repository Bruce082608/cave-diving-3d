// 远征时钟：单位为游戏分钟，跨日累加。预览、暂停、自由观察不改存档时间。
const CLOCK_START = 8*60;
const RESCUE_MINUTES = 24*60;
function clockHHMM(minutes = CLOCK_START) {
  const t = Math.floor(minutes), pad = n => String(n).padStart(2,'0');
  return `${pad(Math.floor(t/60)%24)}:${pad(t%60)}`;
}
function clockLabel(minutes) {
  return `第 ${Math.floor(minutes/1440)+1} 天 · ${clockHHMM(minutes)}`;
}
function dayPhase(minutes) {
  const h = minutes%1440/60;
  return h<5 || h>=20 ? '夜间' : h<7 ? '清晨' : h<17 ? '白天' : '黄昏';
}
function restoreClock(save) {
  game.clockMinutes = Number.isFinite(save.clockMinutes) && save.clockMinutes>=0 ? save.clockMinutes : CLOCK_START;
  game.restMinutes = Number.isInteger(save.restMinutes) ? clamp(save.restMinutes,0,1440) : 720;
  if (casualDive()) { game.pendingRest=''; return; }
  const unfinished = save.inWater || (save.clockMinutes == null && Deco.ceilGF(game.diver.T,GF_HI)>.3);
  game.pendingRest = ['rescue','rest','interrupted'].includes(save.pendingRest) ? save.pendingRest : unfinished ? 'interrupted' : '';
}
function recordInterval(minutes, recovery=false) {
  const row = game.history[0];
  if (row && row.num===game.dives) {
    const key = recovery ? 'recovery' : 'rest';
    row[key] = (row[key] || 0)+minutes;
  }
  game.diver.surfaceInterval(minutes);
  game.clockMinutes += minutes;
}
function settleInterval(next,optional=false,onCancel) {
  if (RestClock.isOpen || $('rescueDialog').open) return;
  const pending=game.pendingRest;
  if (!optional && !pending) { next(); return; }
  const clock = () => {
    const expected = game.pendingRest;
    const recovery = expected === 'rescue' ? RESCUE_MINUTES : 0;
    RestClock.open({required:!optional, recovery, onCancel, onConfirm(minutes) {
      if (!Number.isInteger(minutes) || minutes<0 || minutes>1440 || game.pendingRest !== expected) return;
      if (recovery) recordInterval(recovery,true);
      recordInterval(minutes);
      game.restMinutes=minutes;
      game.pendingRest='';
      writeSave();
      next();
    }});
  };
  // 本次出水直接在时钟说明救援时间；只有上次下潜中断时另行提示。
  if (pending!=='interrupted') { clock(); return; }
  const dialog=$('rescueDialog'), incident=Deco.ceilGF(game.diver.T,GF_HI)>.3;
  $('rescueTitle').textContent=incident ? '岸站救援 · 加压舱' : '上次下潜中断';
  $('rescueDesc').textContent=incident ? '本次记为事故。救援队已接管，转送加压舱并暂停远征一个游戏日。探索记录与布线保留。' : '已保留上次探索进度和组织负荷。请在岸上选择本次休息时长。';
  if (game.difficulty==='real') $('rescueDesc').textContent=(incident?'本次记为事故，救援需要一个游戏日。':'本次潜水已中断。')+'未确认的测绘已作废，已铺的绳索保留。';
  $('rescueTime').textContent=incident ? `恢复结束：${clockLabel(game.clockMinutes+RESCUE_MINUTES)}` : clockLabel(game.clockMinutes);
  $('rescueAccept').textContent=incident ? '完成救援与恢复' : '选择休息时间';
  dialog.oncancel=e=>e.preventDefault();
  $('rescueAccept').onclick=()=>{
    if (!dialog.open || game.pendingRest !== pending) return;
    dialog.close();
    // 读档后潜水员已经重建，不用清零的统计再生成一条空日志。
    if (incident) recordInterval(RESCUE_MINUTES,true);
    game.pendingRest='rest';
    writeSave();
    clock();
  };
  dialog.showModal();
}
