// node build.js && node tools/test_survey.cjs
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const puppeteer=require('puppeteer-core')
async function run(){
  const browser=await puppeteer.launch({channel:'chrome',args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]})
  try{
    const p=await browser.newPage(),errors=[]
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
    const size=(width,height)=>p.setViewport({width,height,hasTouch:true,isMobile:true})
    await size(844,390)
    await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})))
    await p.goto(pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug&seed=2617')
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000})
    const gpu=await p.evaluate(()=>{
      const gl=__dbg.renderer.getContext()
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    })
    console.log('WebGL',gpu)
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
    await p.waitForSelector('#loading.hidden',{timeout:90000})
    const shot=async name=>{if(process.env.CAVE_SHOTS) await p.screenshot({path:path.join(process.env.CAVE_SHOTS,name+'.png')})}
    const dive=()=>p.evaluate(()=>{
      const {Dock,setDifficulty}=__dbg
      setDifficulty('real',true)
      Dock.enter(0,false)
      const s=__dbg.shore
      Object.assign(__G.loadout,{ccr:0,dpv:0,stage:1,bat:1})
      __G.loadoutGrid=null
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if (__G.state!=='entering') throw Error('入水失败')
      __dbg.beginDiving()
      __dbg.tp(s.drop.x,-9,s.drop.z)
    })
    await dive()
    await p.waitForFunction(()=>__G.pendingSurvey.explore.cells.size>0)
    assert(await p.evaluate(()=>{
      dispatchEvent(new Event('pagehide'))
      const s=__dbg.loadAllSlots()[__G.slot]
      return s.inWater && !s.trails.length && !s.cells.length && !__G.explore.cells.size
    }))
    const visible=()=>p.$eval('#tTank',n=>{
      const r=n.getBoundingClientRect()
      return r.width>0 && n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })
    assert(await visible())
    await p.tap('#tTank')
    await p.waitForFunction(()=>__G.diver.active===1,{timeout:3000})
    await p.evaluate(()=>{__G.diver.tanks[0].bar=0; __G.diver.vel.y=.3})
    await new Promise(r=>setTimeout(r,300))
    assert(await visible())
    await shot('gas')
    await p.evaluate(()=>{
      const c=__G.world.cenotes[1]
      __G.pendingSurvey.discSq.add(0)
      __G.diver.pos.set(c.x,-4,c.z)
    })
    await p.waitForFunction(()=>__G.discovered.has(__G.world.cenotes[1].id),{timeout:4000})
    const before=await p.evaluate(()=>{
      const s=__dbg.loadAllSlots()[__G.slot]
      if(!s.discSq.includes(0)||!s.cells.length||!s.trails.length) throw Error('missing checkpoint')
      __G.pendingSurvey.discSq.add(1)
      __G.pendingSurvey.explore.addCell(-10000)
      __dbg.doAction('Escape')
      document.querySelector('#btnAbort').click()
      document.querySelector('#abortYes').click()
      return s.cells.length
    })
    assert(await p.evaluate(n=>{
      const s=__dbg.loadAllSlots()[__G.slot]
      return __G.state==='menu' && !__G.pendingSurvey && !s.discSq.includes(1) && s.cells.length===n && s.discSq.includes(0)
    },before))
    console.log('PASS pending save, touch swap, second cenote and abort')
    await dive()
    await p.evaluate(()=>{
      __G.pendingSurvey.discSq.add(1)
      for(let j=0;j<=80;j++) {
        const t=j*Math.PI/40
        __G.curTrail.push([80*Math.sin(t),-28+26*Math.cos(t),38*Math.sin(t*2)+3*Math.sin(t*7)])
      }
      // 最深点在奇数下标。等间距删点会让复盘少报深度。
      __G.diver.maxDepth=54
      for(let i=0;i<1300;i++) __G.curTrail.push([i/20,-2,0])
      __dbg.surfaceCard(__G.world.cenotes[0],'')
    })
    assert(await p.evaluate(()=>__dbg.loadAllSlots()[__G.slot].discSq.includes(1)))
    await shot('report')
    await p.tap('#btnRouteReview')
    await p.waitForSelector('#routeReview[open]',{timeout:4000})
    await p.$eval('#reviewStep',n=>{n.value=22;n.dispatchEvent(new Event('input'))})
    assert(await p.$eval('#reviewReadout',n=>n.textContent.includes('54.0')))
    assert(await p.evaluate(()=>__G.lastRoute.pts.length===3600 && __G.lastRoute.pts.at(-3)===650))
    for (const width of [844,568,1440]){
      await size(width,width===568?320:width===844?390:810)
      await new Promise(r=>setTimeout(r,220))
      assert(await p.$eval('#reviewMap',cv=>cv.width>350 && cv.height>120))
      await shot('review'+width)
    }
    await p.tap('#reviewClose')
    await p.reload()
    await p.waitForSelector('#loading.hidden',{timeout:90000})
    assert(await p.evaluate(()=>__G.lastRoute?.pts.length>240))
    await p.evaluate(()=>{
      __G.pendingRest=''
      __dbg.Dock.enter(0,false)
      const s=__dbg.shore
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.pcU)
      __G.diver.pos.y=s.stand.y
      __dbg.Dock.update(0)
      document.querySelector('#dockUse').click()
      document.querySelector('#pcLog').click()
    })
    await p.tap('#pcRouteReview')
    await p.waitForSelector('#routeReview[open]',{timeout:3000})
    await p.keyboard.press('Escape')
    await p.waitForSelector('#routeReview',{hidden:true})
    await p.tap('#pcClose')
    console.log('PASS safe return, scrubber, route persisted, laptop log and Escape')
    await dive()
    await p.evaluate(()=>{
      __G.pendingSurvey.explore.addCell(-10000)
      __G.pendingSurvey.discSq.add(2)
      __G.diver.dead='drown'
    })
    await p.waitForFunction(()=>__G.state==='dead',{timeout:15000})
    assert(await p.evaluate(()=>{
      const s=__dbg.loadAllSlots()[__G.slot]
      return !s.cells.includes(-10000) && !s.discSq.includes(2) && s.discSq.includes(1) && s.lastRoute.num===2
    }))
    assert.deepEqual(errors,[])
    console.log('PASS lost diver kept previous survey only')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
