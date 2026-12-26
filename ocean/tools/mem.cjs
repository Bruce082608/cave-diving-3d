// 量帕劳占多少显存和图片内存。node ocean/tools/mem.cjs [device=tablet|phone|pc] [quality=low] [tour]
// 先 node build.js。显存按网页向显卡申请的贴图、缓冲、画布累计，不含浏览器自己的开销；bitmap 是解码后还没释放的图片。
// 平板上同一个网页一般只有一两 GB 可用，超过就会被系统直接关掉，所以要看峰值。
const puppeteer = require('puppeteer-core'), http = require('http'), fs = require('fs'), path = require('path');
const opt = Object.fromEntries(process.argv.slice(2).map(a => a.split('=').concat(true).slice(0, 2))), site = path.join(__dirname, '../out/web'), music = path.join(__dirname, '../../web');
const device = { tablet: { width: 1180, height: 820, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, phone: { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true }, pc: { width: 1600, height: 900 } }[opt.device || 'tablet'];
const server = http.createServer((q, r) => { const p = decodeURIComponent(q.url.split('?')[0]), f = p === '/' ? path.join(site, 'index.html') : [path.join(site, p), path.join(music, p)].find(fs.existsSync); if (!f) return r.writeHead(404).end(); r.setHeader('Content-Type', p === '/' ? 'text/html; charset=utf-8' : 'application/octet-stream'); fs.createReadStream(f).pipe(r); });
function hook() {
  const M = window.__mem = { tex: 0, buf: 0, rb: 0, bmp: 0, peak: 0, peakBmp: 0, peakAll: 0, live: new Map() }, size = new Map(), P = WebGL2RenderingContext.prototype, bound = new Map(), px = (f, w, h) => w * h * ({ 0x8058: 4, 0x8C43: 4, 0x8814: 16, 0x881A: 8, 0x822F: 4, 0x822D: 2, 0x8229: 1, 0x822B: 2, 0x81A6: 4, 0x8CAC: 4, 0x81A5: 2, 0x88F0: 4 }[f] || 4);
  const put = (kind, o, n) => { M[kind] += n - (size.get(o) || 0); size.set(o, n); M.peak = Math.max(M.peak, M.tex + M.buf + M.rb); M.peakAll = Math.max(M.peakAll, M.tex + M.buf + M.rb + M.bmp); }, wrap = (n, f) => { const old = P[n]; P[n] = function (...a) { f.call(this, a); return old.apply(this, a); }; };
  wrap('bindTexture', a => bound.set(a[0], a[1])); wrap('bindBuffer', a => bound.set(a[0], a[1])); wrap('bindRenderbuffer', a => bound.set('rb', a[1]));
  const tex = (t, f, lv, w, h, d = 1) => { let n = 0; for (let i = 0; i < lv; i++) n += px(f, Math.max(1, w >> i), Math.max(1, h >> i)) * d; const o = bound.get(t >= 0x8515 && t <= 0x851A ? 0x8513 : t); if (o) put('tex', o, n); };
  wrap('texStorage2D', a => tex(a[0], a[2], a[1], a[3], a[4])); wrap('texStorage3D', a => tex(a[0], a[2], a[1], a[3], a[4], a[5]));
  wrap('texImage2D', a => { if (!a[1]) a.length > 6 ? tex(a[0], a[2], 1, a[3], a[4]) : tex(a[0], a[2], 1, a[5].width, a[5].height); });
  wrap('bufferData', a => { const o = bound.get(a[0]); if (o) put('buf', o, typeof a[1] === 'number' ? a[1] : a[4] ? a[4] * a[1].BYTES_PER_ELEMENT : a[1].byteLength); });
  wrap('renderbufferStorage', a => put('rb', bound.get('rb'), px(a[1], a[2], a[3]))); wrap('renderbufferStorageMultisample', a => put('rb', bound.get('rb'), px(a[2], a[3], a[4]) * a[1]));
  for (const [n, k] of [['deleteTexture', 'tex'], ['deleteBuffer', 'buf'], ['deleteRenderbuffer', 'rb']]) wrap(n, a => { if (a[0]) { put(k, a[0], 0); size.delete(a[0]); } });
  const make = window.createImageBitmap; window.createImageBitmap = async function (...a) { const b = await make.apply(this, a), n = b.width * b.height * 4; M.bmp += n; M.peakBmp = Math.max(M.peakBmp, M.bmp); M.peakAll = Math.max(M.peakAll, M.tex + M.buf + M.rb + M.bmp); M.live.set(b, n); const c = b.close; b.close = function () { if (M.live.delete(b)) M.bmp -= n; return c.call(b); }; return b; };
}
(async () => {
  await new Promise(f => server.listen(0, '127.0.0.1', f));
  const b = await puppeteer.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  try {
    const p = await b.newPage(); await p.setViewport(device); p.on('pageerror', e => console.log('页面错误', e.message)); p.on('console', m => { if (m.type() === 'error') console.log(m.text().slice(0, 200)); });
    await p.evaluateOnNewDocument(hook);
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({ quality: q, qualityAuto: false, qualityV2: true })); localStorage.setItem('cave.updates.read', '9999'); }, opt.quality || 'low');
    const t = Date.now(); await p.goto(`http://127.0.0.1:${server.address().port}/?debug&sea=1`);
    const say = async n => { const m = await p.evaluate(() => ({ ...__mem, live: __mem.live.size, heap: performance.memory.usedJSHeapSize })), f = v => (v / 1048576).toFixed(0).padStart(5); console.log(n.padEnd(10), '贴图', f(m.tex), '缓冲', f(m.buf), '画布', f(m.rb), '图片', f(m.bmp), `(${m.live} 张)`, 'JS', f(m.heap), '｜峰值 显存', f(m.peak), '合计', f(m.peakAll), 'MB'); return m; };
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden') || document.querySelector('#loaderr').textContent, { timeout: 90000 });
    console.log('载入', Date.now() - t, 'ms', await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL) + ' ' + innerWidth + 'x' + innerHeight + ' ' + document.querySelector('#loaderr').textContent; }));
    await say('载入完');
    if (opt.tour) for (const i of [0, 1, 2, 3, 4, 6, 8]) {
      await p.evaluate(async i => { const c = __G.world.cenotes[i], { SeaStream, SeaFauna, tp } = __dbg; if (__G.state !== 'diving') { ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'].forEach(k => __G.achievements.add(k)); __dbg.SeaMain.startObservation(i); } const l = c.line || [c.x, c.z, -6]; __G.diver.pos.set(l[0], l[2] + 2, l[1]); await SeaStream.ready(__G.diver.pos.clone(), 60); await new Promise(r => setTimeout(r, 4000)); }, i);
      await say(await p.evaluate(i => __G.world.cenotes[i].name, i));
    }
  } finally { await b.close(); server.closeAllConnections(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
