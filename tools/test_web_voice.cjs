// node build.js && node tools/test_web_voice.cjs [HTTPS 站点]。仅用模拟麦克风和私密房。
const assert=require('node:assert/strict')
const {once}=require('node:events')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')
const {archive}=require('./updates.cjs')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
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
async function main(){
  let server,browser,base=process.argv[2]
  const errors=[]
  try {
    if(!base){
      server=start({port:0})
      await once(server,'listening')
      base='http://127.0.0.1:'+server.address().port
    }
    browser=await puppeteer.launch({
      ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
      args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
        '--disable-background-timer-throttling','--disable-renderer-backgrounding',
        ...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]
    })
    const pages=await Promise.all([0,1].map(async i=>{
      const p=await (await browser.createBrowserContext()).newPage()
      p.on('pageerror',e=>{console.error(e); errors.push(e.message)})
      p.on('dialog',d=>d.dismiss())
      await p.setViewport(i?{width:844,height:390,isMobile:true,hasTouch:true}:{width:1280,height:800})
      await p.evaluateOnNewDocument(()=>{
        localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'}))
        window.sent={voice:0,pose:0,rtc:0}; window.packed=0; window.frames=0; window.tracks=[]
        const start=AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start=function(...args){
          if(this.buffer?.sampleRate===12000 && this.buffer.length===480 && this.buffer.getChannelData(0).some(v=>Math.abs(v)>.005)) window.frames++
          return start.apply(this,args)
        }
        const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia=async c=>{
          if (window.deny) throw new DOMException('test','NotAllowedError')
          const stream=await get(c)
          window.tracks.push(...stream.getTracks())
          return stream
        }
        const send=WebSocket.prototype.send
        WebSocket.prototype.send=function(raw){
          const e=JSON.parse(raw)
          if(e.data?.type==='pose' && Array.isArray(e.data.p)) window.packed++
          if (e.type==='packet' && Object.hasOwn(sent,e.data.type)) sent[e.data.type]++
          return send.call(this,raw)
        }
      })
      await p.goto(base+'/?debug&seed=2617',{waitUntil:'domcontentloaded',timeout:90000})
      await loaded(p)
      if(i) await p.tap('#btnCoop')
      else {
        await p.click('#btnUpdates')
        assert.equal(await p.$eval('#updateLog[open] article h2',el=>el.textContent),archive()[0].title)
        await p.click('#notesClose')
        await p.click('#btnCoop')
      }
      return p
    }))
    const [a,b]=pages
    await a.click('#coopPrivate')
    // 向独立测试配置写入一份非当前存档，校验出发时实际载入了其中的测绘和绳。
    await a.evaluate(()=>{
      const slots=__dbg.loadAllSlots()
      slots[2]={seed:3061,difficulty:'normal',cells:[123456],trails:[[1,-2,3,4,-5,6]],
        laid:[[1,-2,3,4,-5,6]],setup:{buoyancy:'easy',autoLevel:false}}
      localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify(slots))
    })
    await a.click('#coopChoose')
    await a.select('#routeSlot','2')
    // 用比存档低的难度远征，测绘不写回
    await a.select('#routeDifficulty','casual')
    await a.click('#routeApply')
    await a.click('#coopLan')
    await a.waitForSelector('#coopReady',{visible:true})
    await b.type('#coopCode',await a.$eval('#coopId',e=>e.value))
    await b.tap('#coopJoin')
    await b.waitForSelector('#coopReady',{visible:true})
    await a.waitForFunction(()=>__dbg.Coop.room.members.length===2 && __dbg.Coop.latency>0)
    for(const p of pages) assert.equal(await p.evaluate(()=>tracks.length),0)
    for(const [i,p] of pages.entries()) if(process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+'voice'+i+'.png'})
    await a.evaluate(()=>{window.deny=true})
    await a.click('#voiceMic')
    await a.waitForFunction(()=>document.querySelector('#voiceInfo').textContent.includes('权限'))
    await a.evaluate(()=>{window.deny=false})
    await a.click('#voiceMic')
    await b.waitForFunction(()=>window.frames>2,{timeout:10000})
    assert(await a.evaluate(()=>sent.voice>2))
    await b.tap('#voiceListen')
    await delay(200)
    const n=await b.evaluate(()=>window.frames)
    await delay(1400)
    assert.equal(await b.evaluate(()=>window.frames),n)
    await a.click('#voiceMic')
    await a.waitForFunction(()=>tracks.length===1 && tracks[0].readyState==='ended')
    await b.tap('#voiceListen')
    console.log('PASS permission denied, relay audio decoded, mute, track release')
    for (const p of pages) assert.equal(await p.$('#coopDirect'),null)
    const prior=await a.evaluate(()=>sent.voice)
    await a.keyboard.down('y')
    await b.waitForFunction(n=>window.frames>n+2,{timeout:7000},n)
    await a.keyboard.up('y')
    assert(await a.evaluate(n=>sent.voice>n && sent.rtc===0,prior))
    assert(await a.evaluate(()=>tracks.every(t=>t.readyState==='ended')))
    console.log('PASS push to talk, audio via room server')
    await b.waitForFunction(()=>__dbg.Coop.room.plan?.seed===3061)
    await a.click('#coopReady');await b.tap('#coopReady')
    await a.waitForSelector('#coopGo:enabled')
    await Promise.all([...pages.map(p=>p.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000})),a.click('#coopGo')])
    await Promise.all(pages.map(async p=>{
      await loaded(p)
      await p.waitForFunction(()=>__G.coop?.started && __G.coop.peers.size===2,{timeout:90000})
      assert(await p.evaluate(()=>__G.world.seed===3061 && __G.diveSetup.buoyancy==='easy' &&
        __G.explore.cells.has(123456) && __G.lines.some(l=>!l.permanent && l.pts[1]?.z===6)))
    }))
    assert(await b.evaluate(()=>{
      const team=__G.coop, peer=team.room.members.find(m=>m.id!==team.room.me)
      const ctx=document.querySelector('#mapCanvas').getContext('2d'), fill=ctx.fillText
      let seen=false
      ctx.fillText=function(text,...args){ if(text===peer.name) seen=true; return fill.call(this,text,...args) }
      __dbg.UI.drawMap2D(__G)
      __dbg.UI.drawMap3D(__G)
      ctx.fillText=fill
      return team.trip.markers===false && !seen
    }))
    const saved=await a.evaluate(()=>JSON.stringify(__dbg.loadAllSlots()[2]))
    assert(await a.evaluate(()=>__G.difficulty==='casual' && !__G.coop.owner && __G.coop.saveMap()===false))
    assert(await b.evaluate(()=>__G.difficulty==='casual'))
    console.log('PASS non-current host slot, survey, laid rope, markers disabled')
    const before=await a.evaluate(()=>[sent.pose,[...__G.coop.peers.values()].find(p=>p.id!==__G.coop.room.me).n])
    await delay(1200)
    const after=await a.evaluate(()=>[sent.pose,[...__G.coop.peers.values()].find(p=>p.id!==__G.coop.room.me).n])
    assert(after[1]>before[1] && after[0]>before[0])
    assert(await a.evaluate(()=>window.packed>0 && sent.rtc===0))
    console.log('PASS compact relayed motion',before,after)
    await b.tap('#chatPill')
    await b.tap('#voiceMic')
    await a.waitForFunction(()=>window.frames>2,{timeout:7000})
    await b.tap('#voiceMic')
    await a.waitForFunction(n=>sent.pose>n+5,{timeout:5000},after[0])
    assert.deepEqual(errors,[])
    console.log('PASS in-game mobile mic, relay latency',await a.evaluate(()=>({relay:__G.coop.latency,peer:[...__G.coop.links.values()][0]?.rtt})))
    assert.equal(await a.evaluate(()=>JSON.stringify(__dbg.loadAllSlots()[2])),saved)
    await Promise.all(pages.map(p=>p.evaluate(()=>__G.coop.leave()).catch(()=>{})))
  } finally {await browser?.close();server?.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
