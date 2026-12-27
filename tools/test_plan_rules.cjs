// node tools/test_plan_rules.cjs：规划、腕表预测和探头警告的规则。不需要浏览器。
const assert=require('node:assert/strict'),vm=require('node:vm');
const {plannerWorkerSource}=require('./planner_worker.cjs');
const X=vm.runInNewContext('const self={};'+plannerWorkerSource()+
  ';({CCR,Deco,GASES,cnsStep,oxRiskStep,planMixes,createPlanEngine,computeQuickEstimate,setGame:g=>{game=g}})',{console});
const {CCR,Deco}=X,plain=x=>JSON.parse(JSON.stringify(x));
const world=({mixes=[],cns=0,sp=0,staged=[],difficulty='normal'}={})=>({difficulty,restMinutes:720,loadout:{setpoint:sp,ccr:1,diluent:'tx',mixes},
  diver:{T:Array.from(Deco.tissues()),cns},staged,world:{cenotes:[{id:0,name:'甲'},{id:1,name:'乙'}]}});
const there=(d,len)=>[{x:0,y:0,z:0,depth:0,s:0,surface:0},{x:0,y:-d,z:0,depth:d,s:d},{x:len,y:-d,z:0,depth:d,s:d+len}];
const across=(d,len)=>[...there(d,len),{x:len,y:0,z:0,depth:0,s:2*d+len,surface:1}];
const engine=(g,S={})=>{X.setGame(g);return X.createPlanEngine({cen:0,bottom:15,dpv:true,mix:true,dual:true,...S},g,{n:0});};
const T=()=>Deco.tissues();

