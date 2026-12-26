// 找深水里远处的边线：同一机位分别藏掉海面、远岸、海床，看线是谁画的。node ocean/tools/edge.cjs 输出目录 [quality=high] 名字:x,y,z,水平角,俯仰角 …  加 all 只拍正常画面；page=另一份网页
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url'), args = process.argv.slice(2), out = args.shift(), all = args.includes('all'), q = (args.find(a => a.startsWith('quality=')) || '=high').split('=')[1];
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  try {
    const p = await b.newPage(); await p.setViewport({width: 1280, height: 720}); p.on('pageerror', e => console.log('页面错误', e.message)); p.on('console', m => { if (/shader|THREE.*rror/i.test(m.text()) && !/warning X/.test(m.text())) console.log(m.text().slice(0, 600)); });
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true})); localStorage.setItem('cave.updates.read', '9999'); }, q);
    const page = (args.find(a => a.startsWith('page=')) || '').slice(5), u = pathToFileURL(page ? path.resolve(page) : path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href); await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000});
    await p.addStyleTag({content: '#hud,#menu,.achievementNotice,#toasts,#cineTitle{display:none!important}'});
    await p.evaluate(l => { l.forEach(i => __G.achievements.add(i)); __dbg.SeaMain.startObservation(0); }, ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer']);
    for (const v of args.filter(a => a.includes(':') && !a.startsWith('page='))) {
      const [n, s] = v.split(':'), c = s.split(',').map(Number);
      await p.evaluate(async ([x, y, z, yaw, pitch]) => { const {SeaStream, SeaLight, SEA, camera, Attitude, THREE} = __dbg, d = __G.diver, k = Math.PI / 180, pose = () => { d.pos.set(x, y, z); d.vel.set(0, 0, 0); d.yaw = d.vy = yaw * k; d.pitch = d.vp = pitch * k; d.roll = 0; d.light.mode = 'off'; Attitude.reset(d); };
        clearInterval(window.pt); pose(); window.pt = setInterval(pose, 8); __G.clockMinutes = 12.5 * 60; SEA.daylight(); camera.position.set(x, y, z); await SeaStream.ready(new THREE.Vector3(x, y, z), SeaStream.reach - 14); await SeaLight.request(new THREE.Vector3(x, y, z)); await new Promise(r => setTimeout(r, 1500)); }, c);
      for (const hide of all ? [''] : ['', 'mesh']) {
        await p.evaluate(h => { clearInterval(window.ht); const S = __dbg.SeaSurface, was = {}; for (const k of ['mesh', 'land']) if (S[k]) S[k].material.visible = k !== h; }, hide); await new Promise(r => setTimeout(r, 250));
        await p.screenshot({path: `${out}/${n}${hide && '_no' + hide}.png`});
      }
      console.log(n);
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
