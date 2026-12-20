// node build.js && node tools/test_ccr_pack.cjs
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const path=require('node:path')
const puppeteer=require('puppeteer-core')

async function main() {
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  })
  try {
    const p=await browser.newPage(), errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})))
    await p.goto(pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug&seed=2617')
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000})
    const gpu=await p.evaluate(()=>{
      const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
      return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    })
    console.log('WebGL:',gpu)
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
    await p.waitForSelector('#loading.hidden',{timeout:90000})
    const issue=require('./updates.cjs').archive()[0]
    await p.click('#btnUpdates')
    assert.equal(await p.$eval('#updateLog[open] article h2',e=>e.textContent),issue.title)
    assert(await p.$eval('#updateLog article',(e,body)=>e.textContent.includes(body),issue.items[0][1]))
    await p.click('#notesClose')
    await p.evaluate(()=>{
      const {Dock,setDifficulty}=__dbg
      setDifficulty('casual',true)
      Dock.enter(0,false)
      const s=__dbg.shore
      Object.assign(__G.loadout,{ccr:1,dpv:0,stage:1,bat:1})
      __G.loadoutGrid=null
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      __G.diver.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      if (__G.state!=='entering') throw Error('入水失败')
      __dbg.beginDiving()
      __dbg.tp(s.drop.x,-9,s.drop.z)
      const draw=CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText=function(text,...args) {
        if (String(text).startsWith('吸收罐 ')) window.dial=text
        return draw.call(this,text,...args)
      }
      __G.keys={fwd:true,boost:true}
    })
    const read=()=>p.evaluate(()=>({
      scrub:__G.diver.loop.scrub,dial:window.dial,
      pack:__G.packOpen && document.querySelector('#packOverlay [data-live="supplies"]').textContent
    }))
    await p.waitForFunction(()=>__G.diver.exert>.55 && window.dial)
    const before=await read()
    await p.keyboard.press('Tab')
    await p.waitForFunction(()=>__G.packOpen && __G.diver.exert<.25)
    const open=await read()
    await p.keyboard.press('Tab')
    await p.evaluate(()=>{ __G.keys={fwd:true,boost:true} })
    await p.waitForFunction(()=>!__G.packOpen && __G.diver.exert>.55)
    const after=await read()
    console.log({before,open,after})
    assert(before.scrub>open.scrub && open.scrub>after.scrub)
    assert.equal(open.pack,open.dial)
    for (const s of [before,open,after]) assert.equal(s.dial,'吸收罐 余'+Math.floor(s.scrub)+'′')
    await p.keyboard.press('Tab')
    await p.waitForSelector('#packOverlay .packItem[data-type=bat]',{visible:true})
    const discard=async()=>{
      const target=await p.$('#packOverlay .packItem[data-type=bat]')
      const {x,y,width,height}=await target.boundingBox()
      await p.mouse.move(x+width/2,y+height/2)
      await p.mouse.down()
      await p.mouse.move(3,3,{steps:5})
      await p.mouse.up()
      await p.waitForSelector('#stationConfirm[open]',{timeout:4000})
    }
    const count=()=>p.evaluate(()=>__G.diver.inv.length)
    const initial=await count()
    await discard()
    const pending=await read()
    await new Promise(r=>setTimeout(r,280))
    assert.equal((await read()).scrub,pending.scrub)
    await p.keyboard.press('Escape')
    await p.waitForFunction(t=>__G.diver.loop.scrub<t,{},pending.scrub)
    assert.equal(await count(),initial)
    await discard()
    await p.click('#confirmYes')
    await p.waitForFunction(n=>__G.diver.inv.length===n-1,{},initial)
    await p.keyboard.press('Tab')
    await p.waitForFunction(()=>!__G.packOpen)
    console.log('First discard, cancel, and remaining equipment verified')
    if (process.env.CAVE_SHOTS) {
      await p.evaluate(()=>__dbg.surfaceCard(__G.world.cenotes[0],''))
      for(const [width,height] of [[1440,810],[844,390],[667,375]]) {
        await p.setViewport({width,height})
        await new Promise(r=>setTimeout(r,420))
        await p.screenshot({path:path.join(process.env.CAVE_SHOTS,'surface'+width+'.png')})
      }
    }
    assert.deepEqual(errors,[])
  } finally { await browser.close() }
}
main().catch(e=>{console.error(e);process.exitCode=1})
