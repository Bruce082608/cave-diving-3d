// node tools/test_deco.js — 直接使用游戏源码，无浏览器依赖。
const assert = require('node:assert/strict');
const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../src/60_player.js'), 'utf8');
const { Deco, GASES, GF_HI, CCR, densityAt } = require('node:vm').runInNewContext(source + '\n;({ Deco, GASES, GF_HI, CCR, densityAt })', {
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const T = Deco.tissues(), base = (1.013 - .0627) * .79;
near(T[0], base);
near(densityAt(GASES.tx,0),.62886);
assert.ok(densityAt(GASES.tx,60)>4 && densityAt(GASES.tx,60)<4.5);
assert.ok(T.slice(16).every(x => x === 0));
const old = Array(16).fill(1.2);
assert.deepEqual([...Deco.tissues(old)], old.concat(Array(16).fill(0)));
const dry = 5.013 - .0627;
Deco.step(T, 40, 1.51, GASES.tx);
near(T[16], dry * .60 / 2);
near(T[0], base + (dry * .28 - base) * (1 - 2 ** (-1.51 / 4)));
const before = T.slice();
Deco.step(T, 0, 1.51);
near(T[16], before[16] / 2);
near(T[0], base + (before[0] - base) * 2 ** (-1.51 / 4));
near(Deco.limit(0, 1, 2, .85), (3 - .85 * (1.2599 + 2 * 1.7424) / 3) / (.85 * 3 / (.505 + 2 * .4245) + .15));
assert.deepEqual([...Deco.tissues(JSON.parse(JSON.stringify([...T])))], [...T]);
for (const [gas, depth] of [[GASES.air, 25], [GASES.tx, 50], [GASES.deep, 110], [GASES.air, 30]]) {
  const state = gas === GASES.air && depth === 30 ? T.slice() : Deco.tissues();
  const ndl = Deco.ndl(state, depth, gas);
  assert.ok(ndl > 0 && ndl < 999);
  Deco.step(state, depth, ndl - .002, gas);
  assert.equal(Deco.ceilGF(state, GF_HI), 0);
  Deco.step(state, depth, .004, gas);
  assert.ok(Deco.ceilGF(state, GF_HI) > 0);
  Deco.step(state, depth, 10, gas);
  const copy = state.slice();
  const plan = Deco.plan(state, depth, 0, gas);
  assert.ok(plan.tts > 0 && plan.firstStop > 0);
  assert.deepEqual(state, copy);
  if (!gas.fHe && depth === 25) assert.ok(state.slice(16).every(x => x === 0));
}
console.log('Deco: air, trimix, switching, tissue weighting, NDL, prediction and save migration passed');
// 即使传入的是深处采样的回路，后续每段和 NDL 都要按新深度、新设定点计算。
const loop=CCR.create('tx',1.2), bottom=CCR.mix(loop,60), mid=CCR.mix(loop,30);
near(mid.po2,1.2); near(bottom.po2,1.2);
assert.ok(mid.fO2>bottom.fO2);
const inert=4.013-.0627-1.2, fresh=Deco.tissues();
Deco.step(fresh,30,1.51,bottom);
near(fresh[16],inert*(.60/.90)/2);
near(fresh[0],base+(inert*(.30/.90)-base)*(1-2**(-1.51/4)));
const ndl=Deco.ndl(fresh,30,bottom);
assert.ok(ndl>0 && ndl<999);
Deco.step(fresh,30,ndl-.002,bottom);
near(Deco.ceilGF(fresh,GF_HI),0);
Deco.step(fresh,30,.004,bottom);
assert.ok(Deco.ceilGF(fresh,GF_HI)>0);
Deco.step(fresh,60,15,bottom);
const beforePlan=fresh.slice();
const dynamic=Deco.plan(fresh,60,0,bottom);
const frozen=Deco.plan(fresh,60,0,{...bottom,loop:null});
assert.ok(dynamic.tts<frozen.tts && dynamic.firstStop>0);
assert.deepEqual(fresh,beforePlan);
loop.sp=1;
near(Deco.inspired(30,bottom).ph,(inert+.2)*.60/.90);
assert.ok(CCR.mix(loop,0).po2<=1.013 && Deco.inspired(0,bottom).pn>=0);
console.log('PASS: CCR partial pressures, setpoint, dynamic ascent vs frozen fraction, NDL');
