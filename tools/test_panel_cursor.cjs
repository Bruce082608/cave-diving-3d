// node build.js && node tools/test_panel_cursor.cjs（Chrome + puppeteer-core）
// 不用 ?debug，它会禁用游戏的自动鼠标锁定。
const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const puppeteer = require('puppeteer-core')

async function run(browser) {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror',e=>{ errors.push(e.message); console.error(e) })
  await page.setViewport({width:1440,height:900})
  const url=pathToFileURL(path.join(__dirname,'../洞穴潜水.html'))
  await page.goto(url.href+'?seed=2617',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.__G?.world,{timeout:90000})
  const gpu=await page.evaluate(()=>{
    const gl=document.querySelector('#gl').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
  })
  console.log('WebGL:',gpu)
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
  await page.waitForSelector('#loading.hidden',{timeout:90000})
  await page.evaluate(()=>{
    window.changes=[]
    for (const event of ['pointerlockchange','fullscreenchange'])
      document.addEventListener(event,()=>changes.push(event))
  })
  const click=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:6000})
    await page.click(selector)
  }
  await click('#btnUpdates')
  await click('#notesClose')
  await click('#btnFull')
  await page.waitForFunction(()=>!!document.fullscreenElement)
  await click('#btnContinue')
  await click('#regionGo')
  await click('[data-diff=normal]')
  await click('#diffGo')
  await click('#btnKitGo')
  if (await page.$eval('#entryGuide',e=>e.checked)) await click('#entryGuide')
  await click('#btnLaunchDive')
  await page.waitForFunction(()=>document.pointerLockElement?.id==='gl')
  await page.keyboard.down('w')
  await page.waitForSelector('#dockUse[data-target=jump]',{timeout:10000})
  await page.keyboard.up('w')
  const key=k=>page.keyboard.press(k)
  await key('f')
  await page.waitForFunction(()=>__G.state==='diving')
  await page.mouse.move(720,450)
  const counts=await page.evaluate(()=>changes.slice())
  console.log('Entered dive:',counts)
  const check=async expected=>{
    assert.deepEqual(await page.evaluate(()=>[
      !!document.fullscreenElement,document.pointerLockElement?.id,__G.paused,
      __G.packOpen?'pack':__G.mapOpen?'map':'swim',document.querySelector('#panelCursor').hidden,
      changes
    ]),[true,'gl',false,expected,expected==='swim',counts])
  }
  for (let i=0;i<3;i++) {
    for (const [k,state] of [['Tab','pack'],['Tab','swim'],['m','map'],['m','swim']]) {
      await key(k)
      await check(state)
    }
  }

  // 移动真实锁定鼠标，以屏幕上的虚拟光标为参照定位。
  let mx=720,my=450
  const moveTo=async selector=>{
    const [dx,dy]=await page.evaluate(s=>{
      const a=document.querySelector(s).getBoundingClientRect()
      const b=document.getElementById('panelCursor').getBoundingClientRect()
      return [Math.round(a.x+a.width/2-b.x),Math.round(a.y+a.height/2-b.y)]
    },selector)
    await page.mouse.move(mx+=dx,my+=dy,{steps:4})
    assert(await page.$eval(selector,el=>el.classList.contains('panelHover')),selector)
  }
  const tap=async selector=>{
    await moveTo(selector)
    await page.mouse.down()
    await page.mouse.up()
  }
  await key('Tab')
  await moveTo('#btnTogglePri')
  assert(await page.$eval('#packTip',el=>!el.hidden))
  await tap('#btnTogglePri')
  assert.equal(await page.evaluate(()=>__G.diver.light.mode),'off')
  const slots=()=>page.$$eval('#packOverlay .quickSlot',els=>els.map(e=>e.dataset.quickKey))
  const before=await slots()
  await moveTo('#packOverlay .quickSlot[data-slot="0"]')
  await page.mouse.down()
  await moveTo('#packOverlay .quickSlot[data-slot="1"]')
  await page.mouse.up()
  const after=await slots()
  assert.deepEqual(after,[before[1],before[0],...before.slice(2)])
  const sticks=await page.evaluate(()=>__G.diver.glows)
  await moveTo('#packOverlay .packItem[data-type=glow]')
  for (let i=0;i<2;i++) { await page.mouse.down(); await page.mouse.up() }
  assert.equal(await page.evaluate(()=>__G.diver.glows),sticks-1)

  await key('m')
  await check('map')
  await tap('#btnMap3D')
  assert(await page.$eval('#mapCanvas',el=>el.classList.contains('mode3d')))
  await moveTo('#mapCanvas')
  const image=()=>page.$eval('#mapCanvas',el=>el.toDataURL())
  const a=await image()
  await page.mouse.down()
  await page.mouse.move(mx+=84,my+=32,{steps:5})
  assert(await page.$eval('#mapCanvas',el=>el.classList.contains('dragging')))
  await page.mouse.up()
  const b=await image()
  assert(a!==b)
  await page.mouse.wheel({deltaY:-100})
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  assert(b!==await image())
  await tap('#btnMapClose')
  await check('swim')
  await key('m')
  await key('Tab')
  await check('pack')
  await tap('#packCloseBtn')
  await check('swim')
  // Dragging out of the virtual panel must hand control to the modal and then back to the game.
  await key('Tab')
  await moveTo('#packOverlay .packItem[data-type=bat]')
  const inv=await page.evaluate(()=>__G.diver.inv.length)
  await page.mouse.down()
  await page.mouse.move(mx-=1600,my-=960,{steps:6})
  await page.mouse.up()
  await page.waitForFunction(()=>!document.pointerLockElement && document.querySelector('#stationConfirm[open]'),{timeout:4000})
  await click('#confirmNo')
  await page.waitForFunction(()=>__G.packOpen && !document.querySelector('#stationConfirm').open)
  assert.equal(await page.evaluate(()=>__G.diver.inv.length),inv)
  await click('#packCloseBtn')
  await page.waitForFunction(()=>!__G.packOpen && document.pointerLockElement?.id==='gl')
  // 浏览器或系统主动解锁时，撤掉虚拟光标，恢复面板原生鼠标操作。
  await key('Tab')
  await page.evaluate(()=>document.exitPointerLock())
  await page.waitForFunction(()=>!document.pointerLockElement && document.querySelector('#panelCursor').hidden)
  await click('#packCloseBtn')
  await page.waitForFunction(()=>!__G.packOpen && document.pointerLockElement?.id==='gl')
  assert.deepEqual(errors,[])
  console.log('PASS: fullscreen / pointer lock unchanged, keyboard, tooltips, equipment, quick slots, map orbit and zoom')
}
;(async()=>{
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  })
  try { await run(browser) } finally { await browser.close() }
})().catch(e=>{ console.error(e); process.exitCode=1 })
