// 海图选点、小艇送人、海床测绘。node build.js && node ocean/tools/test_chart.cjs   PART=desk|phone 只跑一种屏幕，CAVE_SHOTS 指定目录时存截图
const assert = require('node:assert/strict'), path = require('node:path'), { pathToFileURL } = require('node:url'), puppeteer = require('puppeteer-core');
const wait = ms => new Promise(f => setTimeout(f, ms)), shots = process.env.CAVE_SHOTS;
async function run(b, phone) {
  const p = await (await b.createBrowserContext()).newPage(), errors = [], name = phone ? 'phone' : 'desk';
  await p.setViewport(phone ? { width: 844, height: 390, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { width: 1600, height: 900 });
  p.on('pageerror', e => errors.push((e.stack || e.message).slice(0, 400))); p.on('console', m => { if (m.type() === 'error' && !/warning X\d+|WebSocket|ERR_|404/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await p.evaluateOnNewDocument(q => { if (!localStorage.getItem('wuguang_cave_settings_v1')) localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({ quality: q, qualityAuto: false, qualityV2: true })); localStorage.setItem('cave.updates.read', '9999'); }, phone ? 'low' : 'high');
  const shot = async n => { if (shots) await p.screenshot({ path: path.join(shots, `chart_${name}_${n}.png`) }); };
  const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1'; await p.goto(u.href);
  await p.waitForFunction(() => window.__G && __G.state === 'menu' && document.querySelector('#loading').classList.contains('hidden'), { timeout: 60000 });
  if (!phone) console.log('WebGL:', await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
  // 主菜单选潜点：点浅滩被拒，点外海定下入水点
  await p.evaluate(() => { __G.difficulty = 'normal'; __G.diffChosen = true; __dbg.openDiveEntry(); }); await wait(500); await shot('1_site');
  const tap = (x, z) => p.evaluate((x, z) => { const cv = document.querySelector('#seaChart'), b = cv.getBoundingClientRect(), q = __dbg.SeaChart.plot(cv); cv.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.left + q.X(x) / cv.width * b.width, clientY: b.top + q.Z(z) / cv.height * b.height })); return __dbg.SEA.pin; }, x, z);
  assert.equal(await tap(1120, 860), null, '在岛上也能下水'); assert.match(await p.$eval('.seaNote', e => e.textContent), /太浅/);
  const pin = await tap(-560, -120); assert(pin && Math.hypot(pin.x + 560, pin.z + 120) < 12, '点到的位置不对 ' + JSON.stringify(pin)); await wait(200); await shot('2_pin');
  const over = await p.evaluate(() => { const q = document.querySelector('.seaSide'), b = document.querySelector('.seaSide .btnRow').getBoundingClientRect(); return [q.scrollWidth - q.clientWidth, Math.round(b.bottom - innerHeight), getComputedStyle(document.querySelector('.seaNote')).fontSize]; }); assert(over[0] <= 1 && over[1] <= 0, '说明栏超出屏幕 ' + over);
  await p.evaluate(() => document.querySelector('#btnLaunchDive').click()); await p.waitForFunction(() => __G.state === 'shore', { timeout: 8000 }); await wait(600);
  // 岸上电脑里也能打开，取消再重选
  await p.evaluate(() => { const { shore: s, Dock } = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.pcU).addScaledVector(s.v, .2); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); }); await wait(500);
  await shot('3_pc'); await p.evaluate(() => document.querySelector('#pcChart').click()); await wait(300); await shot('3_laptop');
  await p.evaluate(() => document.querySelector('#entryCard [data-cen="0"]').click()); assert.equal(await p.evaluate(() => __dbg.SEA.pin), null, '选潜点没有取消入水点');
  await tap(-560, -120); await p.keyboard.press('Escape'); await wait(200); assert.deepEqual(await p.evaluate(() => [document.querySelector('#entryModal').classList.contains('hidden'), document.querySelector('#laptop').classList.contains('hidden')]), [true, false], 'Esc 应该先回到电脑');
  await p.evaluate(() => document.querySelector('#pcClose').click()); await wait(200);
  await p.evaluate(() => { const { shore: s, Dock } = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); });
  assert.match(await p.$eval('#dockUse', e => e.textContent), /登艇出海/); await wait(200); await shot('4_board');
  await p.evaluate(() => document.querySelector('#dockUse').click());
  const t = Date.now(); await p.waitForFunction(() => __dbg.SeaBoat.state === 'carry', { timeout: 6000 }); await wait(1900); await p.waitForFunction(() => +document.querySelector('#fade').style.opacity < .15, { timeout: 12000 }); await shot('5_boat');
  await p.waitForFunction(() => __G.state === 'diving', { timeout: 15000 }); console.log(name, '登艇到入水', Date.now() - t, 'ms'); await wait(900); await shot('6_water');
  const at = await p.evaluate(() => __G.diver.pos.toArray()); assert(Math.hypot(at[0] - pin.x, at[2] - pin.z) < 6 && at[1] < 0, '没有在选的地方入水 ' + at);
  // 往蓝角游，测绘随之增加；存档读回来结果一样
  const grown = await p.evaluate(async () => { const { SeaSurvey, SEA, step } = __dbg, d = __G.diver, a = SeaSurvey.count; for (let i = 0; i <= 24; i++) { const x = -720 - i * 4, z = -330 + (i % 5) * 12; d.pos.set(x, Math.min(-3, Math.max(-22, __dbg.WF.height(x, z) + 9)), z); d.vel.set(0, 0, 0); step(14, 1 / 30); await new Promise(r => setTimeout(r, 0)); } return [a, SeaSurvey.count, SEA.surveyHud(d.pos), document.querySelector('#info').innerText]; });
  assert(grown[1] > grown[0] + 10, '没有测绘到海床 ' + grown); assert.equal(await p.evaluate(() => __G.state), 'diving'); if (!phone) assert.match(grown[3], /海床\s*\d+%/); console.log(name, '测绘格', grown[0], '→', grown[1], grown[3].replace(/\n/g, ' '));
  await wait(500); await shot('7_hud');
  await p.evaluate(() => __dbg.toggleMap(true)); await wait(500); await shot('8_map'); await p.evaluate(() => __dbg.toggleMap(false));
  // 浮出水面，小艇来接，回到出发的岸站
  await p.evaluate(async () => { const d = __G.diver; d.pos.set(-640, -.2, -240); d.vel.set(0, 0, 0); d.T.set(__dbg.Deco.tissues()); d.dcs = 0; d.cns = 0; });
  const from = Date.now(); let state; while (Date.now() - from < 45000) { state = await p.evaluate(() => { const d = __G.diver; if (__G.state === 'diving') { d.pos.y = Math.max(d.pos.y, .02); __G.keys.up = true; if (__dbg.SeaBoat.state === 'waiting') __dbg.doAction('interact'); } return __G.state; }); if (state === 'surface') break; await wait(250); }
  assert.equal(state, 'surface', '小艇没有把人接回来'); await wait(700); await shot('9_report'); assert.equal(await p.evaluate(() => __G.lastCenote), 0); assert.match(await p.$eval('#surfaceCard', e => e.innerText), /海床测绘/);
  const n = await p.evaluate(() => { __dbg.writeSave?.(); return __dbg.SeaSurvey.count; }); await p.evaluate(() => document.querySelector('#btnSurfMenu').click()); await p.reload(); await p.waitForFunction(() => window.__G && __G.state === 'menu' && document.querySelector('#loading').classList.contains('hidden'), { timeout: 60000 });
  assert.equal(await p.evaluate(() => __dbg.SeaSurvey.count), n, '重新载入后测绘变了');
  assert.deepEqual(errors, []); console.log('PASS', name);
}
(async () => {
  const b = await puppeteer.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  try { const all = { desk: () => run(b, false), phone: () => run(b, true) }; await Promise.all((process.env.PART ? [process.env.PART] : Object.keys(all)).map(k => all[k]())); } finally { await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
