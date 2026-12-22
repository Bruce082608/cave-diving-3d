// node tools/test_attitude.mjs — 直接使用游戏 THREE、Diver、地图生成器和窄洞查询，无需浏览器。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const lib = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + lib.toString('base64'));
const game = { state: 'diving', difficulty: 'real' }, SETTINGS = { autoLevel: true };
const boot = src('10_boot.js');
const { mountOf, Attitude: A, Diver, WF, generateWorld, WORLD_CODE, squeezeAt } = vm.runInNewContext([
  boot.match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  boot.match(/const DIFFICULTIES = [\s\S]+?(?=const buoyReal)/)[0],
  src('20_worldcode.js'), src('25_worldgen.js'), src('60_player.js'), src('61_attitude.js'),
  src('80_main.js').match(/function squeezeAt\(p\) [\s\S]+?\n}/)[0],
  '({mountOf,Attitude,Diver,WF,generateWorld,WORLD_CODE,squeezeAt})'
].join('\n'), { THREE, game, SETTINGS, buoyReal:()=>true, Colliders:{resolve:()=>null} });
const vec = () => new THREE.Vector3(), quat = () => new THREE.Quaternion();
const near = (a, b, eps = 1e-6) => assert(Math.abs(a - b) < eps, `${a} != ${b}`);
const fresh = (stage = 0, layout) => {
  const d = game.diver = new Diver({ stage, bat: 0, glow: 0, reel: 0 }, layout);
  A.reset(d);
  return d;
};
function run(d, frames, inp = {}, env = {}, hz = 60) {
  for (let i = 0; i < frames; i++) {
    d.realTime += 1 / hz;
    assert(A.update(d, inp, env, 1 / hz));
  }
}
let d = fresh();
for (const [state, observer, difficulty] of [['shore', null, 'real'], ['entering', null, 'normal'],
  ['exiting', null, 'real'], ['diving', {}, 'normal'], ['diving', null, 'casual']]) {
  Object.assign(game, { state, observer, difficulty });
  assert(!A.active(d) && !A.look(d, 1, 1) && !A.update(d, { roll: 1 }, {}, 0.1));
  near(A.up(d, vec()).y, 1); near(d.roll, 0);
}
game.difficulty = 'real';
assert(A.active(d));
// 连续过两个极点：相机无跳转，罗盘仍沿实际水平投影，身体可再翻回来。
let previous = A.camera(d, quat());
for (let i = 0; i < 240; i++) {
  A.look(d, 0, Math.PI / 120); run(d, 1);
  const current = A.camera(d, quat());
  assert(previous.angleTo(current) < 0.03);
  previous = current;
  const f = A.forward(d, vec());
  near(f.y, Math.sin(d.pitch)); near(f.x, -Math.sin(d.yaw) * Math.cos(d.pitch));
  if (i === 119) assert(A.up(d, vec()).y < -0.99);
}
run(d, 100); near(A.forward(d, vec()).z, -1); near(A.up(d, vec()).y, 1);
for (const hz of [30, 60, 144]) {
  d = fresh(); run(d, 4 * hz, { roll: 1 }, {}, hz); run(d, hz * 2, { level: true }, {}, hz);
  near(d.roll, 6.6 - 2 * Math.PI); near(A.apparentRoll(d), d.roll);
}
// 左滚 90° 后向左转应朝世界下方；上移指向世界左方。
d = fresh(); run(d, 60, { roll: Math.PI / 3.3 }); run(d, 120);
near(A.right(d, vec()).y, 1); near(A.up(d, vec()).x, -1);
A.look(d, 0.6, 0); run(d, 1);
assert(d.vp < 0 && d.vp > d.pitch);
run(d, 80); near(A.forward(d, vec()).y, -Math.sin(0.6));
A.camera(d, quat()).identity(); near(A.camera(d, quat()).angleTo(quat()), 1.658, 0.01);
A.look(d, 2, 2); d.yaw = 0.52; d.pitch = -0.6; A.reset(d); run(d, 60);
near(d.roll, 0); near(d.vy, 0.52); near(d.vp, -0.6);
game.difficulty = 'normal';
run(d, 35, { roll: -1 }); run(d, 300, {}, { squeeze: 1 }); assert(d.roll < -0.9);
SETTINGS.autoLevel = false; run(d, 300); assert(d.roll < -0.9);
run(d, 150, { level: true }); near(d.roll, 0, 0.001);
SETTINGS.autoLevel = true; run(d, 35, { roll: 1 }); run(d, 400); near(d.roll, 0, 0.001);
// 左右肋侧挂位、耗气、换位、摘瓶；持续失衡只形成有限倾斜。
game.difficulty = 'real';
d = fresh(2, [0, 1].map(y => ({ type: 'stage', x: -1, y })));
run(d, 100); near(d.roll, 0);
d.worn[1].tankRef.bar = 15; run(d, 300); assert(d.roll > 0.04 && d.roll < 0.14);
const settled = d.roll; run(d, 1500); near(d.roll, settled, 1e-5);
mountOf.set(d.worn[0].tankRef, 1); mountOf.set(d.worn[1].tankRef, 0); run(d, 300); near(d.roll, -settled, 1e-5);
d.detachTank(1); run(d, 300); assert(d.roll > 0 && d.roll < settled);
d = fresh(); d.dpvThrust = 1; run(d, 60); near(d.roll, 0);
for (let i = 0; i < 18; i++) { A.look(d, 0.03, 0); run(d, 1); }
assert(d.roll > 0.04 && d.roll < 0.15);
for (const side of [-1, 1]) {
  d = fresh(); d.impact = 1.5; d.touchN = vec().set(side, 0, 0); run(d, 100);
  const tilt = d.roll; assert(side * tilt < -0.03 && Math.abs(tilt) < 0.1);
  run(d, 300); near(d.roll, tilt);
}
d = fresh(); d.narc = 1.6; d.vertigo = 0.6; run(d, 30);
assert(d.yaw > d.vy && d.vy > 0 && Math.abs(d.roll) < 0.03);

