// 性能基准：在真实显卡上逐帧步进游戏，测各典型场景的 GPU / CPU 帧耗时，用来对比优化前后。
//
//   node build.js
//   NODE_PATH=C:/code/AgentDesk/node_modules node tools/bench_perf.cjs --quality high --out before.json
//   …改代码、node build.js…
//   NODE_PATH=C:/code/AgentDesk/node_modules node tools/bench_perf.cjs --quality high --out after.json
//   node tools/bench_perf.cjs --compare before.json after.json
//
// 选项：
//   --quality <low|medium|high|ultra|extreme>  画质档位（旧版本只有 low/medium/high）
//   --size 1920x1080      视口（CSS 像素）
//   --mode base|ab|cpu|all  base = 各场景帧耗时；ab = 逐项关闭特性看占比（4K 等效）；cpu = CPU 热点
//   --html <file>         被测的 HTML，默认仓库里的 洞穴潜水.html
//   --touch               以触屏模式启动（?touch=1）
//   --runs <n>            每个场景测量帧数，默认 90
//   --out <file>          把结果写成 JSON（--compare 用）
//   --shots <dir>         每个场景测完后截一张图（<画质>_<场景>.png），对照前后画面
//
// 测量方法：
// - 先停掉游戏自己的 requestAnimationFrame 循环，再用 __dbg.step 逐帧推进。两个循环叠在一起时，
//   计时查询会把两帧算进同一帧，出现每隔几帧一次的假尖峰。
// - GPU：EXT_disjoint_timer_query_webgl2 包住每一次 renderer.render，按 scene / gear / post / comp 分通道，取中位数。
// - CPU：frame() 的 JS 时间（含 three.js 提交绘制命令），取中位数。
// - 用休闲难度、每个场景补满气、重置组织氮分压，避免瞬移触发减压病后不再渲染。
// - Chrome 用 D3D11 真实显卡；发现软件渲染器会在输出里标出来，那样的 GPU 数字不能当真机性能。
// - 不要配合 CDP 的 CPU 降速看 GPU 数字：命令提交变慢后，计时查询里会混进空等的时间。
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')

function args() {
  const a = process.argv.slice(2), o = {quality: 'high', size: '1920x1080', mode: 'base', runs: 90}
  for (let i = 0; i < a.length; i++) {
    const k = a[i]
    if (k === '--compare') { o.compare = [a[++i], a[++i]]; continue }
    if (k === '--touch') { o.touch = true; continue }
    if (k.startsWith('--')) o[k.slice(2)] = a[++i]
  }
  o.runs = +o.runs
  return o
}

function compare(fa, fb) {
  const A = JSON.parse(fs.readFileSync(fa, 'utf8')), B = JSON.parse(fs.readFileSync(fb, 'utf8'))
  const pct = (a, b) => a ? ((b - a) / a * 100).toFixed(0).padStart(5) + '%' : '    -'
  const f = (v, d = 2) => v == null ? '-' : (+v).toFixed(d)
  console.log(`A: ${fa}  (${A.quality} ${A.size}, ${A.gpu})`)
  console.log(`B: ${fb}  (${B.quality} ${B.size}, ${B.gpu})`)
  console.log('场景'.padEnd(8) + 'GPU ms A→B'.padEnd(22) + 'CPU ms A→B'.padEnd(22) + '三角形(万) A→B'.padEnd(24) + 'draw A→B')
  for (const k of Object.keys(A.scenes || {})) {
    const a = A.scenes[k], b = (B.scenes || {})[k]
    if (!b) continue
    console.log(k.padEnd(8)
      + `${f(a.gpuMed)}→${f(b.gpuMed)} ${pct(a.gpuMed, b.gpuMed)}`.padEnd(22)
      + `${f(a.cpuMed)}→${f(b.cpuMed)} ${pct(a.cpuMed, b.cpuMed)}`.padEnd(22)
      + `${f(a.tris / 1e4, 0)}→${f(b.tris / 1e4, 0)} ${pct(a.tris, b.tris)}`.padEnd(24)
      + `${a.calls}→${b.calls}`)
  }
  if (A.loadMs && B.loadMs) console.log(`加载 ${A.loadMs}→${B.loadMs} ms ${pct(A.loadMs, B.loadMs)}`)
  if (A.mem && B.mem) console.log(`JS 堆 ${A.mem.heapMB}→${B.mem.heapMB} MB，几何数组 ${A.mem.geoMB}→${B.mem.geoMB} MB`)
}

