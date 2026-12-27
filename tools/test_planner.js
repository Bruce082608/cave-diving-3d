// node tools/test_planner.js — 用两座井和一条已知绳路复测岸站，不需要浏览器或真实存档。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.join(__dirname,'../src',f),'utf8');
const math = read('10_boot.js').match(/^const (?:clamp|lerp|smooth|damp) = .*$/gm).join('\n');
const cenotes = [{id:0,x:0,z:0,name:'起点'}, {id:1,x:300,z:0,name:'出口'}];
const nodes = cenotes.map(cen => ({...cen,cen,type:'cenote',y:-10}));
const point = (x,y=-10) => ({x,y,z:0});
const line = {permanent:true,edge:{a:0,b:1},pts:[point(0),point(240),point(300)]};
const game = {world:{cenotes,nodes},lines:[line],trails:[],staged:[],discovered:new Set([0,1]),
  explore:{cells:new Set(),has:()=>true},loadout:{glow:2,reel:3},diver:{cns:0}};
// 在测试上下文中取出纯计算入口，正式版不暴露内部状态。
const source = read('78_planner.js')
  .replace('return { html, onChange', 'return { compute:calculate, apply, gasHTML, simulate, verdict, summaryHTML, html, onChange');
const {planner,records,Deco,packUsed,gasSuits,restedBody,GAS_TANK_ITEM} = vm.runInNewContext([
  math,read('60_player.js'),read('74_dive_records.js'),read('77_nav.js'),read('77_plan_map.js'),read('78_plan_engine.js'),source,
  '({planner:DivePlanner,records:DiveRecords,Deco,packUsed,gasSuits,restedBody,GAS_TANK_ITEM})'
].join('\n'),{game,console,THREE:{Vector3:class {}},WF:{field:()=>1},discoveredCenotes:()=>cenotes,DIFF:()=>({id:game.difficulty||'normal'}),
  packItemSVG:k=>k,cenoteOptionLabel:c=>c.name,Dock:{moveTo(){},sites(){}},$:id=>['pcRoute','logPage'].includes(id)?{addEventListener(){}}:null});
game.diver.T = Deco.tissues();
const original = [...game.diver.T];
const calc = (key='exit:1',options={}) => {
  planner.load({S:{cen:0,target:{key,...point(300)},...options}});
  const before = JSON.stringify([game.diver,game.staged,game.loadout,game.restMinutes,planner.save()]);
  const r=planner.compute();
  assert.equal(r.err,undefined);
  assert.ok(r.ev.sim.T.every(Number.isFinite));
  assert.equal(JSON.stringify([game.diver,game.staged,game.loadout,game.restMinutes,planner.save()]),before);
  return r;
};
const one=calc(), sim=one.ev.sim;
assert.equal(sim.through,true);
assert.equal(sim.dist,320);
assert.equal(sim.use.air.out+sim.use.air.bottom,0);
assert.equal(sim.wps.at(-1).text,'出口出水');
assert.ok(!sim.wps.some(w=>w.text==='开始返程'));
assert.equal(calc('exit:1',{bottom:30}).ev.sim.t,sim.t);
assert.equal(calc('pick').ev.sim.through,true); // 旧档的井底点击
const turn=calc('pick',{target:{key:'pick',...point(240)}}).ev.sim;
assert.ok(!turn.through && turn.use.air.bottom>0 && turn.use.air.out>0 && turn.t>sim.t);
assert.ok(turn.wps.some(w=>w.text==='开始返程'));
assert.equal(calc('exit:0',{cen:1}).route.at(-1).surface,0);
const mid = calc('point',{target:{key:'point',...point(157.5)}});
assert.equal(mid.ev.sim.dist,167.5);
assert.equal(planner.markerFor(0).x,157.5);
assert.equal(planner.markerFor(1),null);
{
  const path=planner.routeFor(0);
  assert.equal(path[0].x,0); assert.equal(path.at(-1).x,157.5); assert(path.length>=3);
  assert.equal(planner.routeFor(1),null);
}
planner.load(JSON.parse(JSON.stringify(planner.save())));
assert.equal(planner.markerFor(0).x,157.5);
assert.equal(calc('point').ev.sim.through,false); // 另一座井的正下方，不是出水口
assert.ok(Math.abs(calc('point',{cen:1,target:{key:'point',...point(260)}}).ev.sim.dist-50)<1e-8);
game.explore.has=()=>false;
planner.load({S:{cen:0,target:{key:'exit:1',...point(300)}}});
assert.ok(planner.compute().err); // 不允许未探通的井口吸附到别处
assert.equal(planner.markerFor(0),null);
nodes.push({id:2,name:'已知洞厅',type:'hall',...point(150,-30)});
game.discovered.add(2);
game.trails=[[[0,-10,0],[150,-30,0],[300,-10,0]],[[0,-10,0],[150,-10,0],[300,-10,0]]];
assert.equal(calc().ev.sim.dist,320); // 两条游动轨迹取短的
assert.equal(calc('n2').route.at(-1).depth,30);
assert.equal(calc('point',{target:{key:'point',...point(150,-30)}}).route.at(-1).depth,30);
game.discovered.delete(2);
assert.ok(!calc().cands.some(c => c.key === 'n2'));
game.trails=[]; nodes.pop();

