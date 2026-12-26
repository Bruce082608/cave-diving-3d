// 第二水域的流程测试。先 node build.js，再 node ocean/tools/test_sea.cjs；PART 只跑一部分，名字见文末 jobs，可以同时开几个。
const assert = require('node:assert/strict'), path = require('node:path'), {pathToFileURL} = require('node:url'), puppeteer = require('puppeteer-core');
const EIGHT = ['homeWater', 'firstLight', 'reelReturn', 'expedition', 'crossing', 'grottoReturn', 'deepReturn', 'cartographer'];
const LOCAL = '洞穴潜水-本地版.html', PUBLIC = '洞穴潜水.html';
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']}), errors = [];
  const ready = p => p.waitForFunction(() => window.__dbg?.renderer && document.querySelector('#loading').classList.contains('hidden'), {timeout: 90000});
  // file:// 的多次载入要共用存储，所以同一个测试里只开一个页面
  async function open(file, query, store = {}, size = [1600, 900], touch = false) {
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({width: size[0], height: size[1], hasTouch: touch, isMobile: touch});
    p.on('pageerror', e => errors.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
    p.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/warning X\d+/.test(t)) errors.push(t.slice(0, 300)); });
    // 装成 Steam 正式版，看解锁条件
    if (query.includes('steamtest')) await p.evaluateOnNewDocument(() => { window.caveWindow = {desktop: true}; window.caveSteam = new Proxy({}, {get: (_, k) => () => Promise.resolve(k === 'info' ? {available: true} : null)}); });
    await p.evaluateOnNewDocument(s => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, {wuguang_cave_settings_v1: JSON.stringify({quality: 'low', qualityAuto: false, qualityV2: true}), 'cave.updates.read': '9999', ...store});
    const u = pathToFileURL(path.join(__dirname, '../..', file)); u.search = query; await p.goto(u.href); await ready(p);
    const gpu = await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    assert(!/swiftshader|llvmpipe|warp|basic render/i.test(gpu), '软件渲染 ' + gpu);
    return p;
  }
  const click = (p, s) => p.evaluate(s => { const e = document.querySelector(s); if (!e) throw Error('找不到 ' + s); e.click(); }, s);
  const go = async (p, s) => { await Promise.all([p.waitForNavigation({waitUntil: 'domcontentloaded'}), click(p, s)]); await ready(p); };
  const profile = list => JSON.stringify({career: 1, achievements: list});
  const dive = p => p.evaluate(() => {
    const {Dock, beginDiving, shore: s} = __dbg, d = __G.diver; __dbg.setDifficulty('normal', true); Dock.enter(__G.lastCenote, false); __G.paused = false; document.querySelector('#menu').classList.add('hidden');
    d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); if (__G.state !== 'entering') throw Error('没有入水'); beginDiving();
  });
  const step = (p, n, dt = 1 / 20) => p.evaluate((n, dt) => { const {post} = __dbg, draw = post.render; post.render = () => {}; __dbg.step(n, dt); post.render = draw; return [__G.state, __G.diver.pos.toArray().map(v => +v.toFixed(1))]; }, n, dt);

  // 下载版：只有介绍和去处，没有入口，也没有第二水域的代码
  async function teaser() {
    const html = require('node:fs').readFileSync(path.join(__dirname, '../..', PUBLIC), 'utf8');
    for (const word of ['SeaStream', 'SEA_NODES', 'data-sea=', 'SeaFauna', '吊灯厅']) assert(!html.includes(word), '公开版里出现了 ' + word);
    for (const list of [[], EIGHT]) {
      const p = await open(PUBLIC, '?debug&seed=2617', {wuguang_cave_profile_v1: profile(list)});
      await click(p, '#btnContinue'); assert.match(await p.$eval('[data-map=sea]', e => e.textContent), /帕劳.*在网页版开放/s); await click(p, '[data-map=sea]'); await new Promise(r => setTimeout(r, 600));
      const t = await p.$eval('#panelCard', e => e.textContent);
      assert.match(t, /这张图不在下载版里，请到 cavediving3d\.com 游玩/); assert.doesNotMatch(t, /Steam/); assert.equal(await p.$('#regionGo'), null, '公开版出现了进入按钮');
      const shots = await p.$$eval('.regionShot', a => a.map(e => getComputedStyle(e).backgroundImage.length > 200)); assert.equal(shots.length, 7); assert(shots.every(Boolean), '预告画面没有打包进来');
      await p.evaluate(() => { localStorage.setItem('wuguang_cave_region_v1', 'sea'); }); await p.reload(); await ready(p);
      assert.equal(await p.evaluate(() => __G.world.cenotes.length), 5, '公开版被带进了别的地图');
      await p.close();
    }
    for (const [w, h, touch] of [[667, 375, true], [1024, 700, false], [2560, 1440, false]]) {
      const p = await open(PUBLIC, '?debug&seed=2617' + (touch ? '&touch=1' : ''), {}, [w, h], touch);
      await click(p, '#btnContinue'); await click(p, '[data-map=sea]'); await new Promise(r => setTimeout(r, 700));
      if (process.env.CAVE_SHOTS) await p.screenshot({path: path.join(process.env.CAVE_SHOTS, `region_${w}.png`)});
      const out = await p.evaluate(() => { const v = document.querySelector('.regionView').getBoundingClientRect(); return [...document.querySelectorAll('.regionView :is(h2,p,button,blockquote,.regionMedals)')].filter(e => e.getClientRects().length).map(e => [e.className || e.tagName, e.getBoundingClientRect()]).filter(([, r]) => r.left < v.left - 1 || r.right > v.right + 1 || r.top < v.top - 1 || r.bottom > v.bottom + 1).map(([n]) => n); });
      assert.deepEqual(out, [], `${w}×${h} 下有内容超出画面`);
      await p.close();
    }
    console.log('预告页通过');
  }
  // 本地版：解锁条件、进出、两份存档互不影响
  async function gate() {
    const p = await open(LOCAL, '?debug&seed=2617', {wuguang_cave_profile_v1: profile(EIGHT.slice(0, 7))});
    await click(p, '#btnContinue'); await click(p, '[data-map=sea]'); await new Promise(r => setTimeout(r, 300));
    assert.match(await p.$eval('[data-map=sea]', e => e.textContent), /可以下潜/); assert.doesNotMatch(await p.$eval('#panelCard', e => e.textContent), /成就|下载/);
    const cave = await p.evaluate(() => localStorage.getItem('wuguang_cave_slots_v3')), plain = s => JSON.stringify(JSON.parse(s), (k, v) => k === 'updatedAt' ? undefined : v);
    await go(p, '#regionGo');
    assert(await p.evaluate(() => !!__G.world.sea && __G.world.cenotes.length === 9));
    assert.equal(await p.evaluate(() => Math.floor(__G.clockMinutes % 1440 / 60)), 10, '新存档应从上午十点开始');
    assert(await p.$('#panel:not(.hidden) #diffGo'), '换到新地图后应先选难度'); await click(p, '#setClose'); assert.equal(await p.$eval('[data-map=sea]', e => e.getAttribute('aria-pressed')), 'true'); await click(p, '#setClose');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('wuguang_cave_ocean_v2'))[0].difficulty), undefined, '没选难度就替玩家定了');
    await dive(p); await p.evaluate(() => { __G.keys = {fwd: true}; }); await step(p, 120);
    await p.evaluate(() => { __G.keys = {}; __dbg.writeSave(); });
    const sea = await p.evaluate(() => JSON.parse(localStorage.getItem('wuguang_cave_ocean_v2')));
    assert.equal(sea[0].dives, 1); assert.equal(plain(await p.evaluate(() => localStorage.getItem('wuguang_cave_slots_v3'))), plain(cave), '海里的潜水改动了洞穴存档');
    // 导出再导入
    const io = await p.evaluate(() => { const {SaveFile} = __dbg, slots = __dbg.loadAllSlots(), sea = JSON.parse(localStorage.getItem('wuguang_cave_ocean_v2'))[0], r = SaveFile.read(SaveFile.pack(slots[0], {}, sea)); return [r.sea.home, r.sea.dives, r.sea.zones, r.sea.lastCenote, r.sea.cells.length === sea.cells.length, r.slot.seed]; });
    assert.deepEqual(io.slice(0, 2), [2617, 1]); assert.equal(io[4], true); assert.equal(io[5], 2617);
    const bad = await p.evaluate(() => { const {SaveFile} = __dbg, s = __dbg.loadAllSlots()[0]; const r = SaveFile.read(SaveFile.pack(s, {}, {v: 2, dives: 'x', zones: ['<img>', 'pot'], lastCenote: 99, staged: [{x: 1e9}], discovered: [1, 9999]})); return [r.sea.dives, r.sea.zones, r.sea.lastCenote, r.sea.staged.length, r.sea.discovered]; });
    assert.deepEqual(bad, [0, ['pot'], 0, 0, [1]]);
    await p.evaluate(() => { __G.state = 'menu'; }); await click(p, '#btnContinue'); await click(p, '[data-map=cave]'); await go(p, '#regionGo');
    assert.equal(await p.evaluate(() => __G.world.cenotes.length), 5, '没有回到洞穴');
    await p.close();
    // Steam 正式版：差一枚成就进不去，集齐就开放
    for (const n of [7, 8]) {
      const q = await open(LOCAL, '?debug&seed=2617&steamtest', {wuguang_cave_profile_v1: profile(EIGHT.slice(0, n))}); await click(q, '#btnContinue'); await click(q, '[data-map=sea]'); await new Promise(r => setTimeout(r, 300));
      const t = await q.$eval('#panelCard', e => e.textContent); if (n < 8) assert.match(t, /集齐八枚成就后开放.*7 \/ 8/s); else assert.match(t, /可以下潜/); assert.equal(!!await q.$('#regionGo'), n === 8); await q.close();
    }
    console.log('解锁、进出、存档通过');
  }
  // 走一遍：潜点、图鉴、勋章、小艇
  async function life() {
    const p = await open(LOCAL, '?debug&sea=1&seed=2617');
    await dive(p);
    // 开阔海面出水，小艇来接，回到出发的岸站
    await p.evaluate(() => { __dbg.tp(1080, -1, 1050, 0, 0); __G.diver.afloat = true; __G.keys = {up: true}; });
    let boat = ''; for (let i = 0; i < 60 && boat !== 'waiting'; i++) { await step(p, 40); boat = await p.evaluate(() => { __G.keys = {up: true}; return __dbg.SeaBoat.state; }); }
    assert.equal(boat, 'waiting', '小艇没有来接人');
    assert.match(await p.evaluate(() => { __dbg.step(1, .02); return document.querySelector('#prompt')?.textContent || ''; }), /登上小艇/);
    await p.evaluate(() => { __G.keys = {}; __dbg.doAction('interact'); }); assert.equal(await p.evaluate(() => __G.state), 'exiting');
    await step(p, 200); assert.equal(await p.evaluate(() => __G.state), 'surface', '返航后没有上岸');
    assert.equal(await p.evaluate(() => __dbg.SeaBoat.state), 'idle');
    // 图鉴：走近三样东西各看一眼
    await click(p, '#btnRedive'); await step(p, 20); assert.equal(await p.evaluate(() => { const s = __G.state; __G.pendingRest = ''; __dbg.RestClock?.close?.(); return s; }), 'shore');
    await dive(p);
    const seen = await p.evaluate(async () => {
      const {SeaFauna, SeaStream, SeaLight, SeaAtlas, RegionRecord, THREE, camera, Attitude} = __dbg, d = __G.diver, look = async (at, r) => {
        const from = at.clone().add(new THREE.Vector3(r, .3, 0)); d.pos.copy(from); await SeaStream.ready(from, 60); await SeaLight.request(from);
        const v = at.clone().sub(from); d.yaw = d.vy = Math.atan2(-v.x, -v.z); d.pitch = d.vp = Math.atan2(v.y, Math.hypot(v.x, v.z)); Attitude.reset(d); for (let i = 0; i < 14; i++) __dbg.step(1, .05); };
      const c = SeaFauna.cruisers.find(c => c.def.m === 'turtle') || SeaFauna.cruisers[0]; await look(c.p, 5); await look(new THREE.Vector3(-470, -34, -1094), 6);
      return [c.b.atlas, [...RegionRecord.atlas.keys()]];
    });
    assert(seen[1].includes('window'), '西亚斯隧道没有点亮 ' + seen);
    // 勋章：下到蓝洞的洞底再安全出水
    const medals = await p.evaluate(() => { const {SeaCareer, RegionRecord, CareerDive} = __dbg, d = __G.diver; SeaCareer.reset(); { const k = __G.world.nodes.find(n => n.key === 'k1'); d.pos.set(k.x, -38, k.z); } SeaCareer.sample(.05, d.pos); d.maxDepth = 38; CareerDive.surface(__G.world.cenotes[1], true); return [...RegionRecord.medals.keys()]; });
    assert(medals.includes('seaPot'), '蓝洞之底没有解锁 ' + medals);
    await p.close(); console.log('小艇、图鉴、勋章通过', seen[1].join());
  }
  // 各个潜点都能下水、出水；洞口的绳都指向开阔水域
  async function sites() {
    const p = await open(LOCAL, '?debug&sea=1&seed=2617');
    const r = await p.evaluate(async () => {
      const {SeaStream, WF} = __dbg, out = [];
      for (const c of __G.world.cenotes) __G.discovered.add(__G.world.nodes.find(n => n.cen === c).id);
      for (const c of __G.world.cenotes) { __G.lastCenote = c.id; const s = __dbg.shore; await SeaStream.ready(s.drop, 40); out.push([c.name, +WF.field(s.drop.x, -2, s.drop.z).toFixed(1), !!__dbg.SEA.exit(s.drop)]); }
      return out;
    });
    for (const [n, f, e] of r) { assert(f > .8, n + ' 的落水点太窄 ' + f); assert(e, n + ' 不能出水'); }
    for (let i = 0; i < 9; i++) { await p.evaluate(i => { __G.lastCenote = i; __G.state = 'menu'; }, i); await dive(p); const [s] = await step(p, 60); assert.equal(s, 'diving'); }
    await p.close(); console.log('各个潜点通过');
  }
  // 英文界面不漏中文
  async function english() {
    const p = await open(LOCAL, '?debug&sea=1&seed=2617&lang=en'), zh = [];
    const scan = async (n, sel) => { await new Promise(r => setTimeout(r, 350)); const t = await p.$eval(sel, e => e.innerText); for (const m of t.match(/[^\n]*[一-鿿][^\n]*/g) || []) (/^(EN \/ 中文|中文 \/ EN)$/.test(m.trim()) ? 0 : zh.push(n + '：' + m.trim().slice(0, 60))); };
    await scan('菜单', '#menu');
    await click(p, '#btnAtlas'); await scan('图鉴', '#panelCard'); await click(p, '#setClose');
    await click(p, '#btnAchievements'); await scan('成就', '#panelCard'); await click(p, '#setClose');
    await p.evaluate(() => { __dbg.SeaAtlas.open(); for (const e of __dbg.SEA_ATLAS) __dbg.RegionRecord.add('atlas', {id: e.id, depth: 3, date: Date.now(), photo: null}); __dbg.SeaAtlas.open(); });
    for (let i = 0; i < 3; i++) { await p.evaluate(i => document.querySelectorAll('#atlasTabs button')[i].click(), i); await scan('图鉴分类' + i, '#panelCard'); } await click(p, '#setClose');
    await p.evaluate(() => { for (const c of __G.world.cenotes) __G.discovered.add(__G.world.nodes.find(n => n.cen === c).id); __dbg.setDifficulty('normal', true); });
    await click(p, '#btnContinue'); await scan('选图', '#panelCard'); await click(p, '#regionGo'); await new Promise(r => setTimeout(r, 400)); await p.evaluate(() => document.querySelector('#btnKitGo')?.click()); await new Promise(r => setTimeout(r, 400));
    for (let i = 0; i < 9; i++) { await p.evaluate(i => document.querySelectorAll('#entryCard [data-cen]')[i]?.click(), i); await scan('潜点' + i, '#entryCard'); }
    assert.deepEqual(zh, []); await p.close(); console.log('英文界面通过');
  }
  const jobs = {teaser, gate, life, sites, english}, part = process.env.PART;
  try { for (const [k, f] of Object.entries(jobs)) if (!part || part === k) await f(); assert.deepEqual(errors, []); }
  finally { await b.close(); }
  console.log('第二水域测试通过');
})().catch(e => { console.error(e); process.exit(1); });
