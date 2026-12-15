// node tools/test_lights.js — 用固定随机序列比较不同电量和帧率下的灯光。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');
const math = Object.create(Math);
let seed;
math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
const Diver = vm.runInNewContext(read('60_player.js') + '\nDiver', {
  Math: math,
  clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp: (a, b, k) => a + (b - a) * k,
  smooth(a, b, v) {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
});
const d = Object.create(Diver.prototype);
function sample(kind, battery, fps) {
  seed = 1;
  d.light = { bat: [battery, battery, battery], backupIdx: 1 };
  d.dpvBat = battery;
  const values = Array.from({length: fps * 60}, () => d.lampOutput(kind, 1 / fps));
  const peak = Math.max(...values);
  const dips = values.filter((v, i) => v < peak && (!i || values[i - 1] === peak)).length;
  const dark = values.filter(v => !v).length / fps;
  const dim = values.filter(v => v < peak).length / fps;
  if (kind !== 'backup') assert.ok(values.every(v => v === 0 || v * 170 > 60));
  return {peak, dips, dark, dim};
}
for (const kind of ['primary', 'dpv', 'backup']) {
  assert.deepEqual(sample(kind, 20, 60), {peak:1, dips:0, dark:0, dim:0});
  assert.equal(sample(kind, 0, 60).dark, 60);
  const a = sample(kind, 19, 60), b = sample(kind, 10, 60), c = sample(kind, 1, 60);
  assert.ok(1 > a.peak && a.peak > b.peak && b.peak > c.peak);
  assert.ok(0 < a.dips && a.dips < b.dips && b.dips < c.dips);
  assert.ok(a.dim < b.dim && b.dim < c.dim && a.dark === 0 && c.dark > b.dark);
  for (const fps of [30, 120]) {
    const other = sample(kind, 1, fps);
    assert.ok(Math.abs(c.dark - other.dark) < .5 && Math.abs(c.dips - other.dips) <= 1);
  }
}
d.light = {bat:[100, 1, 100], backupIdx:1};
assert.equal(d.lampOutput('backup', .03), 0);
d.light.backupIdx = 2;
assert.equal(d.lampOutput('backup', .03), 1);
d.dpvBat = 1;
assert.equal(d.lampOutput('dpv', .03), 0);
d.dpvBat = 100;
assert.equal(d.lampOutput('dpv', .03), 1);
assert.equal(d.lampOutput('off', .03), 0);
console.log('Lights: threshold, dimming, dropouts, FPS, switching and replacement passed');
