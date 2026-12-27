// node build.js && node tools/test_web_coop.cjs [试玩网址]
const assert = require('node:assert/strict')
const {once} = require('node:events')
const puppeteer = require('puppeteer-core')
const {start} = require('../server/rooms.cjs')

async function run(browser, url) {
  const errors = []
  const checkGPU = async page => {
    await page.waitForFunction(() => window.__dbg?.renderer, {timeout:60000})
    const gpu = await page.evaluate(() => {
      const gl = __dbg.renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    })
    console.log('WebGL:', gpu)
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
  }
  const loaded = async page => {
    await checkGPU(page)
    await page.waitForSelector('#loading.hidden', {timeout:90000})
  }
  const late=process.env.CAVE_LATE==='1'
  const four=late || process.env.CAVE_FOUR==='1'
  const pages = await Promise.all((four ? [2617,3061,2617,3061] : [2617,3061]).map(async (seed,index) => {
    const page = await (await browser.createBrowserContext()).newPage()
    page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
    page.on('console', m => { if (m.type()==='error') console.error(m.location().url,m.text().slice(0,240)) })
    await page.setViewport(four && index===3 ? {width:844,height:390,hasTouch:true} : four?{width:1080,height:680}:{width:1440, height:900})
    if (seed===3061) await page.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})))
    await page.goto(url + '?debug&seed=' + seed, {waitUntil:'domcontentloaded', timeout:90000})
    await loaded(page)
    if (page.viewport().hasTouch) {
      assert(await page.$eval('#updateLog',d=>!d.open))
      assert(await page.$eval('#btnUpdates',b=>b.classList.contains('unread')))
      await page.tap('#btnCoop')
    } else {
      await page.click('#btnUpdates')
      assert(await page.$eval('#updateLog',d=>d.open))
      await page.click('#notesClose')
      await page.click('#btnCoop')
    }
    return page
  }))
  const [host, guest] = pages
  const initial=late?pages.slice(0,3):pages
  // 第三个网页在单人下潜，用来收全服组队邀请
  const solo = four ? null : await soloDiver(browser,url,loaded,errors)
  try {
    if(four) await host.evaluate(()=>__dbg.setDifficulty('casual',true))
    // 大厅显示服务器上的在线人数，单人下潜中的网页也算
    await host.waitForFunction(n=>document.querySelector('#coopSub').textContent===`联机大厅 · 在线 ${n} 人`,{timeout:8000},pages.length+(solo?1:0))
    // 房主存档里先有一些探索：一处地点、一条轨迹和一条铺好的绳，远征里全队都要看得到
    const hostMap = await host.evaluate(()=>{
      const w=__G.world, n=w.nodes.find(n=>n.name && n.type!=='cenote' && !__G.discovered.has(n.id))
      __G.explore.mark(n.x,n.y,n.z)
      __G.discovered.add(n.id)
      __G.trails.push([[0,-2,0],[n.x/2,n.y/2,n.z/2],[n.x,n.y,n.z]])
      const laid=w.tunnels[0].pts.slice(0,6).map(p=>new __dbg.THREE.Vector3(p.x,p.y+.4,p.z).multiplyScalar(100).round().divideScalar(100))
      __G.lines.push({pts:laid,exitAtStart:true,permanent:false})
      __dbg.Signs.restore([[1,-9,2,0,0,1,0,'出发前立的牌'],[9,-9,2,0,0,1,1,'留着']])
      dispatchEvent(new Event('pagehide'))
      return {key:__G.explore.key(n.x,n.y,n.z),node:n.id,laid:laid.map(p=>p.toArray()),slot:__G.slot}
    })
    await host.type('#coopNick','房主阿澄')
    await host.type('#coopRoomName','测试远征')
    await host.click('#coopPublic')
    await host.click('#coopLan')
    await host.waitForSelector('#coopId', {visible:true,timeout:12000})
    const code = await host.$eval('#coopId', e => e.value)
    assert.match(code, /^[A-Z2-9]{8}$/)
    const said = (p,text) => p.waitForFunction(text=>[...document.querySelectorAll('#chatLog li')].some(li=>li.textContent.includes(text)),{timeout:5000},text)
    if(solo) await testInvite(host,guest,solo,code,said,loaded)
    for(const member of initial.slice(1)){
      if(member===guest){
        // 公开房间会出现在持续刷新的大厅列表里，点一下就能加入
        const row=`#lobbyList button[data-code="${code}"]`
        await member.waitForSelector(row,{timeout:6000})
        assert.match(await member.$eval(row,b=>b.textContent),/测试远征.*房主 房主阿澄/)
        await member.click(row)
      } else {
        await member.type('#coopCode',code.toLowerCase())
        await member.click('#coopJoin')
      }
      await member.waitForSelector('#coopReady',{visible:true})
    }
    assert.equal(await guest.$eval('#coopTitle',e=>e.textContent),'测试远征')
    await host.type('#chatInput','先在平台集合')
    await host.keyboard.press('Enter')
    await said(guest,'先在平台集合')
    assert.equal(await guest.$eval('#chatLog li:last-child b',b=>b.textContent),'房主阿澄')
    console.log('Lobby join and room chat verified')
    assert(await host.$eval('#coopGo', b => b.disabled))
    await Promise.all(initial.map(p => p.click('#coopReady')))
    await host.waitForSelector('#coopGo:enabled')
    console.log('Room joined, ready',initial.length)
    // 把第三人的本机加载停在着色器编译前，其他人应留在同一张加载页。
    if (initial.length===4) await pages[2].evaluateOnNewDocument(()=>{
      const schedule=window.setTimeout
      window.setTimeout=function(fn,delay,...args) {
        if (delay===0 && document.getElementById('loadbar')?.getAttribute('aria-valuenow')==='98') {
          window.setTimeout=schedule
          window.resumeCave=()=>schedule(fn,delay,...args)
          return
        }
        return schedule(fn,delay,...args)
      }
    })
    await Promise.all([...initial.map(p => p.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000})),host.click('#coopGo')])
    await Promise.all(initial.map(checkGPU))
    if (late) {
      const mobile=pages[3], card='#lobbyList button[data-code="'+code+'"]'
      await mobile.waitForFunction(sel=>document.querySelector(sel+':enabled')?.textContent.includes('3/4 人补位加入'),{timeout:90000},card)
      await Promise.all([mobile.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000}),mobile.tap(card)])
      await checkGPU(mobile)
      console.log('PASS public 3/4, fourth player joined from lobby')
    } else if (four) {
      await pages[2].waitForFunction(()=>window.resumeCave,{timeout:90000})
      await Promise.all([host,guest,pages[3]].map(async p=>{
        await p.waitForFunction(()=>document.querySelector('#waitCount')?.textContent.includes('3 / 4'),{timeout:90000})
        assert(await p.evaluate(()=>{
          const visible=id=>!!document.getElementById(id)?.getClientRects().length
          return __G.state==='loading' && !__G.coop.started && visible('loading') && visible('waitExit') &&
            visible('chatInput') && !visible('menu') && !visible('coopDialog') && !visible('coopReady') &&
            document.querySelectorAll('#waitList .done').length===3 &&
            document.querySelector('#waitList div:not(.done) span').textContent===__G.coop.room.members[2].name &&
            document.getElementById('waitExit').getBoundingClientRect().bottom<=innerHeight
        }))
      }))
      await host.type('#chatInput','等大家载入')
      await host.keyboard.press('Enter')
      await said(guest,'等大家载入')
      if (process.env.CAVE_SHOTS) for (const i of [0,3]) await pages[i].screenshot({path:process.env.CAVE_SHOTS+'wait'+i+'.png'})
      await guest.click('#waitExit')
      await guest.click('#leaveCancel')
      assert(await guest.$eval('#waitTitle',e=>e.textContent==='等待队友载入'))
      await pages[2].evaluate(()=>window.resumeCave())
      console.log('PASS 3/4 loading, chat, cancel leave, no return to lobby')
    }
    await Promise.all(pages.map(async p => {
      await p.waitForSelector('#loading.hidden',{timeout:90000})
      assert(await p.$eval('#updateLog',d=>!d.open))
      await p.waitForFunction(size => __G.state==='shore' && __G.coop?.peers.size===size,{timeout:90000},pages.length)
      assert.equal(await p.evaluate(() => __G.world.seed),2617)
      if (late) assert.equal(await p.evaluate(()=>__dbg.scene.children.filter(o=>o.name==='RemoteDiver').length),3)
    }))
    console.log('At shore, poses received',pages.length)
    for (const p of pages) assert(await p.evaluate(m=>__G.explore.cells.has(m.key) && __G.discovered.has(m.node) &&
      __G.trails.some(t=>t.length===3 && t[2][1]<0) && __G.lines.some(l=>!l.permanent && l.pts.length===m.laid.length &&
        l.pts.every((q,i)=>q.distanceTo(new __dbg.THREE.Vector3(...m.laid[i]))<.006)),hostMap), '队员应看到房主存档的地图')
    for (const p of pages) assert.deepEqual(await p.evaluate(()=>__dbg.Signs.list.map(s=>[s.id,s.text,s.wall])),[['base:0','出发前立的牌',false],['base:1','留着',true]])
    assert.deepEqual(await host.evaluate(()=>__G.coop.owner),{slot:hostMap.slot,seed:2617})
    assert.equal(await guest.evaluate(()=>__G.coop.owner),null)
    // 同一种子的新存档不能被出发时的旧地图替换。只在这个同步调用内模拟另一个页面。
    assert(await host.evaluate(()=>{
      const api=__G.coop, key='wuguang_cave_slots_v3', i=api.owner.slot;
      const before=localStorage.getItem(key), slots=JSON.parse(before);
      if (!api.trip.ownerRevision) return false;
      slots[i].updatedAt+=3000;
      slots[i].laid=[];
      const changed=JSON.stringify(slots);
      localStorage.setItem(key,changed);
      try { return !__dbg.CoopMap.save(api.owner) && localStorage.getItem(key)===changed; }
      finally { localStorage.setItem(key,before); }
    }),'房主的存档更新后，旧远征不应再覆盖布线')
    console.log('Host save map shared with the team')
    // 出发刷新后保留房间里的聊天；回车打字时移动键不生效，发送后收起
    await said(guest,'先在平台集合')
    const spot=await host.evaluate(()=>__G.diver.pos.toArray())
    await host.keyboard.press('Enter')
    assert.equal(await host.evaluate(()=>document.activeElement.id),'chatInput')
    await host.keyboard.type('wwww 跟着黄绳走')
    await host.keyboard.press('Enter')
    await said(guest,'wwww 跟着黄绳走')
    assert(await host.evaluate(spot=>__G.diver.pos.distanceTo(new __dbg.THREE.Vector3(...spot))<.01 &&
      document.activeElement.id!=='chatInput' && !document.querySelector('#coopChat.typing'),spot))
    console.log('In-game chat verified')
    if(four){
      // 四人各揭开不同的区域，检查所有端和建房存档的并集。
      const cells=await Promise.all(pages.map((p,i)=>p.evaluate(i=>{
        const {explore,world,coop}=__G
        if (coop.trip.markers!==false) throw Error('队友标记应默认关闭')
        const n=world.nodes.filter(n=>n.name && !__G.discovered.has(n.id))[i]
        explore.mark(n.x,n.y,n.z)
        __G.discovered.add(n.id)
        return [explore.key(n.x,n.y,n.z),n.id]
      },i)))
      await Promise.all(pages.map(p=>p.waitForFunction(cells=>cells.every(([k,id])=>
        __G.explore.cells.has(k) && __G.discovered.has(id)),{timeout:12000},cells)))
      await host.waitForFunction(cells=>{
        const s=__dbg.loadAllSlots()[__G.coop.owner.slot]
        return cells.every(([k,id])=>s.cells.includes(k) && s.discovered.includes(id))
      },{timeout:8000},cells)
      console.log('PASS all four maps and creator save contain the combined survey')
      await testFour(pages)
      await testTeam(pages)
      assert.deepEqual(errors,[])
      return
    }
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
    await host.click('#packBox [data-k=ccr][data-d="1"]')
    await host.select('#packBox [data-loop=diluent]','tx')
    await host.click('#packBox [data-bail]')
    assert(await host.evaluate(()=>__G.loadout.diluent==='tx' && __G.loadout.stageTx===1))
    const sizes=[[1920,1080],[2560,1440],[1366,768],[1280,720],[844,390],[667,375],[1440,900]]
    async function panelSizes(selector,name) {
      for(const [width,height] of sizes) {
        await host.setViewport({width,height})
        const metrics=await host.$eval(selector,el=>{
          const r=el.getBoundingClientRect()
          const box=el.querySelector('#pcRoute,.kitTray')
          return [r.width,r.height,box.scrollWidth-box.clientWidth,box.scrollHeight-box.clientHeight].map(Math.round)
        })
        console.log(name,width,metrics)
        await capture(host,name+width)
        const compact=width<940 || height<=600
        assert(metrics[0]>.69*width && metrics[1]>.75*height && metrics[2]<3)
        assert(metrics[0]<=width*(compact ? .95 : .88) && metrics[1]<=height*(compact ? .94 : .88),
          name+' 应保留四周的背景')
        if(!compact) assert(metrics[3]<=1,name+' 首屏内容超出窗口 '+metrics[3]+' px')
      }
    }
    await panelSizes('#panelCard','gear')
    if (process.env.GEAR_PREVIEW) await host.screenshot({path:process.env.GEAR_PREVIEW})
    await host.click('#setClose')
    assert(await host.evaluate(() => __dbg.Dock.walking()))
    await host.keyboard.press('f')
    assert(await host.evaluate(() => __dbg.Dock.busy))
    await host.keyboard.press('f')
    assert(await host.evaluate(() => __dbg.Dock.walking()))
    await host.evaluate(()=>{
      const {shore:s,Dock}=__dbg
      window.gearStart=__G.diver.pos.clone()
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.pcU)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      if(Dock.target()!=='computer') throw Error('电脑未就位')
      document.querySelector('#dockUse').click()
    })
    await panelSizes('#lcd','laptop')
    await host.click('#pcMap')
    await host.click('#pcInputs')
    await host.click('#pcExpand')
    assert(await host.$eval('#lcd',e=>e.clientWidth===innerWidth && !!e.querySelector('#planPage.mapOnly')))
    await capture(host,'mapFull')
    await host.click('#pcExpand')
    assert(await host.$eval('#lcd',e=>e.clientWidth<innerWidth*.88 && e.clientHeight<innerHeight*.88))
    await host.click('#pcLog')
    await host.click('#pcClose')
    await host.evaluate(()=>{__G.diver.pos.copy(gearStart); __dbg.Dock.update(0)})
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
    await testChatHud(host)
    await host.keyboard.press('x')
    assert(await host.evaluate(()=>!__G.diver.ccrOn && __G.diver.active>0))
    await host.keyboard.press('Tab')
    await host.waitForSelector('#packOverlay .packModal .kitTray .quickEditor',{visible:true})
    await host.click('#btnToggleCCR')
    assert(await host.evaluate(()=>__G.diver.ccrOn && __G.diver.active===0))
    for(const [width,height] of [[1440,900],[1366,768],[844,390],[667,375]]) {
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
      const margin=width<940 || height<=680 ? .025 : .055
      assert(bounds.case && bounds.x>=width*margin && bounds.y>=height*margin && bounds.overflowX<=1)
    }
    await host.setViewport({width:1440,height:900})
    await host.click('#packCloseBtn')
    assert(await host.evaluate(()=>!__G.packOpen))
    // 关灯跟游、侧看、正对、同时关灯。选择同一处已生成洞厅，避免人为修改环境光。
    const hall=await host.evaluate(()=>{
      const {WF}=__dbg
      for (const n of __G.world.nodes) {
        if(n.y>-12 || n.y< -65 || n.type==='cenote' || Math.hypot(n.x,n.z)<40) continue
        if(WF.field(n.x,n.y,n.z)>4 && [-7,-4,0,4,7].every(z=>WF.field(n.x,n.y,n.z+z)>2))
          return [n.x,n.y,n.z]
      }
    })
    assert(hall)
    await lamp(host)
    await host.evaluate(([x,y,z])=>__dbg.tp(x,y,z+6),hall)
    for(const [name,yaw] of [['follow',0],['side',-Math.PI/2],['face',Math.PI]]){
      await guest.evaluate(({hall:[x,y,z],yaw})=>__dbg.tp(x,y,z-2,yaw),{hall,yaw})
      await host.waitForFunction(yaw=>{
        const U=__dbg.U, axis=U.uPeerAxis.value[0]
        return !__dbg.flashlight.intensity && U.uPeerCount.value===1 && U.uPeerRGB.value[0].x>300 &&
          -axis.x*Math.sin(yaw)-axis.z*Math.cos(yaw)>.995
      },{timeout:12000},yaw)
      await capture(host,'beam_'+name)
    }
    // 队友抬腕看表时，主灯跟着左手转向右前方，两边看到的光束方向一致；放下手后回到正前方。
    await guest.evaluate(([x,y,z])=>{ __dbg.tp(x,y,z-2,0); __G.keys.Wrist=true },hall)
    const turned=()=>host.evaluate(()=>{ const a=__dbg.U.uPeerAxis.value[0]; return __dbg.U.uPeerCount.value===1 && [a.x,a.y,a.z] })
    await host.waitForFunction(()=>__dbg.U.uPeerCount.value===1 && __dbg.U.uPeerAxis.value[0].x>.66 && [...__G.coop.peers.values()].some(p=>p.id && p.watch===1))
    await new Promise(r=>setTimeout(r,350))
    await capture(host,'beam_watch')
    const seen=await turned(), own=await guest.evaluate(()=>{
      const {flashlight:f,camera:c}=__dbg
      return f.target.position.clone().sub(f.position).normalize().toArray()
    })
    const apart=Math.acos(Math.min(1,seen.reduce((sum,v,i)=>sum+v*own[i],0)))*180/Math.PI
    console.log('Raised lamp: teammate view, own view, apart (deg)',seen,own,apart)
    assert(own[0]>.6 && own[2]<-.6 && apart<6,'队友看到的光束和本人一致')
    await guest.evaluate(()=>{ __G.keys.Wrist=false })
    await host.waitForFunction(()=>__dbg.U.uPeerCount.value===1 && __dbg.U.uPeerAxis.value[0].z<-.995)
    await lamp(guest)
    await host.waitForFunction(()=>__dbg.U.uPeerCount.value===0)
    await capture(host,'beam_dark')
    await Promise.all(pages.map(lamp))
    console.log('Dark adaptation and remote light directions verified',hall)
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
    // 第 16 期起主灯握在左手：持灯时只看右臂划水，关灯后检查双臂。骨骼相对面镜的位移不受游速和转向影响。
    async function checkStroke(torch) {
      await guest.waitForFunction(on=>{
        const arm=s=>__dbg.camera.getObjectByName('Swim'+s).visible
        return __dbg.handLight.visible===on && arm('Right') && arm('Left')===!on
      },{},torch)
      await host.waitForFunction(on=>[...__G.coop.peers.values()].some(p=>p.id && p.torch===on &&
        p.strokeR>.95 && (on ? p.strokeL===0 : p.strokeL>.95)),{},torch)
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
    // 左手握灯，右手划水
    assert(single[1]<.05 && single[0]>.20 && single.slice(2).every(r=>r>.08))
    await lamp(guest)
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
    await lamp(guest)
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
    // 收到动作包和下一帧把手臂贴到握把上是两件事，不能在切换前一帧量待机的手腕。
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.dpv && !p.jet && p.speed<.09) &&
      __dbg.scene.getObjectByName('RemoteDiver')?.getObjectByName('Scooter')?.scale.x===1)
    // 两只手套固定在握把上，前臂末端必须与握把坐标系中的腕骨重合。
    async function checkGrip() {
      const errors=await host.evaluate(()=>{
        const {scene,dpvRig,THREE}=__dbg
        const mate=scene.getObjectByName('RemoteDiver'), dpv=mate.getObjectByName('Scooter')
        if (!mate.getObjectByName('LeftLamp')) throw Error('No left lamp')
        return dpvRig.userData.hands.filter(h=>h.side>0).map(({side,wPosInDpv})=>{
          const wrist=mate.getObjectByName(side<0?'LeftWrist':'RightWrist')
          return wrist.getWorldPosition(new THREE.Vector3()).distanceTo(dpv.localToWorld(wPosInDpv.clone()))
        })
      })
      assert(errors.length===1 && errors.every(v=>v<.002),'DPV wrist gap (m) '+errors)
    }
    await checkGrip()
    const idleAngle=await host.evaluate(()=>__dbg.scene.getObjectByName('Propeller').rotation.z)
    await capture(host,'dpvIdle')
    assert(await host.evaluate(()=>!__dbg.scene.getObjectByName('DiverWake').visible))
    await guest.keyboard.down('ShiftLeft')
    await host.waitForFunction(()=>__dbg.silt()._flows.some(f=>f.dpv>.4) && __dbg.scene.getObjectByName('DiverWake').geometry.instanceCount>=6)
    await host.waitForFunction(idle=>Math.abs(__dbg.scene.getObjectByName('Propeller').rotation.z-idle)>.05,{},idleAngle)
    await checkGrip()
    assert(await guest.evaluate(()=>__dbg.dpvRig.visible && ['SwimLeft','SwimRight'].every(n=>!__dbg.camera.getObjectByName(n).visible)))
    assert(await host.evaluate(()=>[...__G.coop.peers.values()].some(p=>p.id && p.dpv && !p.strokeL && !p.strokeR)))
    await guest.keyboard.up('ShiftLeft')
    await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.dpv && !p.jet) && !__dbg.scene.getObjectByName('DiverWake').visible,{timeout:12000})
    console.log('DPV idle, thrust, current and wake decay verified')
    await testContactAndTrade(host,guest,capture)
    // 6 m 开放式与 3 m CCR 各自快进。滚转和其他人的进度不影响本人。
    await Promise.all(pages.map(async (p,i)=>{
      const stop=await p.evaluate(x=>{
        const d=__G.diver, {Deco}=__dbg
        d.resetDive(true,{stage:1,bat:0,glow:0,reel:0,dpv:0,ccr:x?1:0})
        __dbg.tp(x,x?-3.5:-6.7,0)
        d.bcd=4.6*(1.013+d.depth/10)-4.2
        Deco.step(d.T,24,x?25:38)
        const r=Deco.ceiling(d.T,0)
        d.anchor=r.anchor; d.ceil=r.c
        d.plan=Deco.plan(d.T,d.depth,d.anchor,d.gasDef)
        return d.plan.firstStop
      },i*3)
      assert.equal(stop,i?3:6)
      await p.keyboard.down('e')
    }))
    const status=p=>p.evaluate(()=>({
      on:__dbg.decoFF.on, t:__G.diver.diveTime, gas:__G.diver.gas, scrub:__G.diver.loop?.scrub,
      stop:__G.diver.plan.firstStop, at:performance.now()
    }))
    const prior=await status(guest)
    await host.keyboard.press('t')
    await host.waitForFunction(()=>__G.keys.rollR && __dbg.decoFF.on && __dbg.decoFF.el>.4,{timeout:6000})
    const normal=await status(guest)
    assert(!normal.on && normal.stop===3 && normal.t-prior.t < (normal.at-prior.at)*.006+1)
    assert(prior.scrub-normal.scrub<.4 && prior.gas-normal.gas<8)
    await guest.keyboard.press('t')
    await guest.waitForFunction(()=>__dbg.decoFF.on && __dbg.decoFF.el>0)
    assert(await host.evaluate(()=>__dbg.decoFF.on))
    await host.keyboard.press('t')
    const paused=await status(host)
    assert(!paused.on && (await status(guest)).on)
    await guest.waitForFunction(()=>__G.diver.plan.firstStop===0 && !__dbg.decoFF.on,{timeout:12000})
    const end=await status(host)
    assert(!end.on && end.t-paused.t < (end.at-paused.at)*.006+1)
    await Promise.all(pages.map(p=>p.keyboard.up('e')))
    console.log('Independent OC and CCR at 6 and 3 m, time, gas, rolling, cancel and completion verified')
    await testPersonalMenu(guest,'diving')
    await testReturn(host,guest,capture)
    await host.close()
    await guest.waitForFunction(() => __G.coop.room.host===__G.coop.room.me && __G.coop.room.members.length===1)
    await guest.click('#dockExit')
    // 同测试两人菜单时一样，等抬腕动画结束，避免点到移动中的按钮。
    await guest.waitForSelector('#pause:not(.hidden) #btnAbort',{visible:true,timeout:4000})
    await guest.waitForFunction(()=>document.querySelector('.wristShell').getAnimations().every(a=>a.playState==='finished'))
    await guest.click('#btnAbort')
    await guest.waitForSelector('#coopLeave[open] #leaveConfirm',{visible:true,timeout:4000})
    await Promise.all([guest.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000}), guest.click('#leaveConfirm')])
    await loaded(guest)
    assert(await guest.$eval('#updateLog',d=>!d.open))
    assert(await guest.evaluate(() => __G.state==='menu' && !__G.coop && __G.world.seed===3061))
    // 客机的个人存档不受远征影响
    assert(await guest.evaluate(()=>__G.explore.cells.size<200 && __G.lines.every(l=>l.permanent)))
    assert.deepEqual(errors,[])
    console.log('PASS: dock trunk, two divers, new host and personal save restored')
  } catch (e) {
    for (const p of pages) if (!p.isClosed()) console.log(await p.evaluate(() =>
      [window.__G?.state,document.querySelector('#coopTitle')?.textContent,document.querySelector('#coopError')?.textContent]))
    throw e
  }
}
async function testChatHud(p) {
  const gauges=()=>p.evaluate(()=>__G.hud && ['hud','computer','spg','quickHud','compass'].every(id=>
    document.getElementById(id).checkVisibility({visibilityProperty:true})))
  assert(await gauges())
  await p.keyboard.press('Enter')
  await p.waitForSelector('#coopChat.typing #chatInput',{visible:true})
  await p.click('#voiceListen')
  await p.keyboard.type('hao')
  assert.equal(await p.$eval('#chatInput',el=>el.value),'hao')
  await p.click('#voiceListen')
  // Tab 把焦点移到发送按钮，再按 H、M、W 都不能操作游戏。
  await p.keyboard.press('Tab')
  assert(await p.evaluate(()=>document.activeElement.matches('#chatForm button')))
  await p.keyboard.press('h')
  await p.keyboard.press('m')
  await p.keyboard.down('w')
  assert(await p.evaluate(()=>!__G.mapOpen && !__G.packOpen && !__G.keys.fwd))
  await p.keyboard.up('w')
  await p.keyboard.press('Escape')
  assert(await p.evaluate(()=>!__G.paused && !document.querySelector('#coopChat.typing')))
  assert(await gauges())
  await p.keyboard.press('h')
  assert(await p.evaluate(()=>!__G.hud && document.getElementById('hud').classList.contains('hidden')))
  await p.keyboard.press('h')
  assert(await gauges())
  console.log('PASS: underwater chat focus, voice buttons, Escape and manual HUD toggle')
}

