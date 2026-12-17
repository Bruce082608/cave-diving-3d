// node build.js && node tools/test_web_coop.cjs [试玩网址]
const assert = require('node:assert/strict')
const {once} = require('node:events')
const puppeteer = require('puppeteer-core')
const {start} = require('../server/rooms.cjs')

async function run(browser, url) {
  const errors = []
  const loaded = async page => {
    await page.waitForFunction(() => window.__dbg?.renderer, {timeout:60000})
    const gpu = await page.evaluate(() => {
      const gl = __dbg.renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    })
    console.log('WebGL:', gpu)
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
    await page.waitForSelector('#loading.hidden', {timeout:90000})
  }
  const pages = await Promise.all([2617,3061].map(async seed => {
    const page = await (await browser.createBrowserContext()).newPage()
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
    page.on('console', m => { if (m.type()==='error') console.error(m.location().url,m.text().slice(0,240)) })
    await page.setViewport({width:1440, height:900})
    if (seed===3061) await page.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})))
    await page.goto(url + '?debug&seed=' + seed, {waitUntil:'domcontentloaded', timeout:90000})
    await loaded(page)
    assert(await page.$eval('#updateLog',d=>d.open))
    await page.click('#notesClose')
    await page.click('#btnCoop')
    return page
  }))
  const [host, guest] = pages
  try {
    await host.click('#coopLan')
    await host.waitForSelector('#coopId', {visible:true,timeout:12000})
    const code = await host.$eval('#coopId', e => e.value)
    assert.match(code, /^[A-Z2-9]{8}$/)
    await guest.type('#coopCode',code.toLowerCase())
    await guest.click('#coopJoin')
    await guest.waitForSelector('#coopReady',{visible:true})
    assert(await host.$eval('#coopGo', b => b.disabled))
    await Promise.all(pages.map(p => p.click('#coopReady')))
    await host.waitForSelector('#coopGo:enabled')
    console.log('Room joined, both ready')
    await Promise.all([...pages.map(p => p.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000})),host.click('#coopGo')])
    await Promise.all(pages.map(async p => {
      await loaded(p)
      assert(await p.$eval('#updateLog',d=>!d.open))
      await p.waitForFunction(() => __G.state==='shore' && __G.coop?.peers.size===2)
      assert.equal(await p.evaluate(() => __G.world.seed),2617)
    }))
    console.log('Both at shore, poses received')
    await testPersonalMenu(guest,'shore')
    await host.click('#dockExit')
    await host.waitForSelector('#pause:not(.hidden) #teamRoster')
    await host.keyboard.press('Escape')
    assert(await host.evaluate(()=>__dbg.Dock.walking()))
    const terrain=await Promise.all(pages.map(p=>p.evaluate(()=>{
      const w=__G.world
      return {quality:__dbg.settings.quality,voxel:w.voxel,hash:new Uint32Array(w.prims.buffer).reduce((h,v)=>Math.imul(h^v,16777619),0)}
    })))
    console.log('Terrain',terrain)
    assert.notEqual(terrain[0].quality,terrain[1].quality)
    assert.equal(terrain[0].voxel,terrain[1].voxel)
    assert.equal(terrain[0].hash,terrain[1].hash)
    const capture = async (page,name) => {
      if (process.env.DIVE_PREVIEW) await page.screenshot({path:process.env.DIVE_PREVIEW + name + '.png'})
    }
    await Promise.all(pages.map(async p => {
      await p.waitForFunction(() => {
        const {scene,camera} = __dbg
        const mate = scene.getObjectByName('RemoteDiver')
        const point = mate.position.clone().project(camera)
        return mate.visible && mate.children[0].isSkinnedMesh && Math.abs(point.x)<.8 && Math.abs(point.y)<.8 && Math.abs(point.z)<1
      })
      await capture(p,'shore'+pages.indexOf(p))
    }))
    await guest.evaluate(() => { __G.diver.yaw = __dbg.shore.yaw+Math.PI })
    await guest.keyboard.down('w')
    await host.waitForFunction(() => Math.abs(__dbg.scene.getObjectByName('RightHip').rotation.x)>.2)
    await capture(host,'walk')
    await guest.keyboard.up('w')
    await host.evaluate(() => {
      __G.diver.yaw = __dbg.shore.yaw
      for (let i=0; i<110 && __dbg.Dock.target()!=='gear'; i++) {
        __G.keys = {fwd:true}
        __dbg.Dock.update(1/60)
      }
      __G.keys={}
      if (__dbg.Dock.target()!=='gear') throw Error('装备台未就位')
      document.querySelector('#dockUse').click()
    })
    await host.waitForSelector('#panel.station [data-prop=trunk] .kitTray #packBox .packLayout',{visible:true})
    assert(await host.$eval('#panelCard', el => getComputedStyle(el,'::before').backgroundImage.includes('data:image/webp')))
    await host.evaluate(() => Promise.all(document.getAnimations().filter(a => a.animationName==='unpack').map(a => a.finished)))
    if (process.env.GEAR_PREVIEW) await host.screenshot({path:process.env.GEAR_PREVIEW})
    await host.click('#setClose')
    assert(await host.evaluate(() => __dbg.Dock.walking()))
    await host.keyboard.press('f')
    assert(await host.evaluate(() => __dbg.Dock.busy))
    await host.keyboard.press('f')
    assert(await host.evaluate(() => __dbg.Dock.walking()))
    async function jump(p) {
      await p.evaluate(() => {
        const {scene,renderer} = __dbg
        const mate = scene.getObjectByName('RemoteDiver')
        if (!mate?.children[0].skeleton) throw Error('队友预热失败')
        const stats = window.entryStats = {draws:0,maxGap:0,programs:renderer.info.programs.length}
        mate.children[0].onAfterRender = () => { if (__G.state==='diving') stats.draws++ }
        let last = performance.now()
        function sample() {
          const now = performance.now()
          stats.maxGap = Math.max(stats.maxGap, Math.round(now-last))
          last = now
          if (stats.draws<10) requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
        __G.diver.yaw = __dbg.shore.yaw
        for (let i=0; i<210 && __dbg.Dock.target()!=='jump'; i++) {
          // 沿走道经过装备台上的队友，再向右进入起跳区。
          const offset=__G.diver.pos.clone().sub(__dbg.shore.origin)
          __G.keys = offset.dot(__dbg.shore.u)<-4 && offset.dot(__dbg.shore.v)>.05 ? {right:true} : {fwd:true}
          __dbg.Dock.update(1/60)
        }
        __G.keys={}
        document.querySelector('#dockUse').click()
        if (__G.state!=='entering') throw Error('未进入入水过场 '+[__G.state,__dbg.Dock.target(),__G.paused,__G.diver.pos.toArray()])
        // 用正常帧推进过场，避免把调试器批量执行多帧的耗时算进入水卡顿。
        if (__G.coop.room.host===__G.coop.room.me) window.skipAt=__G.t+.65
      })
      if (p===host) {
        await p.waitForFunction(() => __G.t>=window.skipAt)
        await p.keyboard.press('Space')
        assert.equal(await p.evaluate(() => __G.state),'diving')
      }
    }
    await jump(guest)
    await host.waitForFunction(() => {
      const m=__dbg.scene.getObjectByName('RemoteDiver')
      return m.visible && m.position.y<1.98 && m.getObjectByName('RightElbow').rotation.x>1.5
    })
    await capture(host,'jump')
    await jump(host)
    await Promise.all(pages.map(async p => {
      await p.waitForFunction(() => __G.state==='diving' && [...__G.coop.peers.values()].filter(m=>m.state==='diving').length===2)
      await p.waitForFunction(() => {
        const {scene,camera} = __dbg
        const mate = scene.getObjectByName('RemoteDiver')
        const point = mate.position.clone().project(camera)
        return entryStats.draws>=10 && mate.visible && mate.position.distanceTo(camera.position)>1 &&
          Math.abs(point.x)<.95 && Math.abs(point.y)<.95 && Math.abs(point.z)<1
      })
      console.log('Teammate rendered in view', await p.evaluate(() =>
        ({...entryStats, programsAfter:__dbg.renderer.info.programs.length})))
      await capture(p,pages.indexOf(p))
    }))
    await host.keyboard.press('Tab')
    await host.waitForSelector('#packOverlay .packModal .kitTray .quickEditor',{visible:true})
    for(const [width,height] of [[1440,900],[1366,768],[844,390],[390,844]]) {
      await host.setViewport({width,height})
      const bounds=await host.evaluate(async()=>{
        await new Promise(requestAnimationFrame)
        const shell=document.querySelector('.packModal'), body=shell.querySelector('.packBody')
        const rect=shell.getBoundingClientRect()
        return {case:[null,'::before'].some(pseudo=>getComputedStyle(shell,pseudo).backgroundImage.includes('data:image/webp')),
          x:rect.left,y:rect.top,overflowX:body.scrollWidth-body.clientWidth,overflowY:body.scrollHeight-body.clientHeight}
      })
      console.log('Underwater Tab',width,height,bounds)
      await capture(host,'bag'+width)
      assert(bounds.case && bounds.x>0 && bounds.y>0 && bounds.overflowX<=1)
    }
    await host.setViewport({width:1440,height:900})
    await host.click('#packCloseBtn')
    assert(await host.evaluate(()=>!__G.packOpen))
    // 从同伴侧面查看一次完整踢蹼，避免正对镜头时双腿被背瓶挡住。
    await Promise.all(pages.map((p,i)=>p.evaluate(observer=>{
      const {shore, tp}=__dbg
      const pos=shore.drop.clone().addScaledVector(shore.u,-1.2).addScaledVector(shore.v,observer?-3:0)
      tp(pos.x,-3.6,pos.z,shore.yaw+(observer?Math.PI/2:0),observer?-.07:0)
    },p===host)))
    await guest.keyboard.down('w')
    await host.waitForFunction(() => [...__G.coop.peers.values()].some(p=>p.id && p.kick))
    await host.waitForFunction(()=>Math.abs(__dbg.scene.getObjectByName('RightFinTip').rotation.x)>.22)
    await host.waitForFunction(()=>{
      const wake=__dbg.scene.getObjectByName('DiverWake'), peer=[...__G.coop.peers.values()].find(p=>p.id)
      const a=wake.geometry.attributes.center
      return wake.visible && wake.geometry.instanceCount>=4 && peer.f.reduce((sum,f,i)=>sum+f*(a.array[i]-peer.p[i]),0)<-1
    })
    // 持灯时只看左臂划水，关灯后检查双臂。骨骼相对面镜的位移不受游速和转向影响。
    async function checkStroke(torch) {
      await guest.waitForFunction(on=>{
        const arm=s=>__dbg.camera.getObjectByName('Swim'+s).visible
        return __dbg.handLight.visible===on && arm('Left') && arm('Right')===!on
      },{},torch)
      await host.waitForFunction(on=>[...__G.coop.peers.values()].some(p=>p.id && p.torch===on &&
        p.strokeL>.95 && (on ? p.strokeR===0 : p.strokeR>.95)),{},torch)
      assert.equal(await host.evaluate(()=>__dbg.scene.getObjectByName('HandLamp').scale.x>.5),torch)
    }
    await checkStroke(true)
    await capture(host,'swim')
    const ranges=()=>host.evaluate(async () => {
      const names=['RightWrist','LeftWrist','LeftKnee','RightFinTip']
      const root=__dbg.scene.getObjectByName('RemoteDiver'), v=new __dbg.THREE.Vector3()
      const values=names.map(()=>[])
      const end=performance.now()+1450
      do {
        names.forEach((name,i) => {
          const bone=root.getObjectByName(name)
          values[i].push(i<2 ? root.worldToLocal(bone.getWorldPosition(v)).z : bone.rotation.x)
        })
        await new Promise(requestAnimationFrame)
      } while(performance.now()<end)
      return values.map(a=>Math.max(...a)-Math.min(...a))
    })
    const single=await ranges()
    console.log('Holding lamp, wrist travel (m) and kick (rad)',single)
    assert(single[0]<.05 && single[1]>.20 && single.slice(2).every(r=>r>.08))
    await guest.keyboard.press('y')
    await checkStroke(false)
    await capture(host,'swimBoth')
    const both=await ranges()
    console.log('Free hands, wrist travel (m) and kick (rad)',both)
    assert(both[0]>.20 && both[1]>.20 && both.slice(2).every(r=>r>.08))
    await guest.evaluate(()=>{ __G.keys.Wrist=true })
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.watch===1 && !p.strokeL && p.strokeR>.95))
    await guest.evaluate(()=>{ __G.keys.Wrist=false })
    await checkStroke(false)
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.watch===0))
    await guest.keyboard.up('w')
    await guest.keyboard.press('y')
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.torch && !p.strokeL && !p.strokeR))
    // 在实际洞道里找一段离底约 1 m 的水路，后方队员观察，前方队员贴底踢蹼。
    const path=await guest.evaluate(()=>{
      const {WF}=__dbg
      for (const {pts} of __G.world.tunnels) for (let i=2;i<pts.length-2;i++) {
        const a=pts[i],b=pts[i+1], yaw=Math.atan2(a.x-b.x,a.z-b.z)
        if (a.y>-10 || Math.hypot(a.x,a.z)<35 || WF.field(a.x,a.y,a.z)<2.3) continue
        let y=a.y
        while(y>a.y-8 && WF.field(a.x,y,a.z)>1) y-=.08
        if (y<=a.y-8) continue
        const pos=(t,h)=>[a.x-t*Math.sin(yaw),y+h,a.z-t*Math.cos(yaw)]
        if ([-3,-2,-1,0,1,2,3].every(t=>WF.field(...pos(t,0))>.6)) return {lead:pos(0,0),follow:pos(-3,.45),yaw}
      }
    })
    assert(path)
    await Promise.all(pages.map(p=>p.evaluate(({pos,yaw})=>{
      __dbg.tp(...pos,yaw); __dbg.silt().p.length=0
    },{pos:p===host?path.follow:path.lead,yaw:path.yaw})))
    await host.waitForFunction(()=>{
      const m=__dbg.scene.getObjectByName('RemoteDiver'),peer=[...__G.coop.peers.values()].find(p=>p.id)
      return m.visible && m.position.distanceTo(__G.diver.pos)<5 && Math.hypot(m.position.x,m.position.z)>30 &&
        m.position.distanceTo(new __dbg.THREE.Vector3(...peer.p))<.08 && __dbg.WF.field(...m.position.toArray())>.2
    })
    await guest.keyboard.down('Shift'); await guest.keyboard.down('w')
    await host.waitForFunction(()=>__dbg.silt().p.some(s=>s.remote && s.a>.05 && s._d2<64) && __dbg.scene.getObjectByName('DiverWake').visible,{timeout:12000})
    await capture(host,'trail')
    await guest.keyboard.up('w'); await guest.keyboard.up('Shift')
    console.log('In-cave pose, fin wake and shared silt verified',path)
    await host.waitForFunction(()=>!__dbg.scene.getObjectByName('DiverWake').visible,{timeout:12000})
    // 开阔水域手持推进器：待机不喷流，按住推进后能同时看到喷流和泥沙水流源。
    await Promise.all(pages.map((p,i)=>p.evaluate(lead=>{
      __dbg.tp(0,-5,lead?0:4)
      if (lead) Object.assign(__G.diver,{hasDpv:true,dpvOn:true,dpvBat:100})
    },i===1)))
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.dpv && !p.jet && p.speed<.09))
    assert(await host.evaluate(()=>!__dbg.scene.getObjectByName('DiverWake').visible))
    await guest.keyboard.down('ShiftLeft')
    await host.waitForFunction(()=>__dbg.silt()._flows.some(f=>f.dpv>.4) && __dbg.scene.getObjectByName('DiverWake').geometry.instanceCount>=6)
    assert(await guest.evaluate(()=>__dbg.dpvRig.visible && ['SwimLeft','SwimRight'].every(n=>!__dbg.camera.getObjectByName(n).visible)))
    assert(await host.evaluate(()=>[...__G.coop.peers.values()].some(p=>p.id && p.dpv && !p.strokeL && !p.strokeR)))
    await guest.keyboard.up('ShiftLeft')
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.dpv && !p.jet) && !__dbg.scene.getObjectByName('DiverWake').visible,{timeout:12000})
    console.log('DPV idle, thrust, current and wake decay verified')
    await testContactAndTrade(host,guest,capture)
    // 用同一站的真实减压计划验证：持续滚转也能投票，一人松键全员停止。
    await Promise.all(pages.map(async (p,i)=>{
      const stop=await p.evaluate(x=>{
        const d=__G.diver, {Deco}=__dbg
        d.resetDive(true,{stage:0,bat:0,glow:0,reel:0,dpv:0,ccr:0})
        __dbg.tp(x,-6,0)
        d.bcd=4.6*1.6-4.2
        Deco.step(d.T,24,38)
        const r=Deco.ceiling(d.T,0)
        d.anchor=r.anchor; d.ceil=r.c
        d.plan=Deco.plan(d.T,d.depth,d.anchor,d.gasDef)
        return d.plan.firstStop
      },i*3)
      assert.equal(stop,6)
      await p.keyboard.down('e')
      await p.keyboard.down('t')
    }))
    await Promise.all(pages.map(p=>p.waitForFunction(()=>__G.keys.rollR && __dbg.decoFF.on && __dbg.decoFF.el>0,{timeout:8000})))
    await guest.keyboard.up('t')
    await Promise.all(pages.map(p=>p.waitForFunction(()=>!__dbg.decoFF.on,{timeout:4000})))
    await host.keyboard.up('t')
    await Promise.all(pages.map(p=>p.keyboard.up('e')))
    console.log('Co-op decompression while rolling and release verified')
    await testPersonalMenu(guest,'diving')
    await testReturn(host,guest,capture)
    await host.close()
    await guest.waitForFunction(() => __G.coop.room.host===__G.coop.room.me && __G.coop.room.members.length===1)
    await guest.click('#dockExit')
    await guest.click('#btnAbort')
    await Promise.all([guest.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000}), guest.click('#leaveConfirm')])
    await loaded(guest)
    assert(await guest.$eval('#updateLog',d=>!d.open))
    assert(await guest.evaluate(() => __G.state==='menu' && !__G.coop && __G.world.seed===3061))
    assert.deepEqual(errors,[])
    console.log('PASS: dock trunk, two divers, new host and personal save restored')
  } catch (e) {
    for (const p of pages) if (!p.isClosed()) console.log(await p.evaluate(() =>
      [window.__G?.state,document.querySelector('#coopTitle')?.textContent,document.querySelector('#coopError')?.textContent]))
    throw e
  }
}
async function testPersonalMenu(p,state) {
  const esc=()=>p.keyboard.press('Escape')
  await esc()
  await p.waitForSelector('#pause:not(.hidden) #teamRoster',{timeout:4000})
  await p.click('#btnPSettings')
  await p.waitForSelector('#panel:not(.hidden) #setQ',{timeout:4000})
  await esc()
  await p.click('#btnAbort')
  await p.waitForSelector('#coopLeave[open]')
  await esc()
  await p.waitForSelector('#coopLeave:not([open])',{timeout:3000})
  assert(await p.evaluate(()=>__G.paused))
  await esc()
  assert(await p.evaluate(s=>__G.state===s && !__G.paused && __G.coop.room.members.length===2,state))
  await esc(); await esc()
  assert(await p.evaluate(s=>__G.state===s && !__G.paused && __G.coop.room.members.length===2,state))
  console.log('Guest settings, cancel leave, repeated Esc',state)
}
async function testReturn(host,guest,capture) {
  const key=await guest.evaluate(()=>{
    const st=__G.staged.find(t=>t.netKey.startsWith('station:'))
    __G.diver.resetDive(true,{stage:0,bat:0,glow:0,reel:0,dpv:0,ccr:0})
    __dbg.tp(...st.np.toArray())
    __dbg.pickStaged(st)
    return st.netKey
  })
  await guest.waitForFunction(k=>!__G.coop.pending && __G.diver.tanks.some(t=>t.netKey===k),{timeout:5000},key)
  await guest.evaluate(()=>{const c=__G.world.cenotes[0];__dbg.tp(c.x,-.4,c.z)})
  await guest.keyboard.press('f')
  await guest.waitForFunction(()=>{__dbg.cineSkip();return __G.state==='surface'},{timeout:8000})
  const finishRest=async()=>{
    await guest.waitForSelector('#restClock[open]')
    assert(await guest.evaluate(()=>__G.state==='shore' && !__dbg.Dock.walking() &&
      getComputedStyle(document.querySelector('#restClock'),'::backdrop').backgroundImage==='none'))
    await guest.click('#restClock button.primary')
    await guest.waitForFunction(()=>__dbg.Dock.walking() && !__G.pendingRest)
  }
  await guest.waitForSelector('#surface:not(.hidden) #teamRoster')
  assert(!await guest.$('#restClock[open]'))
  await capture(guest,'report')
  for (const [width,height] of [[844,390],[667,375],[932,270]]) {
    await guest.setViewport({width,height})
    assert(await guest.evaluate(()=>{
      const card=document.querySelector('#surfaceCard'), button=document.querySelector('#btnRedive').getBoundingClientRect()
      return card.scrollWidth<=card.clientWidth+1 && button.top>0 && button.bottom<=innerHeight
    }), '出水菜单应在横屏内可用 '+width)
    await capture(guest,'report'+width)
  }
  await guest.setViewport({width:1440,height:900})
  await guest.click('#btnSurfMenu')
  await guest.click('#leaveCancel')
  await guest.click('#btnRedive')
  await finishRest()
  await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.state==='shore'))
  assert(await host.evaluate(()=>__G.coop.room.members.length===2 && __G.state==='diving'))
  await host.evaluate(()=>{
    const d=__G.diver
    __dbg.tp(0,-6,0)
    d.vel.set(0,0,0)
    d.bcd=4.6*1.6-4.2
  })
  await host.keyboard.down('t')
  await host.waitForFunction(()=>__dbg.decoFF.on && __dbg.decoFF.el>0,{timeout:4000})
  await guest.evaluate(()=>{
    const sh=__dbg.shore
    __G.diver.pos.copy(sh.origin).addScaledVector(sh.u,sh.front+.4).addScaledVector(sh.v,sh.jumpV)
    __G.diver.pos.y=sh.stand.y
  })
  await guest.keyboard.press('f')
  await host.waitForFunction(()=>!__dbg.decoFF.on,{timeout:3000})
  await host.keyboard.up('t')
  await guest.waitForFunction(()=>{__dbg.cineSkip();return __G.state==='diving'},{timeout:8000})
  for (const p of [host,guest]) assert(await p.evaluate(k=>!__G.staged.some(t=>t.netKey===k) && !__G.diver.tanks.some(t=>t.netKey===k),key))
  assert(await guest.evaluate(()=>__G.dives===2 && __G.coop.room.members.length===2))
  await guest.evaluate(()=>{__G.diver.ceil=7;__dbg.surfaceOut(__G.world.cenotes[0])})
  await guest.waitForSelector('#death:not(.hidden) #btnRetry')
  assert(!await guest.$('#restClock[open]'))
  await guest.click('#btnDeathMenu')
  await guest.keyboard.press('Escape')
  await guest.click('#btnRetry')
  await finishRest()
  assert(await guest.evaluate(()=>__dbg.Dock.walking() && __G.coop.room.members.length===2))
  console.log('Independent return, solo decompression, re-entry, spent supply and recovery verified')
}
async function testContactAndTrade(host,guest,capture) {
  const pages=[host,guest]
  await Promise.all(pages.map((page,i)=>page.evaluate(lead=>{
    const d=__G.diver
    d.resetDive(false,lead?{stage:1,bat:1,glow:1,reel:1,dpv:1,ccr:1}:{stage:0,bat:0,glow:0,reel:0,dpv:0,ccr:0})
    __dbg.tp(0,-5,lead?0:3.5)
    if (lead) {
      d.dpvOn=false; d.dpvBat=46; d.reel.left=18.5; d.glows=4
      d.inv.find(it=>it.type==='glow').sticks=4
      d.tanks[1].bar=111; d.switchToTank(1)
    }
  },i===0)))
  await guest.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.breathing && p.p[2]===0))
  await guest.keyboard.down('w')
  await guest.waitForFunction(()=>__G.diver.pos.z<2.45,{timeout:6000})
  await guest.evaluate(()=>{ window.contactAt=__G.t })
  await guest.waitForFunction(()=>__G.t>contactAt+.7)
  await guest.keyboard.up('w')
  const gap=await guest.evaluate(()=>__G.diver.pos.z)
  assert(gap>2.29 && gap<2.46,`尾随碰撞间距 ${gap}`)
  await host.evaluate(()=>__dbg.tp(0,-5,0,Math.PI))
  await guest.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.f[2]>.95))
  await guest.keyboard.down('w')
  await guest.waitForFunction(()=>__G.diver.pos.z<.82,{timeout:7000})
  await guest.keyboard.up('w')
  assert(await guest.evaluate(()=>__G.diver.pos.z>.67 && __dbg.scene.getObjectByName('RemoteDiver').children[0].material.opacity===1))
  console.log('Solid teammate, rear and face-to-face contact verified',gap)
  await guest.keyboard.press('f')
  await guest.waitForSelector('#teamTrade[open] #tradeKit button',{visible:true,timeout:5000})
  const tankButton=await guest.$('#tradeKit button')
  const before=await tankButton.evaluate(b=>b.textContent)
  await host.evaluate(()=>{__G.diver.tanks[1].bar-=1})
  await guest.waitForFunction(s=>document.querySelector('#tradeKit button')?.textContent!==s,{timeout:3000},before)
  assert(await tankButton.evaluate(b=>b.isConnected && b===document.querySelector('#tradeKit button')))
  const move=async (page,selector)=>{
    const rev=await page.evaluate(()=>__G.coop.book.rev)
    await page.waitForSelector(selector+':enabled',{visible:true,timeout:5000})
    await page.click(selector)
    await Promise.all(pages.map(p=>p.waitForFunction(r=>__G.coop.book.rev>r && !__G.coop.pending &&
      [...__G.coop.peers.values()].every(m=>m.seen>r && !m.busy),{timeout:6000},rev)))
    const err=await page.evaluate(()=>__G.coop.book.receipts.find(r=>r.id===__G.coop.room.me)?.error)
    assert.equal(err,'',selector+': '+err)
  }
  await move(guest,'#tradeKit button')
  assert(await host.evaluate(()=>__G.diver.tanks.length===1 && __G.diver.active===0))
  assert(await guest.evaluate(()=>__G.diver.stages===1 && Math.abs(__G.diver.tanks[1].bar-110)<3))
  await move(guest,'#tradeOwn [data-type=stage]')
  assert(await host.evaluate(()=>__G.diver.stages===1 && __G.diver.tanks[1].netKey===__G.coop.book.moves[0].item.key))
  await guest.keyboard.press('Escape')
  await host.keyboard.press('f')
  await host.waitForSelector('#teamTrade[open] #tradeOwn button',{visible:true,timeout:5000})
  await capture(host,'trade')
  for (const type of ['glow','reel','bat','dpv','ccr']) await move(host,`#tradeOwn [data-type=${type}]`)
  const inventory=p=>p.evaluate(()=>{const d=__G.diver; return [d.glows,d.reel.left,d.spareBat,d.hasDpv,d.dpvBat,d.hasCCR,d.inv.length]})
  assert.deepEqual(await inventory(host),[0,0,0,false,0,false,1])
  assert.deepEqual(await inventory(guest),[4,18.5,1,true,46,true,5])
  await guest.evaluate(()=>__dbg.tp(0,-5,7))
  await host.waitForSelector('#teamTrade:not([open])',{timeout:3000})
  console.log('Grab active tank, give it back, transfer all gear and close at distance verified')
}
async function main() {
  let server, browser, url=process.argv[2]
  try {
    if (!url) {
      server = start({port:0})
      await once(server,'listening')
      url='http://127.0.0.1:'+server.address().port+'/'
    }
    browser = await puppeteer.launch({
      ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
      args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',
        ...(process.platform==='win32' ? ['--use-angle=d3d11','--force_high_performance_gpu'] : [])]
    })
    await run(browser,url)
  } finally {
    await browser?.close()
    server?.close()
  }
}
main().catch(e => { console.error(e); process.exitCode=1 })
