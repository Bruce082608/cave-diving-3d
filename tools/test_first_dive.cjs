// 空存档从首页走到水下。键鼠改过键，触屏交换过左右手；不传送，不替玩家设握绳状态。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const wait = n => new Promise(r => setTimeout(r, n));
const url = pathToFileURL(path.join(__dirname, '../洞穴潜水.html')).href + '?debug&seed=2617';

async function run(browser, touch) {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage(), errors = [];
  const shot = async tag => {
    if (process.env.CAVE_SHOTS) await page.screenshot({ path: path.join(process.env.CAVE_SHOTS, 'first-' + (touch ? 'phone-' : '') + tag + '.png') });
  };
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(20000);
  await page.setViewport(touch ? {width: 740, height: 360, isMobile: true, hasTouch: true} : {width: 1366, height: 768});
  await page.evaluateOnNewDocument(touch => {
    localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({
      quality: 'medium', qualityV2: true, qualityAuto: false, touchFlip: touch,
      keymap: touch ? {} : {fwd:'Enter', down:'Backspace', up:'KeyO', interact:'Mouse2', dpvGear:'KeyF'}
    }));
  }, touch);
  await page.goto(url, {waitUntil:'domcontentloaded', timeout:90000});
  await page.waitForFunction(() => window.__dbg?.renderer, {timeout:90000});
  const gpu = await page.evaluate(() => {
    const gl = __dbg.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  console.log(touch ? 'touch' : 'desktop', gpu);
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
  await page.waitForSelector('#loading.hidden', {timeout:120000});
  const visible = s => page.waitForSelector(s, {visible:true});
  const read = s => page.$eval(s, el => el.innerText);
  const click = async s => {
    await visible(s);
    await page.evaluate(() => Promise.all(document.getAnimations().filter(a => ['unpack','turnLeaf'].includes(a.animationName)).map(a => a.finished.catch(() => {}))));
    await (touch ? page.tap(s) : page.click(s));
  };
  for (const s of ['#btnContinue','#regionGo','#diffGo','#btnKitGo']) await click(s);
  assert(await page.$eval('#entryGuide', e => e.checked));
  await click('#btnLaunchDive');
  await visible('#dockGuide');
  const hint = await read('#dockGuide');
  assert.match(hint, touch ? /摇杆.*黄框.*跳水/ : /回车.*黄框.*鼠标右键.*跳水/);
  await wait(350);
  await shot('dock');
  if (touch) {
    const [x, y] = await page.evaluate(() => __dbg.TouchLayout.stick());
    assert(x > 370);
    await page.touchscreen.touchStart(x,y);
    await page.touchscreen.touchMove(x,y-75);
  } else await page.keyboard.down('Enter');
  await visible('#dockUse[data-target=jump]');
  if (touch) await page.touchscreen.touchEnd(); else await page.keyboard.up('Enter');
  assert.equal(await page.$eval('#dockGuide', el => el.offsetHeight), 0);
  const act = () => touch ? click('#tAct') : page.mouse.click(675,375,{button:'right'});
  if (touch) await click('#dockUse'); else await act();
  await page.waitForFunction(() => __G.state === 'diving');
  await visible('#diveGuide');
  await page.evaluate(()=>__dbg.earnAchievement('crossing'));
  assert(!await page.$('#achievementNotices .medalFlash'),'勋章不能盖住首潜提示');
  assert.match(await read('#guideCopy'), touch ? /摇杆/ : /回车/);
  await shot('swim');
  if (touch) {
    assert.doesNotMatch(await read('#guideCopy'), /左摇杆|右侧/);
    await click('#guideSkip');
  } else {
    await page.keyboard.down('Enter');
    await page.waitForFunction(() => document.querySelector('#guideProgress').innerText === '2 / 5');
    await page.keyboard.up('Enter');
    assert.match(await read('#guideCopy'), /退格.*O/);
    assert.match(await read('#guideSkip'), /Del/);
    await page.keyboard.down('Backspace');
    assert(await page.evaluate(()=>__G.keys.down));
    await page.keyboard.up('Backspace');
    await shot('marker');
    // 只校正视角。沿着首潜标记游过去，实测交互距离与抓绳、松手提示。
    await page.evaluate(() => {
      const d = __G.diver, id = __G.lastCenote;
      const line = __G.lines.find(l => l.permanent && l.edge && (l.edge.a === id || l.edge.b === id));
      const v = line.pts[line.edge.a === id ? 0 : line.pts.length-1].clone().sub(d.pos);
      d.yaw = Math.atan2(-v.x, -v.z); d.pitch = Math.atan2(v.y, Math.hypot(v.x,v.z));
      __dbg.Attitude.reset(d);
    });
    await page.keyboard.down('Enter');
    await page.waitForFunction(() => document.querySelector('#guideTitle').innerText.includes('抓住'), {timeout:35000});
    await page.keyboard.up('Enter');
    await act();
    await page.waitForFunction(() => __G.diver.onLine && document.querySelector('#guideProgress').innerText === '3 / 5');
    await shot('grip');
    await act();
    await page.waitForFunction(() => !__G.diver.onLine && document.querySelector('#guideProgress').innerText === '4 / 5');
    await page.keyboard.press('Enter');
    assert.equal(await read('#guideProgress'), '5 / 5');
    await page.keyboard.press('Enter');
  }
  await page.waitForSelector('#diveGuide.hidden');
  await visible('#achievementNotices .medalFlash');
  assert.equal(await page.evaluate(() => localStorage.getItem('wuguang_cave_guide_seen_v1')), '1');
  assert.deepEqual(errors, []);
  await ctx.close();
}

(async () => {
  const b = await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
    args:process.platform === 'win32' ? ['--use-angle=d3d11','--force_high_performance_gpu','--mute-audio'] : ['--mute-audio']});
  try { for (const touch of [false,true]) await run(b,touch); }
  finally { await b.close(); }
  console.log('PASS: guided first dive, custom keys and mouse, actual grip, mirrored touch controls');
})().catch(e => { console.error(e); process.exit(1); });
