// 地名有没有出现在各处：岸上电脑的两张图、主菜单投影、水下草图（平面、立体）、潜水时的左上角。node ocean/tools/names.cjs 输出目录 [phone]
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url'), out = process.argv[2], phone = process.argv.includes('phone'), tag = phone ? 'np_' : 'n_';
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  try {
    const p = await b.newPage(); await p.setViewport(phone ? {width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true} : {width: 1366, height: 768}); let errs = 0; p.on('pageerror', e => errs++ < 4 && console.log('页面错误', (e.stack || e.message).slice(0, 400)));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true})); localStorage.setItem('cave.updates.read', '9999'); }, phone ? 'low' : 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href); await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000});
    const wait = ms => new Promise(r => setTimeout(r, ms)), shot = async n => { await wait(500); await p.screenshot({path: `${out}/${tag}${n}.png`}); };
    await shot('menu');
    await p.evaluate(() => { __dbg.setDifficulty('normal', true); document.querySelector('#menu').classList.add('hidden'); __dbg.Dock.enter(0, false); __G.paused = false; });
    await p.evaluate(() => { for (const k of ['k1', 'k4', 's2', 'a2']) __G.discovered.add(__G.world.nodes.find(n => n.key === k).id); for (const i of [1, 6]) __G.discovered.add(__G.world.nodes.find(n => n.cen?.id === i).id); });
    await wait(600); await p.evaluate(() => { const {Dock, shore: s} = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.pcU).addScaledVector(s.v, .2); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); }); await wait(900);
    for (const t of ['pcMap', 'pcPlan']) { await p.evaluate(t => document.querySelector('#' + t)?.click(), t); await shot(t); }
    await p.evaluate(() => document.querySelector('#pcClose').click()); await wait(400);
    await p.evaluate(() => { const {Dock, beginDiving, shore: s} = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); beginDiving(); __dbg.tp(-815, -13, -345, 1, -.1); }); await wait(3500); await shot('dive');
    console.log('左上角', JSON.stringify(await p.evaluate(() => document.querySelector('#info').innerText)));
    await p.evaluate(() => { __dbg.setMapMode('2d'); __dbg.toggleMap(true); }); await shot('map2d');
    await p.evaluate(() => __dbg.setMapMode('3d')); await shot('map3d');
    console.log(await p.evaluate(() => [__G.state, __G.mapOpen, Object.keys(__dbg.Dock).join(), Object.keys(__dbg).filter(k => /map|UI|Holo|Dock/i.test(k)).join()]));
  } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
