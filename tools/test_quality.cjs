// 手动切换画质：提示先上屏、动画不停、切完画面和设置对得上。
//   node build.js && NODE_PATH=C:/code/AgentDesk/node_modules node tools/test_quality.cjs [html]
const assert = require('node:assert/strict'), path = require('node:path'), {pathToFileURL} = require('node:url');
const puppeteer = require('puppeteer-core');
const html = path.resolve(process.argv[2] || path.join(__dirname, '../洞穴潜水.html'));
(async () => {
  const browser = await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}), headless: 'new',
    args: ['--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : [])]});
  try {
    const p = await browser.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (/^切换画质/.test(m.text())) errors.push(m.text()); });
    await p.setViewport({width: 1280, height: 720});
    await p.evaluateOnNewDocument(() => {
      localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: 'high', qualityV2: true, qualityAuto: false, autoLevelV2: true}));
      localStorage.setItem('wuguang_cave_slots_v3', JSON.stringify([{seed: 2617, difficulty: 'casual', dives: 2}]));
    });
    await p.goto(pathToFileURL(html).href + '?debug&slot=1', {waitUntil: 'domcontentloaded', timeout: 60000});
    await p.waitForFunction(() => window.__dbg?.renderer, {timeout: 60000});
    await p.waitForSelector('#loading.hidden', {timeout: 60000});
    console.log('WebGL:', await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); }));
    await p.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); document.querySelector('#btnSettings').click(); });
    for (const q of ['low', 'high', 'extreme']) {
      const r = await p.evaluate(async q => {
        const box = document.querySelector('#qualitySwitch'), s = document.querySelector('#setQ'), t0 = performance.now(); let last = t0, block = 0;
        const probe = setInterval(() => { const n = performance.now(); block = Math.max(block, n - last); last = n; }, 5);
        s.focus(); s.value = q; s.dispatchEvent(new Event('input', {bubbles: true})); s.dispatchEvent(new Event('change', {bubbles: true}));
        const open = box.open, text = box.querySelector('h2').textContent, spin = box.querySelector('.qsDial i').getAnimations()[0]?.playState;
        while (box.open) await new Promise(r => setTimeout(r, 20));
        clearInterval(probe);
        return {open, text, spin, ms: Math.round(performance.now() - t0), block: Math.round(block), quality: __dbg.settings.quality, h: __dbg.post.h, shadow: __dbg.renderer.shadowMap.enabled,
          pending: __dbg.renderer.info.programs.filter(x => !x.isReady()).length, focus: document.activeElement.id};
      }, q);
      console.log(q, JSON.stringify(r));
      assert(r.open, '选完画质，提示没有立刻出现'); assert(/正在切换到/.test(r.text)); assert.equal(r.spin, 'running');
      assert.equal(r.quality, q); assert.equal(r.h, q === 'low' ? 432 : 720); assert.equal(r.shadow, q !== 'low');
      assert.equal(r.pending, 0); assert.equal(r.focus, 'setQ');
    }
    const adaptive = await p.evaluate(() => {
      const {adaptive:a, post, settings, flashlight} = __dbg;
      const record = () => [a.level,post.samples,flashlight.castShadow];
      const initial = record();
      for (let n=0;n<80;n++) a.sample(1/60,60);
      a.sample(.8,60); a.sample(1/60,60);
      const isolated = record();
      for (let n=0;n<4;n++) a.sample(.8,60);
      const slow = record();
      for (let n=0;n<9;n++) a.sample(.8,60);
      const stalled = record();
      for (let n=0;n<3700;n++) a.sample(1/60,60);
      const recovered = record();
      settings.aa='msaa'; a.apply(6); const manual = record();
      settings.aa='auto'; a.apply(0);
      return {initial, isolated, slow, stalled, recovered, manual, quality:settings.quality};
    });
    console.log('自适应', adaptive);
    assert.deepEqual(adaptive.isolated,adaptive.initial);
    assert.equal(adaptive.slow[0],3);
    assert.deepEqual(adaptive.stalled,[6,0,true]);
    assert.deepEqual(adaptive.recovered,adaptive.initial);
    assert.deepEqual(adaptive.manual,[6,adaptive.initial[1],true]);
    assert.equal(adaptive.quality,'extreme');
    assert.deepEqual(errors, []);
    console.log('画质切换通过');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
