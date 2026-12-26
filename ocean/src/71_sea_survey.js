// =====================================================================
//  帕劳 · 海床测绘：在开阔水域游过，身边一带的海床就算测过
//  完全由已探索的水域推算，不另外存档，也不占联机流量：旧存档和共探里早就游过的地方会自动补上。
//  洞道仍按原来的探索度计算，这里只管露天的海床。每片有名字的海域单独计完成度，整片海太大，不拿它当目标。
// =====================================================================
const SeaSurvey = (() => {
  const S = 20, N = 128, HALF = 1280, REACH = 34, UNDER = 60, DONE = .85;     // 格子 20 m；一次看清左右 34 m、身下 60 m 以内的海床
  const got = new Uint8Array(N * N), open = new Uint8Array(N * N), seen = new Set(), zones = [];
  let count = 0, began = 0, sheet = null, stale = true, live = false;
  const at = i => -HALF + (i + .5) * S, km = n => (n * S * S / 1e4).toFixed(1) + bi(' 公顷', ' ha');
  function add(c) {
    const bed = WF.heightFast(c.x, c.z);
    if (c.y > 2 || c.y < bed - 3 || c.y - bed > UNDER) return;
    const key = (c.x + HALF) / 10 << 12 | (c.z + HALF) / 10; if (seen.has(key)) return; seen.add(key);
    for (let j = Math.max(0, Math.floor((c.z - REACH + HALF) / S)); j <= Math.min(N - 1, Math.floor((c.z + REACH + HALF) / S)); j++)
      for (let i = Math.max(0, Math.floor((c.x - REACH + HALF) / S)); i <= Math.min(N - 1, Math.floor((c.x + REACH + HALF) / S)); i++) {
        const o = j * N + i; if (got[o] || !open[o] || Math.hypot(at(i) - c.x, at(j) - c.z) > REACH) continue;
        got[o] = 1; count++; stale = true;
        for (const z of zones) if (z.cells.has(o)) { z.n++; if (live && !z.done && z.n >= z.cells.size * DONE) finish(z); }
      }
  }
  function finish(z) { z.done = true; UI.discovery(z.name + bi(' · 测绘完成', ' surveyed'), bi('这片海域的海床已经画进海图', 'Its seabed is now on your chart')); audio.hallDiscovery(false); }
  // 进图、恢复存档之后调用
  function start() {
    got.fill(0); seen.clear(); count = 0; live = false; zones.length = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const h = WF.heightFast(at(i), at(j)); open[j * N + i] = h < -1.5 && h > -130 && Math.max(Math.abs(at(i)), Math.abs(at(j))) < 1190 ? 1 : 0; }
    for (const z of SEA_ZONES) {
      if (z.r < 44 || z.find) continue;
      const cells = new Set(); for (let o = 0; o < N * N; o++) if (open[o] && Math.hypot(at(o % N) - z.x, at(o / N | 0) - z.z) < z.r) cells.add(o);
      if (cells.size > 5) zones.push({ id: z.id, name: z.name, x: z.x, z: z.z, r: z.r, cells, n: 0, done: false });
    }
    const ex = game.explore; for (const k of ex.cells.keys()) add(ex.decode(k));
    for (const z of zones) z.done = z.n >= z.cells.size * DONE;
    ex.addCell = function (k) { const fresh = !this.cells.has(k); Explore.prototype.addCell.call(this, k); if (fresh) add(this.decode(k)); };
    live = true; began = count;
  }
  // 海图上没测过的地方蒙一层纸色，边缘柔和
  function veil(g, S0, cx, cz, sc, H = S0) {
    if (stale || !sheet) {
      sheet ||= Object.assign(document.createElement('canvas'), { width: N, height: N }); stale = false;
      const c = sheet.getContext('2d'), im = c.createImageData(N, N);
      for (let o = 0; o < N * N; o++) im.data.set([226, 224, 214, got[o] ? 0 : open[o] ? 150 : 96], o * 4);
      c.putImageData(im, 0, 0);
    }
    g.save(); g.imageSmoothingEnabled = true; g.translate(S0 / 2 - (cx + HALF) * sc, H / 2 - (cz + HALF) * sc); g.scale(sc * S, sc * S); g.drawImage(sheet, 0, 0); g.restore();
  }
  const zoneAt = p => zones.reduce((b, z) => Math.hypot(p.x - z.x, p.z - z.z) < z.r && (!b || z.r < b.r) ? z : b, null), share = z => Math.min(100, Math.floor(z.n / z.cells.size / DONE * 100));
  return { start, add, veil, zones, share, zoneAt, begin() { began = count; }, get area() { return km(count); }, get gain() { return km(count - began); }, get count() { return count; }, get open() { return open.reduce((s, v) => s + v, 0); } };
})();
if (SEA) Object.assign(SEA, {
  // 屏幕左上角：人在哪片海域就报哪片的进度
  surveyHud(p) { const z = SEA.inside ? null : SeaSurvey.zoneAt(p); return `<span>${bi('海床', 'Seabed')}<b>${z ? SeaSurvey.share(z) + '%' : SeaSurvey.area}</b></span>`; },
  surveyRows: row => row(bi('海床测绘', 'Seabed surveyed'), SeaSurvey.area + (/^0\.0 /.test(SeaSurvey.gain) ? '' : `<small>+${SeaSurvey.gain}</small>`)),
});
