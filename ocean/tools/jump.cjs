// 入水那几秒的逐帧记录：每帧耗时、曝光、画面平均亮度、新编译的着色器。node ocean/tools/jump.cjs 输出目录 [quality=high] [site=0] [lum] [cold]
// 加 lum 时按固定步长推进并读回画面亮度，另存一排截图；不加时按真实时间跑，看卡顿。
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), opt = Object.fromEntries(args.map(a => a.split('=')).map(([k, v]) => [k, v ?? true]));
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', ...(opt.cold ? ['--disable-gpu-shader-disk-cache'] : [])]});
  try {
    const p = await b.newPage(); await p.setViewport({width: 1600, height: 900});
    if (opt.cold) await p.evaluateOnNewDocument(k => {      // 给每个着色器掺进本次独有的常数，绕开浏览器和显卡驱动的缓存，等于头一回打开
      const P = WebGL2RenderingContext.prototype, src = P.shaderSource;
      P.shaderSource = function (sh, t) { const i = t.lastIndexOf('}'), w = t.includes('pc_fragColor') ? 'pc_fragColor.a*=' : t.includes('gl_Position') ? 'gl_Position*=' : ''; return src.call(this, sh, w && i > 0 ? t.slice(0, i) + `;${w}${k};` + t.slice(i) : t); };
    }, (1 - Math.floor(1 + Math.random() * 900) * 1.2e-7).toFixed(9));
    p.on('pageerror', e => console.log('页面错误', e.stack));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: true})); localStorage.setItem('cave.updates.read', '99'); }, opt.quality || 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 90000});
    await new Promise(r => setTimeout(r, 1500));
    if (opt.css) await p.addStyleTag({content: opt.css});
    const cdp = await p.createCDPSession(); if (!opt.lum) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {interval: 1000}); await cdp.send('Profiler.start'); }
    if (opt.trace) await p.tracing.start({path: `${out}/trace.json`, categories: ['gpu', 'cc', 'viz', 'skia', 'skia.shaders', 'blink.user_timing', 'devtools.timeline', 'disabled-by-default-skia.gpu', 'disabled-by-default-skia', 'disabled-by-default-gpu.service', 'toplevel', 'gpu.angle']});
    const rows = await p.evaluate(async (site, lum, tex) => {
      const {Dock, post, renderer, U, SeaStream, SeaLight, camera} = __dbg, wait = ms => new Promise(r => setTimeout(r, ms));
      __dbg.setDifficulty('normal', true); __G.lastCenote = site; document.querySelector('#menu').classList.add('hidden');
      Dock.enter(site, false); __G.paused = false; await wait(1500);
      const s = __dbg.shore, d = __G.diver, log = [], draw = post.render, gl = renderer.getContext(), px = new Uint8Array(4 * 1600 * 900); let last = performance.now(), prog = renderer.info.programs.length, snap = [];
      const place = () => { d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); };
      place(); await wait(700); place();
      const hook = function (...a) {
        const t0 = performance.now(), r = draw.apply(this, a), t1 = performance.now(), n = renderer.info.programs.length;
        let L = 0; if (n > prog) (window.newProg ||= []).push(renderer.info.programs.slice(prog).map(q => [log.length, q.name, q.usedTimes, q.cacheKey.replace(/[^,]{60,}/g, m => m.slice(0, 30) + '…' + m.length).slice(0, 900)]));
        if (lum) { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, q = w * h * 4 > px.length ? new Uint8Array(w * h * 4) : px; gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, q); let c = 0; for (let i = 0; i < w * h * 4; i += 1604) { L += q[i] * .3 + q[i + 1] * .59 + q[i + 2] * .11; c++; } L /= c; }
        performance.mark('f' + log.length + __G.state[0]); log.push([__G.state[0], +d.pos.y.toFixed(2), +(t0 - last).toFixed(1), +(t1 - t0).toFixed(1), +post.mComp.uniforms.uExposure.value.toFixed(3), +L.toFixed(1), +post.mComp.uniforms.uMask.value.toFixed(2), +U.uFogDen.value.toFixed(4), n - prog, SeaStream.pending, renderer.info.render.calls, lum ? +(1000 * __dbg.eye()).toFixed(0) : 0, +SeaLight.sample(camera.position)[0].toFixed(2)]); prog = n; last = t1; return r;
      };
      const rbd = renderer.renderBufferDirect, seen = new Set(); window.firsts = []; window.seenCount = 0;      // 第一次出现的「材质程序＋画布格式」组合
      renderer.renderBufferDirect = function (c, sc, g, m, o, gr) { window.curDraw = [m.type, m.name, o.name, o.parent?.name, m.map?.name, m.normalMap?.name].join('/'); rbd.call(this, c, sc, g, m, o, gr); const t = renderer.getRenderTarget(), id = renderer.properties?.get?.(m)?.currentProgram?.id ?? m.uuid, k = id + '|' + (t ? t.texture.length || t.texture.type : 'scr') + '|' + m.blending + m.side + m.depthWrite + m.transparent; if (!seen.has(k)) { seen.add(k); window.firsts.push([log.length, __G.state[0], m.type, m.name, o.name, o.parent?.name, g.type, m.blending, m.side]); } };
      if (tex) for (const fn of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap', 'getProgramParameter', 'linkProgram', 'drawElementsInstanced', 'drawElements', 'drawArrays', 'readPixels', 'bufferData', 'bufferSubData']) { const f = gl[fn]; gl[fn] = function (...a) { const t = performance.now(), r = f.apply(this, a), d = performance.now() - t; if (d > 6) (window.slowGL ||= []).push([log.length, __G.state[0], fn, d.toFixed(0) + 'ms', ...a.map(x => typeof x === 'number' ? x : x?.width ? x.constructor.name + x.width + 'x' + x.height : x?.byteLength ?? ''), window.curDraw].join(' ')); return r; }; }
      post.render = hook; document.querySelector('#dockUse').click();
      if (lum) { window.jumpStep = n => { for (let i = 0; i < n; i++) __dbg.step(1, 1 / 30); return log.length; }; window.jumpLog = log; __G.paused = false; return null; }
      last = performance.now(); await wait(5000); post.render = draw; return log;
    }, +(opt.site || 0), !!opt.lum, !!opt.gl);
    if (opt.gl) (await p.evaluate(() => window.slowGL || [])).forEach(x => console.log('慢调用', x));
    if (opt.trace) await p.tracing.stop();
    let r = rows; if (opt.prog) console.log(JSON.stringify(await p.evaluate(() => window.newProg), null, 1));
    if (!opt.lum) {      // 每个超过 25 毫秒的停顿里，时间花在哪些函数上
      const {profile: f} = await cdp.send('Profiler.stop'), by = new Map(f.nodes.map(n => [n.id, n])), up = new Map(); f.nodes.forEach(n => (n.children || []).forEach(c => up.set(c, n.id)));
      let t = f.startTime; const at = f.samples.map((id, i) => [t += f.timeDeltas[i], id]), name = id => { const c = by.get(id).callFrame; return (c.functionName || '?') + ':' + c.lineNumber; };
      const frames = []; let run = [], from = at[0][0];
      for (const [time, id] of at) { const chain = []; for (let i = id; i; i = up.get(i)) chain.push(name(i)); const idle = /^\((idle|program)\)/.test(chain[0]); if (idle) { if (time - from > 30000 && run.length > 20) frames.push([from, time - from, run]); run = []; from = time; } else run.push(chain); }
      for (const [s, d, run] of frames) { const c = {}; run.forEach(ch => new Set(ch).forEach(n => { c[n] = (c[n] || 0) + 1; })); if (opt.stall) console.log('停顿', ((s - f.startTime) / 1e6).toFixed(2) + 's', (d / 1000).toFixed(0) + 'ms', Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 14).map(e => e.join('×')).join(' ')); }
    }
    if (opt.key) await p.evaluate(k => { __dbg.SEA.airKey = k; }, +opt.key);
    if (opt.first) (await p.evaluate(() => window.firsts)).filter(x => x[0] > 20).forEach(x => console.log('首画', x.join(' ')));
    if (opt.lum) { const shot = async (k, n, m = 6) => { for (let i = 0; i < n; i++) { await p.evaluate(m => jumpStep(m), m); await p.screenshot({path: `${out}/${k}_${String(i).padStart(2, '0')}.jpg`, quality: 70, type: 'jpeg'}); } };
      await shot('in', 20);
      if (opt.out) {      // 再从落水点上浮、出水，回到岸上
        await p.evaluate(() => { const c = __G.world.cenotes[__G.lastCenote], d = __G.diver; d.pos.set(c.x, -4, c.z); d.vel.set(0, 0, 0); __G.keys.Space = false; jumpStep(40);  });
        for (let i = 0; i < 8; i++) { await p.evaluate(i => { const d = __G.diver; for (let k = 0; k < 6; k++) { d.pos.y = Math.min(-.35, d.pos.y + .1); d.vel.set(0, 0, 0); jumpStep(1); } }, i); await p.screenshot({path: `${out}/up_${String(i).padStart(2, '0')}.jpg`, quality: 70, type: 'jpeg'}); }
        await p.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyF', key: 'f', bubbles: true}))); if (opt.fine) await shot('fine', 16, 1); await shot('out', 22);
      } r = await p.evaluate(() => jumpLog); }
    fs.writeFileSync(`${out}/jump${opt.lum ? '_lum' : ''}.json`, JSON.stringify(r));
    console.log('列：状态 高度 间隔ms 绘制ms 曝光 亮度 面镜 雾 新着色器 待生成块 绘制数 眼 天光');
    r.forEach((x, i) => { if (opt.lum ? i % 6 === 0 : x[2] + x[3] > 24 || i < 3 || x[8]) console.log(i, x.join(' ')); });
    const t = r.map(x => x[2] + x[3]).sort((a, b) => a - b); console.log('帧数', t.length, '中位', t[t.length >> 1].toFixed(1), 'p99', t[Math.floor(t.length * .99)].toFixed(1), '最长', t.at(-1).toFixed(1));
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
