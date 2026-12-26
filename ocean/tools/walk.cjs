// 从主菜单走到下水、游动、出水的完整流程，逐步截图并收集报错。node ocean/tools/walk.cjs 输出目录 [步骤…]
const puppeteer = require('puppeteer-core'), path = require('path'), {pathToFileURL} = require('url');
const out = process.argv[2];
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  const p = await b.newPage(), errs = new Set(), wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    await p.setViewport({width: 1600, height: 900});
    p.on('pageerror', e => errs.add('页面错误 ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | ')));
    p.on('console', m => { const t = m.text(); if (/warning X\d+/.test(t) && !/error/i.test(t)) return; if (['error', 'warning', 'warn'].includes(m.type())) errs.add(t.slice(0, 500)); });
    await p.evaluateOnNewDocument(() => { if (!localStorage.getItem('wuguang_cave_settings_v1')) localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: 'high', qualityAuto: false, qualityV2: true, adaptive: false, autoLevelV2: true})); });
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1';
    await p.goto(u.href); await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000});
    const shot = async n => { await p.screenshot({path: `${out}/w_${n}.png`}); console.log(n, await p.evaluate(() => __G.state + ' ' + __G.diver.pos.toArray().map(v => v.toFixed(1)).join(','))); };
    const click = s => p.evaluate(s => document.querySelector(s).click(), s);
    await wait(700);
    await click('#btnContinue'); await wait(900); await shot('0_maps'); await click('#regionGo'); await wait(500); await shot('1_continue');
    if (await p.evaluate(() => !!document.querySelector('#difGo, #btnDiffGo, .difGo'))) {}
    await p.evaluate(() => { const b = [...document.querySelectorAll('#panel button')].find(b => /开始|以「/.test(b.textContent)); b?.click(); }); await wait(500); await shot('2_pack');
    await p.evaluate(() => document.querySelector('#btnKitGo')?.click()); await wait(700); await shot('3_entry');
    await click('#btnLaunchDive'); await wait(1500); await shot('4_dock');
    await p.evaluate(() => { const s = __dbg.shore, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; }); await wait(300); await shot('5_edge');
    await click('#dockUse'); await wait(900); await shot('6_jump'); await wait(3600); await shot('7_in');
    await p.evaluate(() => { __G.keys.fwd = true; __G.diver.pitch = -.12; }); await wait(6000); await shot('8_swim');
    await p.evaluate(() => { __G.keys.fwd = false; __dbg.toggleMap(true); }); await wait(700); await shot('9_map'); await p.evaluate(() => __dbg.toggleMap(false));
    await p.evaluate(() => { const c = __G.world.cenotes[0]; __G.diver.pos.set(c.x + 3, -.5, c.z + 4); }); await wait(500); await shot('10_surface');
    await p.evaluate(() => __dbg.doAction('interact')); await wait(2500); await shot('11_exit'); await wait(6500); await shot('12_report');
  } catch (e) { console.log('中断', e.message.split('\n')[0]); }
  [...errs].slice(0, 14).forEach(e => console.log(e));
  await b.close();
})();