// 撤离推演接着算已经积下的氧中毒风险，不从零开始。
{
  const e=engine(world({cns:80,sp:1.3}),{ccr:true}),p=e.params(0);p.bottom=60;
  const s=e.simulate(there(25,200),p,T(),80);
  const c=s.checks.at(-1),exit=s.exits.at(-1);
  assert(c.ox>.1,'检查点要记下风险 '+c.ox);
  assert(s.exits.every((x,i)=>x.oxMax>=s.checks.filter(k=>k.path)[i].ox));
  assert(exit.oxMax>=c.ox);
}
// 自动 SP 在定深估算和减压预测里都跟着 CNS 降。
{
  const quick=(sp,cns)=>{const g=world({sp,cns});X.setGame(g);return X.computeQuickEstimate({game:g,depth:40,minutes:20,mix:'ccr'});};
  const low=quick(-1,0),high=quick(-1,90);
  assert(high.ndl<low.ndl && high.plan.tts>low.plan.tts,'CNS 高时目标低，免减压时间更短');
  assert.deepEqual(plain(quick(1.2,0).plan),plain(quick(1.2,90).plan),'手动目标不受 CNS 影响');
  X.setGame(world({sp:-1}));
  const l=CCR.create('tx',-1,60),body=T();let cns=30;
  CCR.consume(l,60,40,.7,(g,at,dt)=>{Deco.step(body,at,dt,g);cns=CCR.track(l,cns,g,at,dt);});
  const before=JSON.stringify(l),still=Deco.plan(body,60,0,{loop:l}),follow=Deco.plan(body,60,0,{loop:l},cns);
  assert(!still.invalid && !follow.invalid && follow.tts>still.tts+5,`${still.tts} → ${follow.tts}`);
  assert.equal(JSON.stringify(l),before,'预测不能改动真实回路');
}
// 穿越时换吸空气只算最后一次上升：途中的浅段不换，最后的上升段要计入。
{
  const e=engine(world({cns:60,sp:1.3}),{ccr:true}),p={...e.params(0),airAt:18};
  const wave=[{x:0,y:0,z:0,depth:0,s:0,surface:0},{x:0,y:-40,z:0,depth:40,s:40},{x:60,y:-12,z:0,depth:12,s:106},{x:120,y:-40,z:0,depth:40,s:172},{x:900,y:-40,z:0,depth:40,s:952},{x:900,y:0,z:0,depth:0,s:992,surface:1}];
  const plainRun=e.simulate(across(46,900),{...p,airAt:0},T(),60),air=e.simulate(across(46,900),p,T(),60);
  const last=e.simulate(across(46,900),{...p,airAt:18},T(),60).prof.filter(q=>q[1]<18).length;
  assert(air.airL>0 && air.cnsMax<plainRun.cnsMax && last>0);
  const stops=air.wps.reduce((n,w)=>n+(w.min||0),0), litresAtStops=stops*p.sacRest*1.4;
  assert(air.airL>litresAtStops,'上升途中的耗气也要算');
  const short=e.simulate(wave.slice(0,5).concat(wave[5]),{...p},T(),0),deepOnly=e.simulate([wave[0],wave[1],{...wave[4],s:900},{...wave[5],s:940}],{...p},T(),0);
  assert(Math.abs(short.airL-deepOnly.airL)<Math.max(400,deepOnly.airL),'途中 12 m 的浅段不算换气');
}
// 短暂冲高只放过氧分压这一项，其他故障照报；冲高以外的偏高照样算故障。
{
  const l=CCR.create('air',1.3,20),g=CCR.mix(l,20);
  assert.equal(CCR.predictionFault(l,{...g,po2:1.7},true),'');
  assert.equal(CCR.predictionFault(l,{...g,po2:1.7}),'回路氧分压异常');
  assert.equal(CCR.predictionFault(l,{...g,po2:1.7,pco2:.06},true),'回路二氧化碳积聚');
  assert.equal(CCR.predictionFault(l,{...g,po2:1.7,delivery:.3},true),'呼吸流量不足');
}
// 警告只比较读数：坏掉却读数合群的不标，偏离的才标；完全拟真一律不标。
{
  X.setGame(world());
  const l=CCR.create('air',1.2,20);CCR.consume(l,20,1,.7);
  assert(Math.abs(CCR.sensed(l)-CCR.mix(l,20).po2)<.03);
  l.sensorFaults[1]='frozen';assert(![0,1,2].some(i=>CCR.cellOdd(l,i)));
  l.sensorFaults[1]='';l.sensor=true;assert(!CCR.cellOdd(l,2),'刚坏时读数还没偏');
  CCR.consume(l,20,.5,.7);
  assert.deepEqual([0,1,2].map(i=>CCR.cellOdd(l,i)),[false,false,true]);
  assert(Math.abs(CCR.sensed(l)-CCR.mix(l,20).po2)<.03,'中值不被坏探头带偏');
  X.setGame(world({difficulty:'real'}));assert(!CCR.cellOdd(l,2));
}
// 自配气进入规划：代替同深度的标准气，高氧的只在上升时用，存在洞里的也算。
{
  const run=(o,route,S)=>engine(world(o),S).solve(route),names=r=>[...new Set(r.ev.sim.prof.map(q=>q[3]))];
  const std=run({},there(45,200)),tx=run({mixes:['m21-35']},there(45,200)),both=run({mixes:['m21-35','m80-0']},there(45,200));
  assert(names(tx).includes('m21-35') && !names(tx).includes('tx') && tx.ev.carry['m21-35']>0 && !tx.ev.carry.tx);
  assert(tx.ev.sim.decoMin<std.ev.sim.decoMin && both.ev.sim.decoMin<tx.ev.sim.decoMin);
  assert.equal(both.ev.sim.use['m80-0'].in+both.ev.sim.use['m80-0'].bottom,0,'高氧自配气不用于去程');
  assert(both.ev.sim.prof.every(q=>!X.GASES[q[3]] || X.GASES[q[3]].fO2*(1.013+q[1]/10)<=1.65));
  assert.deepEqual(plain(run({mixes:['m21-35']},there(45,200),{mix:false}).ev.carry),plain(std.ev.carry),'取消勾选后和没带一样');
  assert.deepEqual(plain(run({mixes:['m0-100']},there(45,200)).ev.carry),plain(std.ev.carry),'只能作稀释气的不参与');
  const stored=run({staged:[{gas:'m21-35',L:11,bar:200,np:{x:20,y:-45,z:0}}]},there(45,200));
  assert(stored.ev.rows['m21-35'].caveL===2200 && stored.ev.carry['m21-35']<tx.ev.carry['m21-35']);
  // 存在别处的自配瓶不影响这条路线；配装改了以后，旧结果仍能给出结论
  const away=run({staged:[{gas:'m21-35',L:11,bar:200,np:{x:20,y:-45,z:80}}]},there(45,200));
  assert.deepEqual(plain(away.ev.carry),plain(std.ev.carry));
  assert.equal(typeof engine(world({mixes:['m32-0']})).verdict(std).cls,'string');
  const ccr=run({mixes:['m21-35']},there(45,200),{ccr:true});
  assert(ccr.ev.sim.exits.some(x=>x.total['m21-35']>0) && ccr.ev.sim.wps.every(w=>w.gas==='ccr'));
  assert.equal(engine(world({mixes:['m21-35','m80-0'],difficulty:'casual'})).params(0).mixes.join(),'m21-35');
}
console.log('PASS: 撤离风险、自动 SP、穿越换气、短暂高氧、探头读数和自配气规划');
