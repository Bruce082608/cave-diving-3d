// 找卡顿：像玩家一样点击下水，再沿一条路线游一段，记录每一帧的间隔，把每次停顿归因到脚本、垃圾回收或显卡进程。
//   node tools/hitch.cjs [sea | event=存档.sqlite] [quality=extreme] [size=2048x1060] [dpr=1.25] [site=0] [swim=20] [speed=2.4] [cold] [page=网页文件] [over=30] [save=目录]
// sea 用帕劳，不写就是洞穴。cold 绕开着色器缓存，等于头一回打开。speed 是游动速度（米/秒），推进器约 3。over 是多少毫秒以上算停顿。
// plain 不做跟踪，只统计帧时间，数字最准，用来前后对比。event 时加 base=另一份仓库目录，就测那一份构建出来的网页。
// event 走线上的流程：大厅 → 全服共探帕劳，房间里用一份共探存档的副本，bots=3 是几名机器人队友。先跑 node build.js。
// 每帧读回一个像素，等显卡真正画完再计时。不这样做，显卡进程被编译着色器堵住时，画面回调照常来，停顿就量不到。
// 用真实显卡、按真实时间跑。同时别开别的占显卡的程序。
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os'), { pathToFileURL } = require('url');
const opt = Object.fromEntries(process.argv.slice(2).map(a => { const i = a.indexOf('='); return i < 0 ? [a, true] : [a.slice(0, i), a.slice(i + 1)]; }));
const wait = ms => new Promise(r => setTimeout(r, ms));
const [W, H] = (opt.size || '2048x1060').split('x').map(Number), OVER = +(opt.over || 30), root = path.join(__dirname, '..');
const closers = [];
// 本机搭一套线上的网站和房间：首页、限时帕劳、两个房间服务。存档只用副本
async function lobby(world) {
  const http = require('http'), net = require('net'), { once } = require('events'), { start } = require('../server/rooms.cjs'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cave-hitch-site-')); process.on('exit', () => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } });
  for (const x of ['', '-wal']) if (fs.existsSync(world + x)) fs.copyFileSync(world + x, path.join(tmp, 'palau.sqlite' + x));
  const eventFile = path.join(tmp, 'event.json'); fs.writeFileSync(eventFile, JSON.stringify({ from: new Date(Date.now() - 1000).toISOString(), until: new Date(Date.now() + 864e5).toISOString() }));
  const cave = start({ port: 0, worldFile: path.join(tmp, 'cave.sqlite') }), sea = start({ port: 0, worldFile: path.join(tmp, 'palau.sqlite'), map: JSON.parse(fs.readFileSync(path.join(root, 'ocean/server/palau.json'))), eventFile }); await Promise.all([once(cave, 'listening'), once(sea, 'listening')]);
  const send = (r, file, type, cache) => { r.setHeader('Content-Type', type); if (cache) r.setHeader('Cache-Control', 'private, max-age=86400'); fs.createReadStream(file).on('error', () => r.writeHead(404).end()).pipe(r); }, from = opt.base ? path.resolve(opt.base) : root, dir = path.join(from, 'ocean/out/web'), page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace("const SEA_EDITION = 'web';", "const SEA_EDITION = 'event';");      // 不压缩，函数名才看得懂
  const front = http.createServer((q, r) => {
    const p = q.url.split('?')[0], to = port => q.pipe(http.request({ port, host: '127.0.0.1', path: q.url, method: q.method, headers: q.headers }, a => { r.writeHead(a.statusCode, a.headers); a.pipe(r); }));
    if (p === '/palau/event' || p === '/palau/enter') return to(sea.address().port);
    if (p === '/palau/') return r.setHeader('Content-Type', 'text/html; charset=utf-8'), r.end(page);
    if (p.startsWith('/palau/pack/')) return send(r, path.join(dir, 'pack', path.basename(p)), 'application/octet-stream', true);
    if (p.startsWith('/music/')) return send(r, path.join(from, 'web', p), 'audio/mpeg', true);
    if (p === '/') return send(r, path.join(from, 'web/index.html'), 'text/html; charset=utf-8');
    if (p === '/stats' || p.startsWith('/feedback')) return to(cave.address().port);
    r.writeHead(404).end();
  });
  front.on('upgrade', (q, s, head) => { const port = (/client=palau(&|$)/.test(q.url) ? sea : cave).address().port, up = net.connect(port, '127.0.0.1', () => { up.write(`${q.method} ${q.url} HTTP/1.1\r\n` + q.rawHeaders.reduce((t, h, i) => t + h + (i % 2 ? '\r\n' : ': '), '') + '\r\n'); up.write(head); s.pipe(up).pipe(s); }); up.on('error', () => s.destroy()); s.on('error', () => up.destroy()); });
  await new Promise(f => front.listen(0, '127.0.0.1', f));
  return { base: 'http://127.0.0.1:' + front.address().port, close() { for (const s of [front, cave, sea]) { s.closeAllConnections(); s.close(); } } };
}
(async () => {
  const dir = opt.save || fs.mkdtempSync(path.join(os.tmpdir(), 'cave-hitch-')); if (!opt.save) process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { } }); fs.mkdirSync(dir, { recursive: true });
  const b = await puppeteer.launch({ channel: 'chrome', protocolTimeout: 170000, args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(opt.cold ? ['--disable-gpu-shader-disk-cache'] : [])] });
  try {
    const p = await b.newPage(); await p.setViewport({ width: W, height: H, deviceScaleFactor: +(opt.dpr || 1.25) });
    p.on('pageerror', e => console.log('页面错误', e.stack));
    if (opt.cold) await p.evaluateOnNewDocument(k => {      // 每个着色器掺进本次独有的常数，浏览器和显卡驱动的缓存都用不上
      const P = WebGL2RenderingContext.prototype, src = P.shaderSource;
      P.shaderSource = function (sh, t) { const i = t.lastIndexOf('}'), w = t.includes('pc_fragColor') ? 'pc_fragColor.a*=' : t.includes('gl_Position') ? 'gl_Position*=' : ''; return src.call(this, sh, w && i > 0 ? t.slice(0, i) + `;${w}${k};` + t.slice(i) : t); };
    }, (1 - Math.floor(1 + Math.random() * 900) * 1.2e-7).toFixed(9));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({ quality: q, qualityAuto: false, qualityV2: true, adaptive: true, autoLevelV2: true })); localStorage.setItem('cave.updates.read', '9999'); }, opt.quality || 'extreme');
    const t0 = Date.now(); let site = null;
    if (opt.event) { site = await lobby(opt.event); closers.push(site.close); await p.evaluateOnNewDocument(() => { const S = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { if (typeof d === 'string' && d.includes('"type":"pose"')) window.lastPose = d; return S.call(this, d); }; }); await p.goto(site.base + '/?debug'); await p.waitForFunction(() => window.__G && __G.state === 'menu' && document.querySelector('#loading').classList.contains('hidden'), { timeout: 150000 }); await p.evaluate(() => document.querySelector('#btnCoop').click()); await p.waitForSelector('.limitedWorld', { timeout: 15000 }); await p.evaluate(() => document.querySelector('.limitedWorld').click()); await p.waitForFunction(() => location.pathname === '/palau/', { timeout: 30000 }); }
    else { const u = pathToFileURL(path.resolve(opt.page || path.join(root, opt.sea ? '洞穴潜水-本地版.html' : '洞穴潜水.html'))); u.search = '?debug&seed=2617' + (opt.sea ? '&sea=1' : ''); await p.goto(u.href); }
    await p.waitForFunction(() => window.__dbg && document.querySelector('#loading').classList.contains('hidden'), { timeout: 150000 });
    if (site) await p.waitForFunction(() => __G.coop?.started, { timeout: 30000 });
    const gl = await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    console.log(gl, `${W}x${H}@${opt.dpr || 1.25}`, opt.quality || 'extreme', site ? '全服共探' : opt.sea ? '帕劳' : '洞穴', opt.cold ? '冷缓存' : '热缓存', '载入', ((Date.now() - t0) / 1000).toFixed(1) + 's');
    if (site) { await wait(4000); console.log('共探图', JSON.stringify(await p.evaluate(() => ({ cells: __G.explore.cells.size, staged: __G.staged.length, lines: __G.lines.length, glow: __G.glowsticks.length })))); }
    else await p.evaluate(async site => {      // 走到平台边上，等岸上的东西都安顿好
      const { Dock } = __dbg, wait = ms => new Promise(r => setTimeout(r, ms)); __dbg.setDifficulty('casual', true); __G.lastCenote = site; document.querySelector('#menu').classList.add('hidden');
      Dock.enter(site, false); __G.paused = false; await wait(2500);
    }, +(opt.site || 0));
    if (opt.css) await p.addStyleTag({ content: opt.css });      // 排查用：屏蔽某个界面元素，看停顿还在不在
    await p.evaluate(() => { const { Dock } = __dbg;
      const s = __dbg.shore, d = __G.diver; d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y; Dock.update(0);
    });
    await wait(1200);
    if (opt.ops) { await ops(p); return; }
    if (!opt.plain) await p.tracing.start({ path: path.join(dir, 'trace.json'), categories: ['devtools.timeline', 'v8', 'v8.execute', 'disabled-by-default-v8.gc', 'disabled-by-default-v8.cpu_profiler', 'blink.user_timing', 'gpu', 'gpu.angle', 'toplevel', 'disabled-by-default-gpu.service', 'disabled-by-default-skia.shaders', 'viz', 'skia', 'disabled-by-default-skia.gpu', 'gpu.memory', 'disabled-by-default-gpu.dawn'] });
    if (site && opt.bots) setTimeout(() => crowd(p, site.base, +opt.bots).catch(e => console.log('机器人没进来', e.message)), 7000);      // 入水几秒后，队友一个个出现在身边
    const rows = await p.evaluate(async (swim, speed, plain) => {
      const { renderer } = __dbg, gl = renderer.getContext(), d = __G.diver, rows = [], state = () => __G.state === 'diving' ? '潜水' : __G.state === 'shore' ? '岸上' : __G.state, sea = __dbg.SeaStream; let on = true, last = 0, lastProg = renderer.info.programs.length, lastTex = renderer.info.memory.textures, lastGeo = renderer.info.memory.geometries;
      const px = new Uint8Array(4), seen = new Set(), began = performance.now(), tick = () => { if (!on) return; if (!plain) for (const a of document.getAnimations()) if (!seen.has(a)) { seen.add(a); const e = a.effect?.target; (window.anims ||= []).push([+((performance.now() - began) / 1000).toFixed(2), (a.transitionProperty || a.animationName || '?'), e ? (e.parentElement?.id || e.parentElement?.className || '') + ' > ' + e.tagName + '#' + e.id + '.' + e.className : '', (e?.textContent || '').slice(0, 20)]); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(), i = renderer.info; if (!plain) performance.mark('F' + rows.length); rows.push([t, last ? t - last : 0, state(), i.programs.length - lastProg, i.memory.textures - lastTex, i.memory.geometries - lastGeo, sea ? sea.pending : 0, +d.pos.x.toFixed(1), +d.pos.y.toFixed(1), +d.pos.z.toFixed(1), __dbg.adaptive.level]); last = t; lastProg = i.programs.length; lastTex = i.memory.textures; lastGeo = i.memory.geometries; requestAnimationFrame(tick); };
      requestAnimationFrame(tick); const wait = ms => new Promise(r => setTimeout(r, ms));
      await wait(300); document.querySelector('#dockUse').click();
      const t0 = performance.now(); while (__G.state !== 'diving' && performance.now() - t0 < 15000) await wait(20);
      await wait(2500);
      // 沿地形往前游：离岩面太近就往开阔处偏，海里保持离底七八米，洞里沿主绳走
      const { WF } = __dbg, end = performance.now() + swim * 1000; let lastT = performance.now(), yaw = d.yaw, line = null, at = 0;
      if (!sea) { const lines = __G.lines.filter(l => l.permanent !== false && l.pts.length > 8).sort((a, b) => a.pts[0].distanceTo(d.pos) - b.pts[0].distanceTo(d.pos)); line = lines.slice(0, 6).flatMap(l => l.pts); }
      while (performance.now() < end && __G.state === 'diving') {
        await new Promise(r => requestAnimationFrame(r)); const n = performance.now(), dt = Math.min(.05, (n - lastT) / 1000); lastT = n;
        if (sea) {
          let x = d.pos.x - Math.sin(yaw) * speed * dt, z = d.pos.z - Math.cos(yaw) * speed * dt; if (Math.abs(x) > 1100 || Math.abs(z) > 1100) yaw += Math.PI * .6;
          const bed = WF.heightFast(x, z), want = Math.min(-2.5, Math.max(-38, bed + 6)); d.pos.set(x, d.pos.y + Math.max(-1.5 * dt, Math.min(1.5 * dt, want - d.pos.y)), z); if (bed > -5) yaw += dt * .9; d.yaw = d.vy = yaw + Math.sin(n / 2600) * .7;
        } else if (line && at < line.length) {
          const q = line[at], v = q.clone().sub(d.pos); v.y += .3; const l = v.length(); if (l < .5) at++; else { d.pos.addScaledVector(v, Math.min(1, speed * dt / l)); d.yaw = d.vy = Math.atan2(-v.x, -v.z) + Math.sin(n / 1700) * .5; }
        }
        d.vel.set(0, 0, 0);
      }
      on = false; return rows;
    }, +(opt.swim ?? 20), +(opt.speed || 2.4), !!opt.plain);
    if (!opt.plain) { await p.tracing.stop(); if (opt.anims) (await p.evaluate(() => window.anims || [])).forEach(a => console.log('动画', a.join('　'))); }
    fs.writeFileSync(path.join(dir, 'rows.json'), JSON.stringify(rows)); if (opt.plain) summary(rows); else report(rows, JSON.parse(fs.readFileSync(path.join(dir, 'trace.json'), 'utf8')).traceEvents);
    if (opt.save) console.log('记录在', dir);
  } finally { await b.close(); closers.forEach(f => f()); }
})().catch(e => { console.error(e); process.exit(1); });