async function run(o) {
  let puppeteer
  try { puppeteer = require('puppeteer-core') } catch (e) {
    console.error('找不到 puppeteer-core：用 NODE_PATH 指向装有它的 node_modules，例如 NODE_PATH=C:/code/AgentDesk/node_modules')
    process.exit(2)
  }
  const html = path.resolve(o.html || path.join(__dirname, '..', '洞穴潜水.html'))
  const [W, H] = o.size.split('x').map(Number)
  const browser = await puppeteer.launch({
    ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}), headless: 'new',
    args: [...(process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu'] : []),
      '--enable-webgl-draft-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
      '--disable-gpu-vsync', '--disable-frame-rate-limit', '--enable-precise-memory-info'],
  })
  const out = {quality: o.quality, size: o.size, mode: o.mode, html: path.basename(html), at: new Date().toISOString(), scenes: {}}
  try {
    const p = await browser.newPage()
    const logs = []
    p.on('console', m => logs.push(m.text()))
    p.on('pageerror', e => logs.push('ERR ' + e.message))
    await p.setViewport(o.touch ? {width: W, height: H, deviceScaleFactor: 2, hasTouch: true, isMobile: true} : {width: W, height: H})
    // 着色器源码钩子（ab 模式按需改写某个函数做对照）
    await p.evaluateOnNewDocument(() => {
      const ss = WebGL2RenderingContext.prototype.shaderSource
      WebGL2RenderingContext.prototype.shaderSource = function (sh, src) { return ss.call(this, sh, window.__shaderPatch ? window.__shaderPatch(src) : src) }
      window.__phases = []; const t0 = performance.now()
      addEventListener('DOMContentLoaded', () => {
        __phases.push(['DOMContentLoaded', Math.round(performance.now() - t0)])
        const el = document.getElementById('loadtxt')
        if (el) new MutationObserver(() => {
          const txt = el.textContent.replace(/\s*\d+%$/, ''), last = __phases[__phases.length - 1]
          if (txt && (!last || last[0] !== txt)) __phases.push([txt, Math.round(performance.now() - t0)])
        }).observe(el, {childList: true, characterData: true, subtree: true})
      })
    })
    await p.evaluateOnNewDocument((q) => {
      localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityV2: true, qualityAuto: false, autoLevelV2: true}))
      localStorage.setItem('wuguang_cave_slots_v3', JSON.stringify([{seed: 2617, difficulty: 'casual', dives: 2}]))
    }, o.quality)
    const t0 = Date.now()
    await p.goto(pathToFileURL(html).href + '?debug&slot=1' + (o.touch ? '&touch=1' : ''), {waitUntil: 'domcontentloaded', timeout: 120000})
    await p.waitForFunction(() => window.__dbg?.renderer, {timeout: 120000})
    await p.waitForSelector('#loading.hidden', {timeout: 240000})
    out.loadMs = Date.now() - t0
    out.phases = await p.evaluate(() => __phases)
    out.mesh = logs.filter(l => /网格|装饰物/.test(l))
    out.gpu = await p.evaluate(() => {
      const gl = __dbg.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info')
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
    })
    out.software = /swiftshader|llvmpipe|softpipe|warp|basic render/i.test(out.gpu || '')
    out.settings = await p.evaluate(() => ({quality: __dbg.settings.quality}))

    await p.evaluate(() => {
      const r = __dbg.renderer, gl = r.getContext(), post = __dbg.post, scene = __dbg.scene
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
      const B = window.__B = {ext: !!ext, pending: [], res: [], fid: 0, hook: null}
      const orig = r.render.bind(r)
      r.render = function (sc, cam) {
        if (!ext) return orig(sc, cam)
        let label = 'post'
        if (cam.layers.mask === 2) label = 'gear'
        else if (cam.layers.mask === 4) label = 'silt'
        else if (sc === scene) label = 'scene'
        else if (post.quad.material === post.mComp) label = 'comp'
        else if (post.quad.material === post.mScat) label = 'scat'
        else if (post.quad.material === post.mFxaa) label = 'fxaa'
        const q = gl.createQuery()
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
        orig(sc, cam)
        gl.endQuery(ext.TIME_ELAPSED_EXT)
        B.pending.push({q, label, f: B.fid})
      }
      const origPost = post.render.bind(post)
      post.render = function (...a) { if (B.hook) B.hook(); return origPost(...a) }
      B.poll = () => {
        const left = [], disjoint = ext && gl.getParameter(ext.GPU_DISJOINT_EXT)
        for (const e of B.pending) {
          if (gl.getQueryParameter(e.q, gl.QUERY_RESULT_AVAILABLE)) {
            if (!disjoint) B.res.push({f: e.f, label: e.label, ms: gl.getQueryParameter(e.q, gl.QUERY_RESULT) / 1e6})
            gl.deleteQuery(e.q)
          } else left.push(e)
        }
        B.pending = left
      }
      B.yield = () => new Promise(res => { const c = new MessageChannel(); c.port1.onmessage = () => res(); c.port2.postMessage(0) })
      B.sleep = ms => new Promise(res => setTimeout(res, ms))
      const med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0 }
      B.measure = async (n, warm = 30) => {
        for (let i = 0; i < warm; i++) { __dbg.step(1, 1 / 60); await B.yield() }
        await B.sleep(50); B.poll(); B.res = []; B.pending = []
        const cpu = [], calls = [], tris = [], startF = B.fid + 1
        for (let i = 0; i < n; i++) {
          B.fid++
          r.info.autoReset = false; r.info.reset()
          const t = performance.now()
          __dbg.step(1, 1 / 60)
          cpu.push(performance.now() - t)
          calls.push(r.info.render.calls); tris.push(r.info.render.triangles)
          r.info.autoReset = true
          await B.yield()
          if (i % 8 === 0) B.poll()
        }
        for (let k = 0; k < 60 && B.pending.length; k++) { await B.sleep(10); B.poll() }
        const perL = {}, frames = {}
        for (const e of B.res) if (e.f >= startF) {
          (perL[e.label] = perL[e.label] || {})[e.f] = (perL[e.label][e.f] || 0) + e.ms
          frames[e.f] = (frames[e.f] || 0) + e.ms
        }
        const ft = Object.values(frames).sort((a, b) => a - b)
        const per = {}
        for (const k in perL) per[k] = +med(Object.values(perL[k])).toFixed(3)
        return {
          cpuMed: +med(cpu).toFixed(2), gpuMed: +med(ft).toFixed(3),
          gpuP90: +(ft[Math.floor(ft.length * .9)] || 0).toFixed(3), per, calls: med(calls), tris: med(tris), frames: ft.length,
        }
      }
    })
    out.timer = await p.evaluate(async () => { window.requestAnimationFrame = () => 0; await __B.sleep(200); return __B.ext })
    if (!out.timer) console.warn('浏览器没有提供 EXT_disjoint_timer_query_webgl2，只有 CPU 数字')

    out.scenes.menu = await p.evaluate(n => __B.measure(n, 20), Math.min(60, o.runs))
    out.diveState = await p.evaluate(() => {
      const {Dock, beginDiving} = __dbg
      Dock.enter(0, false)
      const s = __dbg.shore, d = __G.diver
      d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV)
      d.pos.y = s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      beginDiving()
      __G.paused = false
      window.__T0 = Array.from(__G.diver.T)
      return __G.state
    })
    const spots = out.spots = await p.evaluate(() => {
      const w = __G.world, lines = __G.lines.filter(l => l.permanent !== false)
      const yawTo = (dx, dz) => Math.atan2(-dx, -dz)
      const res = {}
      const c = w.cenotes[0]
      res.cenote = {x: c.x + c.R * .55, y: -5, z: c.z, yaw: yawTo(-1, 0), pitch: -.1}
      let best = null
      for (const l of lines) {
        for (let i = 2; i < l.pts.length - 4 && !best; i++) {
          const a = l.pts[i], b = l.pts[i + 3]
          if (a.y < -25 && a.y > -45 && Math.abs(b.y - a.y) < 2 && a.distanceTo(b) > 4) best = [a, b]
        }
        if (best) break
      }
      if (!best) { const l = lines[0]; best = [l.pts[5], l.pts[8]] }
      const [a, b] = best
      res.tunnel = {x: a.x, y: a.y + .9, z: a.z, yaw: yawTo(b.x - a.x, b.z - a.z), pitch: -.08}
      let hall = null
      for (const n of w.nodes) if (n.rx && n.type !== 'cenote' && n !== w.hiddenAbyss && (!hall || n.rx * n.rz > hall.rx * hall.rz)) hall = n
      if (hall) res.hall = {x: hall.x + hall.rx * .5, y: hall.y, z: hall.z, yaw: yawTo(-1, 0), pitch: -.05, name: hall.name}
      const h = w.hiddenAbyss
      if (h) res.abyss = {x: h.x, y: h.floorY + 25, z: h.z, yaw: 0, pitch: -.5}
      return res
    })
    const STIR = `
      const d=__G.diver, f=d.forward(new __dbg.THREE.Vector3()), S=__dbg.silt()
      for (let k=0;k<26;k++){ const t=.6+k*.45; S.spawn(d.pos.x+f.x*t,d.pos.y-.8+f.y*t,d.pos.z+f.z*t,4,0,.2,0,1.4,1.6) }
      __dbg.step(40,1/60)
      for (let k=0;k<26;k++){ const t=.6+k*.45; S.spawn(d.pos.x+f.x*t,d.pos.y-.8+f.y*t,d.pos.z+f.z*t,3,0,.2,0,1.4,1.4) }`
    const scenario = async (s, setup = '', shotName = '') => {
      await p.evaluate((s, setup) => {
        __dbg.tp(s.x, s.y, s.z, s.yaw, s.pitch)
        const d = __G.diver
        d.light.mode = 'primary'
        for (const t of d.tanks) t.bar = 230
        if (window.__T0) d.T.set(window.__T0)
        d.dcs = 0; d.cns = 0; d.ear = 0; d.vertigo = 0; d.co2 = 0; d.hypoxia = 0
        if (__G.state !== 'diving') __G.state = 'diving'
        const S = __dbg.silt(); S.p.length = 0; S.vis = 0
        if (setup) (new Function(setup))()
      }, s, setup)
      const r = await p.evaluate(async (n) => {
        const r = await __B.measure(n, 30), d = __G.diver
        r.depth = +d.depth.toFixed(1); r.silt = +__dbg.silt().vis.toFixed(2)
        return r
      }, o.runs)
      if (o.shots && shotName) {
        fs.mkdirSync(o.shots, {recursive: true})
        await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()))   // 新一期手记会自动弹出
        await p.screenshot({path: path.join(o.shots, `${o.quality}_${shotName}.png`)})
      }
      return r
    }
    const order = ['cenote', 'tunnel', 'hall']
    if (o.mode === 'base' || o.mode === 'all') {
      for (const k of order) if (spots[k]) out.scenes[k] = await scenario(spots[k], '', k)
      out.scenes.silt = await scenario(spots.tunnel, STIR, 'silt')
    }
    let benchN = 0
    const shaderExp = (src) => p.evaluate((src, n) => {
      window.__shaderPatch = src ? new Function('src', src) : null
      const bump = m => { m.defines = m.defines || {}; m.defines.CD_BENCH = n; m.needsUpdate = true }
      __dbg.scene.traverse(x => { if (x.material) [].concat(x.material).forEach(bump) })
      if (__dbg.post.mScat) bump(__dbg.post.mScat)   // 第二期起体积散射在后期步骤里
    }, src, ++benchN)
    const setHook = (src) => p.evaluate((src) => { __B.hook = src ? new Function(src) : null }, src)
    const resizeTo = (scale) => p.evaluate((scale) => {
      const r = __dbg.renderer, post = __dbg.post
      const w = Math.floor(innerWidth * scale), h = Math.floor(innerHeight * scale)
      r.setSize(w, h, false); post.setSize(w, h)
      return [post.w, post.h]
    }, scale)
    if (o.mode === 'cpu' || o.mode === 'all') {
      out.cpu = {}
      for (const k of ['tunnel', 'hall']) {
        await scenario(spots[k])
        const cdp = await p.target().createCDPSession()
        await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', {interval: 100}); await cdp.send('Profiler.start')
        const frameMs = await p.evaluate(async () => { let t = 0; for (let i = 0; i < 300; i++) { const a = performance.now(); __dbg.step(1, 1 / 60); t += performance.now() - a; await __B.yield() } return t / 300 })
        const {profile} = await cdp.send('Profiler.stop')
        const self = {}, dt = {}; let total = 0
        for (let i = 0; i < profile.samples.length; i++) dt[profile.samples[i]] = (dt[profile.samples[i]] || 0) + (profile.timeDeltas[i] || 0)
        for (const n of profile.nodes) {
          const cf = n.callFrame; if (/idle|program|garbage/.test(cf.functionName)) continue
          const key = (cf.functionName || '(anon)') + ':' + (cf.lineNumber + 1)
          self[key] = (self[key] || 0) + (dt[n.id] || 0); total += dt[n.id] || 0
        }
        out.cpu[k] = {frameMs: +frameMs.toFixed(2), top: Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 20)
          .map(([key, v]) => [key, +(v / 300 / 1000).toFixed(3), +(100 * v / total).toFixed(1)])}
      }
    }
    if (o.mode === 'ab' || o.mode === 'all') {
      // 4K 等效（2 倍边长）放大像素开销，更接近弱显卡上的负担
      await resizeTo(2)
      out.ab = {}
      const ab = async (label, on, off, scen = order, setup) => {
        await on(); out.ab[label] = {}
        for (const k of scen) if (spots[k]) out.ab[label][k] = await scenario(spots[k], setup)
        await off()
      }
      const nop = async () => {}
      await ab('基线', nop, nop)
      await ab('基线·泥沙', nop, nop, ['tunnel'], STIR)
      await ab('无泥沙贴片', () => setHook('__dbg.silt().points.visible=false'), () => setHook(null), ['tunnel'], STIR)
      await ab('无日光光柱', () => shaderExp("return src.replace('vec3 cdSunShafts(vec3 ro, vec3 rd, float tMax){', 'vec3 cdSunShafts(vec3 ro, vec3 rd, float tMax){ return vec3(0.);')"), () => shaderExp(null))
      await ab('无体积散射', () => shaderExp("return src.replace('vec3 cdScatter(vec3 ro, vec3 rd, float tMax){', 'vec3 cdScatter(vec3 ro, vec3 rd, float tMax){ return vec3(0.0);')"), () => shaderExp(null))
      await ab('无阴影', () => p.evaluate(() => { __dbg.flashlight.castShadow = false; __dbg.renderer.shadowMap.enabled = false }),
        () => p.evaluate(() => { __dbg.flashlight.castShadow = true; __dbg.renderer.shadowMap.enabled = true }))
      await resizeTo(1)
    }
    if ((o.mode === 'base' || o.mode === 'all') && spots.abyss) out.scenes.abyss = await scenario(spots.abyss, '', 'abyss')
    out.mem = await p.evaluate(() => {
      const seen = new Set(); let bytes = 0
      __dbg.scene.traverse(x => {
        const g = x.geometry; if (!g || seen.has(g)) return; seen.add(g)
        for (const a of Object.values(g.attributes)) if (a.array) bytes += a.array.byteLength
        if (g.index && g.index.array) bytes += g.index.array.byteLength
      })
      return {heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
        geoMB: +(bytes / 1048576).toFixed(1), programs: __dbg.renderer.info.programs?.length}
    })
    out.errors = logs.filter(l => /^ERR/.test(l)).slice(0, 8)
  } finally { await browser.close() }
  return out
}