// 同一入口两种装备：空肩能过，重装需侧身；顶住后保留退路、横移和原地旋转。
const slot = { hs: 1, pts: [0, -5].map(z => ({ x: 0, y: 0, z, r: 0.75, hs: 1 })) };
game.difficulty = 'normal';
d = fresh(); assert(!A.squeeze(d, slot, 0.85).blocked);
d = fresh(4); const blocked = A.squeeze(d, slot, 0.85);
assert(blocked.blocked && blocked.advice.includes('侧身'));
d.vel.set(0.2, 0.1, -1); A.limit(d, blocked); near(d.vel.z, 0); near(d.vel.x, 0.2);
d.vel.set(0, 0, 0.4); A.limit(d, blocked); near(d.vel.z, 0.4);
assert.equal(A.squeeze(d, null, 0), null);
d.pos.z = -5; const other = A.squeeze(d, slot, 0.85); A.limit(d, other); near(d.vel.z, 0);
d.pitch = Math.PI / 2; A.reset(d); assert(A.squeeze(d, slot, 1).advice.includes('对正'));

// 真实地图：沿每条窄道双向逐段采样，在局部切线和提示的滚角上，重装也能通过。
// 零初始滚角试算之后，仅通过正常按键调整，不写四元数或直接写 roll。
let passages = 0, samples = 0, stops = 0;
const kinds = new Set();
for (const seed of [2617, 2601, 123, 267, 54264, 726]) {
  const world = game.world = generateWorld(seed, WORLD_CODE());
  WF.setup(world.prims, seed, world.bounds);
  d = game.diver = new Diver({ stage: 4, dpv: 1, ccr: 1, bat: 0, glow: 0, reel: 0 });
  assert(d.hasDpv && d.hasCCR && d.stages === 4);
  for (const sq of world.squeezes) {
    const pts = sq.pts; kinds.add(sq.kind); passages++;
    if (sq.kind === 'hiddenAbyss' || sq.kind === 'needle') {
      const at = depth => {
        const i = pts.findIndex(p=>p.y <= -depth), a=pts[i-1], b=pts[i];
        return vec().copy(a).lerp(b,(-depth-a.y)/(b.y-a.y));
      };
      // 低画质仍要给 28 cm 碰撞半径留出横移、网格误差和转身余量。
      for (let j=1;j<pts.length;j++) for (let k=0;k<20;k++) {
        const center=vec().copy(pts[j-1]).lerp(pts[j],k/20);
        for (const side of [0,.24,-.24]) {
          assert(WF.field(center.x+side,center.y,center.z)>.285,seed+' '+sq.name+' x '+j);
          assert(WF.field(center.x,center.y,center.z+side)>.285,seed+' '+sq.name+' z '+j);
        }
      }
      // 用真实潜水员和碰撞场逐帧游过卡口，来回两次。只控制姿态、浮力和蹬蹼，不改位移。
      const pit=sq.kind==='hiddenAbyss';
      const heavy=d;
      for (const sign of [1,-1]) {
        game.difficulty='real';
        d=game.diver=new Diver({stage:4,ccr:1,diluent:'deep'});
        d.pos.copy(at(pit?155:136)); d.pos.x+=.23;
        d.lastDepth=d.depth;
        const start=d.pos.y;
        for(let frame=0;frame<400 && (start-d.pos.y)*sign<1.25;frame++) {
          const hit=squeezeAt(d.pos), fit=A.squeeze(d,sq,1);
          const dir=fit.axis.clone().multiplyScalar(sign);
          d.yaw=Math.atan2(-dir.x,-dir.z); d.pitch=Math.asin(dir.y);
          const state=A.reset(d);
          state.body.multiply(new THREE.Quaternion().setFromAxisAngle(vec().set(0,0,1),A.squeeze(d,sq,1).turn));
          d.bcd=4.6*(1.013+d.depth/10)-4.2;
          d.update(1/30,{f:1,s:0,u:0,squeeze:hit.k},{squeeze:hit.k,passage:hit.sq,silt:0});
          assert(WF.field(...d.pos.toArray())>.26);
        }
        assert((start-d.pos.y)*sign>=1.25,seed+' '+sq.name+' stuck '+sign);
      }
      d=game.diver=heavy;
      assert.equal(squeezeAt(at(pit?155:136)).sq,sq);
      // 已进入洞厅的同一段中心线，偏离井轴和重装横身均不得再受窄洞限制。
      for (const depth of pit?[166.5,168,170,172]:[139.25,139.5]) {
        for (const dx of [0,.35,-.35]) {
          d.pos.copy(at(depth)); d.pos.x+=dx;
          assert(WF.field(d.pos.x,d.pos.y,d.pos.z)>.42);
          const hit=squeezeAt(d.pos);
          assert.equal(hit.k,0,`${seed} ${sq.name} ${depth}m dx=${dx}`);
          assert.equal(A.squeeze(d,hit.sq,hit.k),null);
        }
      }
    }
    for (let i = 1; i < pts.length; i++) for (const t of [0.1, 0.5, 0.9]) {
      d.pos.copy(pts[i - 1]).lerp(pts[i], t);
      const hit = squeezeAt(d.pos);
      if (!hit.sq || hit.sq !== sq || hit.k < 0.34) continue;
      assert(WF.field(d.pos.x, d.pos.y, d.pos.z) > 0.28);
      for (const sign of [-1, 1]) {
        game.difficulty = sign < 0 ? 'normal' : 'real';
        const dir = vec().subVectors(pts[i], pts[i - 1]).normalize().multiplyScalar(sign);
        d.yaw = Math.atan2(-dir.x, -dir.z); d.pitch = Math.asin(dir.y); A.reset(d);
        let fit = A.squeeze(d, sq, hit.k);
        near(fit.alignment, 1); near(fit.axis.dot(fit.narrow), 0);
        assert(Math.abs(fit.turn) <= Math.PI / 2);
        if (sign > 0) assert.equal(fit.advice, '');
        if (fit.blocked) {
          stops++;
          if (sign < 0) assert(fit.advice.includes(fit.turn > 0 ? '左' : '右'));
        }
        const env = { squeeze: hit.k };
        run(d, 30, { roll: fit.turn / 1.65 }, env, 30); run(d, 30, {}, env, 30);
        fit = A.squeeze(d, sq, hit.k);
        assert(!fit.blocked && fit.progress > 0.95, `${seed} ${sq.name} ${i} ${sign} ${fit.progress}`);
        samples++;
      }
    }
  }
}
assert(stops > 0 && samples > 100 && kinds.has('needle') && kinds.has('hiddenAbyss') && kinds.has('fissure'));
console.log(`Attitude OK: ${passages} passages, ${samples} directional samples, ${stops} initial blocks corrected`);
