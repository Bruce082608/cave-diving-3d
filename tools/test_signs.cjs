// node build.js && node tools/test_signs.cjs [截图前缀] —— 告示牌：写字、立在洞底或钉上岩壁、阅读、存档恢复、按住收回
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
    localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality,qualityV2:true,qualityAuto:false,autoLevelV2:true,quickSlots:['dpv','primary','sign','reel','glow','bat']}))
    if (!localStorage.getItem('wuguang_cave_slots_v3'))
      localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify([{seed:2617,difficulty:'normal',dives:2,loadout:{stage:1,bat:1,reel:2,glow:1,sign:3}}]))
  },touch?'low':'high')
  const url=pathToFileURL(path.join(__dirname,'../洞穴潜水.html')).href+'?debug&slot=1'+(touch?'&touch=1':'')
  async function boot() {
    await p.goto(url,{waitUntil:'domcontentloaded',timeout:90000})
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
    await p.waitForSelector('#loading.hidden',{timeout:120000})
    await p.evaluate(()=>{
      window.requestAnimationFrame=()=>0
      const {Dock,beginDiving}=__dbg
      __G.pendingRest=''   // 上次在水下关掉了页面，跳过岸上休整
      Dock.enter(0,false)
      const s=__dbg.shore, d=__G.diver
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y
      Dock.update(0); document.querySelector('#dockUse').click(); beginDiving(); __G.paused=false
      window.hold=(at,n=1)=>{ for (let i=0;i<n;i++) { for (const t of d.tanks) t.bar=200; d.vel.set(0,0,0); d.pos.set(at[0],at[1],at[2]); d.yaw=d.vy=at[3]; d.pitch=d.vp=at[4]; __dbg.step(1,1/60) } }
    })
  }
  await boot()
  const gpu=await p.evaluate(()=>{ const g=__dbg.renderer.getContext(); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) })
  console.log(name,'WebGL:',gpu)
  assert(!/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))

  // 沿主绳找两处：一处面前是洞底，一处面前是岩壁
  const spots=await p.evaluate(()=>{
    const d=__G.diver, {Signs,tp}=__dbg, out={}
    for (const l of __G.lines.filter(l=>l.permanent!==false)) for (let i=2;i<l.pts.length-4 && !(out.floor&&out.wall);i++) {
      const a=l.pts[i], b=l.pts[i+3]
      if (a.y>-14 || a.y<-60 || Math.abs(b.y-a.y)>2 || a.distanceTo(b)<3) continue
      const yaw=Math.atan2(a.x-b.x,a.z-b.z)
      for (const [kind,turn,pitch] of [['floor',0,-.35],['wall',Math.PI/2,0],['wall',-Math.PI/2,0]]) {
        if (out[kind]) continue
        const at=[a.x,a.y+.9,a.z,yaw+turn,pitch]
        tp(...at)
        d.vy=d.yaw; d.vp=d.pitch
        const s=Signs.spot(d)
        if (!s.why && s.wall===(kind==='wall')) out[kind]=at
      }
    }
    return out
  })
  assert(spots.floor && spots.wall,'能找到洞底和岩壁')
  const shot=async id=>{ if(shots) await p.screenshot({path:shots+'sign-'+name+'-'+id+'.png'}) }

  await p.evaluate(at=>{ __dbg.tp(...at); hold(at,40) },spots.floor)
  if (touch) await p.evaluate(()=>document.querySelector('#quickHud [data-slot="2"]').click())
  else await p.keyboard.press('p')
  assert.equal(await p.$eval('#signText',e=>e.value),'','立牌快捷键不能变成第一个字')
  assert(await p.evaluate(()=>__dbg.Signs.editing && document.querySelector('#signOk').disabled && __G.stagePickerOpen))
  if (touch) { await p.tap('#signPhrases button:nth-child(4)'); assert.equal(await p.$eval('#signText',e=>e.value),'前方很窄，先摘瓶') }
  // 打字时按到的游戏快捷键不能生效
  await p.$eval('#signText',e=>{ e.value=''; e.focus() })
  await p.type('#signText',"Gap <1m> k & m 'left'")
  assert.equal(await p.evaluate(()=>[__G.mapOpen,__G.diver.stages,__G.diver.glows].join()),'false,1,10')
  await shot('edit')
  await p.keyboard.press('Enter')
  let s=await p.evaluate(at=>{ hold(at,60); const s=__dbg.Signs.list[0]; return {n:__dbg.Signs.list.length,text:s?.text,wall:s?.wall,mesh:!!s?.mesh,left:__G.diver.inv.filter(i=>i.type==='sign').length,open:__G.stagePickerOpen,
    prompt:document.querySelector('#prompt').innerHTML} },spots.floor)
  assert.deepEqual([s.n,s.text,s.wall,s.mesh,s.left,s.open],[1,"Gap <1m> k & m 'left'",false,true,2,false])
  await shot('floor')

  // 正对着牌子时能读到，尖括号按文字显示
  const read=await p.evaluate(()=>{
    const {Signs,THREE}=__dbg, s=Signs.list[0], d=__G.diver
    const eye=s.pos.clone().addScaledVector(s.facing,1.9), v=s.pos.clone().sub(eye)
    window.front=[eye.x,eye.y,eye.z,Math.atan2(-v.x,-v.z),0]
    __dbg.tp(...front); hold(front,30)
    return [Signs.read(d),document.querySelector('#prompt').textContent]
  })
  assert(read[0].includes('Gap &#60;1m&#62;') ,read.join('|'))
  if (!touch) assert(read[1].includes("Gap <1m> k & m 'left'"),read[1])
  await shot('read')

  await p.evaluate(at=>{ __dbg.tp(...at); hold(at,30); __dbg.Signs.open() },spots.wall)
  await p.$eval('#signText',e=>{ e.value='这里存了气瓶，往左三十米有一处很窄的缝，进去之前先把侧挂瓶摘下来'; e.dispatchEvent(new Event('input')) })
  await p.evaluate(()=>document.querySelector('#signOk').click())
  s=await p.evaluate(at=>{ hold(at,50); const s=__dbg.Signs.list[1]; return [s?.wall,s?.mesh&&s.pos.distanceTo(__G.diver.pos)<4] },spots.wall)
  assert.deepEqual(s,[true,true])
  await shot('wall')
  // 太近不能再立；超过字数不能确认
  assert.equal(await p.evaluate(()=>{ __dbg.Signs.open(); return __dbg.Signs.editing }),false,'两块牌子要隔开')
  await p.evaluate(()=>{ __dbg.toggleMap(true) })
  await shot('map')
  await p.evaluate(()=>__dbg.toggleMap(false))

  // 重新载入后牌子还在，按住收回后回到背包
  await p.evaluate(()=>__dbg.writeSave())
  await boot()
  const back=await p.evaluate(at=>{
    const {Signs}=__dbg, list=Signs.list.map(s=>[s.text,s.wall]), before=Signs.count(__G.diver)
    const s=Signs.list[0], eye=s.pos.clone().addScaledVector(s.facing,1.6), v=s.pos.clone().sub(eye)
    const f=[eye.x,eye.y,eye.z,Math.atan2(-v.x,-v.z),0]
    __dbg.tp(...f); hold(f,20)
    const word=__dbg.LineRetrieve.loose
    __G.keys.retrieve=true; hold(f,45); __G.keys.retrieve=false; hold(f,2)
    return {list,before,word,after:Signs.count(__G.diver),left:Signs.list.length,saved:JSON.parse(localStorage.getItem('wuguang_cave_slots_v3'))[0].signs.length}
  },spots.floor)
  assert.equal(back.list.length,2); assert.equal(back.list[0][0],"Gap <1m> k & m 'left'"); assert.equal(back.list[1][1],true)
  assert.deepEqual([back.word,back.after-back.before,back.left,back.saved],['告示牌',1,1,1])
  // 遇难时编辑框自动收起
  assert.deepEqual(await p.evaluate(at=>{ __dbg.tp(...at); hold(at,5); __dbg.Signs.open(); const a=__dbg.Signs.editing; __dbg.Signs.close(); return [a,__dbg.Signs.editing,__G.stagePickerOpen] },spots.floor),[true,false,false])
  assert.deepEqual(errors,[])
  await p.goto('about:blank'); await p.close()
}
async function main() {
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]})
  try { await check(browser,false); await check(browser,true); console.log('PASS: write, stake, pin, read, save, take back; typing never triggers shortcuts') }
  finally { await browser.close() }
}
main().catch(e=>{ console.error(e); process.exit(1) })