function print(o) {
  console.log(`显卡：${o.gpu}${o.software ? '  ⚠ 软件渲染器，GPU 数字不代表真机' : ''}`)
  console.log(`画质 ${o.quality}（游戏内实际 ${o.settings?.quality}），视口 ${o.size}，加载 ${o.loadMs} ms`)
  if (o.mesh?.length) console.log('  ' + o.mesh.join('；'))
  if (o.phases?.length) console.log('  加载阶段：' + o.phases.map(([t, ms]) => `${t} @${ms}`).join(' → '))
  console.log('场景'.padEnd(8) + 'GPU 中位'.padEnd(10) + 'P90'.padEnd(8) + 'CPU 中位'.padEnd(10) + '三角形'.padEnd(10) + 'draw'.padEnd(6) + '各通道')
  const row = (k, v) => console.log(k.padEnd(8) + String(v.gpuMed).padEnd(10) + String(v.gpuP90).padEnd(8) + String(v.cpuMed).padEnd(10)
    + String(Math.round(v.tris / 1e3) + 'k').padEnd(10) + String(v.calls).padEnd(6) + JSON.stringify(v.per))
  for (const [k, v] of Object.entries(o.scenes || {})) row(k, v)
  if (o.ab) for (const [label, set] of Object.entries(o.ab)) for (const [k, v] of Object.entries(set)) row(`${label}/${k}`, v)
  if (o.cpu) for (const [k, c] of Object.entries(o.cpu)) {
    console.log(`CPU 热点 ${k}：每帧 ${c.frameMs} ms`)
    for (const r of c.top.slice(0, 12)) console.log('   ' + r.join('  '))
  }
  if (o.mem) console.log(`内存：JS 堆 ${o.mem.heapMB} MB，几何数组 ${o.mem.geoMB} MB，着色器程序 ${o.mem.programs}`)
  if (o.errors?.length) console.log('页面错误：', o.errors)
}

const o = args()
if (o.compare) compare(...o.compare)
else run(o).then(out => {
  print(out)
  if (o.out) { fs.writeFileSync(o.out, JSON.stringify(out, null, 1)); console.log('已写入', o.out) }
}).catch(e => { console.error(e); process.exitCode = 1 })