game.explore.has=()=>true;
line.pts=[point(0),point(40,-46),point(850,-46),point(300)];
const far=calc();
game.difficulty='casual';
const simple=calc();
assert.equal(simple.ev.sim.decoMin,0);
assert(simple.ev.sim.prof.every(p=>p[2]===0));
assert(far.ev.sim.decoMin>0);
game.difficulty='normal';
assert.ok(far.support && far.ev.preTotal>0);
assert.ok(far.support.steps.every(k=>!k.own.sim.through && k.own.sim.wps.some(w=>w.text==='开始返程')));
assert.equal(planner.verdict(far).cls,'bad'); // 同一补给点堆瓶不能绕过侧挂上限
assert.equal(planner.apply('final'),false);
assert.ok(far.support.steps.length >= 2 && far.support.steps.length <= 10);
assert.equal(far.rest,720*far.support.steps.length);
assert.equal(sim.total.ean+sim.total.o2,0);
const both={ean:true,o2:true}, fast={...both,dpv:true};
line.pts=[point(0),point(40,-46),point(350,-46),point(300)];
for(const [difficulty,dual,n] of [['casual',true,3],['normal',false,3],['normal',true,4],['real',false,4]]) {
  game.difficulty=difficulty;
  const plan=calc('exit:1',{dpv:true,ccr:true,dual});
  assert.equal(plan.scenarios.length,n);
  assert.match(planner.gasHTML(plan),/动力失效/);
  const [base,oc,fins,both]=plan.scenarios;
  assert(base.loop && !oc.loop && fins.loop && fins.speed<base.speed);
  assert(plan.scenarios.slice(1).every(x=>x.samples>=3 && x.start>0 && x.time>0 &&
    Number.isFinite(x.light+x.motor+x.cns+x.litres) && x.elapsed>0));
  if (difficulty==='casual') assert(plan.scenarios.every(x=>x.deco===0));
  if (both) {
    assert(!both.loop && both.litres>oc.litres && both.short>0);
    assert(planner.apply('final'),'advisory must not block loadout');
  }
}
game.difficulty='normal';
const ccrRun=calc('exit:1',{dpv:true,ccr:true});
const cycle=ccrRun.ev.sim;
assert.equal(cycle.loop.gas,'tx');
assert(cycle.exits.length>2 && cycle.prof.every(pt=>pt[3]==='ccr'));
assert(cycle.resources.oxygen>0 && cycle.resources.diluent>0 && cycle.resources.scrub>0);
assert.equal(ccrRun.ev.rows.air.backL,0);
assert(cycle.exits.some(o=>o.total.tx>0) && cycle.total.air>0);
assert.match(planner.gasHTML(ccrRun),/开放式应急撤离/);
assert(planner.apply('final'));
assert.equal(game.loadout.diluent,'tx');
assert(game.loadout.ccr && game.loadout.stage && game.loadout.stageTx);
game.loadout.setpoint=1.2;
const fixed=calc('exit:1',{dpv:true,ccr:true});
assert.equal(fixed.ev.sim.loop.sp,1.2);
assert.match(planner.gasHTML(fixed),/目标 PO₂ 1\.2/);
assert(planner.apply('final'));
assert.equal(game.loadout.setpoint,1.2);
game.loadout.setpoint=0;
const rescue=calc('exit:1',{...fast,ccr:true});
assert(rescue.ev.sim.exits.some(o=>o.total.ean && o.total.o2));
assert(rescue.ev.sim.wps.every(w=>w.gas==='ccr'));
const single=calc('exit:1',fast), deco=single.ev.sim;
assert.equal(single.support,null);
assert.ok(deco.use.ean.deco>0 && deco.use.o2.deco>0 && deco.use.tx.in>0);
assert.ok(deco.decoMin<single.estimates.at(-1).deco);
assert.equal(deco.wps.reduce((n,w)=>n+(w.min||0),0),deco.decoMin);
assert.equal(deco.wps.at(-1).gas,'o2');
for (const g of ['ean','o2']) {
  assert.ok(deco.wps.some(w=>w.gas===g && w.text.startsWith('换')));
  assert.ok(deco.wps.every(w=>w.gas!==g || gasSuits(g,w.depth)));
  assert.ok(deco.prof.every((pt,i)=>pt[3]!==g || (gasSuits(g,pt[1]) && gasSuits(g,deco.prof[i-1][1]))));
}
assert.match(planner.html(),/data-pl="ean" checked/);
assert.match(planner.html(),/后台计算/);
assert.equal(planner.apply('final'),false); // 待计算状态不能应用旧装备
assert.match(planner.summaryHTML(planner.compute()),/再休息 12 小时/);
assert.equal(planner.apply('final'),true);
assert.equal(game.loadout.stageEAN,1); assert.equal(game.loadout.stageO2,1);
assert.ok(packUsed(game.loadout)<=16);
const target={key:'point',...point(80,-46)};
const returnPlan=calc('point',{ccr:true,target,bottom:5});
const out=returnPlan.ev.sim;
assert(!out.through && out.exits.length>1);
assert(out.exits.every(o=>!o.forward && o.prof.at(-1)[1]===0));
assert(out.exits.some(o=>o.fromDepth===46 && o.total.air>0 && o.total.tx>0));
assert.equal(out.exits.at(-1).start,out.dist);
assert(out.exits.at(-1).cns0>0);
assert(out.wps.every(w=>w.gas==='ccr'));
const round=calc('point',{...both,target,bottom:20}).ev.sim;
assert.ok(round.total.tx && round.total.ean && round.total.o2);
for (const g of ['ean','o2']) assert.equal(round.use[g].in+round.use[g].bottom,0);
assert.equal(calc('point',{o2:true,target}).ev.sim.total.ean,0);
assert.equal(calc('point',{ean:true,target}).ev.sim.total.o2,0);
calc('point',{target});
assert.equal(planner.apply('final'),true);
assert.equal(game.loadout.stageEAN+game.loadout.stageO2,0);