// 机器人队友：照玩家自己发出的姿态包改位置，跟在两三米外游
async function crowd(p, base, n) {
  const { WebSocket } = require('ws'), { terrain } = JSON.parse(fs.readFileSync(path.join(root, 'ocean/server/palau.json')));
  const dial = first => new Promise((ok, no) => { const ws = new WebSocket(base.replace('http', 'ws') + '/coop?client=palau', { origin: base }); ws.on('error', no); ws.on('open', () => ws.send(JSON.stringify(first))); const seen = {}; ws.need = t => new Promise(f => { seen[t] = f; }); ws.on('message', d => { const m = JSON.parse(d); if (m.type === 'error') console.log('机器人', m.message); seen[m.type]?.(m); }); ok(ws); });
  for (let i = 0; i < n; i++) {
    const a = await dial({ type: 'join', code: 'PALAUSEA', shared: 1, recover: true, name: '机器人' + (i + 1) }), l = await a.need('launch'), b = await dial({ type: 'resume', code: 'PALAUSEA', ticket: l.ticket, recover: true, fastPose: 1 }); await b.need('room'); b.send(JSON.stringify({ type: 'catchup', terrain }));
    let seq = 0; const t = setInterval(async () => {
      const [raw, at] = await p.evaluate(() => [window.lastPose, __G.diver.pos.toArray()]).catch(() => []); if (!raw || b.readyState !== 1) return; const m = JSON.parse(raw), q = m.data.p, a = performance.now() / 1000 + i * 2, pos = [at[0] + Math.sin(a * .4) * (2.5 + i), at[1] + .3 * i, at[2] + Math.cos(a * .4) * (2.5 + i)];
      seq++; m.data.run = l.config.run; if (Array.isArray(q)) { q[1] = Math.round(performance.now()); q[2] = pos; q[q.findIndex((v, k) => k > 3 && v === 'diving') + 1] = seq; } else { q.p = pos; q.at = performance.now(); q.n = seq; } b.send(JSON.stringify(m));
    }, 66); closers.unshift(() => { clearInterval(t); a.terminate(); b.terminate(); });
    console.log('机器人', i + 1, '进来了'); await wait(2500);
  }
}
// ops：入水以后逐项触发可疑的动作，看各自让画面停多久。同步耗时是动作本身，最长帧间隔还包含显卡那边的等待
async function ops(p) {
  const only = typeof opt.ops === 'string' ? opt.ops : '', tr = path.join(os.tmpdir(), 'cave-ops-' + process.pid + '.json');
  await p.tracing.start({ path: tr, categories: ['blink.user_timing', 'disabled-by-default-skia.shaders'] });
  p.on('console', m => { if (m.text().startsWith('OPS ')) console.log(m.text().slice(4)); }); console.log('动作　同步毫秒　最长帧间隔　超过30毫秒的次数　平时帧间隔　着色器数');
  await p.evaluate(async only => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), D = __dbg, gl = D.renderer.getContext(), px = new Uint8Array(4), raf = () => new Promise(r => requestAnimationFrame(() => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); r(performance.now()); })), G = __G, d = G.diver;
    const run = async (name, fn, ms = 380) => { if (only && !name.includes(only) && name !== '点击下水') return; await wait(90); performance.mark('OP ' + name); let last = await raf(), worst = 0, over = 0, at = performance.now(), base = []; for (let i = 0; i < 12; i++) { const t = await raf(); base.push(t - last); last = t; } base.sort((a, b) => a - b); const t0 = performance.now(); let err = ''; try { fn(); } catch (e) { err = e.message; } const sync = performance.now() - t0; while (performance.now() - t0 < ms) { const t = await raf(); worst = Math.max(worst, t - last); if (t - last > 30) over++; last = t; } console.log('OPS ' + [name, sync.toFixed(1), worst.toFixed(1), over, base[6].toFixed(1), D.renderer.info.programs.length, err].join('　')); };
    await run('点击下水', () => document.querySelector('#dockUse').click(), 1200); while (G.state !== 'diving') await wait(50); await wait(2500);
    await run('什么都不做', () => { });
    await run('重建全部引导绳', () => D.rebuildLaidLines()); await run('再重建一次', () => D.rebuildLaidLines());
    await run('存档', () => D.writeSave?.()); await run('测绘增量', () => G.coop?.survey?.());
    const src = D.renderer.domElement; for (const k of [1, 2]) await run('图鉴拍照 ' + k, () => { if (D.PhotoLab) return D.PhotoLab.take(s => { window.lastPhoto = s; }); const c = document.createElement('canvas'); c.width = 336; c.height = 189; c.getContext('2d').drawImage(src, 0, 0, src.width, src.height, 0, 0, 336, 189); c.toBlob(() => { }, 'image/webp', .76); });
    if (D.SeaAtlas) { D.SeaAtlas.notice('atlas', D.SeaSeals.art('bio', 5), '试'); await wait(200); await run('图鉴提示', () => D.SeaAtlas.notice('atlas', D.SeaSeals.art('bio', 7), '试')); }
    for (const l of [2, 4, 5, 6, 3, 0]) await run('自适应到第 ' + l + ' 档', () => D.adaptive.apply(l), 700);
    if (D.toggleMap) { await run('打开海图', () => D.toggleMap(true)); await run('关闭海图', () => D.toggleMap(false)); await run('再打开海图', () => D.toggleMap(true)); D.toggleMap(false); }
    // 潜水时会冒出来的界面和装备，各触发一次。头一回出现时浏览器或显卡要现编译绘制程序的，这里就能看出来
    const act = code => () => D.doAction(code), $ = id => document.getElementById(id);
    await run('普通提示', () => D.UI.toast('已放下荧光棒，剩 2 支')); await run('警告提示', () => D.UI.toast('余气不足，请返程', 'warn')); await run('危险提示', () => D.UI.toast('上升过快', 'bad')); await run('地名提示', () => D.UI.discovery('蓝洞', '水深 20 m')); await run('警告条', () => { D.UI.setText('warn', '上升过快'); }, 500); D.UI.setText('warn', '');
    d.hasDpv = true; d.dpvBat = 90; d.dpvFault = false;
    for (const [n, c] of [['关灯', 'light'], ['备用灯', 'backup'], ['开主灯', 'light'], ['推进器', 'dpv'], ['收推进器', 'dpv'], ['系线布绳', 'reel'], ['停止布绳', 'reel'], ['收起仪表', 'hud'], ['显示仪表', 'hud'], ['告示牌', 'sign']]) await run(n, act(c));
    $('signEditor')?.classList.add('hidden'); G.paused = false;
    await run('暂停', act('Pause')); await run('继续', () => ($('btnResume') || document.querySelector('#pause button')).click()); await wait(300); G.paused = false;
    await run('出水时镜头挂水', () => { $('wet').style.opacity = 1; }); $('wet').style.opacity = 0;
    await run('放荧光棒', () => { d.glows = 3; D.dropGlow(); }); await run('打开背包', () => D.togglePack?.(true)); D.togglePack?.(false);
    await run('出水结算', () => D.surfaceCard(G.world.cenotes[0], ''), 700); console.log('OPS 结算时的横幅 ' + [...document.querySelectorAll('.achievementNotice,.toast')].map(e => e.className).join(' | '));
  }, only);
  // 每个动作里浏览器为界面新编译了哪些绘制程序。这个数不受缓存影响，应当都是 0：不是 0 的，载入时就该先画过
  await p.tracing.stop(); const ev = JSON.parse(fs.readFileSync(tr, 'utf8')).traceEvents; fs.unlinkSync(tr);
  const marks = ev.filter(e => e.name.startsWith('OP ')).sort((x, y) => x.ts - y.ts), made = new Map(); let sum = 0;
  for (const e of ev) if (e.name === 'createGraphicsPipeline') { const m = marks.filter(m => m.ts <= e.ts).at(-1); if (m) { made.set(m.name, [...made.get(m.name) || [], e.args.desc]); sum++; } }
  console.log(`\n界面新编译的绘制程序共 ${sum} 个`); for (const [k, v] of made) { console.log(k.slice(3), v.length); if (opt.why) v.forEach(d => console.log('    ' + d)); }
}
function report(rows, ev) {
  const marks = new Map(); let main = null;
  for (const e of ev) if (/^F\d+$/.test(e.name) && e.cat.includes('user_timing')) { marks.set(+e.name.slice(1), e.ts); main = e; }
  const names = new Map(); for (const e of ev) if (e.ph === 'M' && e.name === 'thread_name') names.set(e.pid + ':' + e.tid, e.args.name);
  const gpuT = [...names].find(([, n]) => n === 'CrGpuMain')?.[0], mainT = main.pid + ':' + main.tid;
  // 主线程的脚本采样
  const nodes = new Map(), samples = []; let clock = null, prof = null;
  for (const e of ev) if (e.name === 'Profile' && e.pid === main.pid && e.tid === main.tid) { prof = e.id; clock = e.args.data.startTime; }
  for (const e of ev) if (e.name === 'ProfileChunk' && e.pid === main.pid && e.id === prof) {
    const c = e.args.data.cpuProfile || {}; for (const n of c.nodes || []) nodes.set(n.id, n);
    (c.samples || []).forEach((id, i) => { clock += e.args.data.timeDeltas[i]; samples.push([clock, id]); });
  }
  const fn = id => { const f = nodes.get(id)?.callFrame; return f ? (f.functionName || '?') + ':' + (f.lineNumber + 1) : '?'; };
  const full = ev.filter(e => e.ph === 'X' && e.dur > 3000).sort((a, b) => a.ts - b.ts), pair = [], open = new Map();
  for (const e of ev) if ((e.ph === 'B' || e.ph === 'E') && e.pid + ':' + e.tid === gpuT) { const s = open.get(gpuT) || []; open.set(gpuT, s); if (e.ph === 'B') s.push(e); else { const q = s.pop(); if (q && e.ts - q.ts > 3000) pair.push({ ...q, dur: e.ts - q.ts }); } }
  const bad = [];
  rows.forEach((r, i) => {
    if (r[1] < OVER || !i) return;
    const a = marks.get(i - 1), z = marks.get(i), hit = (e, k) => e.pid + ':' + e.tid === k && e.ts < z && e.ts + e.dur > a, over = e => Math.min(z, e.ts + e.dur) - Math.max(a, e.ts);
    const self = {}, tot = {}; let busy = 0;
    for (const [t, id] of samples) if (t >= a && t < z) { const top = fn(id); if (/^\((idle|program)\)/.test(top)) continue; busy++; self[top] = (self[top] || 0) + 1; const seen = new Set(); for (let n = id; n; n = nodes.get(n)?.parent) { const k = fn(n); if (!seen.has(k)) { seen.add(k); tot[k] = (tot[k] || 0) + 1; } } }
    const all = samples.filter(([t]) => t >= a && t < z).length || 1, ms = n => (n / all * r[1]).toFixed(0), top = (o, n, not) => Object.entries(o).filter(([k]) => !not.test(k)).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => k + ' ' + ms(v)).join(', ');
    const gc = full.filter(e => hit(e, mainT) && /GC|Scavenge|MarkCompact/.test(e.name)).map(e => e.name + ' ' + (over(e) / 1000).toFixed(0)), gpu = {}; for (const e of [...full, ...pair]) if (hit(e, gpuT)) { const k = e.name + (e.args?.src_func ? '@' + e.args.src_func : ''); gpu[k] = (gpu[k] || 0) + over(e) / 1000; }
    bad.push(r[1]); console.log(`#${i} ${((r[0] - rows[0][0]) / 1000).toFixed(2)}s ${r[2]} 停 ${r[1].toFixed(0)}ms 脚本 ${ms(busy)}ms` + (r[3] ? ` 新着色器${r[3]}` : '') + (r[4] > 0 ? ` 新贴图${r[4]}` : '') + (r[5] > 0 ? ` 新几何${r[5]}` : '') + ` 待生成${r[6]} 位置 ${r.slice(7, 10).join(',')} 档${r[10]}`);
    if (busy) { console.log('    脚本', top(tot, 14, /^\((root|garbage)|^\?|^(frame|loop|tick):/)); console.log('    自身', top(self, 6, /^$/)); }
    if (gc.length) console.log('    回收', gc.join(', '));
    const made = ev.filter(e => e.name === 'createGraphicsPipeline' && e.ts > a - 5000 && e.ts < z).map(e => e.args.desc); if (made.length) console.log('    界面新编译', made.join(' ; '));
    const g = Object.entries(gpu).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => k + ' ' + v.toFixed(0)); if (g.length) console.log('    显卡进程', g.join(', '));
  });
  if (opt.prof) {      // 潜水时平均每帧各函数的毫秒数（含分析器自身的开销，看比例）
    const a = marks.get(rows.findIndex(r => r[2] === '潜水') + 200), z = marks.get(rows.length - 1), n = rows.length - rows.findIndex(r => r[2] === '潜水') - 200, self = {}, tot = {}; let last = 0;
    for (const [t, id] of samples) { const w = last ? Math.min(2000, t - last) : 0; last = t; if (t < a || t > z) continue; const top = fn(id); self[top] = (self[top] || 0) + w; const seen = new Set(); for (let q = id; q; q = nodes.get(q)?.parent) { const k = fn(q); if (!seen.has(k)) { seen.add(k); tot[k] = (tot[k] || 0) + w; } } }
    const list = (o, m) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, m).map(([k, v]) => k + ' ' + (v / 1000 / n).toFixed(2)).join('  '); console.log('每帧累计', list(tot, 60)); console.log('每帧自身', list(self, 45));
  }
  summary(rows);
}
function summary(rows) {
  const parts = [['岸上到入水', rows.filter(r => r[2] !== '潜水')], ['潜水', rows.filter(r => r[2] === '潜水')]];
  for (const [n, a] of parts) if (a.length) { const t = a.map(r => r[1]).sort((x, y) => x - y), q = f => t[Math.min(t.length - 1, Math.floor(t.length * f))].toFixed(1); console.log(`${n}：${t.length} 帧，中位 ${q(.5)} p95 ${q(.95)} p99 ${q(.99)} 最长 ${t.at(-1).toFixed(0)} ms，超过 ${OVER} ms 的 ${t.filter(v => v >= OVER).length} 次，共 ${t.filter(v => v >= OVER).reduce((s, v) => s + v, 0).toFixed(0)} ms`); }
}
