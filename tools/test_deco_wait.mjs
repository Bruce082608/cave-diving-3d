// node tools/test_deco_wait.mjs — 真实潜水员、减压模型、远征时间；只隔离画面和音频。
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const src = file => readFileSync(new URL('../src/'+file+'.js',import.meta.url),'utf8');
const lib = readFileSync(new URL('../assets/lib/three.module.min.js',import.meta.url));
const THREE = await import('data:text/javascript;base64,'+lib.toString('base64'));
const boot=src('10_boot'), game={state:'diving',keys:{},history:[],dives:1};
const controls={rescueDialog:{showModal(){this.open=true;},close(){this.open=false;}}};
const RestClock={open(opts){this.confirm=opts.onConfirm;}};
const {Diver,Deco,Attitude,ff,toggle,update,restoreClock,settleInterval}=vm.runInNewContext([
  boot.match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  boot.match(/const DIFFICULTIES = [\s\S]+?(?=const buoyReal)/)[0],
  src('60_player'),src('61_attitude'),src('62_deco_wait'),src('78_expedition'),
  '({Diver,Deco,Attitude,ff:decoFF,toggle:toggleDecoSkip,update:updateDecoSkip,restoreClock,settleInterval})'
].join('\n'),{game,THREE,SETTINGS:{autoLevel:true},RestClock,
  $:id=>controls[id]??={},writeSave(){},audio:{beep(){},click(){}},UI:{toast(){}}});
const env={squeeze:0,silt:0};
function station(mode='real', start=true) {
  game.difficulty=mode;
  const d=game.diver=new Diver({stage:0,stageO2:1,stageTx:0,stageDeep:0});
  Object.assign(ff,{on:false,notice:0});
  d.pos.y=-6; d.speed=0;
  Deco.step(d.T,24,38);
  assert.equal(d.switchToTank(1).gas,'o2');
  const r=Deco.ceiling(d.T,0); d.anchor=r.anchor; d.ceil=r.c;
  d.plan=Deco.plan(d.T,d.depth,d.anchor,d.gasDef);
  assert.equal(d.plan.firstStop,6);
  if (start) {
    assert.equal(update(d,1/120,{},env,{}),true);
    toggle(d); assert.equal(ff.on,true);
  }
  return d;
}
for(const mode of ['casual','normal','real']) {
  const d=station(mode), gas=d.gas, n=d.T[0];
  for(let i=0;ff.on && i<250;i++) update(d,.05,{},env,{});
  assert.equal(d.ffStatus,'本站完成'); assert.equal(d.plan.firstStop,3);
  assert(d.gas<gas && d.cns>0 && d.T[0]<n && d.light.bat[0]<100);
  assert(d.diveTime>60 && d.realTime>10 && Math.abs(d.diveTime-60*ff.el)<1e-6);
  assert.equal(game.timeWarp,false);
}
for(const change of [d=>d.switchToTank(0),d=>d.light.bat[0]=12,d=>d.tanks[1].bar=6,
  d=>d.co2=.9,d=>d.pos.y=-8,d=>d.squeezeFit={blocked:true},d=>d.violation=.2]) {
  const d=station(); change(d); update(d,.2,{},env,{});
  assert.equal(ff.on,false); assert.equal(d.diveTime,0);
}
for (const mode of ['normal','real']) {
  const d=station(mode,false);
  d.switchToTank(0);
  Object.assign(d,{speed:.8,ascRate:6,exert:.55});
  d.pos.y=-7.2; // 仍在 6 m 站内，超过以前的 0.85 m 限制
  Attitude.update(d,{twist:.25},env,.02);
  toggle(d); assert.equal(ff.on,true); // 到站的第一帧，不必等待
  for (const inp of [{f:1,boost:true},{u:1},{roll:1},{twisting:true},{inflate:true},{deflate:true}]) {
    update(d,.05,inp,env,{}); assert.equal(ff.on,true);
  }
  assert(d.diveTime>0);
  d.pos.y=-7.7; update(d,.05,{},env,{});
  assert.equal(ff.on,false); assert.equal(d.ffStatus,'不在停留层');
  d.pos.y=-6; assert.equal(update(d,.01,{roll:1},env,{}),true);
  assert.equal(d.ffStatus,'可快进');
  toggle(d); assert.equal(ff.on,true);
  update(d,.01,{}, {...env,stuck:true},{}); assert.equal(ff.on,false);
}
const d=station(); toggle(d); assert.equal(ff.on,false);
d.pos.y=-30; d.switchToTank(0); assert.equal(d.switchTank(),null);
d.planTimer=1; assert.equal(d.switchToTank(1).gas,'o2'); assert.equal(d.planTimer,0);
restoreClock({inWater:true,clockMinutes:600}); assert.equal(game.pendingRest,'interrupted');
restoreClock({pendingRest:game.pendingRest,clockMinutes:600}); assert.equal(game.pendingRest,'interrupted');
let next=0; settleInterval(()=>next++);
controls.rescueAccept.onclick(); controls.rescueAccept.onclick();
assert.equal(game.clockMinutes,2040); assert.equal(game.history.length,0);
assert.equal(game.pendingRest,'rest');
restoreClock({pendingRest:game.pendingRest,clockMinutes:game.clockMinutes});
settleInterval(()=>next++); RestClock.confirm(720); RestClock.confirm(720);
assert.equal(next,1); assert.equal(game.clockMinutes,2760); assert.equal(game.pendingRest,'');
settleInterval(()=>next++,true); RestClock.confirm(0); assert.equal(game.clockMinutes,2760);
settleInterval(()=>next++,true); RestClock.confirm(1440); assert.equal(game.clockMinutes,4200);
console.log('PASS: single-stop physiology, immediate moving starts, interrupts, gas cycling, rescue/reload and repeated rest');
