// 在真实游戏里取景。node ocean/tools/shot.cjs 输出目录 [quality=high] [size=1600x900] 视角…
// 视角：名字:x,y,z,水平角度,俯仰角度[,钟点][,lamp][,hud]   角度制，0 朝北（-z），正角向左转。y 写 menu 时拍主菜单
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), opt = {}, views = [];
for (const a of args) { const m = /^(\w+)=(.*)$/.exec(a); if (m && !a.includes(':')) opt[m[1]] = m[2]; else views.push(a); }
const [W, H] = (opt.size || '1600x900').split('x').map(Number);
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  try {
    const p = await b.newPage(); await p.setViewport({width: W, height: H});
    const errs = new Set();
    p.on('pageerror', e => errs.add('页面错误 ' + e.message.split('\n')[0]));
    p.on('console', m => { const t = m.text(); if (/warning X\d+/.test(t) && !/error/i.test(t)) return; if (m.type() === 'error' || m.type() === 'warn' || m.type() === 'warning' || /THREE|shader|帕劳|WARN|warn/i.test(t)) errs.add(t.replace(/\n\s*\n/g, '\n').slice(0, +opt.err || 900)); });
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true, fps: 'auto', armStroke: false})); localStorage.setItem('cave.updates.read', '9999'); }, opt.quality || 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617';
    const t0 = Date.now(); await p.goto(u.href);
    try { await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden') || document.querySelector('#loaderr').textContent, {timeout: 60000}); }
    catch (e) { console.log('载入未完成', await p.evaluate(() => document.querySelector('#loadtxt').textContent + ' ' + document.querySelector('#loadPercent').textContent)); [...errs].forEach(e => console.log(e)); return; }
    const bad = await p.evaluate(() => document.querySelector('#loaderr').textContent); if (bad) { console.log('载入失败', bad); [...errs].forEach(e => console.log(e)); return; }
    console.log('载入', Date.now() - t0, 'ms');
    await p.addStyleTag({content: 'body.shot #hud,body.shot #menu,body.shot .achievementNotice,body.shot #toasts,body.shot #cineTitle{display:none!important}'});
    let observing = false;
    for (const v of views) {
      const [name, spec] = v.split(':'), parts = spec.split(','), has = k => parts.includes(k);
      // y 写成 b2.5 表示离海床 2.5 m
      // 名字:@动物,距离,方位角度[,高低][,钟点]  找到最近的一只，从旁边拍
      if (/^@/.test(parts[0])) {
        const [m, dist = 3, side = 60, up = .4, clock = 11] = parts; if (!observing) { await p.evaluate(() => { ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'].forEach(i => __G.achievements.add(i)); __dbg.SeaMain.startObservation(0); }); observing = true; await new Promise(r => setTimeout(r, 500)); }
        const info = await p.evaluate(async (m, dist, side, up, clock, lamp) => {
          const {SeaFauna: F, SeaStream, SeaLight, SEA, WF, Attitude, THREE} = __dbg, d = __G.diver; document.body.classList.add('shot'); __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60; SEA.daylight();
          const c = F.cruisers.find(c => c.def.m === m), s = F.schools.find(s => s.def.m === m), f = F.loners.find(f => f.on && f.m === m), z = F.sitters.find(s => s.m === m), w = F.drifters.find(s => s.def.m === m); d.light.mode = lamp ? 'primary' : 'off';
          const at = () => { if (c) return [c.p.clone(), c.yaw]; if (s) { if (s.on) { const i = (s.near ?? 0) * 3; return [new THREE.Vector3(s.p[i], s.p[i + 1], s.p[i + 2]), s.yaw[i / 3]]; } return [s.pts ? s.pts[0].clone() : s.c.clone(), 0]; } if (f) return [f.p.clone(), f.yaw]; if (z) return [z.p.clone(), z.yaw]; if (w) return [w.near ? new THREE.Vector3(...w.near) : w.c.clone(), 0]; };
          if (!at()) return '附近没有 ' + m;
          const put = () => { const [p, yaw] = at(), a = yaw + side * Math.PI / 180; d.pos.set(p.x + Math.cos(a) * dist, p.y + up, p.z - Math.sin(a) * dist); d.vel.set(0, 0, 0); const v = p.sub(d.pos); d.yaw = d.vy = Math.atan2(-v.x, -v.z); d.pitch = d.vp = Math.atan2(v.y, Math.hypot(v.x, v.z)); Attitude.reset(d); };
          put(); await SeaStream.ready(d.pos.clone(), 90); await SeaLight.request(d.pos.clone());
          for (let i = 0; i < 90; i++) { await new Promise(r => requestAnimationFrame(r)); if (i < 80) put(); }
          return [m, d.pos.toArray().map(v => +v.toFixed(1)), 'field ' + WF.field(d.pos.x, d.pos.y, d.pos.z).toFixed(1)];
        }, m.slice(1), +dist, +side, +up, +clock, has('lamp'));
        await p.screenshot({path: `${out}/${name}.png`}); console.log(name, JSON.stringify(info)); continue;
      }
      if (/^b/.test(parts[1])) parts[1] = String(await p.evaluate((x, z, h) => __dbg.WF.height(x, z) + h, +parts[0], +parts[2], +parts[1].slice(1)));
      const nums = parts.filter(s => /^-?[\d.]+$/.test(s)).map(Number);
      if (has('menu')) { await new Promise(r => setTimeout(r, 1200)); await p.screenshot({path: `${out}/${name}.png`}); console.log(name); continue; }
      if (nums[1] > 0) {     // 水面以上：在主菜单状态下摆镜头
        const info = await p.evaluate(async n => {
          const [x, y, z, yaw, pitch, clock] = n, k = Math.PI / 180, {SEA, SeaStream, SeaLight, camera} = __dbg;
          document.body.classList.add('shot'); if (clock != null) __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60;
          SEA.eye = [x, y, z, yaw * k, pitch * k]; camera.position.set(x, y, z);
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          await SeaStream.ready(camera.position, SeaStream.reach - 14); await SeaLight.request(camera.position);
          for (let i = 0; i < 40; i++) await new Promise(r => requestAnimationFrame(r));
          return {chunks: SeaStream.chunks.size, tris: SeaStream.tris, bed: +__dbg.WF.height(x, z).toFixed(1)};
        }, nums);
        await p.screenshot({path: `${out}/${name}.png`}); console.log(name, JSON.stringify(info)); continue;
      }
      if (!observing) {
        await p.evaluate(() => { ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'].forEach(i => __G.achievements.add(i)); __dbg.SeaMain.startObservation(0); });
        observing = true;
      }
      const info = await p.evaluate(async (n, lamp, hud) => {
        const d = __G.diver, [x, y, z, yaw, pitch, clock] = n, k = Math.PI / 180;
        document.body.classList.toggle('shot', !hud);
        if (clock != null) __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60;
        d.pos.set(x, y, z); d.vel.set(0, 0, 0); d.yaw = d.vy = yaw * k; d.pitch = d.vp = pitch * k; d.light.mode = lamp ? 'primary' : 'off';
        const {SeaStream, SeaLight, SEA, camera, U} = __dbg; camera.position.set(x, y, z);
        SEA.daylight();
        await SeaStream.ready(camera.position, Math.min(SeaStream.reach - 12, y > 0 ? 130 : 105)); await SeaLight.request(camera.position); SEA.fogSnap = true;
        for (let i = 0; i < 50; i++) await new Promise(r => requestAnimationFrame(r));
        const t = performance.now(); for (let i = 0; i < 30; i++) await new Promise(r => requestAnimationFrame(r));
        const g = __dbg.renderer.info.render;
        return {fps: Math.round(30000 / (performance.now() - t)), chunks: SeaStream.chunks.size, tris: SeaStream.tris, flora: __dbg.SeaFlora.drawn, bed: +__dbg.WF.height(x, z).toFixed(1), field: +__dbg.WF.field(x, y, z).toFixed(2), light: SeaLight.sample(camera.position).map(v => +v.toFixed(2)).join('/')};
      }, nums, has('lamp'), has('hud'));
      await p.screenshot({path: `${out}/${name}.png`});
      console.log(name, JSON.stringify(info));
    }
    [...errs].slice(0, 12).forEach(e => console.log(e));
  } finally { await b.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
