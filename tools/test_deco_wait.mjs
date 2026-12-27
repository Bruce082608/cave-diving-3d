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
const {Diver,Deco,CCR,Nav,Attitude,records,block,ff,toggle,update,restoreClock,settleInterval}=vm.runInNewContext([
  boot.match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  boot.match(/const DIFFICULTIES = [\s\S]+?(?=const buoyReal)/)[0],
  src('60_player'),src('61_attitude'),src('62_deco_wait'),src('74_dive_records'),src('78_expedition'),
  src('77_nav'),
  '({Diver,Deco,CCR,Nav,Attitude,records:DiveRecords,block:ffBlock,ff:decoFF,toggle:toggleDecoSkip,update:updateDecoSkip,restoreClock,settleInterval})'
].join('\n'),{game,THREE,SETTINGS:{autoLevel:true},RestClock,IS_TOUCH:false,K:()=> 'J',performance,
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
for(const mode of ['normal','real']) {
  const d=station(mode), gas=d.gas, n=d.T[0];
  for(let i=0;ff.on && i<250;i++) update(d,.05,{},env,{});
  assert.equal(d.ffStatus,'本站完成'); assert.equal(d.plan.firstStop,3);
  assert(d.gas<gas && d.cns>0 && d.T[0]<n && d.light.bat[0]<100);
  assert(d.diveTime>60 && d.realTime>10 && Math.abs(d.diveTime-60*ff.el)<1e-6);
  assert.equal(game.timeWarp,false);
}
for(const change of [d=>d.switchToTank(0),d=>d.light.bat[0]=12,d=>d.tanks[1].bar=0,
  d=>d.co2=.9,d=>d.pos.y=-8,d=>d.squeezeFit={blocked:true},d=>d.violation=.2]) {
  const d=station(); change(d); update(d,.2,{},env,{});
  assert.equal(ff.on,false); assert.equal(d.diveTime,0);
}
for (const mode of ['normal','real']) {
  const d=station(mode,false);
  d.tanks[d.active].bar=1.5;
  toggle(d); assert(ff.on);
  const events={};
  for(let i=0;ff.on && i<200;i++) update(d,.05,{},env,events);
  assert(!ff.on && !game.timeWarp && d.diveTime>0 && d.outOfGas && d.gas===0);
  assert(events.tankEmpty && d.hold===0 && d.plan.firstStop===6 && d.ffStatus.includes('换气'));
  assert(d.switchTank() && !d.outOfGas);
  toggle(d); assert(ff.on);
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

// 循环回路、开放应急和日志共享同一潜水员。
const kit={ccr:1,stage:1,stageTx:1,diluent:'tx'};
function breathe(d,seconds,impact=0) {
  for (let i=0;i<seconds*10;i++) {
    d.diveTime+=.6; d.realTime+=.1;
    d.tickBody(.1,{},env,1.013+d.depth/10,d.gasDef,0,0,.3,i===0?impact:0,false,false,false,false);
  }
}
// 为孤立定深测试建立已经预充的回路；实际下降、上升由独立守恒测试覆盖。
function atDepth(d,depth) {
  d.pos.y=-depth;
  Object.assign(d.loop,CCR.create(d.loop.gas,d.loop.sp,depth));
  d.po2=d.gasDef.po2;
  return d;
}
{
  const low=atDepth(new Diver(kit),20), high=atDepth(new Diver(kit),60);
  for(const d of [low,high]) {
    breathe(d,1);
    const bar=d.loop.bar;
    breathe(d,10);
    assert(Math.abs(d.po2-1.28)<.15);
    assert(d.loop.bar<bar && d.loop.scrub<180 && d.tanks[1].bar===207);
    const g=d.gasDef;
    assert(Math.abs(g.fN2+g.fHe+g.fO2+g.fCO2-1)<1e-8);
  }
  assert(high.gasDef.fO2<low.gasDef.fO2);
  const at=high.loop.dilBar;
  CCR.consume(high.loop,40,2,.7);CCR.consume(high.loop,60,2,.7);
  assert(high.loop.dilBar<at);
  const t=high.switchTank(), before=high.loop.bar;
  assert.equal(t.gas,'tx'); assert(!high.ccrOn); breathe(high,3);
  assert(t.bar<207 && high.loop.bar===before);
  assert(high.switchToTank(0) && high.ccrOn);
  assert.equal(new Diver({ccr:1,stage:0}).switchTank(),null);
}
{
  const l=CCR.create('deep',0,300), deep=CCR.mix(l,300);
  assert(deep.fHe>.7 && deep.po2<1.4);
  const d=game.diver=atDepth(new Diver(kit),6);
  game.world={cenotes:[{name:'测试'}]};
  records.begin(); breathe(d,3); records.tick(d);
  assert.equal(records.save().open.tanks.length,4);
  d.loop.scrub=.01; const old=d.gasDef.pco2; breathe(d,4);
  assert(d.gasDef.pco2>old && d.loopAlarm);
  d.loop.scrub=0; assert(d.switchTank()); assert(!d.switchToTank(0));
  breathe(d,20); records.tick(d);
  const log=records.save().open;
  assert.equal(log.gas0,'ccr'); assert.equal(log.ev.at(-1)[4],'air');
  assert(log.sac>8 && log.loop.scrub===0);
}
{
  const d=game.diver=atDepth(new Diver(kit),6);
  Deco.step(d.T,24,38);
  const c=Deco.ceiling(d.T,0); d.anchor=c.anchor; d.ceil=c.c;
  d.plan=Deco.plan(d.T,d.depth,d.anchor,d.gasDef);
  toggle(d); assert(ff.on); update(d,.2,{},env,{});
  assert(d.loop.scrub<180 && d.tanks[1].bar===207);
  d.loop.leak=true; update(d,.1,{},env,{});
  assert(!ff.on && block(d));
  d.loop.leak=false; d.loop.bar=.001; breathe(d,1);
  assert(CCR.stock(d.loop,'offO2',d.depth)===0 && d.loop.lowTime>0 && d.loopAlarm);
  assert(d.switchTank() && !d.ccrOn);
}
{
  const d=game.diver=atDepth(new Diver(kit),6);
  d.pos.y=-5;game.coop={};
  Object.assign(ff,{on:false,notice:0});
  toggle(d); assert(!ff.on);
  d.pos.y=-6; Deco.step(d.T,24,38);
  const c=Deco.ceiling(d.T,0); d.anchor=c.anchor; d.ceil=c.c;
  d.plan=Deco.plan(d.T,d.depth,d.anchor,d.gasDef);
  toggle(d); assert(ff.on);
  update(d,.2,{},env,{}); assert(ff.on && d.diveTime>0 && d.loop.scrub<180);
  d.ceil=7; update(d,.1,{},env,{});assert(!ff.on);
  game.coop=null;
}
console.log('PASS: CCR metabolism, diluent, bailout, log, scrubber, supply interruption, acceleration, independent coop and ceiling');
{
  game.difficulty='real';
  const d=game.diver=atDepth(new Diver(kit),10);
  breathe(d,5,2.4);
  assert(d.loop.sensor && !d.loop.injectionFault);
  // 完全拟真不标出坏探头，只能从读数上看出来；换成正常难度才标。
  assert(!CCR.cellOdd(d.loop,2) && CCR.cells(d.loop)[2]>CCR.cells(d.loop)[0]+.2);
  game.difficulty='normal'; assert(CCR.cellOdd(d.loop,2) && !CCR.cellOdd(d.loop,0)); game.difficulty='real';
  breathe(d,1,2.4); assert(d.loop.injectionFault && d.loop.bar>0);
  assert(d.switchTank() && !d.switchToTank(0));
  game.difficulty='normal';
  const leak=atDepth(new Diver(kit),10);
  breathe(leak,5,1.9); assert(leak.loop.leak && leak.loop.account.leak>0);
  breathe(leak,1,1.9); assert(leak.loop.flood && leak.outOfGas);
  assert(leak.switchTank() && !leak.outOfGas);
}

// 同样的深度、负荷与时间仍使用同一耗气模型，只有休闲主灯延长。
{
  const draws=[];
  for(const mode of ['normal','real','casual']) {
    game.difficulty=mode;
    const d=new Diver({stage:1,dpv:1});
    d.pos.y=-8; d.realTime=720;
    d.tickBody(1,{}, {...env,inCave:true},1.813,d.gasDef,0,0,0,0,false,false,false);
    const primary=d.light.bat[0];
    d.tickBody(1,{},env,1.813,d.gasDef,0,0,0,0,true,true,false);
    draws.push([d.gas,d.dpvBat]);
    assert.equal(primary,100-100/((mode==='casual'?45:15)*60));
    assert(d.light.bat[0]<primary && d.dpvBat<100);
    assert(!('failAt' in d.light));
    const motor=d.dpvBat;
    d.tickBody(1,{},env,1.813,d.gasDef,0,0,0,0,true,false,false);
    assert.equal(d.dpvBat,motor);
    d.dpvGear=2; d.dpvBat=25; assert.equal(d.driveGear.speed,24);
    d.dpvBat=12; assert.equal(d.driveGear.speed,12);
    d.dpvBat=0; assert.equal(d.activeLightKind,'primary');
    d.tanks[0].bar=.001;
    breathe(d,1);
    assert(d.outOfGas && d.active===0 && d.tanks[1].bar>0);
    breathe(d,32); assert.equal(d.dead,'drown');
  }
  for(const mode of ['normal','real','casual']) {
    game.difficulty=mode;
    const d=new Diver({dpv:1}), env={lineDistance:.3};
    d.dpvGear=2;
    for(let i=0;i<30;i++) d.checkMotor(.1,env,0,true);
    assert.equal(d.dpvFault,mode==='real'?'缠线':'');
    if(mode==='real') {
      d.speed=1; assert(!d.untangle());
      d.speed=0; assert(d.untangle() && !d.dpvFault && d.dpvGear===0);
    }
    d.checkMotor(.1,{},3,true);d.checkMotor(.1,{},3,true);
    assert(!d.dpvFault);
    d.realTime+=4;d.checkMotor(.1,{},3,true);
    assert.equal(d.dpvFault,mode==='casual'?'':'撞损');
    if (d.dpvFault) assert.equal(d.motorMinutes,0);
  }
  assert.deepEqual(draws[0],draws[1]); assert.deepEqual(draws[1],draws[2]);
}
{
  const d=station('casual',false);
  Object.assign(d,{ascRate:35,cns:110,co2:1,co2Hold:22,hpnsHold:20,leanHold:20,dcs:200});
  breathe(d,1);
  assert.equal(d.dead,null); assert(d.co2>.5 && d.cns>100);
  assert(!d.ceil && !d.dcs && !d.ear && !d.violation && !d.plan.firstStop);
  assert.equal(block(d),'休闲模式无需减压');
  const lean=new Diver({stageDeep:1,stage:0});
  lean.pos.y=-.5; lean.switchToTank(1);
  breathe(lean,32);
  assert(lean.lean>.9 && lean.active===1 && !lean.dead);
  for (const key of ['bar','scrub','dilBar']){
    const d=atDepth(new Diver(kit),10);
    d.loop[key]=0;
    if(key==='dilBar')CCR.remove(d.loop,CCR.total(d.loop));
    breathe(d,1);
    assert(CCR.failure(d.loop) && d.loopAlarm && d.ccrOn);
  }
  for (const mode of ['normal','real']){
    game.difficulty=mode;
    // 到 100% 不会立刻抽搐：普通空气能歇回来，高氧分压很快抽搐。
    const calm=new Diver({stage:0}); calm.cns=105; calm.pos.y=-6; breathe(calm,60);
    assert(!calm.dead && calm.cns<101 && !calm.oxRisk);
    const hard=new Diver({stage:0}); hard.cns=105; hard.pos.y=-100; breathe(hard,1);
    assert(!hard.dead && hard.oxRisk>0);
    breathe(hard,12);
    assert.equal(hard.dead,'cns');
  }
}
console.log('PASS: difficulty, manual switching, CCR exhaustion, lamp and DPV endurance');

for (const mode of ['casual','normal','real']) {
  game.difficulty=mode;
  const gauge=CCR.create('tx',0,10);
  for (const work of [2.2,.7,.7,2.2]) {
    const prior=gauge.scrub, before=gauge.account.captured;
    CCR.consume(gauge,10,.5,work);
    assert(Math.abs(prior-gauge.scrub-(gauge.account.captured-before)/.8)<1e-8);
    const expected=mode==='casual'?'余'+Math.floor(gauge.scrub):
      mode==='normal'?'余约'+Math.floor(gauge.scrub/Math.max(.1,gauge.load)):'累计 '+Math.floor(gauge.minutes);
    assert.equal(CCR.scrubText(gauge),expected+'′');
  }
  const d=game.diver=atDepth(new Diver({...kit,setpoint:1.2,stageO2:1,stageEAN:1}),40);
  const id=gas=>d.tanks.findIndex(t=>!t.back && t.gas===gas);
  const oxy=d.tanks[id('o2')], dil=d.tanks[id('tx')];
  d.loop.bar=d.loop.dilBar=0;
  CCR.remove(d.loop,CCR.total(d.loop));CCR.consume(d.loop,d.depth,0,.7);
  records.begin(); breathe(d,1); records.tick(d);
  assert(d.outOfGas && d.loop.starved && d.loop.lowTime>0);
  assert(!d.connectLoop('offO2',id('ean')) && !d.connectLoop('offDil',id('o2')));
  assert(!d.connectLoop('offDil',id('air')) && !d.connectLoop('offO2',id('tx')));
  assert(d.connectLoop('offO2',id('o2')));
  assert(d.connectLoop('offDil',id('tx')));
  assert(d.ccrOn && dil.bar<207);
  CCR.consume(d.loop,d.depth,5,.7);
  breathe(d,1);records.tick(d);
  assert(!d.outOfGas && Math.abs(d.gasDef.po2-(mode==='casual'?CCR.defaultSP:1.2))<.15);
  assert(Math.abs(d.gasDef.heShare-.60/.88)<1e-6);
  assert(oxy.bar<207 && d.bar===oxy.bar);
  const log=records.save().open;
  assert(log.loop.external>0 && !log.lMove && !log.lRest);
  const start=JSON.stringify(d.tanks);
  assert(Nav.returnEstimate(d,[d.pos,new THREE.Vector3(2,-45,2)]).margin>1);
  assert.equal(JSON.stringify(d.tanks),start);
  assert(d.bailoutBreakdown.shared>0 && d.bailoutBreakdown.dedicated===0);
  const left=oxy.bar, filled=dil.bar;
  assert(d.switchTank()===dil && !d.ccrOn);
  breathe(d,1); assert(oxy.bar===left && dil.bar<filled);
  assert(d.switchToTank(0) && d.ccrOn);
  d.detachTank(id('tx')); assert(!d.loop.offDil && d.loop.offO2===oxy);
  d.detachTank(id('o2')); assert(!d.loop.offO2 && d.loopAlarm);
  const gone=oxy.bar;
  breathe(d,1); assert.equal(oxy.bar,gone);
  const oc=atDepth(new Diver({...kit,stageO2:1}),10);
  oc.loop.bar=0; assert(oc.switchTank());
  assert(!oc.switchToTank(0));
  assert(oc.connectLoop('offO2',oc.tanks.findIndex(t=>t.gas==='o2')));
  assert(!oc.ccrOn && oc.switchToTank(0));
  oc.loop.injectionFault=true; breathe(oc,2);
  assert(oc.loop.lowTime>0 && oc.loopAlarm && oc.switchTank() && !oc.switchToTank(0));
}
console.log('PASS: all modes, external oxygen and trimix, reconnect, removal, predictions, log and faults');
{
  game.difficulty='normal';
  const d=atDepth(new Diver(kit),30);
  const l=d.loop, initial=d.gasDef.po2, b=l.dilBar, before=l.bar;
  assert(CCR.flush(l,d.depth) && !CCR.flush(l,d.depth));
  assert(d.gasDef.po2<initial && (b-l.dilBar)*3>=CCR.flushCost(30)-1e-6);
  const snapshot=JSON.stringify(l);
  Deco.plan(d.T,d.depth,0,d.gasDef);
  assert.equal(JSON.stringify(l),snapshot);
  CCR.consume(l,d.depth,5,.7);
  assert(!l.flushLeft && l.bar<before && Math.abs(d.gasDef.po2-initial)<.15);
  l.dilBar=.01;const failed=JSON.stringify(l);
  assert(!CCR.flush(l,d.depth));assert.equal(JSON.stringify(l),failed);
  console.log('PASS: flush volume, transient PO2, recharge and non-mutating prediction');
}

// CCR 余量撑不完全部减压时，眼前这一站仍可快进，先提醒缺什么；真的见底才停。
for (const [name,drain] of [['吸收剂',l=>{l.scrub=40;}],['氧气',l=>{l.bar=30;}]]) {
  game.difficulty='normal';
  const d=game.diver=atDepth(new Diver({...kit,bat:0}),60); drain(d.loop);
  Object.assign(ff,{on:false,notice:0,ask:null});
  Deco.step(d.T,60,25,d.gasDef); let r=Deco.ceiling(d.T,0); d.anchor=r.anchor; d.ceil=r.c;
  const settle=()=>{ for(let i=0;i<40 && !(d.plan.firstStop && !d.plan.pending);i++) breathe(d,.1); };
  let stops=0, asked=0, shown='';
  for (let i=0;i<20;i++) {
    settle(); const stop=d.plan.firstStop;
    if (!d.plan.short) break;
    assert.equal(d.plan.short,name); assert(d.plan.tts===null && d.plan.firstTime>0);
    while(d.depth>stop+.01) { d.pos.y=Math.min(-stop,d.pos.y+.9); breathe(d,1); }
    settle(); if (d.plan.firstStop!==stop || !d.plan.short) continue;
    if (stops && d.loopAlarm) break;   // 余量已经低于警戒线，改为停下并写明原因
    assert.equal(block(d),'');
    toggle(d); if (!ff.on) { asked++; shown=ff.ask.risk; toggle(d); }
    assert(ff.on);
    for(let k=0;ff.on && k<400;k++) update(d,.05,{},env,{});
    stops++;
    if (d.ffStatus!=='本站完成') break;
  }
  assert(stops>=2 && asked===1 && shown===name+'撑不完全部减压',JSON.stringify([name,stops,asked,shown,d.ffStatus]));
  d.loop.bar=5; breathe(d,1); const why=block(d,Math.round(d.depth/3)*3); assert(why.startsWith('CCR '),why);   // 眼下就不够时不许快进，并写明原因
}
console.log('PASS: CCR stops fast-forward while supplies last, with a named shortage');

// 低氧气体在浅水一定有后果：提示缺氧的深度都有症状，氧分压 0.146 以下最终昏迷，越浅越快。
for (const mode of ['casual','normal','real']) {
  game.difficulty=mode;
  const at=(item,depth,seconds=90)=>{
    const d=new Diver({stage:0,[item]:1}); d.pos.y=-depth; d.switchToTank(1);
    let t=0; while(t<seconds && !d.dead) { breathe(d,1); t++; }
    return {t,lean:d.lean,dead:d.dead};
  };
  const deep=[1,3,5,8].map(y=>at('stageDeep',y));
  for (const [i,r] of deep.entries()) {
    assert(r.lean>.9,mode+JSON.stringify(r));
    assert.equal(r.dead,mode==='casual'?null:'hypoxia');
    if (mode!=='casual') assert(r.t>=20 && r.t<60 && (!i || r.t>=deep[i-1].t),JSON.stringify(deep));
  }
  const edge=at('stageDeep',10); assert(edge.lean>.3 && !edge.dead);
  for (const y of [13,30,60]) { const r=at('stageDeep',y); assert(r.lean<.02 && !r.dead); }
  assert(at('stageTx',1).lean>.9); assert(at('stageTx',6).lean<.02);
  // 换回空气后很快缓过来
  const d=new Diver({stage:0,stageDeep:1}); d.pos.y=-5; d.switchToTank(1); breathe(d,12);
  assert(d.lean>.8); d.switchToTank(0); breathe(d,5); assert(d.lean<.1 && !d.dead);
}
console.log('PASS: hypoxic mixes in shallow water');

// 减压气体按实际氧分压放行；会推高 CNS 的情况要再按一次。
{
  const at=(depth,tank,load,mode='normal')=>{
    game.difficulty=mode;
    const d=game.diver=new Diver({stage:0,...load}); d.pos.y=-depth; d.speed=0;
    Object.assign(ff,{on:false,notice:0,ask:null});
    Deco.step(d.T,45,40);
    d.switchToTank(tank);
    d.anchor=60; d.ceil=0; d.plan={firstStop:Math.round(depth/3)*3,firstTime:4,tts:20};
    return d;
  };
  for (const mode of ['normal','real']) {
    const tx=at(21,1,{stageTx:1},mode);
    breathe(tx,20); tx.plan={firstStop:21,firstTime:4,tts:20};
    assert(tx.hypoxia<.05 && !tx.gasUnder && !tx.dead);        // 三混在 21 m 含氧足够
    assert.equal(block(tx),''); toggle(tx); assert(ff.on);     // 不在推荐深度也能直接快进
    assert(block(at(3,1,{stageTx:1},mode)).includes('含氧太低'));
    assert(block(at(27,1,{stageEAN:1},mode)).includes('含氧太高'));
    const high=at(6,1,{stageO2:1},mode); high.cns=85;
    toggle(high); assert(!ff.on && ff.ask.risk.includes('CNS'));
    toggle(high); assert(ff.on);
    const cross=station(mode,false); cross.cns=79.5;
    toggle(cross); assert(ff.on);
    for (let i=0;ff.on && i<400;i++) update(cross,.05,{},env,{});
    assert(cross.ffStatus.includes('80%'),cross.ffStatus);
  }
}
// 自动氧分压：浅水低、下潜后高，CNS 上去后逐级降低，回落一段才恢复。
{
  game.difficulty='normal';
  const l=CCR.create('tx',CCR.AUTO), at=(cns,depth)=>{ CCR.adapt(l,cns,depth); return CCR.target(l); };
  assert.deepEqual([at(0,5),at(0,40),at(61,30),at(55,30),at(81,12),at(75,12),at(65,12),at(45,12)],[.7,1.28,1,1,.7,.7,1,1.28]);
  assert.equal(CCR.mix(l,30).target,1.28);
  game.difficulty='casual'; assert.equal(CCR.create('tx',CCR.AUTO).sp,0); game.difficulty='normal';
}
// 关灯：什么都没有很快慌到顶，握绳或有荧光棒时慢得多，两样都有会平静下来。
{
  const run=(onLine,glow)=>{
    const d=new Diver({stage:1}); d.pos.y=-6; d.stress=.3; d.onLine=onLine;
    for (let i=0;i<300;i++) d.tickBody(.1,{},{...env,dark:true,glow},1.613,d.gasDef,0,0,0,0,false,false,false);
    return d.stress;
  };
  assert(run(false,false)>.95 && run(true,false)<.6 && run(false,true)<.6 && run(true,true)<.05);
}
console.log('PASS: CNS risk, breathable deco gas, auto setpoint and comfort in the dark');

{
  // 水下预测在帧间完成，在气源或故障变化时不允许沿用旧结果。
  game.difficulty='normal';
  const d=atDepth(new Diver(kit),40),expected=Deco.plan(d.T,d.depth,d.anchor,d.gasDef);
  const snapshot=JSON.stringify(d.loop);
  d.updatePrediction(0,true);
  assert(d.prediction && d.plan.pending && d.ndl===null);
  let frames=0;
  while(d.prediction&&frames++<3000)d.updatePrediction(0);
  assert(!d.prediction);
  assert.deepEqual(d.plan,expected);
  assert.equal(JSON.stringify(d.loop),snapshot);
  d.loop.solenoidFault='closed';
  d.updatePrediction(0);
  assert(!d.prediction&&d.plan.invalid&&d.plan.tts===null&&d.ndl===null);
  d.loop.solenoidFault='';
  d.updatePrediction(0);
  assert(d.prediction&&d.plan.pending);
  console.log('PASS: frame-budgeted prediction, fault invalidation and recovery');
}

{
  // A long route must produce identical results without modifying live inventories.
  game.difficulty='casual';game.hud=true;
  const d=atDepth(new Diver({...kit,dpv:1}),40);d.dpvHeld=true;d.dist=100;d.realTime=100;
  const pts=[d.pos.clone()];for(let x=5;x<=1000;x+=5)pts.push(new THREE.Vector3(x,-40+40*x/1000,0));
  const live=JSON.stringify(d.tanks),expected={est:Nav.returnEstimate(d,pts),fins:Nav.returnEstimate(d,pts,true)};
  const work=Nav.returnPair(Nav.returnSnapshot(d),pts);let result=work.next(),chunks=1;
  assert(!result.done);
  while(!result.done){result=work.next();chunks++;}
  assert(chunks>64);assert.deepEqual(structuredClone(result.value),structuredClone(expected));assert.equal(JSON.stringify(d.tanks),live);
  // Real frame scheduler: no early publication or stale completed job after a gear change.
  controls.returnGuide={classList:{toggle(){}},dataset:{},textContent:''};
  const nearest=Nav.nearestExit;Nav.nearestExit=()=>({pts,cost:1000,dest:{exit:true}});
  Nav.returnTimer=0;Nav.returnState=null;Nav.returnJob=null;
  Nav.checkReturn(1/60,d);assert(Nav.returnJob && controls.returnGuide.textContent.includes('评估中'));
  const stale=Nav.returnJob;d.dpvHeld=false;Nav.checkReturn(1/60,d);
  assert(Nav.returnJob!==stale);
  let frames=0;while(Nav.returnJob&&frames++<2000)Nav.checkReturn(1/60,d);
  assert(!Nav.returnJob&&frames>0&&Nav.eta);
  assert.equal(JSON.stringify(d.tanks),live);
  game.hud=false;Nav.checkReturn(1/60,d);assert(!Nav.returnJob&&!Nav.returnState);
  Nav.nearestExit=nearest;
  console.log('PASS: resumable return estimates, snapshot isolation, equipment invalidation, hidden cancellation; chunks',chunks,'frames',frames);
}
