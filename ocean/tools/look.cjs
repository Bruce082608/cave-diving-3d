// 沿着岩面法线退开几米，正对着看某种住客。node ocean/tools/look.cjs 输出目录 种类[:第几只[:距离]]… [bare] [lamp]
// bare 把珊瑚藏起来，看它有没有被遮住；gull 从岸上抬头看
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), bare = args.includes('bare'), lamp = args.includes('lamp'), want = args.filter(a => !['bare', 'lamp'].includes(a));
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  try {
    const p = await b.newPage(); await p.setViewport({width: 960, height: 600}); p.on('pageerror', e => console.log('页面错误', e.message));
    await p.evaluateOnNewDocument(() => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: 'high', qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true})); localStorage.setItem('cave.updates.read', '99'); });
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000});
    await p.addStyleTag({content: '#hud,#menu,.achievementNotice,#toasts,#cineTitle{display:none!important}'});
    if (want.some(w => /^\d*air/.test(w))) for (const w of want.filter(w => /^\d*air/.test(w))) {      // 1air:x,y,z,水平角,俯仰
      const [n, s] = w.split(':'), v = s.split(',').map(Number);
      await p.evaluate(async v => { const k = Math.PI / 180, {SEA, SeaStream, SeaLight, camera} = __dbg; SEA.eye = [v[0], v[1], v[2], v[3] * k, v[4] * k]; camera.position.set(v[0], v[1], v[2]); await new Promise(r => setTimeout(r, 300)); await SeaStream.ready(camera.position, SeaStream.reach - 14); await SeaLight.request(camera.position); await new Promise(r => setTimeout(r, 1200)); }, v);
      await p.screenshot({path: `${out}/${n}.png`}); console.log(n);
    }
    const under = want.filter(w => !/^\d*air/.test(w)); if (!under.length) return;
    await p.evaluate(() => { ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'].forEach(i => __G.achievements.add(i)); __dbg.SeaMain.startObservation(0); });
    for (const w of under) {
      const [m, i = 0, dist = 2.4] = w.split(':');
      const info = await p.evaluate(async (m, i, dist, bare, lamp) => {
        const {SeaFauna: F, SeaFlora, SeaStream, SeaLight, WF, SEA, SEA_FLORA} = __dbg, d = __G.diver, wait = ms => new Promise(r => setTimeout(r, ms)); d.light && (d.light.mode = lamp ? 'primary' : 'off');
        const s = F.sitters.filter(s => s.m === m)[i]; let at, n;
        if (s) { d.pos.copy(s.p).y += 3; await SeaStream.ready(d.pos.clone(), 60); await wait(900); at = s.p.clone(); if (m === 'moray') { at.x += Math.cos(s.yaw) * .3; at.z -= Math.sin(s.yaw) * .3; at.y += .1; } n = s.n.clone(); n.y = Math.max(n.y, .35); n.normalize(); if (m === 'moray') n.set(Math.cos(s.yaw - 1), .45, -Math.sin(s.yaw - 1)).normalize(); if (m === 'octopus') n.y += .4; if (s.burrow) { n.set(-.75, .16, .55).normalize(); at.y += .45; } }
        else { d.pos.set(80, -9, -590); await SeaStream.ready(d.pos.clone(), 60); await wait(2500); let f = F.loners.find(f => f.on && f.m === m); if (!f && /^fish_/.test(m) && (f = F.loners.find(f => f.on && f.p.distanceTo(d.pos) < 20))) { f.m = m; f.b = {size: [.8, 1.2], speed: .14, beat: 2.2, atlas: ''}; f.v.set(0, 0, 0); await wait(1200); } if (!f) { if (!F.loners[0]) return '没有'; return '这里没有 ' + m; } at = f.p.clone(); n = at.clone().set(Math.sin(f.yaw + .5), .15, Math.cos(f.yaw + .5)); window.track = f; }
        const go = () => { if (window.track) at.copy(track.p); d.pos.copy(at).addScaledVector(n, +dist); d.vel.set(0, 0, 0); const v = at.clone().sub(d.pos); d.yaw = d.vy = Math.atan2(-v.x, -v.z); d.pitch = d.vp = Math.atan2(v.y, Math.hypot(v.x, v.z)); };
        go(); await SeaStream.ready(d.pos.clone(), 60); await SeaLight.request(d.pos.clone());
        for (let k = 0; k < 130; k++) { await new Promise(r => requestAnimationFrame(r)); go(); if (bare && SeaFlora.group) SeaFlora.group.visible = false; }
        const q = F.pools.get(m); return [m, at.toArray().map(v => +v.toFixed(1)), '场 ' + WF.field(d.pos.x, d.pos.y, d.pos.z).toFixed(1), '看得见 ' + (s ? s.vis : ''), q?.lod?.map(b => b.n ?? b.mesh?.geometry?.instanceCount)];
      }, m, +i, dist, bare, lamp);
      await p.screenshot({path: `${out}/${m}${i || ''}.png`}); console.log(JSON.stringify(info));
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
