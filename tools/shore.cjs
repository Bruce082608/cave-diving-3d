// 井口和岸边的取景。node tools/shore.cjs 输出目录 [quality=high] [size=1600x900] [site=0] [only=名字,…] [time] [page=文件] 名字:外,高,切,水平角,俯仰,钟点[,视场] …
// 位置以栈桥原点为准：外＝朝井壁为正、朝水面为负；切＝沿井壁。水平角 0 是面朝水面，向左为正。不写名字就拍一组固定机位；加 time 打印每帧耗时
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), opt = {}, views = {};
for (const a of args) { if (/^[^=]+:/.test(a) && !a.startsWith('page=')) { const [n, s] = a.split(':'); views[n] = s.split(',').map(Number); } else { const [k, ...v] = a.split('='); opt[k] = v.length ? v.join('=') : true; } }
const SET = {
  stand: [-.42, 2.15, .95, 0, -8, 10], edge: [-5.1, 2.1, -.28, 0, -30, 12], up: [-3, 2.15, .4, 10, 38, 11], back: [-14, 1.5, 3, 180, 8, 10.5],
  water: [-9, .35, 0, 40, 2, 11], wall: [-10, 1.2, 0, 120, 14, 9.5], down: [-6.4, 1.9, .4, 0, -58, 12], sunset: [-.42, 2.15, .95, 12, 12, 17.4],
  dusk: [-13, 1.2, 2, 170, 14, 18.2], night: [-12, 1.3, 2.5, 176, 6, 21.5], moon: [-2, 2.15, .4, 0, 22, .5], under: [-9, -3.2, 0, 180, 42, 11.5],
};
(async () => {
  const [W, H] = (opt.size || '1600x900').split('x').map(Number), list = Object.keys(views).length ? views : opt.only ? Object.fromEntries(opt.only.split(',').map(n => [n, SET[n]])) : SET;
  fs.mkdirSync(out, {recursive: true});
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  try {
    const p = await b.newPage(); await p.setViewport({width: W, height: H}); const errs = new Set();
    p.on('pageerror', e => errs.add('页面错误 ' + (e.stack || e.message).slice(0, 500))); p.on('console', m => { const t = m.text(); if (m.type() === 'error' || /THREE\.|shader/i.test(t) && !/warning X\d+/.test(t)) errs.add(t.slice(0, 1200)); });
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true, fps: 'max'})); localStorage.setItem('cave.updates.read', '9999'); }, opt.quality || 'high');
    const u = pathToFileURL(path.resolve(opt.page || path.join(__dirname, '../洞穴潜水.html'))); u.search = '?debug&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden') || document.querySelector('#loaderr').textContent, {timeout: 60000});
    { const bad = await p.evaluate(() => document.querySelector('#loaderr').textContent); if (bad) { console.log('载入失败', bad); errs.forEach(e => console.log(e)); return; } }
    await p.addStyleTag({content: 'body>*:not(canvas):not(#wrap){visibility:hidden!important}#hud,#menu,#toasts,#achievementNotices,#mobileUI,#touchUI,#cineTitle{display:none!important}'});
    await p.evaluate(async site => {
      const {Dock, post, camera, renderer} = __dbg; __dbg.setDifficulty('normal', true); __G.lastCenote = site; document.querySelector('#menu').classList.add('hidden'); Dock.enter(site, false); __G.paused = false;
      const draw = post.render; post.render = function (sc, cam, ...a) {
        const e = window.eyeAt; if (e) { cam.position.set(...e.slice(0, 3)); cam.rotation.set(e[4], e[3], 0, 'YXZ'); cam.updateMatrixWorld(); for (const o of sc.children) if (o.renderOrder === 10 && o.geometry?.type === 'SphereGeometry') { o.position.copy(cam.position); o.updateMatrixWorld(); o.visible = e[1] > -.2; } }
        return draw.call(this, sc, cam, ...a);
      };
      const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); console.info(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)); await new Promise(r => setTimeout(r, 900));
    }, +(opt.site || 0));
    for (const [n, v] of Object.entries(list)) {
      const r = await p.evaluate(async ([a, y, b, yaw, pitch, clock, fov], time) => {
        const k = Math.PI / 180, {camera, renderer, step} = __dbg, s = __dbg.shore, raf = () => new Promise(r => requestAnimationFrame(r));
        __dbg.settings.fov = fov || 75; camera.fov = fov || 75; camera.updateProjectionMatrix();
        __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60; const q = s.origin.clone().addScaledVector(s.u, a).addScaledVector(s.v, b); window.eyeAt = [q.x, y, q.z, s.yaw + yaw * k, pitch * k];
        for (let i = 0; i < 70; i++) await raf(); if (!time) return '';
        const g = renderer.getContext(), px = new Uint8Array(4), t = [], one = () => { step(1, 1 / 60); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }; for (let i = 0; i < 8; i++) one(); let l = performance.now(); for (let i = 0; i < 60; i++) { one(); const q = performance.now(); t.push(q - l); l = q; } t.sort((a, b) => a - b); renderer.info.autoReset = false; renderer.info.reset(); one(); const i = renderer.info.render, z = `${t[30].toFixed(1)} ms  p95 ${t[56].toFixed(1)}  绘制 ${i.calls}  三角 ${(i.triangles / 1e4).toFixed(0)} 万`; renderer.info.autoReset = true; return z;
      }, v, !!opt.time);
      await p.screenshot({path: `${out}/${n}.png`}); console.log(n, r);
    }
    errs.forEach(e => console.log(e));
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
