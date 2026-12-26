// 水面以上的取景。node ocean/tools/air.cjs 输出目录 [quality=high] [size=1600x900] [only=名字,…] 名字:x,y,z,水平角,俯仰,钟点[,视场] …
// 不写名字就拍一组固定机位。末尾打印每个机位的帧耗时
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), opt = {}, views = {};
for (const a of args) { if (a.includes(':')) { const [n, s] = a.split(':'); views[n] = s.split(',').map(Number); } else { const [k, v] = a.split('='); opt[k] = v ?? true; } }
const SET = {
  pier: [2, 2.35, -897, 180, -8, 10], bay: [31, 2.35, -868, 24, 3.5, 10.2], cliff: [-34, 2.2, -868, 34, 14, 10.5], beach: [62, 2.1, -914, 58, -6, 9.5],
  down: [6, 2.4, -893, 200, -42, 11.5], islands: [-60, 3, -800, 70, 6, 10], sunset: [20, 2.2, -870, 86, 4, 17.7], dawn: [20, 2.2, -870, 268, 5, 6.5],
  water: [10, .6, -850, 150, -2, 11], reefline: [40, 3.5, -690, 170, -10, 10.5], float: [-150, 2.4, -555, 200, -6, 10.5], night: [10, 2.2, -880, 60, 12, 21.5],
};
(async () => {
  const [W, H] = (opt.size || '1600x900').split('x').map(Number), list = Object.keys(views).length ? views : opt.only ? Object.fromEntries(opt.only.split(',').map(n => [n, SET[n]])) : SET;
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', ...(opt.time ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])]});
  try {
    const p = await b.newPage(); await p.setViewport({width: W, height: H}); const errs = new Set();
    p.on('pageerror', e => errs.add('页面错误 ' + e.message.split('\n')[0])); p.on('console', async m => { if (m.type() === 'error') { const st = await Promise.all(m.args().map(a => a.evaluate(e => e?.stack || '').catch(() => ''))); if (st.join('')) errs.add(st.join(' ').slice(0, 700)); } const t = m.text(); if (m.type() === 'error' || /THREE\.|shader/i.test(t) && !/warning X\d+/.test(t)) errs.add(t.slice(0, 900)); });
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true, fps: 'max'})); localStorage.setItem('cave.updates.read', '99'); }, opt.quality || 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden') || document.querySelector('#loaderr').textContent, {timeout: 60000});
    { const bad = await p.evaluate(() => document.querySelector('#loaderr').textContent); if (bad) { console.log('载入失败', bad); errs.forEach(e => console.log(e)); return; } }
    await p.addStyleTag({content: '#hud,#menu,.achievementNotice,#toasts,#cineTitle{display:none!important}'});
    for (const [n, v] of Object.entries(list)) {
      const r = await p.evaluate(async ([x, y, z, yaw, pitch, clock, fov], time) => {
        const k = Math.PI / 180, {SEA, SeaStream, SeaLight, camera, renderer} = __dbg, raf = () => new Promise(r => requestAnimationFrame(r)); if (fov) { __dbg.settings.fov = fov; camera.fov = fov; camera.updateProjectionMatrix(); }
        __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60; SEA.daylight(); SEA.eye = [x, y, z, yaw * k, pitch * k]; camera.position.set(x, y, z); await raf(); await raf();
        await SeaStream.ready(camera.position, SeaStream.reach - 14); await SeaLight.request(camera.position); for (let i = 0; i < 70; i++) await raf(); if (!time) return '';
        const g = renderer.getContext(), px = new Uint8Array(4), t = []; let l = performance.now(); for (let i = 0; i < 90; i++) { await raf(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); const q = performance.now(); t.push(q - l); l = q; } t.sort((a, b) => a - b); return t[45].toFixed(1) + ' ms  p95 ' + t[85].toFixed(1);
      }, v, !!opt.time);
      await p.screenshot({path: `${out}/${n}.png`}); console.log(n, r);
    }
    errs.forEach(e => console.log(e));
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
