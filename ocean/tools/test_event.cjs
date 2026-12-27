// 网站上的帕劳：独自下潜和全服共探的流程测试。先 node build.js、node ocean/tools/event.cjs 和 node ocean/tools/event.cjs --test。
// PART=solo|again|gate|play|sail|end|live 只跑一部分，可同时开几个。live 用真正要上线的网页（没有调试入口）走一遍。
// 服务器这边照 server/event.nginx 的规则做一份，两个房间服务各自独立。
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http'), net = require('node:net'), {once} = require('node:events'), puppeteer = require('puppeteer-core');
const root = path.join(__dirname, '../..'), {start} = require(path.join(root, 'server/rooms.cjs')), {pace} = require(path.join(root, 'server/pace.cjs')), {WebSocket} = require('ws'), map = JSON.parse(fs.readFileSync(path.join(root, 'ocean/server/palau.json')));
const iso = ms => new Date(ms).toISOString(), wait = ms => new Promise(f => setTimeout(f, ms));
async function site(minutes, page = process.env.PAGE_DIR || 'event-test') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cave-event-')), eventFile = path.join(dir, 'event.json'), packs = [];
  const until = m => fs.writeFileSync(eventFile, JSON.stringify(m ? {until: iso(Date.now() + m * 60000)} : {})); until(minutes);      // 不给时间就是常开
  const cave = start({port: 0, worldFile: path.join(dir, 'cave.sqlite')}), sea = start({port: 0, worldFile: path.join(dir, 'palau.sqlite'), map, eventFile, eventTick: 300, grace: 300000});
  const rate = pace({port: 0, seats: 6}); await Promise.all([cave, sea, rate].map(s => once(s, 'listening')));
  const web = path.join(root, 'web'), event = path.join(root, 'ocean/out', page);
  const send = (r, file, type) => { r.setHeader('Content-Type', type); fs.createReadStream(file).on('error', () => r.writeHead(404).end()).pipe(r); };
  const front = http.createServer(async (q, r) => {
    const p = q.url.split('?')[0], to = (port, url = q.url) => q.pipe(http.request({port, host: '127.0.0.1', path: url, method: q.method, headers: q.headers}, a => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }));
    if (p === '/palau/event') return to(sea.address().port);
    if (p === '/palau/enter') return to(rate.address().port);
    if (p.startsWith('/palau/')) {
      const ok = await fetch(`http://127.0.0.1:${rate.address().port}/palau/pass`, {headers: {'x-original-uri': q.url, 'user-agent': q.headers['user-agent'] || ''}}); assert(ok.status === 204 && +ok.headers.get('x-rate') > 0);
      if (p === '/palau/') return send(r, path.join(event, 'index.html'), 'text/html; charset=utf-8');
      packs.push(p); r.setHeader('Cache-Control', 'private, max-age=86400'); return send(r, path.join(event, 'pack', path.basename(p)), 'application/octet-stream');
    }
    if (p.startsWith('/music/')) return send(r, path.join(web, p), 'audio/mpeg');
    if (p === '/') return send(r, path.join(web, 'index.html'), 'text/html; charset=utf-8');
    if (p === '/stats' || p.startsWith('/feedback')) return to(cave.address().port);
    r.writeHead(404).end();
  });
  front.on('upgrade', (q, s, head) => {
    const port = (/client=palau(&|$)/.test(q.url) ? sea : cave).address().port, up = net.connect(port, '127.0.0.1', () => { up.write(`${q.method} ${q.url} HTTP/1.1\r\n` + q.rawHeaders.reduce((t, h, i) => t + h + (i % 2 ? '\r\n' : ': '), '') + '\r\n'); up.write(head); s.pipe(up).pipe(s); });
    up.on('error', () => s.destroy()); s.on('error', () => up.destroy());
  });
  await new Promise(f => front.listen(0, '127.0.0.1', f));
  return {base: 'http://127.0.0.1:' + front.address().port, packs, until, eventFile, port: sea.address().port, crowd: n => Promise.all(Array.from({length: n}, (_, i) => fetch(`http://127.0.0.1:${rate.address().port}/palau/pass`, {headers: {'x-real-ip': 'x' + i, 'x-original-uri': '/palau/'}}))), close() { for (const s of [front, cave, sea, rate]) { s.closeAllConnections(); s.close(); } setTimeout(() => { try { fs.rmSync(dir, {recursive: true, force: true}); } catch {} }, 500).unref(); }};
}
// 只测服务：常开、关门、两张图互不相干
async function gate() {
  const s = await site(0), get = (u, h) => fetch(s.base + u, {redirect: 'manual', headers: h}), socks = [];
  const dial = async first => { const ws = new WebSocket(s.base.replace('http', 'ws') + '/coop?client=palau', {origin: s.base}); socks.push(ws); const got = []; ws.on('message', d => got.push(JSON.parse(d))); await once(ws, 'open'); ws.send(JSON.stringify(first)); ws.got = got; ws.need = async t => { for (let i = 0; i < 100; i++) { const m = got.find(m => m.type === t); if (m) return m; await wait(20); } throw Error('没有收到 ' + t + '：' + JSON.stringify(got).slice(0, 300)); }; return ws; };
  try {
    let e = await (await get('/palau/event')).json(); assert(e.open && e.id === 'PALAUSEA' && e.count === 0 && Math.abs(e.now - Date.now()) < 5000 && e.until > e.now && e.until < 4e12);
    const pack = '/palau/pack/' + fs.readdirSync(path.join(root, 'ocean/out/event-test/pack'))[0];
    assert.deepEqual([(await get('/palau/')).status, (await get(pack)).status, (await fetch(s.base + '/palau/enter', {method: 'POST'})).status], [200, 200, 204], '常开时谁都能进');
    assert.match((await (await dial({type: 'create', recover: true, capacity: 2})).need('error')).message, /只开放全服共探/);
    const join = {type: 'join', code: 'PALAUSEA', shared: 1, recover: true, name: '甲'}, a = await dial(join), l = await a.need('launch');
    assert.equal(l.config.region, 'palau'); assert.equal(l.config.seed, map.seed);
    const b = await dial({type: 'resume', code: 'PALAUSEA', ticket: l.ticket, recover: true}); await b.need('room');
    b.send(JSON.stringify({type: 'catchup', terrain: map.terrain}));
    for (let i = 0; i < 100 && !b.got.some(m => m.type === 'world' && m.done); i++) await wait(20);
    const w = b.got.filter(m => m.type === 'world'); assert.equal(w.flatMap(m => m.tanks || []).length, 3); const bodies = w.flatMap(m => m.map?.allBodies || []); assert.equal(bodies.length, 3); assert(bodies.every(x => map.sites.some(p => p.join() === x.p.join())), '搜寻委托不在帕劳的地点上');
    const pose = x => b.send(JSON.stringify({type: 'packet', to: '*', data: {v: 1, run: l.config.run, type: 'pose', p: {state: 'diving', p: [x, -20, 0], f: [0, 0, 1], kit: []}}}));
    pose(1100); await wait(50); b.send(JSON.stringify({type: 'packet', to: '*', data: {v: 1, run: l.config.run, type: 'chart', on: true}}));
    for (let i = 0; i < 100 && !b.got.some(m => m.type === 'chart' && m.points.length); i++) { pose(1100); await wait(30); } assert(b.got.some(m => m.type === 'chart' && m.points[0]?.[1] === 11000), '远处的潜点超出了服务器允许的范围');
    // 洞穴的常驻图没有受影响
    const cave = new WebSocket(s.base.replace('http', 'ws') + '/coop?client=39', {origin: s.base}); socks.push(cave); const seen = []; cave.on('message', d => seen.push(JSON.parse(d))); await once(cave, 'open'); cave.send('{"type":"browse"}'); await wait(150);
    assert.equal(seen[0].shared.id, 'CAVEDEEP'); assert.equal(seen[0].shared.count, 0);
    // 关门
    s.until(-1); await b.need('ended'); await Promise.race([once(b, 'close'), wait(3000)]); assert.equal(b.readyState, WebSocket.CLOSED);
    assert.deepEqual(await (await get('/palau/event')).json(), {open: false});
    assert.match((await (await dial(join)).need('error')).message, /暂时关闭/); assert.equal(cave.readyState, WebSocket.OPEN);
    fs.writeFileSync(s.eventFile, '{坏的'); assert.deepEqual(await (await get('/palau/event')).json(), {open: false}); console.log('PASS 常开与关门');
  } finally { socks.forEach(w => w.terminate()); s.close(); }
}
async function browser(job) {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows']}), errors = [];
  async function open(s, name, mobile, debug = true) {
    const p = await (await b.createBrowserContext()).newPage(); await p.setViewport(mobile ? {width: 844, height: 390, hasTouch: true, isMobile: true} : {width: 1366, height: 768});
    p.on('pageerror', e => errors.push(name + ' ' + (e.stack || e.message).slice(0, 400))); p.on('console', m => { if (m.type() === 'error' && !/warning X\d+|404|503|WebSocket/.test(m.text())) errors.push(name + ' ' + m.text().slice(0, 300)); });
    await p.evaluateOnNewDocument(() => { if (!localStorage.getItem('wuguang_cave_settings_v1')) { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: 'low', qualityAuto: false, qualityV2: true})); localStorage.setItem('cave.updates.read', '9999'); } });
    p.ready = () => p.waitForFunction(() => window.__G && !['loading'].includes(__G.state) && document.querySelector('#loading').classList.contains('hidden'), {timeout: 90000});
    p.shot = async n => { if (process.env.CAVE_SHOTS) await p.screenshot({path: path.join(process.env.CAVE_SHOTS, n + '.png')}); };
    await p.goto(s.base + '/' + (debug ? '?debug' : '')); await p.ready();
    p.checkGPU = async () => {
      const gpu = await p.evaluate(() => {
        const g = window.__dbg?.renderer.getContext() || document.querySelector('#gl').getContext('webgl2');
        const e = g.getExtension('WEBGL_debug_renderer_info');
        return e && g.getParameter(e.UNMASKED_RENDERER_WEBGL);
      });
      console.log(name, mobile ? '横屏' : '桌面', 'WebGL:', gpu);
      assert(gpu && !/swiftshader|llvmpipe|warp|basic render/i.test(gpu));
    };
    await p.checkGPU();
    await p.evaluate(() => document.querySelector('#btnCoop').click()); return p;
  }
  async function dive(s, p) {
    await p.waitForSelector('.palauWorld', {timeout: 10000}); const t = Date.now(), n = s.packs.length;
    await p.evaluate(() => document.querySelector('.palauWorld').click()); await p.waitForFunction(() => location.pathname === '/palau/', {timeout: 30000}); await p.ready(); await p.waitForFunction(() => __G.coop?.started, {timeout: 30000});
    await p.checkGPU();
    console.log('进入帕劳', Date.now() - t, 'ms，素材', s.packs.length - n);
  }
  try { await job({open, dive, errors}); assert.deepEqual(errors, []); } finally { await b.close(); }
}
const jump = p => p.evaluate(() => { const {Dock, beginDiving, shore: s} = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); if (__G.state !== 'entering') throw Error('没有入水 ' + __G.state); beginDiving(); });
// 两名玩家：大厅标识、互相看见、绳索气瓶、遗体、离开后回首页，本机存档不变
const play = () => browser(async ({open, dive}) => {
  const s = await site(0); try {
    const [a, b] = await Promise.all([open(s, '甲'), open(s, '乙', true)]);
    await a.waitForSelector('.palauWorld'); const card = await a.$eval('.palauWorld', e => e.innerText); assert.match(card, /帕劳/); assert.match(card, /正常 · 服务器自动存档/); assert.match(card, /0 人在此 · 首次进入约下载/); assert.doesNotMatch(card, /限时|结束|已下载/);
    assert.match(await a.$eval('#lobbyList li:first-child', e => e.innerText), /全服共探 · 常驻/); await a.shot('event_lobby'); await b.waitForSelector('.palauWorld'); await b.shot('event_lobby_phone');
    const slots = await a.evaluate(() => localStorage.getItem('wuguang_cave_slots_v3')); await dive(s, a); await dive(s, b);
    assert(await a.evaluate(() => __G.state === 'shore' && !!__G.world.sea && __G.coop.trip.shared && __G.coop.trip.region === 'palau' && __G.staged.length === 3));
    await a.waitForFunction(() => __G.coop.peers.size === 2, {timeout: 10000}); await a.shot('event_dock');
    for (const p of [a, b]) await jump(p); await a.evaluate(() => { const st = __G.staged[0]; __dbg.tp(...st.np.toArray()); __dbg.pickStaged(st); }); await b.waitForFunction(() => __G.staged.length === 2, {timeout: 8000}); await a.waitForFunction(() => !__G.coop.pending);
    // 在外海布绳、放荧光棒，坐标超过洞穴的范围
    await a.evaluate(() => { __dbg.tp(852, -20, 303); __G.diver.glows = 1; __dbg.dropGlow(); __G.discovered.add(5); const V = __dbg.THREE.Vector3, line = {pts: [0, 1, 2, 3, 4].map(i => new V(852 + i, -20, 303)), permanent: false, exitAtStart: true}; __G.lines.push(line); __G.coop.lineUpdate(line); __G.coop.survey(); });
    await b.waitForFunction(() => __G.lines.some(l => !l.permanent && l.pts.length === 5 && l.pts[0].x > 700) && __G.glowsticks.length === 1 && __G.discovered.has(5), {timeout: 8000}).catch(async e => { const see = p => p.evaluate(() => JSON.stringify({s: __G.state, dead: __G.deathCause, pos: __G.diver.pos.toArray(), lines: __G.lines.filter(l => !l.permanent).map(l => [l.pts.length, l.pts[0]?.x]), glow: __G.glowsticks.length, d: [...__G.discovered], rec: __G.coop.reconnecting, paused: __G.paused})); console.log(await see(a), await see(b)); throw e; });
    // 到跟前，看得见队友
    await b.evaluate(() => { __dbg.tp(852, -20, 307); __G.diver.yaw = __G.diver.vy = 0; __G.diver.pitch = __G.diver.vp = 0; }); await b.waitForFunction(() => { const n = []; __dbg.renderer; const w = __G.coop.peers; for (const [id, p] of w) if (id !== __G.coop.room.me && performance.now() - p.at < 1500) n.push(id); return n.length === 1; }, {timeout: 8000});
    await b.addStyleTag({content: '#rollTip,#toasts{display:none!important}'}); await wait(2500); await b.shot('event_buddy');
    const drawn = await b.evaluate(() => { let n = 0; __dbg.camera.parent; let r = __dbg.camera; while (r.parent) r = r.parent; r.traverse(o => { if (o.name === 'RemoteDiver' && o.visible) n++; }); return n; }); assert.equal(drawn, 1, '看不到队友');
    // 遇难后留下的人能被对方看到；存档没有写
    await a.evaluate(() => { __dbg.tp(930, -24, 992); }); await wait(300); const lost = await b.evaluate(() => __G.corpses.length); await a.evaluate(() => { __G.diver.dead = 'drown'; }); await b.waitForFunction(n => __G.corpses.length > n, {timeout: 25000}, lost);
    assert.equal(await a.evaluate(() => localStorage.getItem('wuguang_cave_ocean_v2')), null, '共探写进了本机帕劳存档'); 
    // 共探时刷新，留在帕劳的主菜单；从洞穴那边的大厅来的，离开后回首页
    await b.reload(); await b.waitForFunction(() => location.pathname === '/palau/' && window.__G && __G.state === 'menu', {timeout: 60000}); assert(await b.evaluate(() => !!__G.world.sea && !__G.coop));
    await a.evaluate(() => __G.coop.leave()); await a.waitForFunction(() => location.pathname === '/' && window.__G && __G.state === 'menu', {timeout: 60000}); await a.ready();
    const plain = t => t && JSON.stringify(JSON.parse(t), (k, v) => k === 'updatedAt' ? undefined : v); assert.equal(plain(await a.evaluate(() => localStorage.getItem('wuguang_cave_slots_v3'))), plain(slots), '洞穴存档变了');
    await a.evaluate(() => { document.querySelector('#btnContinue').click(); document.querySelector('[data-map=sea]').click(); }); assert(await a.$('#regionGo'), '首页选图页进不了帕劳');
    console.log('PASS 两人共探');
  } finally { s.close(); }
});
// 水下关门：提醒、断开后能独自返程，大厅卡片消失
const end = () => browser(async ({open, dive}) => {
  const s = await site(60 * 5); try {
    const a = await open(s, '甲'); await dive(s, a); await jump(a); s.until(20); await wait(700); s.until(9.99); await a.waitForFunction(() => /帕劳的共探还有 10 分钟关闭/.test(document.body.textContent), {timeout: 5000});
    s.until(-1); await a.waitForFunction(() => __G.coop.detached, {timeout: 30000}); assert.equal(await a.evaluate(() => __G.state), 'diving', '到点把水下的人踢出去了'); assert.equal(await a.$('#coopDialog[open]'), null, '到点时大厅窗口盖住了画面'); await wait(500); await a.shot('event_ended');
    await a.evaluate(() => __G.coop.leave()); await a.waitForFunction(() => location.pathname === '/' && window.__G && __G.state === 'menu', {timeout: 60000}); await a.ready();
    await a.evaluate(() => document.querySelector('#btnCoop').click()); await a.waitForSelector('.sharedWorld', {timeout: 8000}); await wait(1500); assert.equal(await a.$('.palauWorld'), null, '到期后大厅还有卡片'); console.log('PASS 到点收场');
  } finally { s.close(); }
});
// 共探里自选入水点：小艇把人送到选的地方，队友看得见；测过的海床两边一致；浮出水面由小艇接回岸站
const sail = () => browser(async ({open, dive}) => {
  const s = await site(60); try {
    const [a, b] = await Promise.all([open(s, '甲'), open(s, '乙', true)]); await dive(s, a); await dive(s, b); await a.waitForFunction(() => __G.coop.peers.size === 2, {timeout: 10000});
    await a.evaluate(() => { __dbg.SEA.setPin({x: -760, z: -300}); const {Dock, shore: s} = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); }); await a.waitForFunction(() => __G.state === 'diving', {timeout: 25000}); const at = await a.evaluate(() => __G.diver.pos.toArray()); assert(Math.hypot(at[0] + 760, at[2] + 300) < 7, '没有送到选的地方 ' + at);
    await b.evaluate(() => __dbg.toggleMap(true)); await b.waitForFunction(() => [...__G.coop.chart.values()].some(q => Math.hypot(q.p[0] + 760, q.p[2] + 300) < 40), {timeout: 10000});
    await a.evaluate(async () => { for (let i = 0; i < 12; i++) { __G.diver.pos.set(-760 - i * 5, -12, -300 - i * 5); __G.diver.vel.set(0, 0, 0); __dbg.step(14, 1 / 30); await new Promise(r => setTimeout(r, 30)); } }); const n = await a.evaluate(() => __dbg.SeaSurvey.count); assert(n > 8, '共探里没有测绘 ' + n);
    await b.waitForFunction(n => __dbg.SeaSurvey.count >= n, {timeout: 20000}, n);
    await a.evaluate(() => { const d = __G.diver; d.pos.set(-790, -.2, -330 + 45); d.vel.set(0, 0, 0); d.T.set(__dbg.Deco.tissues()); d.dcs = d.cns = 0; }); let state; for (let i = 0; i < 160 && state !== 'surface'; i++) { state = await a.evaluate(() => { if (__G.state === 'diving') { __G.keys.up = true; __G.diver.pos.y = Math.max(__G.diver.pos.y, .02); if (__dbg.SeaBoat.state === 'waiting') __dbg.doAction('interact'); } return __G.state; }); await wait(250); }
    assert.equal(state, 'surface', '小艇没有把人接回来'); assert.equal(await a.evaluate(() => !!__G.coop.started && __G.coop.peers.size), 2, '坐船时断线了'); console.log('PASS 共探自选入水点');
  } finally { s.close(); }
});
// 上岸后的结算页，桌面和手机横屏各看一眼
const report = () => browser(async ({open, dive}) => {
  const s = await site(60); try {
    await Promise.all([['甲', false], ['乙', true]].map(async ([name, phone]) => {
      const a = await open(s, name, phone); await dive(s, a); await jump(a); await a.evaluate(() => { const c = __G.world.cenotes[0]; __dbg.surfaceCard(c, ''); }); await wait(900); await a.shot('event_report' + (phone ? '_phone' : ''));
      const out = await a.evaluate(() => [...document.querySelectorAll('#surface button')].filter(b => b.getClientRects().length).map(b => [b.textContent, b.getBoundingClientRect()]).filter(([, r]) => r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.top < 0).map(([t]) => t)); assert.deepEqual(out, [], '结算页有按钮超出画面');
      await a.evaluate(() => document.querySelector('#btnRedive').click()); await a.waitForFunction(() => __G.state === 'shore', {timeout: 8000});
    })); console.log('PASS 结算页');
  } finally { s.close(); }
});
// 跳水和出水照着玩家的走法完整放一遍，不跳过过场。画面停住就是有一帧出了错
const cine = () => browser(async ({open, dive}) => {
  const s = await site(60); try {
    const a = await open(s, '甲'); await a.setViewport({width: 800, height: 450}); await dive(s, a); const at = () => a.evaluate(() => [__G.state, __G.t]);
    const walk = () => a.evaluate(() => { const {Dock, shore: s} = __dbg, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); if (__G.state !== 'entering') throw Error('没有起跳 ' + __G.state); });
    for (const far of [false, true]) {
      await walk(); await a.waitForFunction(() => __G.state === 'diving', {timeout: 9000}); const [, t] = await at(); await wait(600); assert((await at())[1] > t, '入水后画面停住了');
      // 第二次离梯子远一些，走游回去的那段
      await a.evaluate(far => { const c = __G.world.cenotes[0]; __dbg.tp(c.x + (far ? 13 : 0), -1, c.z); }, far); await wait(500); await a.evaluate(() => __dbg.surfaceOut(__G.world.cenotes[0])); await a.waitForFunction(() => __G.state === 'surface', {timeout: 20000});
      if (!far) { await a.evaluate(() => { __G.pendingRest = ''; document.querySelector('#btnRedive').click(); }); await a.waitForFunction(() => __G.state === 'shore', {timeout: 9000}); await wait(400); }
    } console.log('PASS 跳水与出水');
  } finally { s.close(); }
});
// 从水下抬头看，绳子背对海面的一段也要在：同一帧画两次，有绳和没绳逐行相减
const rope = () => browser(async ({open, dive}) => {
  const s = await site(60); try {
    const a = await open(s, '甲'); await dive(s, a); await jump(a);
    await a.evaluate(() => { const V = __dbg.THREE.Vector3, c = __G.world.cenotes[2], pts = []; for (let y = -1; y > -45; y -= 3) pts.push(new V(c.x, y, c.z)); const line = {pts, permanent: false, exitAtStart: true}; __G.lines.push(line); __dbg.LineIndex.addLine(line); __dbg.rebuildLaidLines(); });
    for (const y of [-28, -14]) {
      await a.evaluate(y => { const c = __G.world.cenotes[2]; __dbg.tp(c.x - 5, y, c.z, -Math.PI / 2, .5); }, y); await wait(1200);
      const [low, high, rows] = await a.evaluate(() => { const {post, scene, camera, renderer} = __dbg, src = renderer.domElement, h = 192, k = document.createElement('canvas'); k.width = 341; k.height = h; const g = k.getContext('2d', {willReadFrequently: true}); let ropes = []; scene.traverse(o => { if (o.isMesh && o.visible && o.material.uniforms?.uWear) ropes.push(o); });
        const take = on => { for (const r of ropes) r.visible = on; post.render(scene, camera, 0); g.drawImage(src, 0, 0, k.width, h); return g.getImageData(0, 0, k.width, h).data; }; const x = take(true), z = take(false); for (const r of ropes) r.visible = true;
        const rows = []; for (let j = 0; j < h; j++) { let m = 0; for (let i = 0; i < k.width; i++) { const o = (j * k.width + i) * 4; m = Math.max(m, Math.abs(x[o] - z[o]) + Math.abs(x[o + 1] - z[o + 1]) + Math.abs(x[o + 2] - z[o + 2])); } rows.push(m > 8 ? 1 : 0); }
        const sum = q => q.reduce((n, v) => n + v, 0) / q.length; return [sum(rows.slice(h / 2)), sum(rows.slice(0, h / 2)), rows.join('')]; });
      console.log('深度', -y, '绳子看得见的行：下半', low.toFixed(2), '上半', high.toFixed(2)); assert(low > .8 && high > .6, '绳子有一段没画出来 ' + rows);
    } console.log('PASS 引导绳');
  } finally { s.close(); }
});
// 生物按同一个钟走：两人在同一处看到同一群鱼、同一条鲸；甲招惹的鲨鱼，乙看到它在同样的位置冲过去，咬伤只算在甲身上
const wild = () => browser(async ({open, dive}) => {
  const s = await site(60); try {
    const [a, b] = await Promise.all([open(s, '甲'), open(s, '乙', true)]); await dive(s, a); await dive(s, b); for (const p of [a, b]) await jump(p);
    const spot = [-880, -26, -410]; for (const [p, dx] of [[a, 0], [b, 9]]) await p.evaluate((q, dx) => { __dbg.tp(q[0] + dx, q[1], q[2]); __G.diver.realTime = 90; window.lags = []; let t = performance.now(); (function f() { const n = performance.now(); if (n - t > 50) lags.push(Math.round(n - t)); t = n; requestAnimationFrame(f); })(); }, spot, dx); await wait(5000); console.log('瞬移后超过 50 ms 的帧', ...(await Promise.all([a, b].map(p => p.evaluate(() => lags.join() || '无')))));
    
    const see = p => p.evaluate(() => { const {SeaFauna: F, SeaWild: W} = __dbg; return {at: Date.now(), now: W.now, crew: W.crew.length, big: F.cruisers.map(c => [c.def.m, c.gone, c.idle, ...c.p.toArray(), +(c.v / c.b.speed).toFixed(2), +c.s?.toFixed(1)]), fish: F.schools.filter(s => s.roving && s.on).map(s => [s.def.m, s.t0, ...[0, 1, 2].map(i => s.p[i])])}; });
    const [x, y] = await Promise.all([see(a), see(b)]); console.log('两边的钟差', ((x.now - y.now) - (x.at - y.at) / 1000).toFixed(2), 's，看得见的人', x.crew, y.crew); assert(Math.abs((x.now - y.now) - (x.at - y.at) / 1000) < .6, '两边的钟对不上'); assert.equal(x.big.length, y.big.length);
    let n = 0, worst = 0; x.big.forEach((c, i) => { const o = y.big[i]; assert.equal(c[0], o[0]); if (c[1] || c[2] || o[1] || o[2]) return; n++; const gap = Math.hypot(c[3] - o[3], c[4] - o[4], c[5] - o[5]); if (gap > 3) console.log('  差得多的', c[0], c.slice(3).map(v => +v.toFixed(1)).join(), '｜', o.slice(3).map(v => +v.toFixed(1)).join()); worst = Math.max(worst, gap); }); console.log('附近的大家伙', n, '只，两边最多相差', worst.toFixed(1), '米'); assert(n > 5 && worst < 8, '两人看到的大家伙不在一处');
    let m = 0, far = 0; for (const f of x.fish) { const o = y.fish.find(o => o[0] === f[0] && o[1] === f[1]); if (!o) continue; m++; far = Math.max(far, Math.hypot(f[2] - o[2], f[3] - o[3], f[4] - o[4])); } console.log('同一群小鱼', m, '群，头一条最多相差', far.toFixed(1), '米'); assert(m > 5, '两人看到的鱼群不一样');
    // 甲招惹一条灰礁鲨。先让乙到它旁边三十来米的开阔处：太近会归乙的电脑算，太远服务器不转发姿态
    const near = await a.evaluate(() => { const {SeaFauna: F, WF} = __dbg, d = __G.diver, c = F.cruisers.filter(c => c.def.m === 'greyreef' && !c.gone).sort((p, q) => p.p.distanceTo(d.pos) - q.p.distanceTo(d.pos))[0]; for (let i = 0; i < 16; i++) { const x = c.p.x + 32 * Math.cos(i * .39), z = c.p.z + 32 * Math.sin(i * .39); if (WF.field(x, c.p.y, z) > 5) { d.pos.set(c.p.x + (x - c.p.x) * .25, c.p.y, c.p.z + (z - c.p.z) * .25); return [x, c.p.y, z]; } } });
    await b.evaluate(q => __dbg.tp(...q), near); await wait(1500);
    const id = await a.evaluate(() => { const {SeaFauna: F, SeaHunt: H} = __dbg, d = __G.diver, c = F.cruisers.filter(c => c.def.m === 'greyreef' && !c.gone).sort((p, q) => p.p.distanceTo(d.pos) - q.p.distanceTo(d.pos))[0]; d.pos.copy(c.p); d.pos.x += 5; d.vel.set(0, 0, 0); c.h = {st: 'charge', x: 1, t: 0, cd: 0, side: 1, all: 0}; window.hits = H.hits; return c.id; });
    await b.evaluate(id => { window.log = []; const c = __dbg.SeaFauna.cruisers[id]; const t = setInterval(() => { if (c.net) log.push([c.net.st, c.p.distanceTo(c.net.p)]); }, 60); setTimeout(() => clearInterval(t), 8000); }, id);
    await a.waitForFunction(() => __dbg.SeaHunt.hits > hits, {timeout: 9000}); await wait(1200);
    const log = await b.evaluate(() => log), hurt = await Promise.all([a, b].map(p => p.evaluate(() => [__dbg.SeaHunt.hits, +__dbg.SeaHunt.wound.toFixed(2)]))); console.log('乙收到', log.length, '次，经过', [...new Set(log.map(l => l[0]))].join('、'), '；甲', hurt[0], '乙', hurt[1]);
    assert(log.some(l => l[0] === 'charge') && log.some(l => l[0] === 'leave'), '乙没看到鲨鱼冲刺和离开'); assert(log.slice(6).every(l => l[1] < 3), '乙看到的鲨鱼位置不对'); assert(hurt[0][0] >= 1 && hurt[1][0] === 0, '咬伤算错了人');
    console.log('PASS 两人看到同样的生物');
  } finally { s.close(); }
});
const live = () => browser(async ({open, dive}) => {
  const s = await site(60, 'event'); try {
    const a = await open(s, '甲', false, false); await dive(s, a); assert(await a.evaluate(() => __G.state === 'shore' && !!__G.world.sea && __G.lines.length > 5 && !window.__dbg)); await wait(1500); await a.shot('event_live'); console.log('PASS 上线用的网页');
  } finally { s.close(); }
});
// 第二次进入不再下载素材。关掉浏览器的普通网页缓存，只靠长期仓库；少了一件就只补那一件，旧版本的文件会清掉
const again = () => browser(async ({open, dive}) => {
  const s = await site(60, 'event'); try {
    const a = await open(s, '甲', false, false), cdp = await a.createCDPSession(); await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
    const total = fs.readdirSync(path.join(root, 'ocean/out/event/pack')).length, shelf = () => a.evaluate(async () => (await (await caches.open('palau-pack')).keys()).length);
    await a.waitForSelector('.palauWorld'); assert.match(await a.$eval('.palauWorld', e => e.innerText), /首次进入约下载/);
    const visit = async () => { const n = s.packs.length, words = []; a.on('framenavigated', () => {}); const t = Date.now(), look = setInterval(() => a.evaluate(() => document.querySelector('#loadMeta')?.textContent || '').then(x => words.push(x), () => {}), 60); await dive(s, a); clearInterval(look); return [s.packs.length - n, words.filter(x => /下载/.test(x)).length, Date.now() - t]; };
    const back = async () => { await a.goto(s.base + '/'); await a.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 60000}); await a.evaluate(() => document.querySelector('#btnCoop').click()); await a.waitForSelector('.palauWorld'); };
    const first = await visit(); await a.waitForFunction(() => JSON.parse(localStorage.getItem('cave.palau.pack') || '{}').full, {timeout: 30000}); console.log('第一次：请求', first[0], '用时', first[2]); assert.equal(first[0], total); assert.equal(await shelf(), total); assert(first[1] > 0, '第一次没有显示下载进度');
    await back(); { const card = await a.$eval('.palauWorld', e => e.innerText); assert.match(card, /人在此 · 随时加入/); assert.doesNotMatch(card, /下载/); }
    const second = await visit(); console.log('第二次：请求', second[0], '用时', second[2]); assert.equal(second[0], 0, '第二次又下载了素材'); assert.equal(second[1], 0, '没有下载却显示了下载进度');
    await a.evaluate(async () => { const c = await caches.open('palau-pack'), k = await c.keys(); await c.delete(k[5]); await c.put(new URL('/palau/pack/0123456789abcdef.bin', location.origin).href, new Response('旧版本')); });
    await back(); const third = await visit(); assert.equal(third[0], 1, '应当只补缺的一件'); for (let i = 0; i < 60 && await shelf() !== total; i++) await wait(100); assert.equal(await shelf(), total, '旧文件没有清掉');
    await a.evaluate(() => localStorage.setItem('cave.palau.pack', JSON.stringify({at: Date.now() - 31 * 864e5, full: true}))); await back(); for (let i = 0; i < 40 && await a.evaluate(() => caches.has('palau-pack')); i++) await wait(100); assert.equal(await a.evaluate(() => caches.has('palau-pack')), false, '一个月没去没有清理');
    console.log('PASS 素材只下载一次');
  } finally { s.close(); }
});
// 独自下潜。solo：首页选图直接进，下水，存档留在本机，刷新后还在帕劳。both：两张图之间来回，帕劳的大厅能去两张图的共探
const alone = (steps, phone) => () => browser(async ({open}) => {
  const s = await site(0); try {
    const p = await open(s, '甲', phone), at = () => p.evaluate(() => location.pathname), click = q => p.evaluate(q => { const e = document.querySelector(q); if (!e) throw Error('找不到 ' + q); e.click(); }, q);
    const go = async (q, path) => { await click(q); await p.waitForFunction(path => location.pathname === path && window.__stay !== 1, {timeout: 30000}, path); await p.ready(); }, mark = () => p.evaluate(() => { window.__stay = 1; });
    const board = async () => { await click('#btnContinue'); await click('[data-map=sea]'); return p.evaluate(() => ({card: document.querySelector('[data-map=sea] small').textContent, go: !!document.querySelector('#regionGo'), text: document.querySelector('.regionText').innerText, medals: document.querySelectorAll('.regionMedals').length})); };
    await click('#coopClose').catch(() => {}); await p.evaluate(() => document.querySelector('#coopDialog')?.close());
    await steps({s, p, at, click, go, mark, board});
  } finally { s.close(); }
});
const solo = alone(async ({s, p, at, click, go, mark, board}) => {
    // 选图页直接能进，写明头一次要下载多大。下载的人满了会说明，人还在首页
    let r = await board(); assert.deepEqual([r.card, r.go, r.medals], ['可以下潜', true, 0], JSON.stringify(r)); assert.match(r.text, /首次进入约下载 70 MB/); assert.doesNotMatch(r.text, /Steam|成就/); await p.shot('solo_board');
    await s.crowd(6); await click('#regionGo'); await p.waitForFunction(() => /现在下载帕劳的人太多/.test(document.querySelector('.regionErr').textContent), {timeout: 5000}); assert.equal(await at(), '/'); await wait(200); await p.shot('solo_full');
    // 手机横屏放得下这句说明
    await p.setViewport({width: 740, height: 340}); await wait(300); await p.shot('solo_full_phone'); const [text, strip, last] = await p.evaluate(() => ['.regionErr', '.regionStrip', '.regionActs'].map(q => { const b = document.querySelector(q).getBoundingClientRect(); return [b.top, b.bottom, b.height]; })); assert(text[2] > 0 && Math.max(text[1], last[1]) <= strip[0], '手机上放不下 ' + JSON.stringify([text, strip, last])); await p.setViewport({width: 1366, height: 768});
    await p.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => /palau\/enter/.test(u) ? Promise.resolve(new Response(null, {status: 204})) : f(u, o); });
    const n = s.packs.length, t = Date.now(); await mark(); await go('#regionGo', '/palau/'); console.log('独自进入', Date.now() - t, 'ms，素材', s.packs.length - n);
    assert(await p.evaluate(() => !!__G.world.sea && !__G.coop && __G.world.cenotes.length === 9)); assert(await p.$('#panel:not(.hidden)'), '进来后应接着选难度');
    await click('[data-diff=casual]'); await click('#diffGo'); await click('#btnKitGo'); await p.waitForSelector('#btnLaunchDive'); await wait(700); await p.shot('solo_entry'); await click('#btnLaunchDive'); await p.waitForFunction(() => __G.state === 'shore', {timeout: 15000}); await wait(1200); await p.shot('solo_shore');
    assert.match(await p.$eval('#dockGuide',el=>el.hidden?'':el.innerText),/黄框.*跳水/);
    await jump(p); await p.waitForFunction(() => __G.state === 'diving', {timeout: 9000}); await wait(600); await p.shot('solo_dive'); await p.evaluate(() => { const c = __G.world.cenotes[0]; __dbg.surfaceCard(c, ''); }); await wait(600);
    assert.match(await p.evaluate(() => localStorage.getItem('wuguang_cave_ocean_v2') || ''), /"dives":1\b/, '帕劳的存档没有写');
    // 刷新仍在帕劳，素材不再下载，选图页的下载提示也没有了
    const m = s.packs.length; await p.reload(); await p.ready(); assert.equal(await at(), '/palau/'); assert(await p.evaluate(() => __G.state === 'menu' && !!__G.world.sea && __G.hasSave)); assert.equal(s.packs.length, m, '素材又下载了一遍');
    r = await board(); assert.equal(r.card, '当前地图'); assert.doesNotMatch(r.text, /下载/); assert.match(r.text, /下潜 1 次/); console.log('PASS 独自下潜');
});
const both = alone(async ({s, p, at, click, go, mark, board}) => {
    // 直接打开网址就是帕劳。大厅里两张图都在；从这里去帕劳共探，离开后回到帕劳
    await p.goto(s.base + '/palau/?debug'); await p.ready(); assert(await p.evaluate(() => !!__G.world.sea && __G.state === 'menu')); await p.waitForFunction(() => JSON.parse(localStorage.getItem('cave.palau.pack') || '{}').full, {timeout: 30000}); const n = s.packs.length;
    await click('#btnCoop'); await p.waitForSelector('.palauWorld'); assert.match(await p.$eval('.palauWorld', e => e.innerText), /随时加入/); await p.waitForSelector('.sharedWorld:not(.palauWorld)'); assert.equal(await p.evaluate(() => document.querySelector('#coopCreateForm').getClientRects().length), 0); await wait(300); await p.shot('solo_lobby');
    await click('.palauWorld'); await p.waitForFunction(() => window.__G?.coop?.started, {timeout: 60000}); assert.equal(await at(), '/palau/'); await p.evaluate(() => __G.coop.leave()); await p.waitForFunction(() => window.__G && __G.state === 'menu' && !__G.coop, {timeout: 60000}); await p.ready(); assert.equal(await at(), '/palau/'); assert.equal(s.packs.length, n, '素材又下载了一遍');
    // 从帕劳的大厅去洞穴共探，走首页
    await click('#btnCoop'); await p.waitForSelector('.sharedWorld:not(.palauWorld)'); await click('.sharedWorld:not(.palauWorld)'); await p.waitForFunction(() => location.pathname === '/' && window.__G?.coop?.started, {timeout: 60000}); assert(await p.evaluate(() => !__G.world.sea));
    // 在帕劳里点建房，回首页并打开大厅
    await p.goto(s.base + '/palau/?debug'); await p.ready(); await click('#btnCoop'); await mark(); await go('#coopToCave button', '/'); await p.waitForSelector('#coopDialog[open] #coopCreateForm'); assert(await p.evaluate(() => document.querySelector('#coopCreateForm').getClientRects().length > 0));
    // 选回洞穴回首页，那里的选图页写着帕劳可以下潜，且不提下载
    await p.goto(s.base + '/palau/?debug'); await p.ready(); await click('#btnContinue'); await click('[data-map=cave]'); await mark(); await go('#regionGo', '/'); assert(await p.evaluate(() => !__G.world.sea && __G.world.cenotes.length === 5));
    await p.goto(s.base + '/?debug'); await p.ready(); r = await board(); assert.deepEqual([r.card, r.go], ['可以下潜', true]); assert.doesNotMatch(r.text, /下载/); await click('#setClose');
    // 关门时说明在哪里玩，不留进不去的按钮
    s.until(-1); await p.goto(s.base + '/?debug'); await p.ready(); r = await board(); assert.equal(r.go, false); await p.shot('solo_closed');
    console.log('PASS 两张图来回');
});
// 下载名额的回复有时会晚于玩家改选地图。用真正的房间服务核实中途退出和满员拒绝都不留下人。
const cancel = alone(async ({s,p,at,click,board})=>{
  const count=async()=> (await (await fetch(s.base+'/palau/event')).json()).count;
  await p.evaluate(()=>{
    const fetchPage=window.fetch;
    window.fetch=(url,opts)=>String(url).endsWith('/palau/enter') ? new Promise(resolve=>{
      window.reply=status=>{ delete window.reply; resolve(new Response(null,{status})); };
    }) : fetchPage(url,opts);
  });
  const pending=()=>p.waitForFunction(()=>typeof window.reply==='function',{timeout:7000});
  const reply=status=>p.evaluate(status=>window.reply(status),status);
  await board(); await click('#regionGo'); await pending();
  await click('[data-map=cave]'); await reply(204);
  await wait(900);
  assert.equal(await at(),'/','已改选洞穴，旧回复仍把玩家送进帕劳');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('cave.region.next')||localStorage.getItem('wuguang_cave_region_v1')),null);
  await click('[data-map=sea]'); await click('#regionGo'); await pending();
  await click('#setClose'); await click('#btnArchive'); await click('#btnSlots'); await reply(204);
  await wait(900);
  assert(await p.$('#panel:not(.hidden) .logLeaf'), '切到存档后仍然被送往帕劳');
  await click('#setClose'); await click('#archiveNav [data-home]'); await click('#btnCoop');
  await p.waitForSelector('.palauWorld');
  const filter=async text=>p.$eval('#lobbyFilter',(e,text)=>{ e.value=text; e.dispatchEvent(new Event('input')); },text);
  await filter('不存在的房间');
  assert.equal(await p.$$eval('#lobbyList button',a=>a.length),0);
  assert.match(await p.$eval('#lobbyList',e=>e.innerText),/没有匹配/);
  await filter('Palau');
  assert.equal(await p.$$eval('#lobbyList button',a=>a.length),1);
  await filter('');
  await click('.palauWorld'); await pending();
  assert.equal(await count(),1);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('coop.departure.v1')),null);
  await click('#coopBack'); await p.waitForFunction(()=>!__dbg.Coop.room); await reply(204); await wait(600);
  assert.equal(await at(),'/'); assert.equal(await count(),0);
  await click('.palauWorld'); await pending(); await reply(503);
  await p.waitForFunction(()=>/下载帕劳/.test(document.querySelector('#coopError').textContent));
  assert.equal(await count(),0); assert.equal(await at(),'/');
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('coop.departure.v1')),null);
  await p.shot('coop-full');
  // 先模拟单人进度没有存下，取消跳转必须留在当前页并归还共探座位。
  await p.evaluate(()=>{ const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){
    if(k==='wuguang_cave_slots_v3') {
      Storage.prototype.setItem=set;
      throw new DOMException('Full','QuotaExceededError');
    }
    return set.call(this,k,v);
  }; });
  await click('.palauWorld'); await pending(); await reply(204);
  await p.waitForSelector('#stationConfirm[open]',{timeout:5000});
  await click('#confirmNo');
  await p.waitForFunction(()=>/已取消出发/.test(document.querySelector('#coopError').textContent));
  assert.equal(await at(),'/'); assert.equal(await count(),0);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('coop.departure.v1')),null);
  assert.equal(await p.evaluate(()=>__dbg.writeSave()),true);
  await p.evaluate(()=>{ const set=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){
    if(k==='coop.departure.v1') throw new DOMException('Full','QuotaExceededError');
    return set.call(this,k,v);
  }; });
  await click('.palauWorld'); await pending(); await reply(204);
  await p.waitForFunction(()=>/存储权限/.test(document.querySelector('#coopError').textContent));
  assert.equal(await count(),0);
  assert.equal(await p.evaluate(()=>__dbg.writeSave()),true,'出发信息未能写入后应恢复自动存档');
  console.log('PASS 改选地图、退出、搜索、下载满员、存储写满');
},true);
const jobs = {solo, both, again, gate, play, sail, end, report, cine, rope, wild, live, cancel};
(async () => { for (const k of process.env.PART ? process.env.PART.split(',') : Object.keys(jobs)) await jobs[k](); process.exit(0); })().catch(e => { console.error(e); process.exit(1); });
