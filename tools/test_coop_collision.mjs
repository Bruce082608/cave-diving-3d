// node tools/test_coop_collision.mjs — 用游戏自带的 THREE 和实际移动代码，无浏览器/网络。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = file => readFileSync(new URL(`../src/${file}.js`, import.meta.url), 'utf8');
const lib = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + lib.toString('base64'));
const v = (...xyz) => new THREE.Vector3(...xyz);
const ids = ['me','a','b'], peers = new Map();
const coop = {started:true, room:{me:'me',members:ids.map(id => ({id}))}, trip:{ids}, peers};
const game = {coop, state:'diving', clockMinutes:0, keys:{}};
const sh = {origin:v(), u:v(1,0,0), v:v(0,0,1), front:-5.28, jumpV:-.28, stand:v(0,2,0), yaw:0, cen:{id:0}};
const WF = {field:() => 10};
const noop = () => {};
const {sweep, Diver, Dock, CoopRules, CoopTrade} = vm.runInNewContext([
  src('10_boot').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  src('60_player'), src('61_attitude'), src('78_dock'), src('79_coop_collision'),
  src('79_coop_rules'), src('79_coop_trade'),
  '({sweep:CoopCollision.sweep, Diver, Dock, CoopRules, CoopTrade})'
].join('\n'), {
  THREE, game, WF, SETTINGS:{autoLevel:false}, Colliders:{resolve:() => null}, performance:{now:() => 4000},
  DIFF:() => ({id:game.difficulty||'normal'}), buoyReal:() => false, Coop:coop, shores:[sh],
  traceField:(_o,_r,len)=>len, UI:{toast:noop},
  $:() => ({add:noop, animate:noop, style:{}, dataset:{}, _minute:0, firstElementChild:{}}), Option:class {},
  applyDesktopLook:noop, prepareDiveView:noop, resetDesktopLook:noop, lockPointer:noop,
  camera:{position:v(),rotation:new THREE.Euler()}, touch:{f:0,s:0}, K:noop, IS_TOUCH:false
});
const close = (a,b) => assert(Math.abs(a-b) < 1e-6, `${a} != ${b}`);
const fwd = v(0,0,-1), z = n => v(0,0,n);
function peer(p = [0,0,0], f = [0,0,1], extra = {}) {
  return {state:game.state, at:3990, p, f, ...extra};
}
function swim(from, to, dir = fwd) {
  const velocity = to.clone().sub(from);
  return {hit:sweep(from, to, dir, velocity), pos:to, velocity};
}

// 正面、追尾、倒游时自己的蛙鞋、竖井，以及两条轴线中间相撞（不能只测端点）。
peers.set('a', peer());
game.difficulty='casual';
close(swim(z(30),z(-30)).pos.z,.64);
game.difficulty='normal';
let r = swim(z(30), z(-30));
assert(r.hit); close(r.pos.z,.76); close(r.velocity.length(),0);
assert(!swim(r.pos,z(2)).hit);
peers.set('a', peer([0,0,0],[0,0,-1]));
close(swim(z(10),z(-10)).pos.z,2.41);
close(swim(z(-10),z(10)).pos.z,-2.41);
peers.set('a', peer([0,0,0],[0,-1,0]));
close(swim(v(0,8,0),v(0,-8,0),v(0,-1,0)).pos.y,2.41);
peers.set('a', peer([.825,0,0],[1,0,0]));
r = swim(v(0,5,-.825),v(0,-5,-.825));
close(r.pos.y,.76); close(r.velocity.y,0);

// 保留切向位移与速度；后面的障碍先出现在 Map 中也必须先碰到最近的队友。
peers.set('a', peer());
r = swim(z(.76),v(.4,0,.2));
close(r.pos.x,.4); close(r.velocity.x,.4); close(r.pos.z,.76); close(r.velocity.z,0);
assert(!swim(v(.8,0,3),v(.8,0,-4)).hit);
peers.set('b', peer([0,0,3]));
close(swim(z(5),z(-6)).pos.z,3.76);
peers.set('b', peer([1,0,.76]));
r = swim(z(.76),v(2,0,-1));
close(r.pos.x,.24); close(r.pos.z,.76); close(r.velocity.length(),0);
peers.delete('b');
// 网络抖动造成重叠时不推静止者，不许继续深入，但可退让、从完全重合处脱开。
close(swim(z(.6),z(.6)).pos.z,.6);
close(swim(z(.6),z(-2)).pos.z,.6);
assert(!swim(z(.6),z(2)).hit);
peers.set('a', peer([0,0,0],[0,0,-1]));
assert(!swim(z(0),z(3)).hit);
assert(!swim(z(1),z(3)).hit);
close(swim(z(1),z(-3)).pos.z,1);
r = swim(v(.05,0,1),v(.05,0,-3));
assert(r.hit && r.pos.z > .9 && r.pos.x > .05);

