// 手机横屏、图鉴、灯下的鹦鹉螺、被鲨鱼咬死的结算、盯着灰礁鲨会不会被咬。node ocean/tools/views.cjs 输出目录
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url'), out = process.argv[2], EIGHT = ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'];
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  const open = async (phone) => {
    const c = await b.createBrowserContext(), p = await c.newPage(); await p.setViewport(phone ? {width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true} : {width: 1280, height: 720}); p.on('pageerror', e => console.log('页面错误', e.message));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true})); localStorage.setItem('cave.updates.read', '9999'); }, phone ? 'low' : 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href); await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000}); await p.evaluate(l => l.forEach(i => __G.achievements.add(i)), EIGHT); return p; };
  const wait = ms => new Promise(r => setTimeout(r, ms)), shot = (p, n) => p.screenshot({path: `${out}/${n}.png`});
  const phone = async () => { const p = await open(true); await shot(p, 'v_phone_menu'); await p.evaluate(() => { __dbg.SeaAtlas.open(); }); await wait(500); await shot(p, 'v_phone_atlas'); await p.evaluate(() => document.querySelector('#setClose').click());
    await p.evaluate(() => __dbg.setDifficulty('normal', true)); await p.evaluate(() => { __dbg.SeaMain.startObservation(0); __dbg.tp(-815, -13, -345, 1, -.1); }); await wait(4500); await shot(p, 'v_phone_dive'); };
  const desk = async () => { const p = await open(false);
    await p.evaluate(() => { for (const e of __dbg.SEA_ATLAS) __dbg.RegionRecord.add('atlas', {id: e.id, depth: 3, date: Date.now(), photo: null}); __dbg.SeaAtlas.open(); }); await wait(700); await shot(p, 'v_atlas'); console.log('图鉴条目', await p.evaluate(() => __dbg.SEA_ATLAS.length)); await p.evaluate(() => document.querySelector('#setClose').click()); await p.close(); };
  try { await Promise.all([phone(), desk()]); } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
