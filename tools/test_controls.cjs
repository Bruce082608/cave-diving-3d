// node build.js && node tools/test_controls.cjs —— 触屏按键布局、地图「回到我」与计划路线、收绳、匿名人数
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {mkdtempSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')
async function main(){
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  })
  const feedbackDir=mkdtempSync(join(tmpdir(),'cave-controls-'))
  const server=start({port:0,feedbackDir}), errors=[]
  const shot=async(p,name)=>{ if(process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+name+'.png'}) }
  try {
    await once(server,'listening')
    const origin='http://127.0.0.1:'+server.address().port
    const open=async(touch,settings={})=>{
      const p=await (await browser.createBrowserContext()).newPage()
      p.setDefaultTimeout(16000)
      p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack||e.message)})
      await p.setViewport(touch?{width:844,height:390,hasTouch:true,isMobile:true}:{width:1280,height:800})
      await p.evaluateOnNewDocument(s=>{ if(!localStorage.getItem('wuguang_cave_settings_v1')) localStorage.setItem('wuguang_cave_settings_v1',s) },
        JSON.stringify({quality:'low',qualityV2:true,qualityAuto:false,controls:touch?'touch':'kbm',...settings}))
      await p.goto(origin+'/?debug&seed=2617',{waitUntil:'domcontentloaded',timeout:90000})
      await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000})
      const gpu=await p.evaluate(()=>{
        const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
        return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      })
      console.log('WebGL:',gpu)
      assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
      await p.waitForSelector('#loading.hidden',{timeout:90000})
      return p
    }
    const dive=async p=>{
      await p.evaluate(()=>{
      const {Dock,shore:s}=__dbg
      Dock.enter(0,false)
      const d=__G.diver
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      d.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      })
      await p.waitForFunction(()=>{ __dbg.cineSkip(); return __G.state==='diving' })
    }
    async function phone(){
      const p=await open(true)
      await dive(p)
      await p.waitForSelector('#tRight',{visible:true})
      const box=id=>p.$eval('#'+id,e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,r:r.right,b:r.bottom}})
      const base={act:await box('tAct'),stick:await box('tStick')}
      await shot(p,'touch')
      const settings=async()=>{
        await p.tap('#tPause'); await p.waitForSelector('#btnPSettings',{visible:true})
        await p.evaluate(()=>document.querySelector('#btnPSettings').click())
        await p.waitForSelector('#setTouchScale')
      }
      const set=(id,v)=>p.$eval('#'+id,(e,v)=>{ if(e.type==='checkbox') e.checked=v; else e.value=v; e.dispatchEvent(new Event('change',{bubbles:true})) },v)
      await settings()
      await set('setTouchScale',1.3); await set('setTouchAlpha',.6); await set('setTouchFlip',true)
      await p.$eval('#setTouchEdit',e=>{e.scrollIntoView();e.click()})
      await p.waitForSelector('body.tEdit #tEditBar',{visible:true})
      const big={act:await box('tAct'),stick:await box('tStick')}
      assert(big.act.w>base.act.w*1.2 && big.stick.w>base.stick.w*1.2,'按键放大')
      assert(big.act.x<422 && big.stick.x>422,'左右互换')
      assert.equal(await p.$eval('#tRight',e=>getComputedStyle(e).opacity),'0.6')
      await shot(p,'touch-edit')
      // 编辑时按键不触发动作，只跟着手指走，也不会拖出屏幕
      const cdp=await p.createCDPSession()
      const drag=async(id,x,y)=>{
        const r=await box(id), a={x:r.x+r.w/2,y:r.y+r.h/2}
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]})
        for(let i=1;i<=4;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:a.x+(x-a.x)*i/4,y:a.y+(y-a.y)*i/4}]})
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
        return box(id)
      }
      const up=await drag('tUp',300,120)
      assert(Math.abs(up.x+up.w/2-300)<2 && Math.abs(up.y+up.h/2-120)<2,JSON.stringify(up))
      const down=await drag('tDown',-200,900)
      assert(down.x>=0 && down.b<=390.5,JSON.stringify(down))
      const stick=await drag('tStick',620,250)
      assert(Math.abs(stick.x+stick.w/2-620)<2,JSON.stringify(stick))
      assert(await p.evaluate(()=>!__G.keys.up && !__G.keys.down && !__G.touch.f))
      await shot(p,'touch-moved')
      await p.tap('#tEditDone')
      await p.waitForFunction(()=>!document.body.classList.contains('tEdit') && !document.querySelector('#panel').classList.contains('hidden'))
      await p.evaluate(()=>{document.querySelector('#setClose').click();document.querySelector('#btnResume')?.click()})
      await p.waitForFunction(()=>!__G.paused)
      const live=await box('tUp')
      assert(Math.abs(live.x-up.x)<2 && Math.abs(live.y-up.y)<2,'游戏里沿用新位置')
      await shot(p,'touch-live')
      // 摇杆换了位置仍能推
      const s=await box('tStick'), c={x:s.x+s.w/2,y:s.y+s.h/2}
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[c]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:c.x,y:c.y-60}]})
      assert(await p.evaluate(()=>__G.touch.f>.7))
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      // 刷新后仍保留，恢复默认会清空
      await p.reload({waitUntil:'domcontentloaded'})
      await p.waitForSelector('#loading.hidden',{timeout:90000})
      const editor=()=>p.evaluate(()=>{ document.querySelector('#btnSettings').click(); document.querySelector('#setTouchEdit').click() })
      await editor()
      const again=await box('tUp')
      assert(Math.abs(again.x-up.x)<2,'刷新后保留')
      await p.tap('#tEditDone')
      await p.waitForSelector('body:not(.tEdit)')
      assert(await p.$eval('#touchUI',e=>e.classList.contains('hidden')),'主菜单里编辑完会收起按键')
      await p.setViewport({width:667,height:375,hasTouch:true,isMobile:true})
      await editor()
      await p.tap('#tEditReset')
      await p.waitForFunction(()=>!Object.keys(__dbg.settings.touchPos).length)
      const layout=()=>p.evaluate(()=>['tStick','tAct','tUp','tBoost','tDown','tCtx','tCalm','tInf','tDef','tDock','tSys'].map(id=>{
        const r=document.getElementById(id).getBoundingClientRect(); return [id,r.left,r.top,r.right,r.bottom,document.getElementById(id).classList.contains('clash')]
      }).filter(r=>r[5] || r[1]<0 || r[2]<0 || r[3]>innerWidth+.5 || r[4]>innerHeight+.5))
      await shot(p,'touch-667')
      assert.deepEqual(await layout(),[],'最大按键在小屏上不重叠')
      await p.tap('#tEditDone')
      await p.waitForSelector('body:not(.tEdit)')
      await p.evaluate(()=>document.querySelector('#setTouchFlip').click())
      await p.$eval('#setTouchEdit',e=>e.click())
      await shot(p,'touch-667r')
      assert.deepEqual(await layout(),[],'右手布局不重叠')
      await p.tap('#tEditDone')
      console.log('PASS touch size, opacity, mirrored layout, drag, persistence and small screens')
    }
    async function desk(){
      const p=await open(false)
      const total=()=>p.evaluate(()=>fetch('/stats').then(r=>r.json()).then(r=>r.total.dives))
      const before=await total()
      await dive(p)
      for(let i=0;i<20 && await total()<=before;i++) await new Promise(r=>setTimeout(r,200))
      assert(await total()>before)
      await p.keyboard.press('KeyM')
      await p.waitForSelector('#mapView:not(.hidden)')
      const canvas=await p.$eval('#mapCanvas',e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})
      const ctrl=await p.$eval('.mapCtrls',e=>{const r=e.getBoundingClientRect();return {x:r.x,r:r.right,b:r.bottom}})
      assert(ctrl.x>=canvas.x+canvas.w && ctrl.x<canvas.x+canvas.w+30 && ctrl.r<=1280,'按钮紧贴地图边 '+JSON.stringify({ctrl,canvas}))
      const me=()=>p.evaluate(()=>{
        const q=__dbg.UI.mapProj(...__G.diver.pos.toArray()) || {x:-1e9,y:0}, S=document.querySelector('#mapCanvas').width
        return {x:q.x/S,y:q.y/S,lost:!!__dbg.UI.mapLost}
      })
      await p.mouse.move(canvas.x+canvas.w*.9,canvas.y+canvas.h*.1)
      for(let i=0;i<9;i++) await p.mouse.wheel({deltaY:-240})
      const away=await me()
      assert(away.lost && (away.x<0 || away.x>1 || away.y<0 || away.y>1),JSON.stringify(away))
      await shot(p,'map-lost')
      const zoom=await p.evaluate(()=>[__dbg.UI.mapZoom,__dbg.UI.map3d.yaw])
      const arrow=await p.evaluate(()=>{const c=document.querySelector('#mapCanvas'),r=c.getBoundingClientRect(),m=__dbg.UI.mapLost;return [r.x+m.x/c.width*r.width,r.y+m.y/c.height*r.height]})
      await p.mouse.click(...arrow)
      let home=await me()
      assert(!home.lost && Math.abs(home.x-.5)<.01 && Math.abs(home.y-.5)<.01,JSON.stringify(home))
      assert.deepEqual(await p.evaluate(()=>[__dbg.UI.mapZoom,__dbg.UI.map3d.yaw]),zoom,'保留缩放')
      await p.keyboard.press('Digit3')
      await p.evaluate(()=>{__dbg.UI.map3d.panX=900;__dbg.UI.drawMap(__G)})
      assert((await me()).lost)
      await p.keyboard.press('KeyR')
      assert(!(await me()).lost)
      await p.evaluate(()=>{__dbg.UI.map3d.panX=900;__dbg.UI.drawMap(__G)})
      await p.click('#btnMapCenter')
      assert(!(await me()).lost)
      // 计划路线：2D 和 3D 都画虚线
      const dashes=await p.evaluate(()=>{
        const {UI,Nav}=__dbg, p=__G.diver.pos, out=[]
        Nav.planRoute=[[0,0,0],[12,-9,4],[26,-14,2],[34,-20,16],[30,-26,34]].map(([x,y,z])=>({x:p.x+x,y:p.y+y,z:p.z+z}))
        const c=document.querySelector('#mapCanvas').getContext('2d'), stroke=c.stroke
        c.stroke=function(){ if(this.getLineDash().length && ['#6ff0dc','#007e86'].includes(this.strokeStyle)) out.push(UI.mapMode); return stroke.apply(this,arguments) }
        for(const m of ['3d','2d']) { UI.mapMode=m; UI.drawMap(__G) }
        c.stroke=stroke
        return out
      })
      assert.deepEqual(dashes,['3d','2d'])
      await shot(p,'map-route')
      await p.keyboard.press('Digit3'); await p.keyboard.press('Digit3'); await p.keyboard.press('Digit3')
      await shot(p,'map-route3d')
      await p.keyboard.press('KeyM')
      // 收绳：主绳不能收，自己的绳收回线轴，系着气瓶时拒绝
      const rope=await p.evaluate(async()=>{
        const {LineIndex,LineRetrieve,rebuildLaidLines,THREE}=__dbg, d=__G.diver
        const start=d.pos.clone(), pts=[0,1,2,3,4,5].map(i=>new THREE.Vector3(start.x+i*2,start.y-1,start.z))
        const line={permanent:false,exitAtStart:true,pts}
        __G.lines.push(line); for(let i=0;i<5;i++) LineIndex.addSeg(line,i)
        rebuildLaidLines()
        const hold=()=>{ d.onLine=true; d.lineInfo=LineIndex.nearest(pts[1],1,new THREE.Vector3()) }
        const permanent=__G.lines.find(l=>l.permanent)
        d.onLine=true; d.lineInfo={seg:{line:permanent}}
        const main=LineRetrieve.ready
        hold()
        const ready=LineRetrieve.ready, left=d.reel.left
        const run=()=>{ __G.keys.retrieve=true; for(let i=0;i<80 && __G.lines.includes(line);i++) LineRetrieve.update(.1); __G.keys.retrieve=false; LineRetrieve.update(.1) }
        const st={np:pts[2].clone(),bar:100,L:11,gas:'air',dir:new THREE.Vector3(1,0,0)}
        __G.staged.push(st); run(); const kept=__G.lines.includes(line); __G.staged.pop()
        d.reel.left-=20; hold(); run()
        return {main,ready,kept,gone:!__G.lines.includes(line),back:d.reel.left-(left-20),near:!!LineIndex.nearest(pts[2],.2,new THREE.Vector3())?.seg.line===line,on:d.onLine}
      })
      assert.deepEqual({...rope,back:Math.round(rope.back)},{main:false,ready:true,kept:true,gone:true,back:10,near:false,on:false})
      // 远征中途写回过的绳，后来被收回，领取结果时从存档和当前洞穴一起删掉
      assert.deepEqual(await p.evaluate(()=>{
        const {CoopMap,THREE,LineIndex}=__dbg, pts=[[1,-2,3],[2,-2,3],[3,-2,3]]
        const line={permanent:false,exitAtStart:true,pts:pts.map(a=>new THREE.Vector3(...a))}
        __G.lines.push(line); LineIndex.addSeg(line,0); LineIndex.addSeg(line,1)
        const slots=__dbg.loadAllSlots(), s=slots[__G.slot]
        s.laid=[[9,-9,9,8,-9,9],pts.flat()]
        localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify(slots))
        const ok=CoopMap.settle({slot:__G.slot,seed:s.seed},{cells:[],disc:[],sq:[],trails:[],ropes:[],cut:[['0123456789ab:7',pts]]})
        return [ok,__dbg.loadAllSlots()[__G.slot].laid.length,__G.lines.includes(line)]
      }),[true,1,false])
      await shot(p,'hud')
      // 主菜单和手机矮屏都看得到匿名人数，文字不压住按钮
      const m=await open(false)
      await m.waitForFunction(()=>document.querySelector('#census').textContent.startsWith('今日全服'))
      await shot(m,'menu')
      for(const [width,height] of [[1280,800],[844,390],[667,375],[568,320]]){
        await m.setViewport({width,height})
        assert(await m.evaluate(()=>{
          const c=document.querySelector('#census').getBoundingClientRect(), b=document.querySelector('#btnContinue').getBoundingClientRect()
          return c.width>0 && c.bottom<=b.top+1 && c.right<innerWidth*.66
        }),width+'x'+height)
        if(width===667) await shot(m,'menu667')
      }
      console.log('PASS map recenter, edge arrow, planned route, reel-in and anonymous counts')
    }
    const results=await Promise.allSettled([phone(),desk()])
    for(const r of results) if(r.status==='rejected') throw r.reason
    assert.deepEqual(errors,[])
  } finally {
    await browser.close()
    server.closeAllConnections()
    await new Promise(resolve=>server.close(resolve))
    rmSync(feedbackDir,{recursive:true,force:true})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
