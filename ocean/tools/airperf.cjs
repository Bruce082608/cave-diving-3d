// 水面以上各项效果各占多少时间：逐项关掉再测。node ocean/tools/airperf.cjs [quality=high] [size=1920x1080]
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const opt = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))), [W, H] = (opt.size || '1920x1080').split('x').map(Number);
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync']});
  try {
    const p = await b.newPage(); await p.setViewport({width: W, height: H}); p.on('pageerror', e => console.log('页面错误', e.message));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true, fps: 'max'})); localStorage.setItem('cave.updates.read', '99'); }, opt.quality || 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000});
    for (const [n, v] of [['礁湖望岸', [31, 2.35, -868, 24, 3.5, 10.2]], ['外海', [-150, 2.4, -555, 200, -6, 10.5]]]) {
      const r = await p.evaluate(async ([x, y, z, yaw, pitch, clock]) => {
        const k = Math.PI / 180, D = __dbg, {SEA, SeaStream, SeaSky, SeaTrees, SeaShadow, camera, renderer, post} = D, raf = () => new Promise(r => requestAnimationFrame(r)), g = renderer.getContext(), px = new Uint8Array(4), out = [];
        __G.clockMinutes = clock * 60; SEA.daylight(); SEA.eye = [x, y, z, yaw * k, pitch * k]; camera.position.set(x, y, z); await raf(); await SeaStream.ready(camera.position, SeaStream.reach - 14); for (let i = 0; i < 60; i++) await raf();
        const one = () => { D.step(1, 1 / 60); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); };      // 菜单画面锁了帧率，这里直接一帧接一帧地画
        const time = async n => { for (let i = 0; i < 8; i++) one(); const t = []; let l = performance.now(); for (let i = 0; i < 50; i++) { one(); const q = performance.now(); t.push(q - l); l = q; } t.sort((a, b) => a - b); renderer.info.autoReset = false; renderer.info.reset(); one(); const i = renderer.info.render; out.push([n, t[25].toFixed(1), t[47].toFixed(1), i.calls, (i.triangles / 1e4).toFixed(0)].join('  ')); renderer.info.autoReset = true; await raf(); };
        const swap = async (n, o, k, v) => { const old = o[k]; o[k] = v; await time(n); o[k] = old; };
        await time('全开'); await swap('关倒影', SEA.optics.tiers, 1, 0); await swap('关云更新', SeaSky, 'update', () => {}); await swap('关海面单独一遍', SEA.optics, 'before', () => false); await swap('关植被', SeaTrees.group, 'visible', false); await time('全开');
        const f = SeaTrees.update; SeaTrees.update = () => { SeaTrees.group.visible = false; }; await time('不画植被'); SeaTrees.update = f;
        const land = D.SeaSurface.land; const s = D.SeaSurface.update; await swap('关地面', SeaStream.group, 'visible', false);
        const go = async (n, f) => { const t = [], cpu = []; for (let i = 0; i < 140; i++) { f(i); const l = performance.now(); D.step(1, 1 / 60); const m = performance.now(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); if (i > 3) { t.push(performance.now() - l); cpu.push(m - l); } if (i % 20 === 0) await raf(); } const w = t.indexOf(Math.max(...t)); t.sort((a, b) => a - b); cpu.sort((a, b) => a - b); out.push([n, t[68].toFixed(1), t[129].toFixed(1), '最长', t.at(-1).toFixed(1), '第' + w + '帧', '处理器', cpu[68].toFixed(1), cpu.at(-1).toFixed(1)].join('  ')); };
        await go('边转边看', i => { SEA.eye[3] = (yaw + i * 2.6) * k; }); await go('边走边看', i => { SEA.eye[0] = x + i * .5; SEA.eye[3] = (yaw + i * .7) * k; }); return out;
      }, v);
      console.log(n, '  中位ms p95 绘制 三角万'); r.forEach(x => console.log('   ', x));
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
