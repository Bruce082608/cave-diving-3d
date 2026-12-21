// node build.js && node tools/test_profile.cjs
const assert = require('node:assert/strict')
const {pathToFileURL} = require('node:url')
const path = require('node:path')
const puppeteer = require('puppeteer-core')

async function run() {
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  })
  try {
    const p=await browser.newPage(), errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const url=pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug'
    await p.evaluateOnNewDocument(()=>{
      localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'}))
      if (!localStorage.getItem('wuguang_cave_slots_v3')) {
        localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify([
          {seed:2617,difficulty:'normal',dives:2,atlas:[{id:'cat',depth:24}],achievements:['firstDive','safeReturn','newExit','layLine'],
            history:[{num:1,seconds:59},{num:2,seconds:120}],divelog:{list:[{n:1,time:60,p:[]},{n:2,time:120,p:[]}]}},
          {seed:3061,dives:1,atlas:[{id:'col',depth:16}],achievements:['firstDive','stageTank','stagedPickup','hundredMeters','abyssEmissary','catfishHunter','invalid'],
            divelog:{open:{n:1,time:3600,p:[]}}}
        ]))
      }
    })
    async function load(slot) {
      await p.goto(url+'&slot='+slot,{waitUntil:'domcontentloaded',timeout:90000})
      await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000})
      const gpu=await p.evaluate(()=>{
        const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
        return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      })
      console.log('WebGL:',gpu)
      assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
      if(slot===1) {
        await p.waitForSelector('#loading[data-gear="survey"]',{timeout:5000})
        if(process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+'read-save.png'})
      }
      await p.waitForSelector('#loading.hidden',{timeout:90000})
    }
    await p.setViewport({width:1280,height:800})
    await load(1)
    await p.click('#btnUpdates')
    assert.equal(await p.$eval('#updateLog[open] article h2',e=>e.textContent),require('./updates.cjs').archive()[0].title)
    await p.click('#notesClose')
    assert.equal(await p.$eval('#totalDiveTime',e=>e.textContent),'01:03:00')
    assert.equal(await p.$eval('#activeDiveTime',e=>e.textContent),'00:00:00')
    assert(await p.evaluate(()=>__G.achievements.size===2 && __G.atlas.found.size===2 && __G.achievements.has('catfishHunter')
      && !__G.achievements.has('invalid') && !document.getElementById('btnObserve').disabled))
    await p.click('#btnArchive')
    for (const [width,height] of [[1280,800],[844,390],[740,360]]) {
      await p.setViewport({width,height})
      assert(await p.$eval('#diveTotals',e=>{
        const r=e.getBoundingClientRect()
        return r.width>0 && r.right<=innerWidth && r.top>=document.getElementById('btnObserve').getBoundingClientRect().bottom
      }))
      if (process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+'profile'+width+'.png'})
    }
    await p.setViewport({width:1280,height:800})
    const result=await p.evaluate(()=>{
      const {Dock,beginDiving,step,tp,sq,squeezeAt}=__dbg
      Dock.enter(0,false)
      const s=__dbg.shore,d=__G.diver
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      d.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if (__G.state!=='entering') throw Error('入水失败')
      beginDiving()
      const shaft=__G.world.hiddenAbyss.squeeze, pts=shaft.pts
      const place=depth=>{
        const i=pts.findIndex(p=>p.y<=-depth),a=pts[i-1],b=pts[i]
        const p=d.pos.copy(a).lerp(b,(-depth-a.y)/(b.y-a.y))
        tp(p.x,p.y,p.z)
      }
      place(155)
      if (squeezeAt(d.pos).sq!==shaft) throw Error('井道内丢失窄洞判定')
      Object.assign(sq(),{sq:shaft,stuck:1,back:.2,calmT:.2})
      place(166)
      __G.keys={fwd:true,boost:true}
      const z=d.pos.z
      step(5,.05)
      const data=()=>JSON.parse(localStorage.getItem('wuguang_cave_profile_v1'))
      dispatchEvent(new Event('pagehide'))
      const first=data()
      __G.paused=true
      step(2,.05)
      dispatchEvent(new Event('pagehide'))
      const result={fit:d.squeezeFit, stuck:sq().stuck, moved:z-d.pos.z,first,second:data()}
      __G.paused=false
      place(163.85)
      if (!squeezeAt(d.pos).sq) throw Error('未从裂隙内起步')
      d.pitch=-Math.PI/2; __dbg.Attitude.reset(d)
      d.vel.y=-.4
      step(24,.05)
      result.depth=d.depth
      d.pitch=0; __dbg.Attitude.reset(d)
      const turn=d.pos.z
      step(8,.05)
      result.free=!d.squeezeFit && !sq().sq && turn-d.pos.z>.1
      __G.paused=true
      return result
    })
    assert(result.moved>.04 && !result.fit && !result.stuck,JSON.stringify(result))
    assert.deepEqual(result.first,result.second)
    assert(result.first.depth>=155 && !result.first.achievements.includes('deepReturn'))
    await p.evaluate(()=>localStorage.setItem('wuguang_cave_slots_v3','[]'))
    assert(Math.abs(result.first.seconds-3781.5)<.001 && Math.abs(result.first.active-.25)<.001)
    assert(result.depth>164.5 && result.free, JSON.stringify(result))
    await load(3)
    assert(await p.evaluate(()=>__G.slot===2 && __G.dives===0 && __G.atlas.found.get('cat').depth===24 && __G.achievements.has('catfishHunter')
      && !document.getElementById('btnObserve').disabled))
    assert.equal(await p.$eval('#totalDiveTime',e=>e.textContent),'01:03:11')
    await p.click('#btnArchive')
    await p.click('#btnObserve')
    await p.waitForSelector('#btnLaunchDive',{visible:true})
    await p.click('#btnLaunchDive')
    await p.waitForFunction(()=>__G.observer && __G.state==='diving')
    assert(await p.evaluate(async()=>{
      const {audio,earnAchievement}=__dbg
      const sounds=await Promise.all([...audio.collectionSounds.values()])
      return !earnAchievement('homeWater') && sounds.length===2 &&
        sounds.every(b=>b.duration>1 && b.getChannelData(0).some(v=>Math.abs(v)>.05))
    }))
    assert.deepEqual(errors,[])
    console.log('PASS archive merge, secret medal, shaft release, paused timers and new slot')
  } finally { await browser.close() }
}
run().catch(e=>{console.error(e);process.exitCode=1})
