// node build.js && node tools/test_common_world.cjs
const {strict:assert}=require('node:assert')
const {once}=require('node:events')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')
const {archive}=require('./updates.cjs')
async function main(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cave-common-'))
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',
      ...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]
  })
  let server,origin
  const errors=[]
  async function boot(){
    server=start({port:0,worldFile:path.join(dir,'common.sqlite')})
    await once(server,'listening')
    origin='http://127.0.0.1:'+server.address().port
  }
  async function loaded(p){
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
    const gpu=await p.evaluate(()=>{
      const gl=__dbg.renderer.getContext()
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    })
    console.log('WebGL',gpu)
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
    await p.waitForSelector('#loading.hidden',{timeout:90000})
  }
  async function enter(n,mobile=false){
    const p=await (await browser.createBrowserContext()).newPage()
    p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
    p.on('console',m=>{if(m.type()==='error' && !m.location().url.endsWith('/favicon.ico'))console.error(m.text().slice(0,220))})
    await p.setViewport(mobile?{width:844,height:390,hasTouch:true,isMobile:true}:{width:1280,height:800})
    await p.evaluateOnNewDocument(()=>{
      localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'}))
      window.WebSocket=class extends WebSocket{
        send(s){
          if (/^\{"type":"(join|resume|reconnect)"/.test(s)) window.roomSocket=this
          super.send(s)
        }
      }
    })
    await p.goto(origin+'/?debug&seed=3061',{waitUntil:'domcontentloaded'})
    await loaded(p)
    if(!mobile){
      await p.click('#btnUpdates')
      assert.equal(await p.$eval('#updateLog[open] article h2',el=>el.textContent),archive()[0].title)
      await p.click('#notesClose')
    }
    const click=sel=>mobile?p.tap(sel):p.click(sel)
    await click('#btnCoop')
    await p.waitForFunction(n=>document.querySelector('#lobbyList li:first-child .sharedWorld')?.textContent.includes(n+' 人在此'),{},n)
    if(process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+(mobile?'mobile':'desktop')+'.png'})
    await Promise.all([p.waitForNavigation({waitUntil:'domcontentloaded'}),click('.sharedWorld')])
    await loaded(p)
    assert(await p.evaluate(()=>__G.state==='shore' && __G.difficulty==='normal' && __G.world.seed===2617 &&
      __G.coop.started && __G.coop.trip.shared && !__G.coop.owner && !__G.coop.room.host))
    return p
  }
  try {
    await boot()
    const a=await enter(0),b=await enter(1,true)
    await a.waitForFunction(()=>__G.coop.peers.size===2)
    await a.evaluate(()=>{
      const {shore:s,Dock}=__dbg
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if(__G.state!=='entering') throw Error('入水失败')
      __dbg.beginDiving()
      const st=__G.staged[0]
      __dbg.tp(...st.np.toArray())
      __dbg.pickStaged(st)
    })
    await b.waitForFunction(()=>__G.staged.length===2)
    await a.waitForFunction(()=>!__G.coop.pending)
    await a.evaluate(()=>{
      const t=__G.diver.tanks.find(t=>t.netKey==='station:0')
      t.bar=123
      __dbg.stageTank(t)
      __G.diver.glows=1
      __dbg.dropGlow()
      __G.glowsticks[0].litAt-=700000
      __G.discovered.add(52)
      __G.discSq.add(3)
      __G.explore.addCell(-19222)
      const line={pts:__G.world.tunnels[0].pts.slice(0,5).map(p=>new __dbg.THREE.Vector3(p.x,p.y,p.z)),permanent:false,exitAtStart:true}
      __G.lines.push(line)
      __G.coop.lineUpdate(line)
      __G.coop.survey()
    })
    const verify=p=>p.waitForFunction(()=>__G.explore.cells.has(-19222) && __G.discovered.has(52) && __G.discSq.has(3) &&
      __G.lines.filter(l=>!l.permanent && l.pts.length===5).length===1 && __G.glowsticks.length===1 &&
      __G.staged.length===3 && __G.staged.some(t=>t.netKey==='station:0' && t.bar===123),{timeout:12000})
    await verify(b)
    const id=await b.evaluate(()=>{roomSocket.close();return __G.coop.room.me})
    await b.waitForFunction(()=>__G.coop.reconnecting)
    await b.waitForFunction(()=>!__G.coop.reconnecting && !__G.coop.detached && __G.coop.peers.size===2)
    assert.equal(await b.evaluate(()=>__G.coop.room.me),id)
    await verify(b)
    assert(await a.evaluate(()=>__G.glowsticks.length===1 && __dbg.loadAllSlots()[0].seed===3061))
    console.log('PASS live map, rope, light, take/put, reconnect')
    await a.close()
    await b.waitForFunction(()=>__G.coop.room.members.length===1)
    await b.close()
    await new Promise(resolve=>server.close(resolve))
    await boot()
    const c=await enter(0)
    await verify(c)
    assert.deepEqual(errors,[])
    console.log('PASS empty world, restart, persistent objects and survey')
  } finally {
    await browser.close()
    await new Promise(resolve=>server.close(resolve))
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
main().catch(e=>{ console.error(e);process.exitCode=1 })
