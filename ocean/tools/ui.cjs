// 逐个打开海洋地图相关的界面并截图。node ocean/tools/ui.cjs 输出目录 [size=1600x900] [public] [步骤…]
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), out = args.shift(), opt = {}, only = [];
for (const a of args) { const m = /^(\w+)=(.*)$/.exec(a); if (m) opt[m[1]] = m[2]; else only.push(a); }
const [W, H] = (opt.size || '1600x900').split('x').map(Number), pub = only.includes('public'), cave = only.includes('cave') || pub, tag = opt.tag || (pub ? 'p' : cave ? 'c' : 's');
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', ...(opt.lang ? ['--lang=' + opt.lang] : [])]});
  const p = await b.newPage(), errs = new Set(), wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    await p.setViewport({width: W, height: H, hasTouch: !!opt.touch, isMobile: !!opt.touch});
    p.on('pageerror', e => errs.add('页面错误 ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
    p.on('console', m => { const t = m.text(); if (/warning X\d+/.test(t) && !/error/i.test(t)) return; if (['error', 'warning', 'warn'].includes(m.type())) errs.add(t.slice(0, 400)); });
    await p.evaluateOnNewDocument(lang => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: 'medium', qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true, ...(lang ? {lang} : {})})); localStorage.setItem('cave.updates.read', '9999'); }, opt.uilang || '');
    const u = pathToFileURL(path.join(__dirname, '../..', pub ? '洞穴潜水.html' : '洞穴潜水-本地版.html')); u.search = cave ? '?debug&seed=2617' : '?debug&sea=1';
    await p.goto(u.href); await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden') || document.querySelector('#loaderr').textContent, {timeout: 80000});
    const shot = async n => { if (opt.only && !opt.only.split(',').includes(n)) return; await p.screenshot({path: `${out}/${tag}_${n}.png`}); console.log(n); };
    const click = s => p.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('找不到 ' + s); e.click(); }, s);
    const renderer = await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }); console.log(renderer);
    await wait(900); await shot('menu');
    if (cave) {
      await click('#btnContinue'); await click('[data-map=sea]'); await wait(1800); await shot('region');
      if (opt.done) { await p.evaluate(() => { document.querySelector('#setClose').click(); ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer'].forEach(i => __G.achievements.add(i)); }); await click('#btnContinue'); await click('[data-map=sea]'); await wait(1800); await shot('region_done'); }
    } else {
      if (opt.full) await p.evaluate(() => { const {RegionRecord: r, SEA_ATLAS: a, SEA_MEDALS: m} = __dbg; a.forEach((e, i) => { if (i % 5) r.add('atlas', {id: e.id, depth: 12.3, date: Date.now(), photo: null}); }); m.slice(0, 5).forEach(e => r.add('medals', {id: e.id, date: Date.now()})); });
      await click('#btnAtlas'); await wait(1200); await shot('atlas');
      for (const [i, n] of [[1, 'atlas2'], [2, 'atlas3']]) { await p.evaluate(i => document.querySelectorAll('#panel [data-kind],#panel .atlasTabs button')[i]?.click(), i); await wait(700); await shot(n); }
      await p.evaluate(() => document.querySelector('#setClose')?.click()); await wait(300);
      await click('#btnAchievements'); await wait(1200); await shot('medals'); await p.evaluate(() => document.querySelector('#setClose')?.click()); await wait(300);
      await p.evaluate(() => { for (const c of __G.world.cenotes) __G.discovered.add(__G.world.nodes.find(n => n.cen === c)?.id); }); 
      await click('#btnContinue'); await wait(500); await click('#regionGo'); await wait(500);
      await p.evaluate(() => { const b = [...document.querySelectorAll('#panel button')].find(b => /开始|以「|Start|Begin/.test(b.textContent)); b?.click(); }); await wait(500); await shot('pack');
      await p.evaluate(() => document.querySelector('#btnKitGo')?.click()); await wait(900); await shot('entry');
      await click('#btnLaunchDive'); await wait(1500); await shot('dock');
      await p.evaluate(() => { __G.state = 'diving'; const d = __G.diver; d.pos.set(-20, -14, -600); d.yaw = Math.PI; }); await wait(2500); await shot('hud');
      await p.evaluate(() => __dbg.toggleMap(true)); await wait(900); await shot('map');
    }
  } catch (e) { console.log('中断', e.message.split('\n')[0]); }
  [...errs].slice(0, 14).forEach(e => console.log(e));
  await b.close();
})();