// 只认当前房间、同状态、仍在渲染有效期内的快照；不依赖远端时钟。
for (const [id,p] of [['me',peer()],['gone',peer()],['a',peer(undefined,undefined,{at:2000})],
  ['a',peer(undefined,undefined,{at:NaN})],['a',peer(undefined,undefined,{state:'entering'})]]) {
  peers.clear(); peers.set(id,p);
  assert(!swim(z(5),z(-5)).hit);
}
peers.set('a',peer());
coop.detached = true;
assert(!swim(z(5),z(-5)).hit);
coop.detached = false;

// 实际 Diver.update：单机无影响，联机撞人不累计穿越距离，也不会沿队友滑进岩壁。
const d = game.diver = new Diver();
const step = () => d.update(.1,{f:0,s:0,u:0},{openness:10,silt:0,squeeze:0});
peers.set('a',peer([0,-5,0]));
d.pos.set(0,-5,3); d.vel.set(0,0,-100); step();
close(d.pos.z,.76); close(d.speed,0); close(d.dist,2.24);
game.coop = null;
d.vel.set(0,0,-100); step(); assert(d.pos.z < -5);
game.coop = coop;
WF.field = x => .42 + x;
peers.set('a',peer([.45,-5,0]));
d.pos.set(0,-5,.7); d.vel.set(0,0,-5); step();
close(d.pos.x,0); close(d.pos.z,.7); close(d.speed,0);

// 实际平台：有人挡住时停步，对方起跳后可沿原通道走到跳水点，桌沿仍有效。
Dock.enter(0,false);
d.yaw = 0; d.pos.set(-1,2,-.28); game.keys.fwd = true;
peers.set('a',peer([-3,2,-.28]));
Dock.update(3); close(d.pos.x,-2.36);
peers.get('a').state = 'entering';
Dock.update(3); assert.equal(Dock.target(),'jump');
d.pos.set(-2,2,-.48); peers.set('a',peer([-2.6,2,-.18]));
Dock.update(.1); close(d.pos.z,-.48); close(d.pos.x,-2);
for (const state of ['entering','exiting','surface']) {
  game.state = state; peers.set('a',peer());
  assert(!swim(z(4),z(-4)).hit && !sweep(z(4),z(-4)));
}
console.log('OK: capsule sweeps, sliding, overlap, peer lifecycle, Diver.update, Dock.update, transitions');

// 瞬时断流不能沿过期坐标拉人或允许交接。恢复后可以继续，超时、上岸或断线则松手。
game.state='diving';
const lead=peer([0,-5,2],[0,0,-1],{at:3100,towTo:'me',towLead:true,dpv:true,jet:true});
peers.set('a',lead);
d.pos.set(0,-5,0); d.vel.setScalar(0);
const follow=()=>{ d.tow={id:'a',lead:false,active:false,until:18000}; };
follow();
assert(!CoopRules.fresh(lead,4000));
CoopTrade.pull(.1); assert.equal(d.tow?.active,false); close(d.vel.length(),0);
lead.at=3990; CoopTrade.pull(.1);
assert(d.tow?.active); close(d.vel.length(),0);
lead.p[2]=3; CoopTrade.pull(.1); assert(d.vel.z>0);
lead.at=3000; d.vel.setScalar(0);
CoopTrade.pull(.1); assert(d.tow?.active); close(d.vel.length(),0);
lead.at=2200; CoopTrade.pull(.1); assert.equal(d.tow,null);
follow(); lead.at=3100; lead.state='shore'; CoopTrade.pull(.1); assert.equal(d.tow,null);
follow(); lead.state='diving'; coop.detached=true; CoopTrade.pull(.1); assert.equal(d.tow,null);
console.log('OK: brief pose gap, no stale tow force, recovery, timeout and disconnect');