async function soloDiver(browser,url,loaded,errors){
  const page=await (await browser.createBrowserContext()).newPage()
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  await page.setViewport({width:1280,height:720})
  await page.goto(url+'?debug&seed=5000',{waitUntil:'domcontentloaded',timeout:90000})
  await loaded(page)
  await page.click('#btnUpdates')
  await page.click('#notesClose')
  await page.evaluate(()=>{ __dbg.setDifficulty('normal',true); __dbg.Dock.enter(0,false) })
  await page.waitForFunction(()=>__G.state==='shore' && !__dbg.Dock.busy,{timeout:30000})
  await page.evaluate(()=>{
    const {shore:s,Dock}=__dbg
    __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
    __G.diver.pos.y=s.stand.y
    Dock.update(0)
    document.querySelector('#dockUse').click()
    if(__G.state!=='entering') throw Error('入水失败 '+__G.state)
    __dbg.beginDiving()
    const a=s.drop
    __dbg.tp(a.x,-8,a.z)
  })
  await page.waitForFunction(()=>__G.state==='diving' && __G.diver.pos.y<-1.2,{timeout:10000})
  return page
}
// 一键邀请：大厅里的队员弹在联机面板里，单人下潜中的玩家弹在游戏画面上；水下加入先确认，存档后刷新进房
async function testInvite(host,guest,solo,code,said,loaded){
  const card='#inviteCard:not([hidden])'
  await host.waitForSelector('#coopInvite:not([hidden]):enabled')
  await host.click('#coopInvite')
  await said(host,'房主阿澄 向 2 位在线玩家发出了组队邀请')
  assert.match(await host.$eval('#coopInvite',b=>b.disabled+' '+b.textContent),/^true 已邀请 · \d+ 秒$/)
  for(const p of [guest,solo]){
    await p.waitForSelector(card,{timeout:5000})
    assert.deepEqual(await p.$eval('#inviteCard',c=>[c.querySelector('#inviteText').textContent,c.querySelector('.meta').textContent]),
      ['房主阿澄 邀请你加入「测试远征」','房主 房主阿澄 · 正常 · 1/4 人'])
  }
  assert(await guest.$eval('#inviteCard',c=>c.parentNode.id==='coopDialog'),'大厅里的邀请要放进联机面板')
  if(process.env.CAVE_SHOTS){ await new Promise(r=>setTimeout(r,500)); await guest.screenshot({path:process.env.CAVE_SHOTS+'invite_lobby.png'}); await solo.screenshot({path:process.env.CAVE_SHOTS+'invite_dive.png'}) }
  // 忽略：收起，人还在大厅
  await guest.click('#inviteCard [data-act=skip]')
  await guest.waitForSelector('#inviteCard',{hidden:true})
  assert(await guest.evaluate(()=>!__dbg.Coop.room))
  // 水下：先提示按下潜中断处理，确认后存档、刷新、进房
  await solo.click('#inviteCard [data-act=join]')
  assert.deepEqual(await solo.$eval('#inviteCard',c=>[c.querySelector('.warn').hidden,c.querySelector('[data-act=join]').textContent]),[false,'确认加入'])
  assert.equal(await solo.evaluate(()=>__G.state),'diving')
  const slot=await solo.evaluate(()=>__G.slot)
  await Promise.all([solo.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000}),solo.click('#inviteCard [data-act=join]')])
  await loaded(solo)
  await solo.waitForSelector('#coopReady',{visible:true,timeout:15000})
  assert.equal(await solo.$eval('#coopId',e=>e.value),code)
  assert(await solo.evaluate(slot=>__G.state==='menu' && JSON.parse(localStorage.getItem('wuguang_cave_slots_v3'))[slot].inWater===true,slot),'水下加入按下潜中断存档')
  await host.waitForFunction(()=>__dbg.Coop.room?.members.length===2)
  await solo.click('#coopBack')
  await solo.waitForSelector('#coopLobby',{visible:true})
  await host.waitForFunction(()=>__dbg.Coop.room?.members.length===1)
  await solo.browserContext().close()
  console.log('Invite: online count, lobby ignore, in-dive confirm, save, reload and join verified')
}
// 主灯默认是鼠标中键（第 16 期起），调试模式下无需锁定指针
async function lamp(p) {
  const [x,y]=await p.evaluate(()=>[innerWidth/2,innerHeight/2])
  await p.mouse.click(x,y,{button:'middle'})
}
async function testPersonalMenu(p,state) {
  const esc=()=>p.keyboard.press('Escape')
  await esc()
  const wristReady=async()=>{
    await p.waitForSelector('#pause:not(.hidden) #teamRoster',{visible:true,timeout:4000})
    await p.waitForFunction(()=>document.querySelector('.wristShell').getAnimations().every(a=>a.playState==='finished'))
  }
  await wristReady()
  await p.click('#btnPSettings')
  await p.waitForSelector('#panel:not(.hidden) #setQ',{timeout:4000})
  await esc()
  await wristReady()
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
  // 队员收走房主存档里的旧牌，再立一块新的，两边一致并写回房主存档
  await guest.evaluate(()=>{
    const {Signs,THREE}=__dbg
    Signs.take(Signs.list[0])
    const s=Signs.add({id:'new',pos:__G.diver.pos.clone(),facing:new THREE.Vector3(1,0,0),wall:true,text:'往里有气室',by:'',mine:true})
    Object.assign(s,__G.coop.sign(s))
  })
  await host.waitForFunction(()=>{
    const saved=JSON.parse(localStorage.getItem('wuguang_cave_slots_v3'))[__G.coop.owner.slot].signs, live=__dbg.Signs.list
    return live.map(s=>s.text).join()==='留着,往里有气室' && live[1].by && saved.map(a=>a[7]).join()==='留着,往里有气室'
  },{timeout:8000})
  // 客机水下测绘自动交给全队，房主写回存档
  const survey=await guest.evaluate(()=>{
    const p=__G.world.tunnels.at(-1).pts.at(-1), k=__G.explore.key(p.x,p.y,p.z)
    __G.explore.mark(p.x,p.y,p.z)
    return k
  })
  await host.waitForFunction(k=>__G.explore.cells.has(k),{timeout:8000},survey)
  await guest.evaluate(()=>{const c=__G.world.cenotes[0];__dbg.tp(c.x,-.4,c.z)})
  await guest.keyboard.press('f')
  await guest.waitForFunction(()=>{__dbg.cineSkip();return __G.state==='surface'},{timeout:8000})
  await host.waitForFunction(k=>__G.explore.cells.has(k) && [...document.querySelectorAll('#chatLog li')].some(li=>li.textContent.includes('测绘并入了地图')) &&
    JSON.parse(localStorage.getItem('wuguang_cave_slots_v3'))[__G.coop.owner.slot].cells.includes(k),{timeout:8000},survey)
  assert(await host.evaluate(()=>{
    const s=JSON.parse(localStorage.getItem('wuguang_cave_slots_v3'))[__G.coop.owner.slot]
    return s.seed===2617 && s.laid.length>=1 && s.trails.some(t=>t.length===9)
  }))
  console.log('Underwater survey merged and written to the host save')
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
  await host.keyboard.press('t')
  await host.waitForFunction(()=>__dbg.decoFF.on && __dbg.decoFF.el>0,{timeout:4000})
  await guest.evaluate(()=>{
    const sh=__dbg.shore
    __G.diver.pos.copy(sh.origin).addScaledVector(sh.u,sh.front+.4).addScaledVector(sh.v,sh.jumpV)
    __G.diver.pos.y=sh.stand.y
  })
  await guest.keyboard.press('f')
  await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.state==='entering'),{timeout:4000})
  assert(await host.evaluate(()=>__dbg.decoFF.on),'队友再次入水不应中止本人的快进')
  await host.keyboard.press('t')
  await host.waitForFunction(()=>!__dbg.decoFF.on,{timeout:3000})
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
    // 交接时网络同步可能重建按钮，在同一帧选择并点击当前可用的节点。
    await page.$eval(selector+':enabled',button=>button.click())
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
  // 闭式外接的稀释瓶也应向同伴标明供气中。交接后不能继续从它取气。
  assert(await host.evaluate(()=>__G.diver.ccrOn && __G.diver.connectLoop('offDil',1)))
  await guest.waitForFunction(()=>document.querySelector('#tradeKit button')?.textContent.includes('供气中'),{timeout:4000})
  await move(guest,'#tradeKit button')
  assert(await host.evaluate(()=>__G.diver.ccrOn && !__G.diver.loop.offDil && !__G.diver.stages))
  await move(guest,'#tradeOwn [data-type=stage]')
  await guest.keyboard.press('Escape')
  await host.keyboard.press('f')
  await host.waitForSelector('#teamTrade[open] #tradeOwn button',{visible:true,timeout:5000})
  await capture(host,'trade')
  assert.equal(await host.$('#tradeOwn [data-type=ccr]'),null)
  for (const type of ['glow','reel','bat','dpv']) await move(host,`#tradeOwn [data-type=${type}]`)
  const inventory=p=>p.evaluate(()=>{const d=__G.diver; return [d.glows,d.reel.left,d.spareBat,d.hasDpv,d.dpvBat,d.hasCCR,d.inv.length]})
  // 侧挂瓶不在背包里，只剩 CCR 主机
  assert.deepEqual(await inventory(host),[0,0,0,false,0,true,1])
  assert.deepEqual(await inventory(guest),[4,18.5,1,true,46,false,4])
  await guest.evaluate(()=>__dbg.tp(0,-5,7))
  await host.waitForSelector('#teamTrade:not([open])',{timeout:3000})
  console.log('Grab active tank, give it back, transfer all gear and close at distance verified')
  await host.evaluate(()=>__dbg.tp(0,-5,0,Math.PI))
  await guest.evaluate(()=>__dbg.tp(0,-5,1.7,0))
  await guest.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.id && p.f[2]>.95))
  await guest.keyboard.press('f')
  await guest.waitForSelector('#teamTrade[open] #teamTow:enabled',{visible:true,timeout:4000})
  await guest.click('#teamTow')
  await host.waitForFunction(()=>[...__G.coop.peers.values()].some(p=>p.towTo===__G.coop.room.me))
  assert(await host.evaluate(()=>!__G.diver.tow))
  await host.keyboard.press('f')
  await host.waitForSelector('#teamTrade[open] #teamTow:enabled',{visible:true,timeout:4000})
  await host.click('#teamTow')
  await Promise.all(pages.map(p=>p.waitForFunction(()=>__G.diver.tow?.active,{timeout:5000})))
  assert.equal(await guest.evaluate(()=>__G.diver.towLoad),1.4)
  await host.evaluate(()=>__dbg.tp(0,-5,2.7,0))
  await guest.evaluate(()=>__dbg.tp(0,-5,0,0))
  await guest.keyboard.down('ShiftLeft')
  await host.waitForFunction(()=>__G.diver.pos.z<1 && __G.diver.tow?.active,{timeout:6500})
  await guest.keyboard.up('ShiftLeft')
  await host.keyboard.press('f')
  await Promise.all(pages.map(p=>p.waitForFunction(()=>!__G.diver.tow,{timeout:4000})))
  console.log('Mutual tow, motor load, follower motion and release verified')
}
// CAVE_FOUR=1 使用四个隔离浏览器上下文进入同一间休闲房。
async function testFour(pages){
  const host=pages[0]
  for(const p of pages) await p.evaluate(()=>{
    if(__G.difficulty!=='casual') throw Error('未采用房主难度')
    const {shore:s,Dock}=__dbg
    __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
    __G.diver.pos.y=s.stand.y
    Dock.update(0)
    document.querySelector('#dockUse').click()
    if(__G.state!=='entering') throw Error('入水失败')
    __dbg.beginDiving()
  })
  await Promise.all(pages.map((p,i)=>p.evaluate(i=>{
    const {shore:s,tp}=__dbg, d=__G.diver
    const a=s.drop
    tp(a.x+(i?3*(i-2):0),-8,a.z+(i?-2:4),i?(i-2)*.64:0)
    if(i===3) {
      __G.curTrail.unshift([a.x,-1.5,a.z],[a.x,-5,a.z])
      __dbg.Nav.returnTimer=0
    }
    if(!i){
      d.light.mode='off'
      __G.curTrail.unshift([a.x,-1.5,a.z],[a.x,-5,a.z])
      __dbg.Nav.returnTimer=0
      __dbg.Deco.step(d.T,40,60)
    }
  },i)))
  await host.waitForFunction(()=>__dbg.U.uPeerCount.value===3 && !__dbg.flashlight.intensity && __dbg.Nav.eta)
  const touch=pages[3]
  await touch.waitForSelector('#tCtx #returnGuide:not(.hidden)',{visible:true,timeout:6000})
  await touch.tap('#returnGuide')
  await touch.waitForFunction(()=>__dbg.Nav.dest?.exit && __dbg.Nav.shown)
  await touch.waitForFunction(()=>document.querySelector('#navMark svg').getBoundingClientRect().top >= document.querySelector('#compass').getBoundingClientRect().bottom)
  if(process.env.DIVE_PREVIEW) await touch.screenshot({path:process.env.DIVE_PREVIEW+'touch.png'})
  await host.keyboard.press('j')
  await host.waitForFunction(()=>__dbg.Nav.dest?.exit && __dbg.Nav.shown)
  assert(await host.evaluate(()=>!__G.diver.plan.firstStop && !__G.diver.ceil && !__G.diver.dcs))
  await host.evaluate(()=>{
    const {Nav}=__dbg,d=__G.diver
    Nav.clear();Nav.returnTimer=0
    for(const t of d.tanks) t.bar=1
  })
  await host.waitForFunction(()=>__dbg.Nav.dest?.exit && document.querySelector('#returnGuide').dataset.level==='2')
  await host.waitForFunction(()=>document.querySelector('#navMark svg').getBoundingClientRect().top >= document.querySelector('#toasts').getBoundingClientRect().bottom, {timeout:2500})
  assert(await host.evaluate(()=>__G.diver.active===0))
  await host.evaluate(()=>{for(const t of __G.diver.tanks)t.bar=200})
  if(process.env.DIVE_PREVIEW) await host.screenshot({path:process.env.DIVE_PREVIEW+'four.png'})
  await Promise.all(pages.slice(1).map(p=>p===touch?p.tap('#quickHud [data-quick-key="primary"]'):lamp(p)))
  await host.waitForFunction(()=>__dbg.U.uPeerCount.value===0)
  console.log('PASS: four players, three simultaneous lights, manual/low-gas navigation, no mandatory stops')
}
// 队伍面板只给三种状态（水下、岸上、遇难）和网络；深度、余气、死因都不共享
async function testTeam(pages){
  const [host,mate,third,touch]=pages
  const shots=process.env.TEAM_SHOTS
  const ids=await Promise.all(pages.map(p=>p.evaluate(()=>__G.coop.room.me)))
  const row=(p,id,test,timeout=9000)=>p.waitForFunction((id,src)=>{
    const r=document.querySelector(`#coopTeam .tm[data-id="${id}"]`)
    return r && new Function('r','return '+src)(r)
  },{timeout},id,test).catch(async e=>{
    console.log('row:',await p.evaluate(id=>document.querySelector(`#coopTeam .tm[data-id="${id}"]`)?.outerHTML,id))
    throw e
  })
  const chat=(p,text)=>p.waitForFunction(t=>[...document.querySelectorAll('#chatLog li')].some(li=>li.textContent.includes(t)),{timeout:9000},text)
  // 自己的电脑告警（如本机余压不足）不算；提到队友名字的提示只能是「遇难」
  const leak=p=>p.evaluate(()=>{
    const text=document.querySelector('#coopTeam').textContent+document.querySelector('#chatLog').textContent+(document.querySelector('#teamRoster')?.textContent||'')
    const names=__G.coop.room.members.filter(m=>m.id!==__G.coop.room.me).map(m=>m.name)
    const toast=[...document.querySelectorAll('#toasts .toast')].map(t=>t.textContent.trim()).find(t=>names.some(n=>t.includes(n)) && !/^队友 .+ 遇难$/.test(t))
    return toast || (/bar|气体耗尽|余气|减压|溺亡|\d+(\.\d)? m\b|没气/.test(text) && text)
  })
  await host.waitForFunction(()=>{
    const el=document.querySelector('#coopTeam'), rows=[...el.querySelectorAll('.tm')]
    return !el.hidden && rows.length===4 && el.querySelector('header b').textContent==='4 / 4 人' &&
      rows.every(r=>r.querySelector('.st').textContent==='水下') &&
      rows.filter(r=>!r.classList.contains('me')).every(r=>/^\d+ms$/.test(r.querySelector('.ms').textContent))
  },{timeout:12000})
  assert.equal(await leak(host),false)
  assert(await host.evaluate(()=>{
    const t=document.querySelector('#coopTeam').getBoundingClientRect()
    const chatTop=parseFloat(getComputedStyle(document.querySelector('#coopChat')).getPropertyValue('--chatT'))
    return t.left<40 && t.top>=60 && t.bottom<innerHeight*.45 && chatTop>=t.bottom
  }))
  // 手机只列三名队友，排在罗盘下方，提示条让到下面
  await touch.waitForFunction(()=>{
    const el=document.querySelector('#coopTeam'), rows=[...el.querySelectorAll('.tm')].filter(r=>getComputedStyle(r).display!=='none')
    const c=document.querySelector('#compass').getBoundingClientRect(), r=el.getBoundingClientRect(), s=document.querySelector('#signals').getBoundingClientRect()
    return !el.hidden && rows.length===3 && r.top>=c.bottom && r.left>=0 && r.right<=innerWidth && s.top>=r.bottom &&
      rows.every(x=>x.querySelector('.st').textContent==='水下' && x.querySelector('.sig'))
  },{timeout:9000})
  if(shots){ await host.screenshot({path:shots+'team_host.png'}); await touch.screenshot({path:shots+'team_touch.png'}) }
  // 队友没气不会告诉别人
  await mate.evaluate(()=>{for(const t of __G.diver.tanks) t.bar=0})
  await mate.waitForFunction(()=>__G.diver.outOfGas || __G.diver.bar<=0)
  await new Promise(r=>setTimeout(r,1500))
  await row(host,ids[1],`r.querySelector('.st').textContent==='水下' && r.classList.contains('water')`)
  assert.equal(await leak(host),false)
  await mate.evaluate(()=>{for(const t of __G.diver.tanks) t.bar=200; __G.diver.outOfGas=false; __G.diver.hold=0})
  // 信号中断与恢复：触屏队员暂停发送
  await touch.evaluate(()=>{window.__send=WebSocket.prototype.send; WebSocket.prototype.send=function(){}})
  await row(host,ids[3],`r.classList.contains('off') && r.querySelector('.ms').textContent==='信号中断' && r.querySelector('.st').textContent==='水下'`,12000)
  await chat(host,'信号中断')
  assert.equal(await host.$eval('#coopTeam header b',b=>b.textContent),'4 / 4 人')
  await touch.evaluate(()=>{WebSocket.prototype.send=window.__send})
  await row(host,ids[3],`r.classList.contains('water') && /^\\d+ms$/.test(r.querySelector('.ms').textContent)`)
  await chat(host,'恢复连接')
  // 遇难：只说遇难，不说原因
  await third.evaluate(()=>{__G.diver.dead='drown'})
  await row(host,ids[2],`r.classList.contains('dead') && r.querySelector('.st').textContent==='遇难'`)
  await chat(host,'遇难')
  await host.waitForFunction(()=>document.querySelector('#toasts').textContent.includes('遇难'))
  await row(touch,ids[2],`r.classList.contains('dead') && r.querySelector('.st').textContent==='遇难'`)
  assert.equal(await leak(host),false)
  if(shots){ await host.screenshot({path:shots+'team_dead.png'}); await touch.screenshot({path:shots+'team_dead_touch.png'}) }
  // 遇难者离队后保留状态，人数减一
  await Promise.all([third.waitForNavigation({waitUntil:'domcontentloaded',timeout:60000}),third.evaluate(()=>__G.coop.leave())])
  await row(host,ids[2],`r.classList.contains('dead') && r.querySelector('.st').textContent==='遇难 · 已离队'`)
  await host.waitForFunction(()=>document.querySelector('#coopTeam header b').textContent==='3 / 4 人')
  await chat(host,'离开了远征')
  await host.keyboard.press('Escape')
  await host.waitForFunction(()=>/远征队伍 · 3\/4 人/.test(document.querySelector('#pause:not(.hidden) #teamRoster')?.textContent||'') &&
    document.querySelector('#teamRoster').textContent.includes('遇难 · 已离队') && /水下 · \d+ms/.test(document.querySelector('#teamRoster').textContent))
  assert.equal(await leak(host),false)
  await host.waitForFunction(()=>document.querySelector('.wristShell').getAnimations().every(a=>a.playState==='finished'))
  assert(await host.$eval('#btnResume',b=>{
    const r=b.getBoundingClientRect()
    return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  }))
  if(shots) await host.screenshot({path:shots+'team_pause.png'})
  await host.keyboard.press('Escape')
  console.log('PASS: team panel shows only water / shore / dead and the network; no depth, gas or cause leaks')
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
