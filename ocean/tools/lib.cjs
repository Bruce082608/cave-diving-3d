// Node 里跑海域的距离场和地图定义，不开浏览器。
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib');
const root = path.join(__dirname, '../..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
function load(extra = []) {
  const ctx = vm.createContext({console, Math, Int16Array, Uint8Array, Float32Array, performance});
  const boot = read('src/10_boot.js').replace(/\r/g, ''), at = boot.indexOf('const clamp'), end = boot.indexOf('const nextFrame');
  const gen = read('src/25_worldgen.js').replace(/\r/g, ''), room = gen.slice(gen.indexOf('function addRoomPrimitive'), gen.indexOf('function generateWorld'));
  const src = ['let SEA = null;', boot.slice(at, end), read('src/20_worldcode.js'), read('ocean/src/21_sea_world.js'), room, ...extra.map(read)].join('\n');
  vm.runInContext(src + '\n;globalThis.X={WORLD_CODE,SEA_CODE,mulberry32,smooth,lerp,clamp' + (extra.length ? ',seaWorld' : '') + '};', ctx);
  const raw = zlib.inflateSync(fs.readFileSync(path.join(root, 'ocean/assets/terrain.bin')));
  const n = raw.readInt32LE(0), heights = new Int16Array(n * n);
  for (let j = 0, o = 0; j < n; j++) { let v = 0; for (let i = 0; i < n; i++, o++) { v = (v + raw.readInt16LE(16 + o * 2)) << 16 >> 16; heights[o] = v; } }
  const masks = new Uint8Array(raw.subarray(16 + n * n * 2));
  const W = ctx.X.SEA_CODE(ctx.X.WORLD_CODE());
  W.load(heights, masks);
  return {...ctx.X, W, heights, masks, ctx};
}
module.exports = {load, root};
