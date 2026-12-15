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
  .replace('return { html, onChange', 'return { compute:calculate, apply, html, onChange');
const {planner,records,Deco,packUsed} = vm.runInNewContext([
  math,read('60_player.js'),read('74_dive_records.js'),read('77_nav.js'),read('77_plan_map.js'),source,
  '({planner:DivePlanner,records:DiveRecords,Deco,packUsed})'
].join('\n'),{game,console,THREE:{Vector3:class {}},WF:{field:()=>1},discoveredCenotes:()=>cenotes,DIFF:()=>({id:'normal'}),$:id=>['pcRoute','logPage'].includes(id)?{addEventListener(){}}:null});
game.diver.T = Deco.tissues();
const original = [...game.diver.T];
const calc = (key='exit:1',options={}) => {
  planner.load({S:{cen:0,target:{key,...point(300)},...options}});
  const r=planner.compute();
  assert.equal(r.err,undefined);
  assert.ok(r.ev.sim.T.every(Number.isFinite));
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
assert.ok(far.support && far.ev.preTotal>0);
assert.ok(far.support.steps.every(k=>!k.own.sim.through && k.own.sim.wps.some(w=>w.text==='开始返程')));
for(const step of far.support.steps.filter(k=>Number.isFinite(k.dives))) {
  planner.apply('support:'+step.g);
  assert.ok(packUsed(game.loadout)<=16);
  assert.equal(game.loadout[{air:'stage',tx:'stageTx',deep:'stageDeep'}[step.g]],step.ownCarry[step.g]+Math.min(step.n,step.perDive));
}
const record={time:600,end:{kind:'surface'},p:[],vFin:12,vDpv:26,sacFin:24,sacDpv:14,sacMove:20};
records.load({list:[record]});
const fin=calc().ev, motor=calc('exit:1',{dpv:true}).ev;
assert.equal(fin.p.vh,12); assert.equal(motor.p.vh,26);
assert.equal(fin.p.sac,24); assert.equal(motor.p.sac,14);
assert.ok(motor.sim.t<fin.sim.t);
assert.deepEqual([...game.diver.T],original);
console.log('Planner: transit, return, legacy picks, disconnected exits, staging and measured rates passed');