// 两次备气和目标潜逐次重放，核对非默认间隔、零间隔，以及时间和用气合计。
line.pts=[point(0),point(40,-70),point(730,-70),point(300)];
// OC 长路线中途已有一瓶余气，仍需两次前置运送，避免一次挂六瓶。
const middle={gas:'tx',np:point(430,-70),bar:10,L:11};
game.staged=[middle];
game.diver.cns=25;
game.restMinutes=0;
const longCruise=calc('exit:1',fast);
// 略过 100% 只提示风险，照样能配装；照计划走会抽搐时才拦下。
assert.ok(longCruise.ev.sim.cnsMax>100 && longCruise.ev.sim.oxMax<1);
assert(planner.verdict(longCruise).items.some(t=>t.includes('累积抽搐风险')));
// 同时给出能照做的办法：从哪一站开始改吸空气，CNS 降到多少、要带多少。
assert(longCruise.oxygen.some(t=>/最后上升到 \d+ m 以浅改吸开放式空气：CNS 峰值约 \d+%.*个侧挂瓶/.test(t)),longCruise.oxygen.join());
if (process.env.SHOW) console.log(longCruise.oxygen);
assert.equal(planner.apply('support:0'),true);
game.diver.cns=90;
const seizure=calc('exit:1',fast);
assert.ok(seizure.ev.sim.oxMax>=1 && !planner.apply('support:0'));
assert(planner.verdict(seizure).items.some(t=>t.includes('途中会抽搐')));
// 保持 24 m/min 巡航，从较低的残余负荷开始验证多次运送。
game.diver.cns=15;
// 侧挂瓶不占背包格后，原路线一次备气就够。把主绳延长到 820 m，才需要分两次运送。
const shortLine=line.pts;
line.pts=[...shortLine.slice(0,2),point(820,-70),shortLine[3]];
game.staged=[{...middle,np:point(600,-70)}];
for (const interval of [0,45,720]) {
  game.restMinutes=interval;
  const r=calc('exit:1',fast);
  assert.equal(r.error,'');
  assert.ok(r.support.steps.length>=2);
  assert.equal(r.runs.length,r.support.steps.length+1);
  assert.equal(r.rest,interval*r.support.steps.length);
  assert.equal(r.minutes,r.runs.reduce((sum,x)=>sum+x.sim.t,0));
  assert.equal(r.estimates[0].elapsed,r.minutes+r.rest);
  assert.equal(r.estimates[1].extra,360); assert.equal(r.estimates[2].extra,720);
  assert.ok(r.estimates[3].plain);
  for (const g in r.total) assert.equal(r.total[g],r.runs.reduce((sum,x)=>sum+x.sim.total[g],0));
  let body=game.diver;
  for (const [i,run] of r.runs.entries()) {
    const k=r.support.steps[i];
    const route=k?[...r.route.filter(v=>v.s<k.at.s),k.at]:r.route;
    const replay=planner.simulate(route,run.p,body.T,body.cns);
    assert.deepEqual([...run.sim.T],[...replay.T]);
    assert.equal(run.sim.cns0,body.cns); assert.equal(run.sim.cns,replay.cns);
    if (k) {
      assert.equal(run.p.bottom,2);
      assert.ok(k.n+Object.values(k.ownCarry).reduce((a,b)=>a+b,0)<=run.cap);
      assert.ok(k.n+k.ownCarry[k.g]<=4);
      body=restedBody(replay.T,replay.cns,interval);
    }
  }
  const first=r.support.steps[0];
  assert.match(planner.gasHTML(r),/备气 2/);
  assert.equal(planner.apply('final'),false);
  assert.equal(planner.apply('support:0'),true);
  assert.ok(packUsed(game.loadout)<=16);
  assert.equal(game.loadout[GAS_TANK_ITEM[first.g]],first.ownCarry[first.g]+first.n);
  assert.equal(planner.markerFor(0).y,first.at.y);
  assert.equal(planner.activeFor(0).label,'备气潜水');
}
line.pts=shortLine;
game.staged=Array.from({length:10},()=>({gas:'air',np:point(-100),bar:120,L:11}));
game.staged.push(middle);
const full=calc('exit:1',fast);
assert.ok(full.support.steps.length > 0 && Number.isFinite(full.support.dives));
assert.equal(planner.apply('support:0'),true);
game.staged=[{gas:'ean',np:point(12,-28),bar:207,L:11}];
assert.equal(calc('exit:1',fast).ev.rows.ean.caveL,207*11);
game.staged=[]; delete game.restMinutes;
const saved=game.diver.T;
game.diver.T=Deco.tissues(); Deco.step(game.diver.T,50,20);
const loaded=calc('exit:1',fast);
assert.equal(loaded.runs[0].sim.low,Deco.ceilGF(game.diver.T,.4));
assert.ok(loaded.runs[0].sim.low>0);
assert.equal(planner.verdict(loaded).cls,'bad');
game.diver.T=saved; game.diver.cns=0;
line.pts=[point(0),point(40,-46),point(850,-46),point(300)];
const record={time:600,end:{kind:'surface'},p:[],vFin:12,vDpv:26,sacFin:24,sacDpv:14,sacMove:20};
records.load({list:[record]});
const fin=calc().ev, motor=calc('exit:1',{dpv:true}).ev;
assert.equal(fin.p.vh,12); assert.equal(motor.p.vh,26);
assert.equal(fin.p.sac,24); assert.equal(motor.p.sac,14);
assert.ok(motor.sim.t<fin.sim.t);
assert.deepEqual([...game.diver.T],original);
console.log('Planner: routes, legacy picks, gas switches, staging, sequential recovery, gear and measured rates passed');
