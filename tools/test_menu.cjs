// node build.js && node tools/test_menu.cjs
// 开发测试需 puppeteer-core 和 Chrome，可用 CHROME_PATH 指向浏览器。仅操作临时用户目录。
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');

async function run(browser) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width:1366, height:768});
  const url = pathToFileURL(path.join(__dirname, '../洞穴潜水.html'));
  url.search = '?debug&seed=2617';
  const loaded = async () => {
    await page.waitForFunction(() => window.__dbg?.renderer, {timeout:60000});
    const gpu = await page.evaluate(() => {
      const gl = __dbg.renderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    });
    console.log('WebGL:', gpu || '未知渲染器');
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu),
      '没有确认硬件渲染，请换用可访问真实显卡的浏览器');
    await page.waitForSelector('#loading.hidden', {timeout:90000});
  };
  const click = async selector => {
    await page.waitForSelector(selector, {visible:true, timeout:5000});
    await page.click(selector);
    await page.evaluate(() => Promise.all(document.getAnimations()
      .filter(a => ['unpack','turnLeaf'].includes(a.animationName)).map(a => a.finished.catch(() => {}))));
  };
  const reload = async selector => {
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded', timeout:90000}), page.click(selector)]);
    await loaded();
  };
  const slots = () => page.evaluate(() => __dbg.loadAllSlots().map(s => s && [s.seed,s.difficulty]));

  await page.goto(url.href, {waitUntil:'domcontentloaded'});
  await loaded();
  assert(await page.$eval('#btnUpdates',b=>b.classList.contains('unread')));
  assert(await page.$eval('#updateLog',el=>!el.open));
  await click('#btnUpdates');
  const note = () => page.$eval('#updateLog article', el => el.querySelector('time').dateTime);
  assert(await page.$eval('#updateLog', el => el.open && getComputedStyle(el).backgroundImage.includes('data:image/webp')));
  const latest = await note();
  if (process.env.DIVE_PREVIEW) await page.screenshot({path:process.env.DIVE_PREVIEW+'notes.png'});
  assert.match(latest,/T\d\d:\d\d:\d\d\+08:00$/);
  const issues = require('./updates.cjs').archive();
  assert.equal(await page.$eval('#updateLog output', el=>el.textContent), `1 / ${issues.length}`);
  assert.equal(latest,issues[0].at);
  await click('#notesNext');
  assert.equal(await note(),issues[1].at);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await note(),latest);
  await page.type('#notesSearch','共享扬沙');
  await click(`#updateLog [data-issue="${issues.length-1}"]`);
  assert(await page.$eval('#notesNext',el=>el.disabled));
  assert.equal(await note(),issues.at(-1).at);
  await page.setViewport({width:844,height:390});
  await click('#notesBrowse');
  await click('#notesLatest');
  await click('#notesNext');
  await page.evaluate(()=>{
    const d=document.querySelector('#updateLog');
    const touch=x=>new Touch({identifier:1,target:d,clientX:x,clientY:240});
    d.dispatchEvent(new TouchEvent('touchstart',{touches:[touch(60)]}));
    d.dispatchEvent(new TouchEvent('touchend',{changedTouches:[touch(240)]}));
  });
  assert.equal(await note(),latest);
  assert(await page.$eval('#updateLog article',el=>el.scrollWidth<=el.clientWidth+1));
  await click('#notesClose');
  await page.setViewport({width:1366,height:768});
  await click('#btnUpdates');
  assert(await page.$eval('#updateLog', el => el.open));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#updateLog:not([open])');
  const initial = await slots();
  assert(await page.$eval('#btnObserve', b => b.disabled));
  await page.focus('#btnContinue');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'btnSchool');
  await click('#btnSurvey');
  await page.waitForSelector('#menu.survey #menuMapCanvas',{visible:true});
  await page.keyboard.press('Escape');
  await page.waitForSelector('#menu:not(.survey) #menuMapCanvas',{visible:true});
  await page.hover('#btnPack');
  await page.waitForFunction(()=>getComputedStyle(document.getElementById('btnPack'),'::before').opacity==='1');
  await click('#btnContinue');
  await click('#regionGo');
  await click('[data-diff=normal]');
  await click('#diffGo');
  await click('#btnKitGo');
  await click('#btnEntryBack');

  await click('#btnArchive');
  await click('#btnSlots');
  await click('.leafTabs [data-leaf="2"]');
  await click('[data-slot-new="2"]');
  await click('[data-diff=casual]');
  await reload('#diffGo');
  assert.equal(await page.evaluate(() => __G.slot), 2);
  assert.equal((await slots())[2][1], 'casual');
  await click('#btnArchive');
  await click('#btnSlots');
  await click('.bookIndex [data-leaf="0"]');
  await reload('[data-slot-load="0"]');
  assert.equal(await page.evaluate(() => __G.slot), 0);
  assert.equal((await slots())[0][0], initial[0][0]);

  await click('#btnArchive');
  await click('#btnSlots');
  await click('.bookIndex [data-leaf="2"]');
  const before = await slots();
  await click('[data-slot-del="2"]');
  await click('#confirmNo');
  await page.waitForSelector('#stationConfirm:not([open])');
  assert.deepEqual(await slots(), before);
  await click('[data-slot-reset="2"]');
  await click('#confirmYes');
  await page.waitForSelector('#stationConfirm:not([open])');
  await click('[data-diff=real]');
  await click('#diffGo');
  const after = await slots();
  assert.notEqual(after[2][0], before[2][0]);
  assert.equal(after[2][1], 'real');
  await click('[data-slot-del="2"]');
  await click('#confirmYes');
  await page.waitForSelector('#stationConfirm:not([open])');
  await page.waitForFunction(() => __dbg.loadAllSlots()[2] === null);
  assert.equal((await slots())[2], null);
  await page.keyboard.press('Escape');

  for (const name of ['Pack', 'Achievements', 'Settings', 'Help', 'Credits']) {
    if (await page.$('#homeNav.hidden')) await page.keyboard.press('Escape');
    if(name!=='Pack') await click(name==='Achievements'?'#btnArchive':'#btnOptions');
    await click('#btn' + name);
    if (name === 'Help') await click('[data-help-tab=diff]');
    if (name === 'Settings') {
      // 前面新建过休闲存档，共用的浮力设置仍为简化，切回写实才能操作 BCD。
      await page.select('#setBuoy', 'real');
      assert.equal(await page.evaluate(() => __dbg.settings.buoyancy), 'real');
      await click('#setInv');
      assert(await page.evaluate(() => __dbg.settings.invertY));
    }
    if (name === 'Achievements') {
      assert.equal(await page.$eval('#medalPage', el=>el.textContent),'1 / 2');
      assert.equal(await page.$eval('.achievementList', list=>list.children.length),8);
      await click('#medalTurn');
      assert.equal(await page.$eval('.secrets b', el=>el.textContent),'？？？');
      assert(await page.$eval('.achievementList', el=>el.hidden));
      await click('#medalTurn');
      assert(await page.$eval('.secrets', el=>el.hidden));
      await page.evaluate(() => {
        for (const id of ['homeWater','firstLight','crossing','reelReturn','grottoReturn','expedition','deepReturn','cartographer']) {
          __G.achievements.add(id);
        }
        __G.dives = 1;
      });
    }
    await click('#setClose');
  }
  await page.keyboard.press('Escape');
  await click('#btnContinue');
  await click('#regionGo');
  await click('#btnEntryBack');
  await click('#btnArchive');
  await click('#btnObserve');
  await click('.entryItem:nth-child(2)');
  assert.equal(await page.$eval('.entryItem.active', e => e.dataset.cen), '1');
  await click('#btnEntryBack');
  await click('#btnContinue');
  await click('#regionGo');
  if (await page.$eval('#entryGuide', e => e.checked)) await click('#entryGuide');
  await click('#btnLaunchDive');
  await page.waitForFunction(() => __G.state === 'shore');
  assert(await page.evaluate(() => __dbg.Dock.walking() && !document.querySelector('dialog[open]')));
  // 使用固定种子的栈桥，走到下水点，让正常入水流程初始化潜水日志和仪表。
  await page.evaluate(() => {
    __G.diver.yaw=__dbg.shore.yaw;
    for (let i=0; i<250 && __dbg.Dock.target() !== 'jump'; i++) {
      const side=__G.diver.pos.clone().sub(__dbg.shore.origin).dot(__dbg.shore.v);
      __G.keys=side>.05 ? {right:true} : {fwd:true};
      __dbg.Dock.update(1/60);
    }
    __G.keys = {};
    if (__dbg.Dock.target() !== 'jump') throw Error('未到达下水点');
    document.querySelector('#dockUse').click();
    if (__G.state !== 'entering') throw Error('未进入入水过场');
    // 过场前 0.5 秒忽略跳过键，先推进模拟时钟，再通过真实按键跳过。
    __dbg.step(12, 1/20);
  });
  await page.keyboard.press('Space');
  await page.waitForFunction(() => __G.state === 'diving' && document.getElementById('computer').width > 340);
  assert(await page.$eval('#computer', c => {
    const box = c.getBoundingClientRect();
    return getComputedStyle(c).backgroundImage !== 'none' && box.width > 0 &&
      box.right < document.getElementById('quickHud').getBoundingClientRect().left;
  }));
  // 冲刺、滚转与 BCD 同时按下，只有方向键控制充放气。
  const bcd = () => page.evaluate(() => { __dbg.step(2); return __G.diver.bcd; });
  const initialGas = await bcd();
  await page.keyboard.down('Shift');
  await page.keyboard.down('e');
  assert(await page.evaluate(() => __G.keys.boost && __G.keys.rollR && !__G.keys.inflate));
  assert.equal(await bcd(), initialGas);
  await page.keyboard.down('ArrowUp');
  const inflated = await bcd();
  assert(inflated > initialGas);
  assert(await page.evaluate(() => __G.keys.boost && __G.keys.rollR && __G.keys.inflate));
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('e');
  await page.keyboard.down('q');
  await page.keyboard.down('ArrowDown');
  assert((await bcd()) < inflated);
  assert(await page.evaluate(() => __G.keys.boost && __G.keys.rollL && __G.keys.deflate));
  await page.keyboard.up('ArrowDown');
  await page.keyboard.up('q');
  await page.keyboard.up('Shift');
  console.log('Independent boost, roll and BCD controls passed');
  const lamp = () => page.evaluate(() => {
    __dbg.step(3);
    const d = __G.diver;
    return { kind:d.activeLightKind, intensity:__dbg.flashlight.intensity, bat:[...d.light.bat] };
  });
  if ((await lamp()).kind !== 'off') await page.mouse.click(683, 384, { button: 'middle' });
  await page.mouse.click(683, 384, { button: 'middle' });
  assert(['primary','dpv'].includes((await lamp()).kind));
  await page.keyboard.press('b');
  const backup = await lamp();
  assert.equal(backup.kind, 'backup');
  assert(backup.intensity > 0 && backup.bat[1] < 100 && backup.bat[2] === 100);
  await page.keyboard.press('b');
  const dark = await lamp();
  assert.equal(dark.kind, 'off');
  assert.equal(dark.intensity, 0);
  assert.deepEqual((await lamp()).bat, dark.bat);
  await page.keyboard.press('Escape');
  // 抬腕的前 180 毫秒里按钮还在移动，先等表盘到位，再按真实屏幕坐标点击。
  await page.waitForSelector('#pause:not(.hidden) .wristShell',{visible:true});
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a=>a.animationName==='raiseArm')
    .map(a=>a.finished.catch(()=>{}))));
  await click('#btnAbort');
  await page.waitForSelector('#abortCheck',{visible:true});
  await page.keyboard.press('Escape');
  assert(await page.evaluate(()=>__G.paused && document.querySelector('#abortCheck.hidden')!==null));
  await click('#btnPSettings');
  await click('#setInv');
  await page.keyboard.press('Escape');
  await click('#btnPHelp');
  await click('[data-help-tab=know]');
  await click('#setClose');
  await page.waitForSelector('#pause:not(.hidden)', {timeout:3000});
  assert(await page.evaluate(() => __G.paused));
  assert.deepEqual(errors, []);
  console.log('Menu, save slots, first dive, observation and pause passed');
}

async function main() {
  const browser = await puppeteer.launch({
    ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
    args:process.platform === 'win32' ? ['--use-angle=d3d11','--force_high_performance_gpu'] : []
  });
  try { await run(browser); } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
