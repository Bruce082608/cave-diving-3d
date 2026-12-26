// 各处帧耗时。不锁帧率，原地转一圈边走边看。node ocean/tools/perf.cjs [quality=high|extreme|low] [size=1920x1080] [cpu=6 降速] [page=另一份网页] [at=地点,地点]
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const opt = Object.fromEntries(process.argv.slice(2).map(a => a.split('='))), [W, H] = (opt.size || '1920x1080').split('x').map(Number);
const SPOTS = [['礁湖', 1030, -4, 1040], ['新断层', 110, -12, 690], ['德国水道', 1030, -6, 142], ['清洁站', 884, -16, 238], ['大断层', 400, -28, 676], ['蓝洞大厅', -640, -28, -799], ['末日神殿', -630, -30, -850], ['蓝角', -858, -14, -350], ['佩莱利乌角', 300, -9, 1085], ['西亚斯隧道', -446, -34, -1118], ['潟湖竖井', 250, -30, -142], ['银沙厅', 930, -25, 998], ['断脊厅', 748, -60, 1056], ['蚁后室', 962, -60, 353], ['大断层崖脚', 318, -150, 790]];
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', protocolTimeout: 110000, args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync']});
  try {
    const p = await b.newPage(); await p.setViewport({width: W, height: H}); p.on('pageerror', e => console.log('页面错误', e.message));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true, fps: 'max'})); localStorage.setItem('cave.updates.read', '99'); }, opt.quality || 'high');
    const u = pathToFileURL(path.resolve(opt.page || path.join(__dirname, '../../洞穴潜水-本地版.html'))); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 110000});
    if (opt.old) SPOTS.splice(0, 99, ['礁湖', 30, -4, -800], ['德国水道', -38, -10, -610], ['大断层', -140, -28, -545], ['蓝洞', 60, -30, 128], ['佩莱利乌角', -600, -22, 70]);
    const gl = await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'].forEach(i => __G.achievements.add(i)); __dbg.SeaMain.startObservation(0); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    const cdp = await p.createCDPSession();
    console.log(gl, W + 'x' + H, opt.quality || 'high'); console.log('地点        中位ms  p95ms  最长ms  帧率  绘制  三角形万');
    SPOTS.push(['鲸群', '@sperm']);      // 抹香鲸旁边二十来米
    for (let [n, x, y, z] of SPOTS) { if (opt.at && !opt.at.split(',').includes(n)) continue;
      if (x === '@sperm') { const at = await p.evaluate(async () => { const {SeaFauna: F, SeaWild: W} = __dbg, wait = () => new Promise(r => setTimeout(r, 60)); for (let i = 0; i < 60; i++) { const c = F.cruisers.find(c => c.def.m === 'sperm' && !c.def.sleep && W.here(c.def.tide, c.def.shift || 0)); if (c) return [c.p.x + 16, c.p.y + 2, c.p.z + 14]; W.now += 60; await wait(); } }); if (!at) { console.log('没等到鲸群'); continue; } [x, y, z] = at; }
      await cdp.send('Emulation.setCPUThrottlingRate', {rate: 1}); if (opt.cpu) await p.evaluate(async (x, y, z) => { __G.diver.pos.set(x, y, z); await __dbg.SeaStream.ready(__G.diver.pos.clone(), 70); await new Promise(r => setTimeout(r, 1500)); }, x, y, z), await cdp.send('Emulation.setCPUThrottlingRate', {rate: +opt.cpu});
      const r = await p.evaluate(async (x, y, z, why) => {
        const {SeaStream, SeaLight, renderer, post} = __dbg, d = __G.diver, raf = () => new Promise(r => requestAnimationFrame(r)); d.light.mode = 'primary';
        const set = a => { d.pos.set(x + Math.sin(a) * 3, y, z + Math.cos(a) * 3 - 3); d.vel.set(0, 0, 0); d.yaw = d.vy = a; d.pitch = d.vp = -.12; }; set(0); await SeaStream.ready(d.pos.clone(), 70); await SeaLight.request(d.pos.clone());
        for (let i = 0; i < 50; i++) { await raf(); set(0); }
        const {SeaFauna} = __dbg, have = () => [...SeaFauna.pools].filter(([, q]) => q?.lod).map(([k]) => k), slow = []; let prog = renderer.info.programs.length, kinds = have();
        if (why && !renderer._spy) { renderer._spy = 1; const rbd = renderer.renderBufferDirect; let n = renderer.info.programs.length; renderer.renderBufferDirect = function (c, sc, ge, m, o, gr) { rbd.call(this, c, sc, ge, m, o, gr); const k = renderer.info.programs.length; if (k !== n) { n = k; (window.born ||= []).push([m.type, m.side, o.type, o.name, o.parent?.name, ge.type, Object.keys(ge.attributes).join('/'), !!o.isInstancedMesh, !!o.instanceColor, o.geometry.attributes.position?.count].join(' ')); } }; }
        const g = renderer.getContext(), px = new Uint8Array(4), t = []; let last = performance.now(), calls = 0, tris = 0; const old = renderer.info.autoReset; renderer.info.autoReset = false;
        for (let i = 0; i < 200; i++) { renderer.info.reset(); await raf(); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); const n = performance.now(); const pn = renderer.info.programs.length, kn = have(); if (n - last > 28) slow.push([i, Math.round(n - last), pn - prog ? '新着色器 ' + renderer.info.programs.slice(prog).map(q => q.name + ((/SEA_RIG_\w+/.exec(q.cacheKey) || [''])[0] || q.cacheKey.replace(/[^,]{80,}/g, m => m.slice(0, 60) + '…').slice(0, 700))).join('、') : '', kn.filter(k => !kinds.includes(k)).join('、'), '待生成块 ' + SeaStream.pending]); prog = pn; kinds = kn; t.push(n - last); last = performance.now(); calls = Math.max(calls, renderer.info.render.calls); tris = Math.max(tris, renderer.info.render.triangles); set(i / 200 * 6.283); }
        renderer.info.autoReset = old; t.shift(); t.sort((a, b) => a - b); return [t[t.length >> 1], t[t.length * .95 | 0], t.at(-1), calls, tris, slow];
      }, x, y, z, !!opt.why);
      console.log(n.padEnd(8, '　'), r.slice(0, 3).map(v => v.toFixed(1).padStart(6)).join(' '), String((1000 / r[0]).toFixed(0)).padStart(6), String(r[3]).padStart(6), (r[4] / 1e4).toFixed(0).padStart(7)); if (opt.why) r[5].forEach(q => console.log('      停顿', q.join(' ')));
    }
    if (opt.why) console.log('新生着色器所在物体', JSON.stringify(await p.evaluate(() => window.born || []), null, 1));
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
