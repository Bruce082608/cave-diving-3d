// node build.js && node tools/test_region.cjs
// 公开版里的「归墟之海」只有预告：不能进入，也不能带出未公开的代码。
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const puppeteer = require('puppeteer-core');
const file = path.join(__dirname, '../洞穴潜水.html');

(async () => {
  const html = fs.readFileSync(file, 'utf8');
  assert(html.includes('const SEA_EDITION = false;'));
  assert(!/^(?:const|let|function|class) (?:SeaSave|SEA_DAYLIGHT_GLSL)\b/m.test(html), '公开版混入了第二水域的代码');

  const browser = await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}),
    args: process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu', '--mute-audio'] : ['--mute-audio']});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({width: 1366, height: 768});
    const url = pathToFileURL(file); url.search = '?debug&seed=2617';
    await page.goto(url.href, {waitUntil: 'domcontentloaded'});
    await page.waitForFunction(() => window.__dbg?.renderer, {timeout: 60000});
    const gpu = await page.evaluate(() => {
      const gl = __dbg.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    });
    console.log('WebGL:', gpu || '未知渲染器');
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu), '没有确认硬件渲染：' + gpu);
    await page.waitForSelector('#loading.hidden', {timeout: 90000});
    const click = s => page.$eval(s, el => el.click());
    assert(await page.$eval('#btnRegion', el => el.classList.contains('fresh')));

    for (const lang of ['zh', 'en']) {
      if (await page.evaluate(() => document.documentElement.lang.slice(0, 2)) !== lang) await click('#btnLangQuick');
      await page.waitForFunction(l => document.documentElement.lang.startsWith(l), {}, lang);
      assert.match(await page.$eval('#btnRegion', el => el.textContent), lang === 'zh' ? /^归墟之海.*即将在 Steam 上线$/ : /^Sea of Guixu.*Coming to Steam$/, lang + ' 切换语言后按钮文字没跟上');
      for (const [width, height] of [[1366, 768], [1920, 1080], [844, 390]]) {
        await page.setViewport({width, height});
        const at = `${lang} ${width}x${height}`;
        await page.waitForSelector('#btnRegion', {visible: true});
        if (process.env.DIVE_PREVIEW) await page.screenshot({path: `${process.env.DIVE_PREVIEW}menu-${lang}-${width}.png`});
        await click('#btnRegion');
        await page.waitForSelector('.regionView', {visible: true});
        await page.evaluate(() => Promise.all(document.querySelector('#panelCard').getAnimations().map(a => a.finished.catch(() => {}))));
        const r = await page.evaluate(() => {
          const box = s => { const b = document.querySelector(s).getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom}; };
          return {kick: box('.regionKick'), state: box('.regionKick em'), h2: box('.regionText h2'), medals: box('.regionMedals'), strip: box('.regionStrip'), back: box('#setClose'),
            medalsN: document.querySelectorAll('.regionMedals .medal').length, go: !!document.querySelector('#regionGo')};
        });
        assert.equal(r.go, false, at + ' 公开版不能进入');
        assert.equal(r.medalsN, 8, at);
        assert(r.kick.t >= 0 && r.medals.b <= r.strip.t && r.strip.b <= height && r.strip.r <= width, at + ' 内容超出屏幕或互相重叠 ' + JSON.stringify(r));
        assert(r.state.r <= r.back.l || r.state.t >= r.back.b, at + ' 返回按钮被遮住');
        await click('.regionStrip button:nth-child(4)');
        assert.equal(await page.$eval('.regionPlace b', el => el.textContent), lang === 'zh' ? '方壶' : 'Fanghu Blue Hole');
        assert.equal(await page.$$eval('.regionShot.on', a => a.length), 1);
        if (process.env.DIVE_PREVIEW) { await new Promise(f => setTimeout(f, 1600)); await page.screenshot({path: `${process.env.DIVE_PREVIEW}region-${lang}-${width}.png`}); }
        await click('#setClose');
        await page.waitForSelector('#panel.hidden');
      }
    }
    assert.equal(await page.$eval('#btnRegion', el => el.classList.contains('fresh')), false);
    assert.deepEqual(errors, []);
    console.log('归墟之海预告页检查通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
