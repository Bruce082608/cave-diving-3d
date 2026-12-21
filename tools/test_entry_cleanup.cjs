// node build.js && node tools/test_entry_cleanup.cjs —— 岸站电脑切换跳水点；收回任何人布的绳和荧光棒
const assert=require('node:assert/strict')
const {once}=require('node:events')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')

async function main(){
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',
      ...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]
  })
  const server=start({port:0}), errors=[]
  const shot=async(p,name)=>{ if(process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+name+'.png'}) }
  const loaded=async p=>{
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000})
    const gpu=await p.evaluate(()=>{
      const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    })
    console.log('WebGL:',gpu)
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
    await p.waitForSelector('#loading.hidden',{timeout:90000})
  }
  try {
    await once(server,'listening')
    const origin='http://127.0.0.1:'+server.address().port
    const open=async(touch=false)=>{
      const p=await (await browser.createBrowserContext()).newPage()
      p.setDefaultTimeout(16000)
      p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack||e.message)})
      await p.setViewport(touch?{width:844,height:390,hasTouch:true,isMobile:true}:{width:1280,height:800})
      await p.evaluateOnNewDocument(s=>{
        if(!localStorage.getItem('wuguang_cave_settings_v1')) localStorage.setItem('wuguang_cave_settings_v1',s)
        window.WebSocket=class extends WebSocket{ send(s){ if(/^\{"type":"(create|join|resume|reconnect)"/.test(s)) window.roomSocket=this; super.send(s) } }
      },JSON.stringify({quality:'low',qualityV2:true,qualityAuto:false,controls:touch?'touch':'kbm'}))
      await p.goto(origin+'/?debug&seed=2617',{waitUntil:'domcontentloaded',timeout:90000})
      await loaded(p)
      return p
    }
    const at=(p,where)=>p.evaluate(where=>{
      const {Dock,shore:s}=__dbg, d=__G.diver
      if (where==='pc') d.pos.copy(s.origin).addScaledVector(s.u,s.pcU)
      else d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      d.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
    },where)
    const dive=async p=>{
      await at(p,'jump')
      await p.waitForFunction(()=>{ __dbg.cineSkip(); return __G.state==='diving' })
    }
    // 站在哪座天坑的平台上
    const dock=p=>p.evaluate(()=>{
      const d=__G.diver.pos
      return __G.world.cenotes.map(c=>[c.id,Math.hypot(c.x-d.x,c.z-d.z)]).sort((a,b)=>a[1]-b[1])[0][0]
    })
    const header=async(p,name)=>{
      const box=await p.evaluate(()=>{
        const h=document.querySelector('#lcd>header'), r=h.getBoundingClientRect()
        const inside=[...h.children].filter(e=>e.offsetWidth).every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left-1 && b.right<=r.right+1 && b.bottom<=r.bottom+1})
        const s=document.querySelector('#pcEntry').getBoundingClientRect(), hit=document.elementFromPoint(s.x+s.width/2,s.y+s.height/2)
        return {inside,over:h.scrollWidth-h.clientWidth,h:r.height,select:s.width>50 && s.height>=24 && hit?.id==='pcEntry'}
      })
      assert(box.inside && box.over<=1 && box.select && box.h<90,name+' '+JSON.stringify(box))
      await shot(p,name)
    }

    // 岸上：第一次操作后就有音乐，浏览器确实在播放
    const music=async(p,name)=>{
      await p.mouse.click(5,300)
      await p.waitForFunction(()=>{
        const a=__dbg.audio, m=a.musicSys
        return __G.state==='shore' && a.ctx?.state==='running' && m.menu && m.nextLoop.menu>a.ctx.currentTime && m.srcs.menu.length && m.fileGain.menu.gain.value>.5
      },{timeout:20000}).catch(async e=>{ throw Error(name+' 岸上没有音乐 '+JSON.stringify(await p.evaluate(()=>[__G.state,__dbg.audio.ok,__dbg.audio.ctx?.state,__dbg.audio.musicSys?.menu,__dbg.audio.musicSys?.nextLoop]))) })
    }
    async function solo(touch){
      const p=await open(touch), tag=touch?'phone':'desktop'
      await p.evaluate(()=>{ document.querySelector('#menu').classList.add('hidden'); __dbg.Dock.enter(0,false) })
      await at(p,'pc')
      assert.deepEqual(await p.$eval('#pcEntry',e=>[e.disabled,e.options.length]),[true,1],'只发现一座天坑时不能切换')
      await shot(p,tag+'-entry-one')
      await p.evaluate(()=>{ document.querySelector('#pcClose').click(); for(const c of __G.world.cenotes.slice(1,4)) __G.discovered.add(c.id) })
      await at(p,'pc')
      await header(p,tag+'-entry')
      const ids=await p.$$eval('#pcEntry option',l=>l.map(o=>+o.value))
      assert.equal(ids.length,4)
      assert.equal(await p.$eval('#pcClose',e=>e.textContent),'离开电脑')
      // 页头切换：规划跟着换起点，已在别的页签也能切
      await (touch?p.tap('#pcMap'):p.click('#pcMap'))
      await p.select('#pcEntry',String(ids[2]))
      assert.deepEqual(await p.evaluate(()=>[__G.lastCenote,+document.querySelector('[data-pl=cen]').value,document.querySelector('#pcClose').textContent]),[ids[2],ids[2],'前往跳水点'])
      assert.equal(await dock(p),0)
      // 规划表单里改入水天坑，页头同步
      await p.click('#pcPlan')
      await p.select('[data-pl=cen]',String(ids[1]))
      assert.deepEqual(await p.evaluate(()=>[__G.lastCenote,+document.querySelector('#pcEntry').value]),[ids[1],ids[1]])
      await header(p,tag+'-entry-picked')
      if(touch){
        for(const [w,h] of [[667,375],[568,320]]){ await p.setViewport({width:w,height:h,hasTouch:true,isMobile:true}); await header(p,'entry-'+w) }
        await p.setViewport({width:844,height:390,hasTouch:true,isMobile:true})
      }
      await (touch?p.tap('#pcClose'):p.click('#pcClose'))
      assert.equal(await dock(p),ids[1])
      assert.equal(await p.evaluate(()=>__dbg.loadAllSlots()[__G.slot].lastCenote),ids[1])
      await music(p,tag)
      await new Promise(r=>setTimeout(r,500))
      await shot(p,tag+'-dock')
      // 从新平台直接入水；身边的荧光棒按住逐根收回，松手前不会误收绳
      await dive(p)
      assert.equal(await dock(p),ids[1])
      await p.waitForFunction(()=>{ const m=__dbg.audio.musicSys; return !m.menu && !m.nextLoop.menu && m.started && m.nextLoop.calm>0 })
      await p.evaluate(()=>{
        const c=__G.world.cenotes[__G.lastCenote]; __dbg.tp(c.x,-6,c.z)
        for(let i=0;i<3;i++) __dbg.dropGlow()
        __G.glowsticks.forEach(g=>{ g.settled=true; g.pos.copy(__G.diver.pos); g.pos.x+=.4 })
      })
      if(touch){
        await p.waitForSelector('#tRetrieve',{visible:true})
        assert.equal(await p.$eval('#tRetrieve',e=>e.textContent),'收荧光棒')
      } else await p.waitForFunction(()=>document.querySelector('#prompt').textContent.includes('按住收回荧光棒'))
      await shot(p,tag+'-glow')
      const before=await p.evaluate(()=>[__G.glowsticks.length,__G.diver.glows])
      if(touch) await p.evaluate(()=>{ __G.keys.retrieve=true }); else await p.keyboard.down('z')
      await p.waitForFunction(()=>!__G.glowsticks.length)
      if(touch) await p.evaluate(()=>{ __G.keys.retrieve=false }); else await p.keyboard.up('z')
      assert.deepEqual([before[0],await p.evaluate(()=>__G.diver.glows)-before[1]],[3,3])
      assert.equal(await p.evaluate(()=>{
        const d=__G.diver
        return d.inv.filter(i=>i.type==='glow').reduce((n,i)=>n+(i.sticks??10),0)-d.glows
      }),0,'背包里的支数要和总数一致')
      // 出水后回到岸上，音乐重新响起
      await p.evaluate(()=>{
        const c=__G.world.cenotes[__G.lastCenote]
        __G.diver.ceil=__G.diver.dcs=0; __dbg.tp(c.x,-.4,c.z); __dbg.surfaceOut(c)
      })
      await p.waitForFunction(()=>{ __dbg.cineSkip(); return __G.state==='surface' })
      assert(await p.evaluate(()=>!__dbg.audio.musicSys.nextLoop.menu && !__dbg.audio.musicSys.nextLoop.calm))
      await p.evaluate(()=>document.querySelector('#btnRedive').click())
      await p.waitForFunction(()=>__G.state==='shore' && __dbg.audio.musicSys.menu && __dbg.audio.musicSys.nextLoop.menu>0)
      await p.browserContext().close()
      console.log('PASS',tag,'switch entry on the laptop, jump there, pick up glowsticks')
    }

    async function team(){
      const [host,guest]=await Promise.all([open(),open()])
      // 建房存档里有一条旧绳，并已发现另一座天坑
      const old=await host.evaluate(()=>{
        const c=__G.world.cenotes[1], pts=[0,1,2,3].map(i=>[c.x-1+i*.5,-7,c.z])
        const line={pts:pts.map(p=>new __dbg.THREE.Vector3(...p)),exitAtStart:true,permanent:false}
        __G.lines.push(line); for(let i=0;i<3;i++) __dbg.LineIndex.addSeg(line,i)
        __G.discovered.add(c.id); __G.hasSave=true; __dbg.writeSave()
        return {id:c.id,p:[c.x,-7,c.z],laid:__dbg.loadAllSlots()[__G.slot].laid.length}
      })
      assert.equal(old.laid,1)
      await Promise.all([host,guest].map(p=>p.click('#btnCoop')))
      await Promise.all([host,guest].map(p=>p.waitForSelector('#coopLobby',{visible:true})))
      await host.evaluate(()=>__dbg.Coop.connect())
      await host.waitForFunction(()=>__dbg.Coop.room)
      const code=await host.evaluate(()=>__dbg.Coop.room.id)
      await guest.evaluate(code=>__dbg.Coop.connect(code),code)
      await host.waitForFunction(()=>__dbg.Coop.room.members.length===2)
      await Promise.all([host,guest].map(p=>p.evaluate(()=>__dbg.Coop.toggleReady())))
      await host.waitForFunction(()=>__dbg.Coop.ready.size===2)
      await Promise.all([...[host,guest].map(p=>p.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000})),host.evaluate(()=>__dbg.Coop.launch())])
      await Promise.all([loaded(host),loaded(guest)])
      await Promise.all([host,guest].map(p=>p.waitForFunction(()=>__G.coop?.started && __G.state==='shore' && __G.coop.peers.size===2)))
      // 联机出发会刷新页面，直接落在岸上也要有音乐
      assert.equal(await host.evaluate(()=>__dbg.audio.ok),false)
      await music(host,'联机')
      // 两人各自切换，互不影响；队友能看到新位置
      await at(guest,'pc')
      await guest.select('#pcEntry',String(old.id))
      await guest.click('#pcClose')
      assert.deepEqual([await dock(guest),await dock(host)],[old.id,0])
      await host.waitForFunction(id=>{
        const me=__G.coop.room.me, c=__G.world.cenotes[id], q=[...__G.coop.peers].find(([k])=>k!==me)?.[1]
        return q?.state==='shore' && Math.hypot(q.p[0]-c.x,q.p[2]-c.z)<c.R+8
      },{},old.id)
      await at(host,'pc'); await host.select('#pcEntry',String(old.id)); await host.keyboard.press('Escape')
      await host.waitForFunction(()=>__dbg.Dock.walking())
      assert.equal(await dock(host),old.id)
      await shot(host,'coop-dock')
      await dive(guest); await dive(host)
      const mine=await host.evaluate(([x,y,z])=>{
        const {THREE,LineIndex}=__dbg, line={pts:[0,1,2].map(i=>new THREE.Vector3(x+i*.5,y+2,z)),exitAtStart:true,permanent:false}
        __G.lines.push(line); LineIndex.addSeg(line,0); LineIndex.addSeg(line,1)
        __G.coop.lineUpdate(line)
        __dbg.tp(x+1.2,y+3,z+1); __dbg.dropGlow(); __dbg.dropGlow()
        return __G.lines.filter(l=>!l.permanent).length
      },old.p)
      assert.equal(mine,2)
      await guest.waitForFunction(()=>__G.lines.filter(l=>!l.permanent).length===2 && __G.glowsticks.length===2)
      const grip=(p,[x,y,z])=>p.evaluate(([x,y,z])=>{
        const d=__G.diver, np=new __dbg.THREE.Vector3()
        __dbg.tp(x,y+.3,z)
        const near=__dbg.LineIndex.nearest(d.pos,1.5,np)
        d.onLine=true; d.lineInfo={seg:near.seg,point:np}
        return near.seg.line.permanent
      },[x,y,z])
      const hold=async(p,done,arg)=>{ await p.keyboard.down('z'); await p.waitForFunction(done,{},arg); await p.keyboard.up('z') }
      // 刚布的绳先留给布线人，之后任何人都能收
      assert.equal(await grip(guest,[old.p[0]+.5,old.p[1]+2,old.p[2]]),false)
      await guest.keyboard.down('z')
      await guest.waitForFunction(()=>document.body.textContent.includes('队友正在布这条绳'))
      await guest.keyboard.up('z')
      assert.equal(await guest.evaluate(()=>__G.lines.filter(l=>!l.permanent).length),2)
      await guest.evaluate(()=>{ for(const l of __G.lines) l.grew=0 })
      await grip(host,[old.p[0]+1,old.p[1]+2,old.p[2]])
      const reel=await guest.evaluate(()=>{ __G.diver.reel.left-=20; return __G.diver.reel.left })
      await hold(guest,()=>__G.lines.filter(l=>!l.permanent).length===1)
      assert.equal(Math.round(await guest.evaluate(()=>__G.diver.reel.left)-reel),1)
      await host.waitForFunction(()=>__G.lines.filter(l=>!l.permanent).length===1 && !__G.diver.onLine)
      // 房主存档带来的旧绳
      await grip(guest,old.p)
      await hold(guest,()=>!__G.lines.some(l=>!l.permanent))
      await host.waitForFunction(()=>!__G.lines.some(l=>!l.permanent) && !__dbg.loadAllSlots()[__G.coop.owner.slot].laid.length)
      // 房主的荧光棒
      await guest.evaluate(()=>{ const g=__G.glowsticks[0].pos; __dbg.tp(g.x,g.y,g.z); __G.glowsticks.forEach(s=>{s.settled=true;s.pos.copy(g)}) })
      await hold(guest,()=>!__G.glowsticks.length)
      await host.waitForFunction(()=>!__G.glowsticks.length)
      // 掉线期间被收走的东西，归队后不会带回来
      const stay=await guest.evaluate(([x,y,z])=>{
        const {THREE}=__dbg, line={pts:[0,1,2].map(i=>new THREE.Vector3(x+i*.5,y,z+1)),exitAtStart:true,permanent:false}
        __G.lines.push(line); __G.coop.lineUpdate(line); __dbg.dropGlow()
        return __G.coop.room.me
      },old.p)
      await host.waitForFunction(()=>__G.lines.some(l=>!l.permanent) && __G.glowsticks.length===1)
      await guest.evaluate(()=>roomSocket.close())
      await guest.waitForFunction(()=>__G.coop.reconnecting)
      await host.evaluate(()=>{
        const l=__G.lines.find(l=>!l.permanent), g=__G.glowsticks[0]
        __G.coop.cutLine(l); __dbg.LineRetrieve.drop(l); __G.coop.takeGlow(g); __dbg.removeGlow(g)
      })
      await guest.waitForFunction(()=>!__G.coop.reconnecting && !__G.coop.detached)
      assert.equal(await guest.evaluate(()=>__G.coop.room.me),stay)
      await guest.waitForFunction(()=>!__G.lines.some(l=>!l.permanent) && !__G.glowsticks.length)
      await new Promise(r=>setTimeout(r,900))
      for(const p of [host,guest]) assert(await p.evaluate(()=>!__G.lines.some(l=>!l.permanent) && !__G.glowsticks.length))
      console.log('PASS team switches docks separately, clears teammate line, old save line and glowsticks, survives reconnect')
    }
    const parts={desktop:()=>solo(false),phone:()=>solo(true),team}
    const only=process.argv[2]
    await Promise.all(Object.entries(parts).filter(([k])=>!only||k===only).map(([,run])=>run()))
    assert.deepEqual(errors,[])
  } finally { await browser.close(); server.close() }
}
main().catch(e=>{ console.error(e); process.exitCode=1 })
