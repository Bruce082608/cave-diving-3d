// node build.js && node tools/test_web_recovery.cjs
const assert=require('node:assert/strict')
const {once}=require('node:events')
const puppeteer=require('puppeteer-core')
const {WebSocket}=require('ws')
const {start}=require('../server/rooms.cjs')
const {archive}=require('./updates.cjs')
const sleep=ms=>new Promise(r=>setTimeout(r,ms))

async function loaded(p) {
  await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
  const gpu=await p.evaluate(()=>{
    const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
  })
  console.log('WebGL:',gpu)
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
  await p.waitForSelector('#loading.hidden',{timeout:90000})
}
async function swipe(p,x,y,dy) {
  const touch=await p.touchscreen.touchStart(x,y)
  for (let i=1;i<=10;i++) {
    await touch.move(x,y+dy*i/10)
    await sleep(22)
  }
  await touch.end()
  await sleep(450)
}
async function main(){
  const server=start({port:0}), bots=[], errors=[]
  let browser
  try {
    await once(server,'listening')
    const origin='http://127.0.0.1:'+server.address().port
    browser=await puppeteer.launch({
      ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
      args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',
        ...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]
    })
    const [host,guest,mobile]=await Promise.all([0,1,2].map(async i=>{
      const p=await (await browser.createBrowserContext()).newPage()
      p.on('pageerror',e=>{console.error(e); errors.push(e.message)})
      await p.setViewport(i===2?{width:844,height:390,isMobile:true,hasTouch:true}:{width:1280,height:800})
      await p.evaluateOnNewDocument(()=>{
        localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'}))
        window.WebSocket=class extends WebSocket {
          send(s) {
            if (s.includes('"type":"reconnect"') && (window.failNext || window.outage)) { window.failNext=false; return this.close() }
            if (window.quiet && s.startsWith('{"type":"packet"')) return
            if (/^\{"type":"(join|create|resume|reconnect)"/.test(s)) window.roomSocket=this
            super.send(s)
          }
        }
      })
      await p.goto(origin+'/?debug&seed='+(2617+i),{waitUntil:'domcontentloaded'})
      await loaded(p)
      if (i===2) await p.tap('#btnCoop')
      else {
        assert.equal(await p.$eval('#updateLog[open] article h2',el=>el.textContent),archive()[0].title)
        await p.click('#notesClose')
        await p.click('#btnCoop')
      }
      await p.waitForSelector('#coopHome',{visible:true})
      return p
    }))
    for(let i=0;i<9;i++){
      const ws=new WebSocket(origin.replace('http','ws')+'/coop',{origin})
      bots.push(ws)
      await once(ws,'open')
      ws.send(JSON.stringify({type:'create',public:true,name:'潜水员'+i,room:'夜潜小队 '+i}))
    }
    await mobile.waitForFunction(()=>document.querySelectorAll('#lobbyList button').length===9)
    const shot=async (p,name)=>{ if(process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+name+'.png'}) }
    await shot(mobile,'touch')
    await shot(host,'desktop')
    const box=await mobile.$eval('#lobbyList',el=>el.getBoundingClientRect().toJSON())
    console.log('mobile list',box)
    await swipe(mobile,box.x+90,Math.min(312,box.y+95),-85)
    assert(await mobile.$eval('#lobbyList',e=>e.scrollTop>0),'卡片区域应能上下滑动')
    assert(await mobile.evaluate(()=>!__dbg.Coop.room))
    await swipe(mobile,99,295,-220)
    assert(await mobile.$eval('#coopFace',el=>el.scrollTop>0 && el.scrollWidth<=el.clientWidth),'联机大厅可滚动且无横向溢出')
    await shot(mobile,'touch-bottom')
    console.log('Touch swipe on cards and dialog verified')
    for (const b of bots) b.close()
    await host.type('#coopRoomName','接力潜水')
    await host.click('#coopLan')
    await host.waitForSelector('#coopReady',{visible:true})
    const code=await host.$eval('#coopId',e=>e.value)
    const card='#lobbyList button[data-code="'+code+'"]'
    await guest.waitForSelector(card)
    await guest.click(card)
    await guest.waitForSelector('#coopReady',{visible:true})
    const id=await guest.evaluate(()=>__dbg.Coop.room.me)
    async function reconnect(){
      await guest.evaluate(()=>{window.failNext=true; window.roomSocket.close()})
      await guest.waitForFunction(()=>__dbg.Coop.reconnecting,{timeout:4000})
      await host.waitForFunction(()=>__dbg.Coop.room.members.length===1)
      await guest.waitForFunction(()=>!__dbg.Coop.reconnecting && __dbg.Coop.room?.members.length===2,{timeout:7000})
      assert.equal(await guest.evaluate(()=>__dbg.Coop.room.me),id)
      await host.waitForFunction(()=>__dbg.Coop.room.members.length===2)
    }
    await reconnect()
    assert(await guest.$eval('#coopChoose',b=>b.hidden))
    await guest.click('#coopReady')
    await host.waitForFunction(()=>__dbg.Coop.ready.size===1)
    await host.click('#coopChoose')
    await host.select('#routeSlot','1')
    await host.select('#routeDifficulty','real')
    assert(await host.$eval('#routeBuoy',b=>b.disabled && !b.checked))
    await host.select('#routeDifficulty','normal')
    await host.click('#routeBuoy')
    await host.click('#routeLevel')
    await shot(host,'plan')
    await host.click('#routeApply')
    await guest.waitForFunction(()=>__dbg.Coop.ready.size===0 && document.querySelector('#coopMapLabel').textContent.includes('简化浮力'))
    const seed=await host.evaluate(()=>__dbg.loadAllSlots()[1].seed)
    assert.notEqual(seed,2617)
    await host.click('#coopChoose')
    await host.select('#routeSlot','0')
    await host.select('#routeSlot','1')
    assert(await host.$eval('#routeDifficulty',d=>d.disabled && d.value==='normal'))
    await host.click('#routeApply')
    await host.waitForFunction(()=>__dbg.Coop.room.plan?.seed===__dbg.Coop.choice().seed)
    for(const p of [host,guest]) await p.click('#coopReady')
    await host.waitForSelector('#coopGo:enabled')
    const nav=p=>p.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000})
    const shore=async p=>{
      await loaded(p)
      await p.waitForFunction(()=>__G.state==='shore' && __G.coop.peers.size===2,{timeout:90000})
    }
    await Promise.all([nav(host),nav(guest),host.click('#coopGo')])
    await Promise.all([shore(host),shore(guest)])
    for(const p of [host,guest]) assert.deepEqual(await p.evaluate(()=>[__G.world.seed,__G.diveSetup.buoyancy,__G.diveSetup.autoLevel]),[seed,'easy',true])
    assert.equal(await host.evaluate(()=>__G.coop.owner.slot),1)
    assert.equal(await guest.evaluate(()=>__G.coop.owner),null)
    assert(await host.evaluate(()=>__G.coop.saveMap() && __dbg.loadAllSlots()[0].seed===2617 && Array.isArray(__dbg.loadAllSlots()[1].cells)))
    console.log('PASS host new save, reselect, ready reset, shared initial settings and isolated map writeback')
    await guest.evaluate(()=>{
      const {shore:s,Dock}=__dbg
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if(__G.state!=='entering') throw Error('入水失败')
      __dbg.beginDiving()
      __dbg.tp(s.drop.x,-8,s.drop.z)
    })
    await guest.evaluate(()=>{
      __G.diver.glows=8
      for(let i=0;i<8;i++) __dbg.dropGlow()
    })
    await host.waitForFunction(()=>__G.glowsticks.length===8 && __dbg.U.uGlowCount.value===8)
    await Promise.all([guest,host].map(p=>p.evaluate(()=>{
      __G.glowsticks[0].litAt-=600000
      __G.glowsticks[1].litAt-=300000
    })))
    await host.waitForFunction(()=>__G.glowsticks.length===7 && __dbg.U.uGlowCount.value===7)
    assert(await host.evaluate(()=>{
      const data=__dbg.U.uGlow.value.image.data
      return __G.glowsticks[0].mesh.material.color.g<2 && data[27]>.78 && data[27]<.83 && data[3]>1.6
    }))
    await host.evaluate(()=>{window.quiet=true})
    await sleep(17000)
    assert(await guest.evaluate(()=>!__G.coop.detached && __G.state==='diving'))
    await host.evaluate(()=>{window.quiet=false})
    await reconnect()
    await host.waitForFunction(id=>__G.coop.peers.get(id)?.state==='diving',{},id)
    console.log('Lobby and underwater recovery after failed first retry, 17s host silence verified')
    await guest.evaluate(()=>{window.outage=true; window.roomSocket.close()})
    await mobile.waitForFunction(sel=>document.querySelector(sel+':enabled')?.textContent.includes('补位加入'),{},card)
    const survey=await host.evaluate(()=>{
      const p=__G.world.tunnels.at(-1).pts.at(-1)
      __G.explore.mark(p.x,p.y,p.z)
      __G.coop.survey()
      const line={pts:__G.world.tunnels[0].pts.slice(0,5).map(p=>new __dbg.THREE.Vector3(p.x,p.y,p.z)),permanent:false,exitAtStart:true}
      __G.lines.push(line)
      __G.coop.lineUpdate(line)
      return __G.explore.key(p.x,p.y,p.z)
    })
    await mobile.$eval('#coopFace',el=>el.scrollTop=0)
    await Promise.all([nav(mobile),mobile.tap(card)])
    await guest.evaluate(()=>{window.outage=false})
    await guest.waitForFunction(()=>__G.coop.detached && __G.state==='diving',{timeout:10000})
    await guest.close()
    await shore(mobile)
    const next=await mobile.evaluate(()=>__G.coop.room.me)
    await host.waitForFunction(id=>__G.coop.trip.ids[1]===id && __G.coop.peers.has(id),{},next)
    assert.notEqual(next,id)
    assert.equal(await mobile.evaluate(()=>__G.world.seed),seed)
    await mobile.waitForFunction(k=>__G.explore.cells.has(k) && __G.lines.some(l=>!l.permanent && l.pts.length===5),{timeout:8000},survey)
    assert.deepEqual(errors,[])
    assert(await mobile.evaluate(()=>__G.diveSetup.buoyancy==='easy' && __G.diveSetup.autoLevel))
    console.log('Replayed lights',await mobile.evaluate(()=>__G.glowsticks.map(g=>g.strength)))
    await mobile.waitForFunction(()=>__G.glowsticks.length===7,{timeout:8000})
    assert(await mobile.evaluate(()=>__G.glowsticks.filter(g=>g.strength<.55).length===1))
    console.log('PASS: 8 independent lights, half-life and expiry, replacement received survey, rope and aged lights')
  } finally {
    for(const b of bots) b.terminate()
    await browser?.close()
    server.close()
  }
}
main().catch(e=>{console.error(e); process.exitCode=1})
