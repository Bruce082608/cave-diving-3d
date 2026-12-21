// node build.js && node tools/test_wrist.cjs [截图前缀] —— 抬腕时主灯光束跟着左手转开，放下后回正；表镜划痕不挡读数
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const puppeteer=require('puppeteer-core')
const shots=process.argv[2]

async function check(browser,touch) {
  const p=await (await browser.createBrowserContext()).newPage(), errors=[], name=touch?'phone':'desktop'
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{ if(m.type()==='error') errors.push(m.text().slice(0,300)) })
  await p.setViewport(touch?{width:844,height:390,hasTouch:true,isMobile:true}:{width:1280,height:800})
  await p.evaluateOnNewDocument(quality=>{
    localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality,qualityV2:true,qualityAuto:false,autoLevelV2:true}))
    localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify([{seed:2617,difficulty:'real',dives:2}]))
  },touch?'low':'high')
  await p.goto(pathToFileURL(path.join(__dirname,'../洞穴潜水.html')).href+'?debug&slot=1'+(touch?'&touch=1':''),{waitUntil:'domcontentloaded',timeout:90000})
  await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
  await p.waitForSelector('#loading.hidden',{timeout:120000})
  const gpu=await p.evaluate(()=>{ const g=__dbg.renderer.getContext(); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) })
  console.log(name,'WebGL:',gpu)
  assert(!/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
  await p.evaluate(()=>{
    window.requestAnimationFrame=()=>0
    const {Dock,beginDiving,THREE,camera,flashlight,dpvRig,U}=__dbg
    Dock.enter(0,false)
    const s=__dbg.shore, d=__G.diver
    d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y
    Dock.update(0); document.querySelector('#dockUse').click(); beginDiving(); __G.paused=false
    let spot
    for (const l of __G.lines.filter(l=>l.permanent!==false)) for (let i=2;i<l.pts.length-4 && !spot;i++) {
      const a=l.pts[i], b=l.pts[i+3]
      if (a.y<-25 && a.y>-45 && Math.abs(b.y-a.y)<2 && a.distanceTo(b)>4) spot=[a.x,a.y+.9,a.z,Math.atan2(a.x-b.x,a.z-b.z),-.08]
    }
    __dbg.tp(...spot)
    window.run=(n,watch)=>{
      __G.keys.Wrist=watch
      const track=[]
      for (let i=0;i<n;i++) {
        for (const t of d.tanks) t.bar=200
        d.vel.set(0,0,0); d.pos.set(spot[0],spot[1],spot[2]); d.yaw=spot[3]; d.pitch=spot[4]
        __dbg.step(1,1/60)
        track.push(look().beam[0])
      }
      return track
    }
    window.look=()=>{
      const q=camera.quaternion.clone().invert(), local=v=>v.applyQuaternion(q).toArray(), lens=dpvRig.userData.headLens
      return {beam:local(flashlight.target.position.clone().sub(flashlight.position).normalize()),
        water:local(U.uLDir.value.clone()),lamp:local(lens.getWorldDirection(new THREE.Vector3())),
        gap:lens.getWorldPosition(new THREE.Vector3()).distanceTo(flashlight.position),
        hull:local(dpvRig.getWorldDirection(new THREE.Vector3()).negate()),power:flashlight.intensity,exposure:__dbg.exposure}
    }
  })
  const run=(n,watch)=>p.evaluate((n,w)=>run(n,w),n,watch), look=()=>p.evaluate(()=>look())
  const shot=async id=>{ if(shots) await p.screenshot({path:shots+name+'-'+id+'.png'}) }
  const deg=(a,b)=>Math.acos(Math.min(1,a.reduce((s,v,i)=>s+v*b[i],0)))*180/Math.PI
  await run(80,false)
  const rest=await look()
  assert(rest.beam[2]<-.995,'放下手时照向正前方')
  for (const dpv of [false,true]) {
    if (dpv) {
      await p.evaluate(()=>{ const d=__G.diver; d.hasDpv=d.dpvOn=true; d.dpvBat=100 })
      await run(50,false)
      assert(await p.evaluate(()=>__G.diver.dpvHeld && __dbg.dpvRig.visible),'推进器在手')
    }
    const before=await look(), rise=await run(30,true), up=await look()
    console.log(name,dpv?'推进器':'徒手','偏转',deg(before.beam,up.beam).toFixed(1)+'°','灯头间距',up.gap.toFixed(3),'曝光',before.exposure.toFixed(2),up.exposure.toFixed(2))
    assert(deg(up.beam,up.lamp)<1 && deg(up.beam,up.water)<.1 && up.gap<.12,'光束从抬起的灯头沿灯头方向射出')
    assert(deg(before.beam,up.beam)>35 && deg(before.beam,up.beam)<55 && up.beam[0]>.6,'光束偏向右前方')
    assert(rise.every((x,i)=>!i || (x-rise[i-1]<.13 && x-rise[i-1]>-.04)),'偏转过程连续，没有跳变')
    assert(Math.abs(up.exposure-before.exposure)<.3,'抬腕不会让表盘忽明忽暗')
    if (dpv) assert(up.hull[2]<-.97,'推进器仍朝正前方')
    await shot(dpv?'dpv':'watch')
    const fall=await run(36,false), down=await look()
    assert(down.beam[2]<-.995 && fall.at(-1)<.05,'放下手后光束回正')
  }
  await p.evaluate(()=>{ __G.diver.light.mode='off' }); await run(40,true)
  assert.equal((await look()).power,0)
  await shot('dark')
  assert.deepEqual(errors,[])
  await p.close()
}
async function main() {
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]})
  try { await Promise.all([check(browser,false),check(browser,true)]); console.log('PASS: the lamp follows the raised hand, on foot, with the scooter and in the dark') }
  finally { await browser.close() }
}
main().catch(e=>{ console.error(e); process.exitCode=1 })
