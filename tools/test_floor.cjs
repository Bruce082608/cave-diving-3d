// node build.js && node tools/test_floor.cjs —— 贴着洞底游不应让人惊慌：握绳、松手、冲刺三种情况；真正的窄缝仍然会。
const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const puppeteer = require('puppeteer-core')

async function main() {
  const browser = await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {channel: 'chrome'}),
    args: process.platform === 'win32' ? ['--use-angle=d3d11', '--force_high_performance_gpu', '--mute-audio'] : ['--mute-audio']})
  try {
    const p = await browser.newPage(), errors = []
    p.on('pageerror', e => errors.push(e.message))
    await p.evaluateOnNewDocument(() => localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: 'low', qualityV2: true, qualityAuto: false})))
    const url = pathToFileURL(path.join(__dirname, '../洞穴潜水.html')); url.search = '?debug&seed=2617'
    await p.goto(url.href)
    await p.waitForFunction(() => window.__dbg?.renderer && document.querySelector('#loading').classList.contains('hidden'), {timeout: 80000})
    const gpu = await p.evaluate(() => { const g = __dbg.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e && g.getParameter(e.UNMASKED_RENDERER_WEBGL) })
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu), '没有确认硬件渲染：' + gpu)
    const r = await p.evaluate(() => {
      const {WF, LineIndex, Attitude, THREE, Dock, Deco, step, silt, post, shore: s} = __dbg, G = __G, d = G.diver, V = THREE.Vector3
      post.render = () => {}
      __dbg.setDifficulty('normal', true); Dock.enter(0, false); G.paused = false
      d.pos.copy(s.origin).addScaledVector(s.u, s.front + .45).addScaledVector(s.v, s.jumpV); d.pos.y = s.stand.y
      Dock.update(0); document.querySelector('#dockUse').click(); __dbg.beginDiving()
      const reset = (q, yaw, pitch) => {
        __dbg.tp(q.x, q.y, q.z, yaw, pitch)
        Object.assign(d, {stress: .05, heart: 70, co2: 0, exert: 0, onLine: false, lineInfo: null, T: Deco.tissues()})
        d.light.mode = 'primary'; d.light.bat[0] = 100; silt().p.length = 0; silt().vis = 0; G.keys = {}
      }
      // 主绳离底不到一米、头顶敞开的地段
      const spots = []
      for (const l of G.lines.filter(l => l.permanent)) for (let i = 0; i < l.pts.length - 1; i++) {
        const a = l.pts[i], b = l.pts[i + 1], m = a.clone().lerp(b, .5), dir = b.clone().sub(a).normalize()
        if (m.y > -8 || m.y < -28 || Math.abs(dir.y) > .3 || WF.field(m.x, m.y + .42, m.z) > 1.1) continue
        let up = 0; while (up < 6 && WF.field(m.x, m.y + .5 + up, m.z) > .2) up += .4
        if (up > 5) spots.push({m, dir})
      }
      const swim = (spot, grip, boost, sec) => {
        reset(spot.m.clone().add(new V(0, .35, 0)), Math.atan2(-spot.dir.x, -spot.dir.z), grip ? 0 : -.3)
        let near = 0, stress = 0, heart = 0
        for (let t = 0; t < sec * 20; t++) {
          G.keys = {fwd: true, boost}
          if (grip && !d.onLine) __dbg.doAction('interact')
          if (t % 20 === 0) {
            const n = LineIndex.nearest(d.pos, 8, new V())
            if (n) {
              const tan = n.seg.b.clone().sub(n.seg.a).normalize(); if (tan.dot(d.forward(new V())) < 0) tan.negate()
              if (t > 40 && d.vel.length() < .15) tan.negate()
              d.yaw = Math.atan2(-tan.x, -tan.z); d.pitch = grip ? Math.asin(Math.max(-1, Math.min(1, tan.y))) : -.3; Attitude.reset(d)
            }
          }
          step(1, 1 / 20)
          for (const k of d.tanks) k.bar = 200
          if (WF.field(d.pos.x, d.pos.y, d.pos.z) < 1.25) near++
          stress = Math.max(stress, d.stress); heart = Math.max(heart, d.heart)
        }
        return {near: +(near / sec / 20).toFixed(2), stress: +stress.toFixed(2), heart: Math.round(heart)}
      }
      const at = k => spots[Math.floor(spots.length * k)]
      const out = {count: spots.length, line: swim(at(.3), true, false, 40), free: swim(at(.3), false, false, 40), sprint: swim(at(.5), false, true, 30)}
      // 最窄的一道岩缝里仍然会发慌
      const best = G.world.squeezes.flatMap(q => q.pts).reduce((a, b) => b.r < a.r ? b : a)
      reset(best, 0, 0); for (let i = 0; i < 160; i++) step(1, 1 / 20)
      out.squeeze = +d.stress.toFixed(2)
      return out
    })
    console.log(JSON.stringify(r))
    for (const k of ['line', 'free', 'sprint']) {
      assert(r[k].near > .6, k + ' 没有贴着底游')
      assert(r[k].stress < .2 && r[k].heart < 105, k + ' 贴底游动引发惊慌 ' + JSON.stringify(r[k]))
    }
    assert(r.squeeze > .1, '窄缝里不再紧张 ' + r.squeeze)
    assert.deepEqual(errors, [])
    console.log('贴底游动测试通过')
  } finally { await browser.close() }
}
main().catch(e => { console.error(e); process.exit(1) })
