// node build.js && node tools/test_perf.cjs [截图目录]
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {once}=require('node:events')
const {start}=require('../server/rooms.cjs')
const puppeteer=require('puppeteer-core')
const latest=require('./updates.cjs').archive()[0]

async function run() {
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),
    headless:'new', args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  })
  const server=start({port:0})
  try {
    await once(server,'listening')
    const p=await browser.newPage(), errors=[], tracks=[], logs=[]
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{
      if(m.type()==='error' && /THREE|WebGL/.test(m.text())) errors.push(m.text())
      if(/网格/.test(m.text())) logs.push(m.text())
    })
    p.on('request',r=>{if(r.url().endsWith('.mp3')) tracks.push(r.url().split('/').pop().split('-')[0])})
    await p.setViewport({width:1366,height:768})
    await p.evaluateOnNewDocument(()=>{
      localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'high',qualityV2:true,qualityAuto:false}))
      localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify([{seed:2617,difficulty:'casual',dives:2}]))
    })
    const url='http://127.0.0.1:'+server.address().port+'/?debug&slot=1'
    const shot=async name=>{
      if(!process.argv[2]) return
      fs.mkdirSync(process.argv[2],{recursive:true})
      await p.screenshot({path:path.join(process.argv[2],name+'.png')})
    }
    async function load(){
      logs.length=0
      const t=Date.now()
      await p.goto(url,{waitUntil:'domcontentloaded'})
      await p.waitForFunction(()=>window.__dbg?.renderer)
      const gpu=await p.evaluate(()=>{
        const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
        return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      })
      console.log(gpu)
      assert(gpu && !/swiftshader|llvmpipe|warp|basic render/i.test(gpu))
      await p.waitForSelector('#loading.hidden',{timeout:120000})
      console.log(Date.now()-t,'ms',logs)
    }
    await load()
    assert(logs.some(l=>l.includes('网格任务')))
    assert.deepEqual(tracks,[])
    await p.click('#btnUpdates')
    assert.equal(await p.$eval('#updateLog article h2',el=>el.textContent),latest.title)
    // 点击手记也会解锁菜单音乐，下一次加载单独计数。
    await p.waitForFunction(()=>__dbg.audio.musicSys?.files.menu)
    assert.deepEqual(tracks,['menu'])
    tracks.length=0
    await shot('notes')
    await load()
    assert(logs.some(l=>l.includes('网格缓存命中')))
    assert.deepEqual(tracks,[])
    await p.evaluate(()=>document.querySelector('#updateLog[open]')?.close())
    await p.click('#btnOptions')
    await p.click('#btnSettings')
    await p.waitForSelector('#setAdaptive')
    assert.equal(await p.$eval('#setMusic',el=>el.value),'0.45')
    await p.waitForFunction(()=>__dbg.audio.musicSys?.files.menu)
    assert.deepEqual(tracks,['menu'])
    await shot('settings')
    await p.setViewport({width:844,height:390})
    await shot('settings-small')
    await p.setViewport({width:1366,height:768})
    const steps=await p.evaluate(()=>{
      const {adaptive:a,post,flashlight,settings,chunks,rayData,visibility}=__dbg
      const u=chunks.find(m=>!m.fineGeo.attributes.position.array)
      if(!u || rayData(u).idx.length!==u.fineGeo.index.count) throw Error('上传后的精细岩面查询失败')
      const record=[]
      function sample(t,n) {
        for(let k=0;k<n;k++) {
          const prev=a.level
          a.sample(t,60)
          if(prev!==a.level) record.push([a.level,post.w,flashlight.castShadow,post.rt.scat.width,a.detail])
        }
      }
      sample(1/20,430)
      sample(1/60,3600)
      if(settings.quality!=='high') throw Error('画质设置被改写')
      a.apply(6)
      __dbg.step(2)
      if(__dbg.renderer.getContext().getError()) throw Error('降级渲染失败')
      document.querySelector('#setAdaptive').click()
      sample(1/20,400)
      if(a.level || !flashlight.castShadow || settings.adaptive) throw Error('关闭自适应未恢复')
      const w=__dbg.world
      let far=0
      for(const line of w.tunnels.slice(0,6)) {
        const pt=new __dbg.THREE.Vector3().copy(line.pts[Math.floor(line.pts.length/2)])
        visibility.update(pt,false,1)
        far+=chunks.filter(m=>m.visible && m.farGeo && m.geometry===m.farGeo).length
        if(!chunks.some(m=>m.visible&&m.geometry===m.fineGeo&&m.worldSphere.distanceToPoint(pt)<12)) throw Error('隧道缺失')
        if(!chunks.some(m=>!m.visible && m.worldSphere.distanceToPoint(pt)<120)) throw Error('未剔除遮挡块')
      }
      if(!far) throw Error('未使用远景索引')
      visibility.update(__dbg.camera.position,false,1)
      return record
    })
    assert.deepEqual(steps.map(r=>r[0]),[1,2,3,4,5,6,5,4,3,2,1,0])
    // 第四档起清空阴影图，不能再切换 castShadow 触发所有受光材质重新编译。
    assert(steps.every(r=>r[2]) && steps[4][3]<steps[3][3] && steps[5][4]<1)
    assert(steps[0][1]>steps[1][1] && steps[1][1]>steps[2][1])
    // 从码头入水，让潜水逻辑驱动音乐。直接调 MusicSystem.update 会漏掉气源判断错误。
    await p.evaluate(()=>{
      document.querySelector('#setClose').click()
      const {Dock,beginDiving}=__dbg,d=__G.diver
      Dock.enter(0,false)
      const s=__dbg.shore
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      d.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if(__G.state!=='entering') throw Error('未入水')
      beginDiving()
      __dbg.tp(s.drop.x,-6,s.drop.z)
      __G.paused=false
    })
    assert.deepEqual(await p.evaluate(()=>{
      const {adaptive,flashlight,renderer,step}=__dbg
      step(3)
      const initial=renderer.info.programs.length
      const status=level=>{
        adaptive.apply(level); step(2)
        return [flashlight.castShadow,__dbg.shadowCleared,renderer.info.programs.length-initial]
      }
      return [status(4),status(0)]
    }),[[true,true,0],[true,false,0]],'停画和恢复投影都不应新增着色器')
    await p.waitForFunction(()=>__dbg.audio.musicSys.files.calm && __dbg.audio.musicSys.files.tense && __dbg.audio.musicSys.files.death)
    assert.deepEqual(tracks.sort(),['calm','death','menu','tense'])
    const playing=key=>p.waitForFunction(k=>{
      const m=__dbg.audio.musicSys,other=k==='calm'?'tense':'calm'
      return m.mode===k && m.srcs[k].some(src=>src.buffer===m.files[k]) &&
        m.pos(k)>.5 && m.fileGain[k].gain.value>.8 && m.fileGain[other].gain.value<.05
    },{},key)
    await playing('calm')
    await p.evaluate(()=>{
      const d=__G.diver
      d.tanks[d.active].bar=32
      if(d.bestBar<100) throw Error('缺少充足的备用气瓶')
    })
    await playing('tense')
    await p.evaluate(()=>{
      const d=__G.diver
      if(!d.switchToTank(d.tanks.findIndex(t=>t.gas==='air' && t.bar>100))) throw Error('换瓶失败')
    })
    await playing('calm')
    // 贴底扬起的泥沙不算险情，气快用完才算
    await p.evaluate(()=>{ __dbg.silt().vis=.48; __dbg.step(1); __dbg.silt().vis=0 })
    await new Promise(resolve=>setTimeout(resolve,1500))
    assert.equal(await p.evaluate(()=>__dbg.audio.musicSys.mode),'calm')
    await p.evaluate(()=>{ __G.diver.tanks[__G.diver.active].bar=32 })
    await playing('tense')
    await p.evaluate(()=>__dbg.audio.musicSys.startFree())
    await p.waitForFunction(()=>__dbg.audio.musicSys.files.free)
    assert.equal(tracks.length,5)
    // 同一存档改变洞壁采样精度，旧网格不可直接复用。
    await p.evaluateOnNewDocument(()=>{
      localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low',qualityV2:true,qualityAuto:false,music:0}))
    })
    await load()
    assert(logs.some(l=>l.includes('网格任务')))
    assert.equal(await p.evaluate(()=>__dbg.world.voxel),1.15)
    assert.equal(await p.evaluate(()=>__dbg.settings.music),0)
    assert.deepEqual(errors,[])
    console.log('手记、网格复用、精细岩面、连通性、自适应降级与恢复、按需配乐通过')
  } finally {
    await browser.close()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
