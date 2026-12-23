// 第一水域起跳到入水、再出水的逐帧记录：每帧耗时、画面亮度、新编译的着色器。
// node tools/entry.cjs 输出目录 [quality=high] [site=0] [clock=10] [lum] [cold]
// 加 lum 按固定步长推进并读回亮度，存一排截图；不加则按真实时间跑，看卡顿。cold 绕开着色器缓存，等于头一回打开
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), opt = Object.fromEntries(args.map(a => a.split('=')).map(([k, v]) => [k, v ?? true])); fs.mkdirSync(out, {recursive: true});
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', ...(opt.cold ? ['--disable-gpu-shader-disk-cache'] : [])]});
  try {
    const p = await b.newPage(); await p.setViewport({width: 1600, height: 900}); p.on('pageerror', e => console.log('页面错误', e.stack));
    if (opt.cold) await p.evaluateOnNewDocument(k => { const P = WebGL2RenderingContext.prototype, src = P.shaderSource; P.shaderSource = function (sh, t) { const i = t.lastIndexOf('}'), w = t.includes('pc_fragColor') ? 'pc_fragColor.a*=' : t.includes('gl_Position') ? 'gl_Position*=' : ''; return src.call(this, sh, w && i > 0 ? t.slice(0, i) + `;${w}${k};` + t.slice(i) : t); }; }, (1 - Math.floor(1 + Math.random() * 900) * 1.2e-7).toFixed(9));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false})); localStorage.setItem('cave.updates.read', '9999'); }, opt.quality || 'high');
    const u = pathToFileURL(path.join(__dirname, '../洞穴潜水.html')); u.search = '?debug&seed=2617'; const t0 = Date.now(); await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 90000}); console.log('加载', ((Date.now() - t0) / 1000).toFixed(1) + ' s'); await new Promise(r => setTimeout(r, 1200));
    await p.evaluate(async (site, clock, lum) => {
      const {Dock, post, renderer, camera} = __dbg, wait = ms => new Promise(r => setTimeout(r, ms)); __dbg.setDifficulty('normal', true); __G.lastCenote = site; __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60; document.querySelector('#menu').classList.add('hidden'); Dock.enter(site, false); __G.paused = false; await wait(1200);
      const s = __dbg.shore, d = __G.diver, gl = renderer.getContext(), draw = post.render, log = window.log = [], slow = window.slowGL = []; let last = performance.now(), prog = renderer.info.programs.length, buf = null, cur = '';
      d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); await wait(400);
      const rbd = renderer.renderBufferDirect; renderer.renderBufferDirect = function (c, sc, g, m, o, gr) { cur = [m.type, m.name, o.name, o.parent?.name].join('/'); return rbd.call(this, c, sc, g, m, o, gr); };
      for (const fn of ['texSubImage2D', 'texImage2D', 'getProgramParameter', 'linkProgram', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'bufferData']) { const f = gl[fn]; gl[fn] = function (...a) { const t = performance.now(), r = f.apply(this, a), q = performance.now() - t; if (q > 6) slow.push([log.length, __G.state, fn, q.toFixed(0) + 'ms', cur].join(' ')); return r; }; }
      post.render = function (...a) {
        const t = performance.now(), r = draw.apply(this, a), e = performance.now(), n = renderer.info.programs.length; let L = 0;
        if (lum) { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; buf ||= new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf); let c = 0; for (let i = 0; i < buf.length; i += 1604) { L += buf[i] * .3 + buf[i + 1] * .59 + buf[i + 2] * .11; c++; } L /= c; }
        log.push([__G.state[0], +camera.position.y.toFixed(2), +(t - last).toFixed(1), +(e - t).toFixed(1), +L.toFixed(1), +post.mComp.uniforms.uMask.value.toFixed(2), +post.mComp.uniforms.uExposure.value.toFixed(2), n - prog]); prog = n; last = e; return r;
      };
      document.querySelector('#dockUse').click(); window.go = n => { for (let i = 0; i < n; i++) __dbg.step(1, 1 / 30); }; last = performance.now();
    }, +(opt.site || 0), +(opt.clock || 10), !!opt.lum);
    if (opt.lum) {
      const shot = async (k, n, m) => { for (let i = 0; i < n; i++) { await p.evaluate(m => go(m), m); await p.screenshot({path: `${out}/${k}_${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 72}); } };
      await shot('in', 16, 6); await p.evaluate(() => { const c = __G.world.cenotes[__G.lastCenote], d = __G.diver; d.pos.set(c.x, -3, c.z); d.vel.set(0, 0, 0); go(30); __dbg.surfaceOut(c); }); await shot('out', 22, 7);
    } else await new Promise(r => setTimeout(r, 5200));
    const [log, slow] = await p.evaluate(() => [window.log, window.slowGL]); slow.forEach(x => console.log('慢调用', x)); fs.writeFileSync(`${out}/log.json`, JSON.stringify(log));
    if (opt.lum) { const L = log.map(x => x[4]); console.log('亮度', L.filter((_, i) => i % 5 === 0).map(v => v.toFixed(0)).join(' ')); console.log('最大单帧变化', L.map((v, i) => i ? [Math.abs(v - L[i - 1]), i] : [0, 0]).sort((a, b) => b[0] - a[0]).slice(0, 5).map(([a, i]) => `${a.toFixed(1)}@${i}(${log[i][0]} ${log[i][1]})`).join('  ')); }
    else { console.log('状态 高度 间隔 绘制 亮度 面镜 曝光 新着色器'); log.forEach((x, i) => { if (x[2] + x[3] > 24 || x[7]) console.log(i, x.join(' ')); }); const t = log.map(x => x[2] + x[3]).sort((a, b) => a - b); console.log('帧数', t.length, '中位', t[t.length >> 1].toFixed(1), 'p99', t[t.length * .99 | 0].toFixed(1), '最长', t.at(-1).toFixed(1)); }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
