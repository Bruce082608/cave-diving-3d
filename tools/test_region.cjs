// node build.js && node tools/test_region.cjs
// 选图页：主菜单只留「开始探索」，先选地图再选难度；六个位置里第二张在下载版只写去哪里玩，后四张占位。
// 首页和下载版不带第二张图的代码。网站上怎么进去见 ocean/tools/test_event.cjs 的 solo。
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const file = path.join(__dirname, '../洞穴潜水.html');

(async () => {
  const html = fs.readFileSync(file, 'utf8');
  assert(html.includes('const SEA_EDITION = false;'));
  assert(!/^(?:const|let|function|class) (?:SeaSave|SEA_DAYLIGHT_GLSL)\b/m.test(html), '下载版混入了第二张图的代码');

  const browser = await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}),
    args: process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu', '--mute-audio'] : ['--mute-audio']});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({width: 1366, height: 768});
    const url = pathToFileURL(file); url.search = '?debug&seed=2617';
    const ready = async () => { await page.waitForFunction(() => window.__dbg?.renderer, {timeout: 90000}); await page.waitForSelector('#loading.hidden', {timeout: 90000}); };
    await page.goto(url.href, {waitUntil: 'domcontentloaded'}); await ready();
    const gpu = await page.evaluate(() => {
      const gl = __dbg.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    });
    console.log('WebGL:', gpu || '未知渲染器');
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu), '没有确认硬件渲染：' + gpu);
    const click = s => page.$eval(s, el => el.click()), text = s => page.$eval(s, el => el.textContent);
    const shot = async name => { if (process.env.DIVE_PREVIEW) { await new Promise(f => setTimeout(f, 1400)); await page.screenshot({path: `${process.env.DIVE_PREVIEW}${name}.png`}); } };
    assert.doesNotMatch(await text('#menu'), /帕劳/, '主菜单不应直接出现第二张图');

    for (const lang of ['zh', 'en']) {
      if (await page.evaluate(() => document.documentElement.lang.slice(0, 2)) !== lang) await click('#btnLangQuick');
      await page.waitForFunction(l => document.documentElement.lang.startsWith(l), {}, lang);
      for (const [width, height] of [[1366, 768], [1920, 1080], [2560, 1080], [844, 390], [667, 375]]) {
        await page.setViewport({width, height});
        await click('#btnContinue');
        await page.waitForSelector('.regionView', {visible: true});
        await page.evaluate(() => Promise.all(document.querySelector('#panelCard').getAnimations().map(a => a.finished.catch(() => {}))));
        assert.equal(await page.$$eval('.regionMap', a => a.length), 6);
        assert.equal(await page.$$eval('.regionMap.empty:disabled', a => a.length), 4);
        for (const map of ['cave', 'sea']) {
          const at = `${lang} ${width}x${height} ${map}`;
          await click(`[data-map=${map}]`);
          const r = await page.evaluate(() => {
            const box = el => { const b = el.getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom}; }, one = s => box(document.querySelector(s));
            const kids = [...document.querySelector('.regionText').children].filter(e => e.getClientRects().length).map(box);
            return {title: one('.regionView h1'), first: kids[0], last: kids.at(-1), strip: one('.regionStrip'), back: one('#setClose'), kick: one('.regionKick em'),
              cut: [...document.querySelectorAll('.regionMap')].filter(b => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map(b => b.textContent),
              go: !!document.querySelector('#regionGo'), state: document.querySelector('.regionKick em').textContent, medals: document.querySelectorAll('.regionMedals .medal').length};
          });
          assert.equal(r.go, map === 'cave', at + ' 下载版只有第一张图能进入');
          assert.equal(r.medals, 0, at);
          if (map === 'sea') { assert.match(r.state, lang === 'zh' ? /^在网页版开放$/ : /^Open on the website$/, at); assert.match(await text('.regionNote'), /cavediving3d\.com/); }
          assert(r.first.t >= r.title.b - 2 && r.last.b <= r.strip.t && r.strip.b <= height && r.strip.r <= width, at + ' 内容超出屏幕或互相重叠 ' + JSON.stringify(r));
          assert(r.kick.r <= r.back.l || r.kick.t >= r.back.b, at + ' 返回按钮被遮住');
          assert.deepEqual(r.cut, [], at + ' 地图卡片的字被截断');
          await shot(`region-${map}-${lang}-${width}`);
        }
        if (width > 900) {
          await click('.regionPlace nav button:nth-child(4)');
          assert.equal(await text('.regionPlace b'), lang === 'zh' ? '蓝洞' : 'Blue Holes');
          assert.equal(await page.$$eval('.regionShot.on', a => a.length), 1);
        }
        await click('#setClose');
        await page.waitForSelector('#panel.hidden');
      }
    }

    // 流程：选图 → 换存档 → 回到选图 → 难度 → 装备
    await click('#btnLangQuick'); await page.setViewport({width: 1366, height: 768});
    await click('#btnContinue'); await click('#regionSlots');
    await page.waitForSelector('.logLeaf', {visible: true}); await click('#setClose');
    assert(await page.$('.regionView'), '关闭存档管理后应回到选图页');
    await click('#regionSlots'); await click('.bookIndex [data-leaf="1"]'); await click('[data-slot-new="1"]'); await click('[data-diff=casual]');
    await Promise.all([page.waitForNavigation({waitUntil: 'domcontentloaded'}), click('#diffGo')]); await ready();
    assert(await page.$('#panel:not(.hidden) .regionView'), '换好存档后应回到选图页');
    assert.match(await text('.regionSave'), /存档 02/);
    await click('#regionGo'); assert(await page.$('#btnKitGo'), '新存档已经定过难度，直接去整理装备');
    await click('#setClose');
    // 从没选过难度的存档，重开页面以后仍要先选
    await page.goto(url.href + '&slot=1', {waitUntil: 'domcontentloaded'}); await ready();
    assert.equal(await page.evaluate(() => __G.slot), 0);
    await click('#btnContinue'); await click('#regionGo');
    assert(await page.$('#diffGo'), '还没选过难度的存档应先选难度');
    await click('#setClose'); assert(await page.$('.regionView'), '难度页返回到选图页');
    await click('#regionGo'); await click('[data-diff=real]'); await click('#diffGo');
    assert(await page.$('#btnKitGo')); assert.equal(await page.evaluate(() => __G.difficulty), 'real');
    assert.deepEqual(errors, []);
    console.log('选图页检查通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
