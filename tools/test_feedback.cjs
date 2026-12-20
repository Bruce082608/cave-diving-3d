// node build.js && node tools/test_feedback.cjs
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {mkdtempSync,readFileSync,rmSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const puppeteer=require('puppeteer-core')
const {WebSocket}=require('ws')
const {start}=require('../server/rooms.cjs')
async function test() {
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  })
  const feedbackDir=mkdtempSync(join(tmpdir(),'cave-feedback-'))
  const server=start({port:0,feedbackDir}), errors=[], hosts=[]
  const shot=async(p,name)=>{
    if (process.env.CAVE_SHOTS) await p.screenshot({path:process.env.CAVE_SHOTS+name+'.png'})
  }
  try {
    await once(server,'listening')
    const origin='http://127.0.0.1:'+server.address().port
    for (const [room,name,difficulty] of [
      ['沿绳找出口','林深','normal'],['水下摄影小队','水獭','casual'],['第一次洞潜','小岛','casual'],
      ['深井测绘','阿澄','real'],['一起探索支洞','浮标','normal'],['练习铺绳','蓝鲸','normal']
    ]) {
      const socket=new WebSocket(origin.replace('http:','ws:')+'/coop',{origin})
      hosts.push(socket)
      await once(socket,'open')
      socket.send(JSON.stringify({type:'create',room,name,difficulty,public:true}))
    }
    const [a,b]=await Promise.all([false,true].map(async touch=>{
      const p=await (await browser.createBrowserContext()).newPage()
      p.setDefaultTimeout(16000)
      p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
      await p.setViewport(touch?{width:844,height:390,hasTouch:true}:{width:1280,height:800})
      await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})))
      await p.goto(origin+'/?debug&seed=2617',{waitUntil:'domcontentloaded',timeout:90000})
      await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000})
      const gpu=await p.evaluate(()=>{
        const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info')
        return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
      })
      console.log('WebGL:',gpu)
      assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
      await p.waitForSelector('#loading.hidden',{timeout:90000})
      if (!touch) {
        await p.click('#btnUpdates')
        assert.equal(await p.$eval('#updateLog[open] article h2',e=>e.textContent),require('./updates.cjs').archive()[0].title)
        await p.click('#notesClose')
      }
      await shot(p,'menu'+p.viewport().width)
      assert.equal(await p.$eval('#btnFeedback',el=>el.textContent.trim()),'反馈信箱')
      assert(await p.$eval('#btnFeedback',el=>{
        const icon=getComputedStyle(el,'::before')
        return icon.backgroundImage.startsWith('url(') && parseFloat(icon.width)>=50
      }))
      assert(await p.$eval('#btnCoop',el=>el.innerText.trim().startsWith('联机模式')))
      await p.click('#btnCoop')
      await p.waitForSelector('#coopDialog[open]')
      assert.equal(await p.$eval('#coopTitle',el=>el.textContent),'联机模式')
      await p.waitForFunction(()=>document.querySelectorAll('#lobbyList button:not(.sharedWorld)').length===6)
      assert(await p.$eval('#lobbyList',el=>el.clientHeight>=el.querySelector('button').offsetHeight*2))
      await shot(p,'radio'+p.viewport().width)
      await p.click('#coopBack')
      await p.waitForSelector('#coopDialog:not([open])')
      await p.click('#btnFeedback')
      await p.waitForSelector('#feedbackDialog[open]')
      await p.waitForFunction(()=>document.querySelector('#mailPosts').children.length)
      return p
    }))
    await a.click('#mailAuth')
    await a.$eval('#mailKey',(el,key)=>{el.value=key},readFileSync(join(feedbackDir,'author.key'),'utf8').trim())
    await a.click('#mailLogin button')
    await a.waitForFunction(()=>document.querySelector('#mailAuth').textContent==='退出作者' && !document.querySelector('#mailAuth').disabled)
    await a.keyboard.press('Escape')
    await a.waitForSelector('#feedbackDialog:not([open])')
    const message='潜水时能不能在地图上标出我放的气瓶？'
    await b.select('#mailKind','idea')
    await b.type('#mailBody',message)
    await b.click('#mailSend')
    await b.waitForSelector('#mailPosts article')
    await a.waitForSelector('#btnFeedback.hasMail')
    await shot(a,'unread')
    await a.click('#btnFeedback')
    await a.waitForSelector('#mailPosts article button')
    assert.equal(await a.$eval('#mailPosts article p',e=>e.textContent),message)
    await a.click('#mailPosts article button')
    await a.type('#mailBody','收到！我会看看怎么让地图标记更好辨认。')
    await a.click('#mailSend')
    await b.waitForSelector('#mailPosts blockquote')
    await a.waitForSelector('#mailPosts blockquote')
    assert(await a.$eval('#mailPosts blockquote',el=>getComputedStyle(el).borderLeftWidth==='0px'))
    assert(!await b.$('#mailPosts article button'))
    await shot(a,'post')
    await shot(b,'postTouch')
    await a.click('#mailPosts article button')
    await a.type('#mailBody','<b>测试</b>')
    await a.click('#mailSend')
    await b.waitForFunction(()=>document.querySelector('#mailPosts blockquote p')?.textContent.includes('<b>测试</b>'))
    assert(!await b.$('#mailPosts blockquote p b'))
    await b.setViewport({width:600,height:360,hasTouch:true})
    await shot(b,'postPhone')
    await b.tap('#mailSwitch')
    await b.waitForSelector('#mailBody',{visible:true})
    await shot(b,'postWrite')
    await b.tap('#mailClose')
    await shot(b,'menu600')
    await b.setViewport({width:568,height:320,hasTouch:true})
    await b.$eval('#btnFull span',el=>el.textContent='退出全屏')
    await b.$eval('#btnSurvey',el=>el.textContent=el.textContent.replace(/[\d.]+%$/,'100.0%'))
    await b.waitForFunction(frame=>__dbg.renderer.info.render.frame>frame,{},await b.evaluate(()=>__dbg.renderer.info.render.frame))
    await shot(b,'menu568')
    const envelope=await b.$eval('#btnFeedback',el=>{
      const r=el.getBoundingClientRect()
      return {x:r.x+r.width/2,y:r.y+12,bottom:r.bottom,right:r.right,map:document.querySelector('.holoBtns').getBoundingClientRect().left}
    })
    assert(envelope.bottom<=320 && envelope.right<=envelope.map,JSON.stringify(envelope))
    await b.touchscreen.tap(envelope.x,envelope.y)
    await b.waitForSelector('#feedbackDialog[open]')
    await b.tap('#mailClose')
    await b.setViewport({width:844,height:390,hasTouch:true})
    await b.tap('#btnFeedback')
    await b.waitForSelector('#feedbackDialog[open]')
    await a.click('#mailPosts article button:last-of-type')
    await a.click('#confirmYes')
    await b.waitForSelector('#mailPosts article',{hidden:true})
    await a.click('#mailClose')
    await a.evaluate(()=>{
      const {Dock,beginDiving,shore:s}=__dbg
      Dock.enter(0,false)
      const d=__G.diver
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV)
      d.pos.y=s.stand.y
      Dock.update(0)
      document.querySelector('#dockUse').click()
      beginDiving()
    })
    await a.keyboard.press('Escape')
    await a.waitForSelector('#btnPFeedback',{visible:true})
    await a.waitForFunction(()=>document.querySelector('.wristShell').getAnimations().every(x=>x.playState==='finished'))
    await shot(a,'pause')
    await a.click('#btnPFeedback')
    await a.waitForSelector('#feedbackDialog[open]')
    await a.type('#mailBody','wasd')
    await a.keyboard.press('Escape')
    await a.waitForSelector('#feedbackDialog:not([open])')
    assert(await a.evaluate(()=>__G.paused && __G.state==='diving'))
    assert.deepEqual(errors,[])
    console.log('PASS updates, lobby, author notification, public feedback/reply/hide, landscape, Esc')
  } finally {
    await browser.close()
    hosts.forEach(socket=>socket.terminate())
    server.closeAllConnections()
    await new Promise(resolve=>server.close(resolve))
    rmSync(feedbackDir,{recursive:true,force:true})
  }
}
test().catch(e=>{console.error(e);process.exitCode=1})
