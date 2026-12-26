// 不开浏览器核对动物的去处：固定路线是否撞岩、规则里点名的地方是否都找得到路。node ocean/tools/check_life.cjs
const {load, root} = require('./lib.cjs'), fs = require('fs'), path = require('path'), vm = require('vm'), {W, ctx} = load(['ocean/src/27_sea_map.js']);
vm.runInContext('var SEA_SEED = 7170419;', ctx); const w = ctx.X.seaWorld(W.height); W.setup(w.prims, w.seed, w.bounds);
const src = f => fs.readFileSync(path.join(root, 'ocean/src', f), 'utf8'), fauna = src('44_sea_fauna.js');
(async () => {
const THREE = await import(require('url').pathToFileURL(path.join(root, 'assets/lib/three.module.min.js')).href);
vm.runInContext((fauna.slice(fauna.indexOf('const SEA_SCHOOLS'), fauna.indexOf('const SeaFauna')) + src('43_sea_habitat.js')).replace(/^const /gm, 'var '), ctx);
Object.assign(ctx, {THREE, WF: W, SeaModels: {has: () => true}, game: {}, SEA_EDITION: ''}); vm.runInContext(src('43_sea_wild.js').replace('const SeaWild', 'var SeaWild').replace('return { sync,', 'return { settle, sync,'), ctx);
let bad = 0;
for (const c of [...ctx.SEA_CRUISERS, ...ctx.SEA_SCHOOLS.filter(s => s.path)]) {
  const k = new THREE.CatmullRomCurve3(c.path.map(p => new THREE.Vector3(...p)), true, 'centripetal'); let m = 1e9, at; for (let i = 0; i < 80; i++) { const p = k.getPoint(i / 80), f = W.field(p.x, p.y, p.z); if (f < m) { m = f; at = p; } }
  const need = {whale: 6, whaleshark: 5, manta: 1.8}[c.m] || .5; if (m < need) { bad++; console.log('路线太近', c.m, m.toFixed(1), at.toArray().map(v => v | 0).join()); }
}
for (const s of ctx.SEA_SCHOOLS.filter(s => s.at)) { const f = W.field(...s.at), need = s.radius ? s.radius * .9 : 1.4; if (f < need) { bad++; console.log('鱼群太近', s.m, s.at.join(), f.toFixed(1)); } }
ctx.SEA_RANGERS.forEach((r, k) => { if (!r.at) return; const z = vm.runInContext('SEA_ZONES', ctx).find(z => z.id === r.at); if (!z || !ctx.SeaWild.settle(r, z.x, z.z, ctx.X.mulberry32(9100 + k * 77), 60 + r.r * .5)) { bad++; console.log('找不到住处', r.m, r.at); } });
// 规则安排出来的每一条路：沿途离岩石够不够远，深水动物脚下够不够深
const ROOM = {sperm: 9, whaleshark: 5, tiger: 1.6, manta: 1.8, hammerhead: 1.4}, n = {};
for (const r of ctx.SeaWild.rangers()) {
  n[r.m] = (n[r.m] || 0) + 1; const k = new THREE.CatmullRomCurve3(r.path.map(p => new THREE.Vector3(...p)), true, 'centripetal'); let m = 1e9, shallow = -1e9, at;
  for (let i = 0; i < 90; i++) { const p = k.getPoint(i / 90), f = W.field(p.x, p.y, p.z); shallow = Math.max(shallow, W.height(p.x, p.z)); if (f < m) { m = f; at = p; } }
  if (m < (ROOM[r.m] || .6) || r.m === 'sperm' && shallow > -90) { bad++; console.log('规则路线不妥', r.m, r.at || '随机', '最近', m.toFixed(1), at.toArray().map(v => v | 0).join(), '沿途最浅海床', shallow | 0); }
} console.log('全图巡游', JSON.stringify(n), '问题', bad);
})();
