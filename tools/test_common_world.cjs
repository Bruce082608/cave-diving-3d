// node build.js && node tools/test_common_world.cjs
const {strict:assert}=require('node:assert')
const {once}=require('node:events')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')
const {archive}=require('./updates.cjs')
// 比高频动作上限多，另放一个断线超时、一名遇难者，确保订阅和附近名单彼此独立。
async function crowd(){
  const {commonWorld}=require('../server/common-world.cjs')
  const replies=[]
  const world=commonWorld(':memory:','demo',(socket,m)=>replies.push([socket,m]))
  try {
    const time=Date.now()
    for(let i=0;i<14;i++) world.players.push({id:'u'+i,synced:true,socket:{bufferedAmount:0},
      pose:{state:i===13?'dying':'diving',p:[i===11?330:i,-6,2],at:i===12?time-4000:time}})
    const me=world.players[0]
    world.packet(me,{v:1,type:'chart',on:true},80)
    await new Promise(resolve=>setTimeout(resolve,360))
    assert.equal(replies.length,1)
    const [socket,msg]=replies[0]
    assert.equal(socket,me.socket)
    assert.equal(msg.points.length,12)
    assert.deepEqual(msg.points.at(-1),['u11',3300,-60,20])
    assert.equal(world.players.filter(p=>p.listeners.includes(me)).length,8)
    assert(!world.players[11].listeners.includes(me))
    world.packet(me,{v:1,type:'chart',on:false},80)
    await new Promise(resolve=>setTimeout(resolve,950))
    assert.equal(replies.length,1)
    console.log('PASS 12 map positions, eight motion streams, stale/dead filtered, unsubscribe')
  } finally { world.close() }
}
async function main(){
  await crowd()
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
    // 收绳：自己和队友的都能收，收回后所有人和服务器都不再有
    const errand=await b.evaluate(()=>{
      const {LineIndex,LineRetrieve,THREE}=__dbg, d=__G.diver
      const at=d.pos.clone(), pts=[1,2,3].map(i=>new THREE.Vector3(at.x+i,at.y-1,at.z))
      const line={pts,permanent:false,exitAtStart:true}
      __G.lines.push(line); LineIndex.addSeg(line,0); LineIndex.addSeg(line,1)
      __G.coop.lineUpdate(line)
      const theirs=__G.lines.find(l=>!l.permanent && l.pts.length===5)
      window.mine=line
      return {theirs:__G.coop.cutBlock(theirs),mine:__G.coop.cutBlock(line)}
    })
    assert(errand.mine==='' && !errand.theirs.includes('自己'))
    await a.waitForFunction(()=>__G.lines.some(l=>!l.permanent && l.pts.length===3))
    await b.evaluate(()=>{ __G.coop.cutLine(mine); __dbg.LineRetrieve.drop(mine) })
    await a.waitForFunction(()=>!__G.lines.some(l=>!l.permanent && l.pts.length===3))
    await verify(a); await verify(b)
    console.log('PASS live map, rope, light, take/put, reconnect, reel-in')
    // 分隔超过动作半径。远处玩家应只出现在地图上，不能进入碰撞/语音列表。
    const remote=await a.evaluate(()=>{
      const c=__G.world.cenotes.slice().sort((u,v)=>Math.hypot(v.x,v.z)-Math.hypot(u.x,u.z))[0]
      __dbg.tp(c.x,-5,c.z)
      return __G.coop.room.me
    })
    await b.evaluate(()=>{
      const {shore:s,Dock}=__dbg
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.pcU)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if (!document.querySelector('#btnPlanPlayers')?.onclick) throw Error('缺少规划图开关')
      document.querySelector('#pcMap').click()
    })
    await b.waitForFunction(id=>__G.coop.chart.has(id) && performance.now()-(__G.coop.peers.get(id)?.at||0)>2200,{timeout:12000},remote)
    await b.waitForSelector('#btnHoloPlayers',{visible:true})
    if (process.env.CAVE_SHOTS) await b.screenshot({path:process.env.CAVE_SHOTS+'shore.png'})
    await b.tap('#btnHoloPlayers')
    await b.waitForFunction(()=>!__dbg.UI.showPlayers && !__G.coop.chart.size,{timeout:3000})
    await b.evaluate(()=>{
      document.querySelector('#pcClose').click()
      const {shore:s,Dock}=__dbg
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      __dbg.beginDiving()
      __dbg.tp(s.drop.x,-5,s.drop.z)
      __dbg.toggleMap(true)
      const ctx=document.querySelector('#mapCanvas').getContext('2d'),fill=ctx.fillText
      const peer=__G.coop.room.members.find(m=>m.id!==__G.coop.room.me)
      window.seen={}
      ctx.fillText=function(name,...args){
        if (name===peer.name) seen[__dbg.UI.mapMode]=true
        return fill.call(this,name,...args)
      }
    })
    assert.equal(await b.$eval('#btnMapPlayers',n=>n.getAttribute('aria-pressed')),'false')
    await b.tap('#btnMapPlayers')
    await b.waitForFunction(()=>seen['2d'],{timeout:5000})
    await b.tap('#btnMap3D')
    await b.waitForFunction(()=>seen['3d'],{timeout:5000})
    // 告示牌开关只管牌子上的字，玩家名字照常显示
    await b.tap('#btnMapLabels')
    await b.evaluate(()=>{ window.seen={}; __dbg.UI.drawMap(__G) })
    assert.deepEqual(await b.evaluate(()=>[__dbg.UI.showLabels,__dbg.UI.showPlayers,!!seen['3d']]),[false,true,true])
    await b.tap('#btnMapLabels')
    if (process.env.CAVE_SHOTS) await b.screenshot({path:process.env.CAVE_SHOTS+'map.png'})
    await b.tap('#btnMapPlayers')
    assert(await b.evaluate(()=>!__dbg.UI.showPlayers && ![...__dbg.UI.mapPlayers(__G.coop)].length))
    await b.tap('#btnMapPlayers')
    await b.waitForFunction(id=>__G.coop.chart.has(id),{timeout:5000},remote)
    console.log('PASS far player outside action range, laptop and touch 2D/3D toggle')
    // 断线期间别人清走的绳和荧光棒，归队后从地图上消失；自己布的也不会重发回来
    await b.evaluate(()=>{
      const at=__G.diver.pos, line={pts:[1,2,3,4].map(i=>new __dbg.THREE.Vector3(at.x+i,at.y,at.z)),permanent:false,exitAtStart:true}
      __G.lines.push(line); __G.coop.lineUpdate(line); __G.diver.glows=1; __dbg.dropGlow()
    })
    await a.waitForFunction(()=>__G.lines.some(l=>!l.permanent && l.pts.length===4) && __G.glowsticks.length===2)
    await b.evaluate(()=>roomSocket.close())
    await b.waitForFunction(()=>__G.coop.reconnecting)
    const cleared=await a.evaluate(async()=>{
      const wait=ms=>new Promise(r=>setTimeout(r,ms))
      for (const l of __G.lines.filter(l=>!l.permanent)) {
        const p=l.pts[1]
        __dbg.tp(p.x,p.y,p.z); await wait(130)
        __G.coop.cutLine(l); __dbg.LineRetrieve.drop(l)
      }
      for (const g of [...__G.glowsticks]) {
        __dbg.tp(g.pos.x,g.pos.y,g.pos.z); await wait(130)
        __G.coop.takeGlow(g); __dbg.removeGlow(g)
      }
      return [__G.lines.filter(l=>!l.permanent).length,__G.glowsticks.length]
    })
    assert.deepEqual(cleared,[0,0])
    await b.waitForFunction(()=>!__G.coop.reconnecting && !__G.coop.detached && !__G.lines.some(l=>!l.permanent) && !__G.glowsticks.length,{timeout:12000})
    await new Promise(r=>setTimeout(r,900))
    for (const p of [a,b]) assert(await p.evaluate(()=>!__G.lines.some(l=>!l.permanent) && !__G.glowsticks.length))
    console.log('PASS anyone clears lines and lights, offline author cannot restore them')
    await a.close()
    await b.waitForFunction(()=>__G.coop.room.members.length===1)
    assert(await b.evaluate(()=>!__G.coop.chart.size))
    await b.close()
    await new Promise(resolve=>server.close(resolve))
    await boot()
    const c=await enter(0)
    await c.waitForFunction(()=>__G.explore.cells.has(-19222) && __G.discovered.has(52) && __G.staged.length===3 &&
      !__G.lines.some(l=>!l.permanent) && !__G.glowsticks.length,{timeout:12000})
    assert.deepEqual(errors,[])
    console.log('PASS empty world, restart, persistent objects and survey')
  } finally {
    await browser.close()
    await new Promise(resolve=>server.close(resolve))
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
main().catch(e=>{ console.error(e);process.exitCode=1 })
