// node build.js && node tools/test_coop_capacity.cjs [lan]
const assert=require('node:assert/strict')
const {once}=require('node:events')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')
const {LanRoom}=require('../desktop/lan.cjs')
const {archive}=require('./updates.cjs')
const lan=process.argv.includes('lan')

// 用真实 TCP 房间代替 Electron 主进程，刷新时保留连接。
async function bridge(page,rooms) {
  const room=new LanRoom(msg=>page.evaluate(e=>window.receiveRoom?.(e),msg).catch(()=>{}))
  rooms.push(room)
  await page.exposeFunction('roomCall',(method,...args)=>{
    if (method==='status') return {roomsReady:true,room:room.room}
    return room[method](...args)
  })
  await page.evaluateOnNewDocument(()=>{
    window.caveNet={
      status:()=>roomCall('status'), browse:async()=>{},
      create:meta=>roomCall('open','',meta), join:(code,name)=>roomCall('open',code,{name}),
      onEvent:fn=>{window.receiveRoom=fn}, send:(to,m)=>roomCall('send',to,m),
      meta:m=>roomCall('setMeta',m), started:()=>roomCall('setMeta',{started:true}),
      leave:()=>roomCall('close')
    }
  })
}
async function loaded(p) {
  await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
  const gpu=await p.evaluate(()=>{
    const gl=__dbg.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
  })
  console.log('WebGL:',gpu)
  assert(gpu && !/swiftshader|llvmpipe|warp|basic render/i.test(gpu))
  await p.waitForSelector('#loading.hidden',{timeout:90000})
}

async function test() {
  const server=start({port:0}), rooms=[], errors=[]
  let browser,pages=[]
  try {
    await once(server,'listening')
    browser=await puppeteer.launch({
      ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
      args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',
        ...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]
    })
    pages=await Promise.all([0,1,2].map(async i=>{
      const p=await (await browser.createBrowserContext()).newPage()
      p.on('pageerror',e=>{ console.error(e); errors.push(e.message) })
      await p.setViewport({width:1280,height:800})
      if (lan) await bridge(p,rooms)
      else await p.evaluateOnNewDocument(()=>{
        window.hubs=0
        window.WebSocket=class extends WebSocket {
          send(s) {
            if (s.includes('"type":"hello"')) {window.hubs++; window.hub=this}
            super.send(s)
          }
        }
      })
      await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})))
      await p.goto('http://127.0.0.1:'+server.address().port+'/?debug&seed='+(2617+i),{waitUntil:'domcontentloaded'})
      await loaded(p)
      await p.click('#btnUpdates')
      assert.equal(await p.$eval('#updateLog[open] article h2',e=>e.textContent),archive()[0].title)
      await p.click('#notesClose')
      await p.click('#btnCoop')
      await p.waitForSelector('#coopHome',{visible:true})
      return p
    }))
    const [host,guest,late]=pages, initial=[host,guest]
    if (!lan) {
      await guest.waitForFunction(()=>window.hubs===1 && document.querySelector('.sharedWorld'))
      await guest.evaluate(()=>{
        // 模拟网络切换后常驻连接一直 OPEN 但收不到消息。
        hub.onmessage=()=>{}
        dispatchEvent(new Event('online'))
      })
      await guest.waitForFunction(()=>window.hubs===2 && document.querySelector('.sharedWorld'),{timeout:14000})
      console.log('PASS stale lobby socket replaced')
    }
    assert.equal(await host.$eval('#coopCapacity',e=>e.value),'4')
    await host.select('#coopCapacity','3')
    await host.click('#coopPrivate')
    await host.click('#coopLan')
    await host.waitForSelector('#coopReady',{visible:true})
    const code=await host.$eval('#coopId',e=>e.value)
    const join=async p=>{
      if (!lan && p===guest) {
        const full=Array.from(code,c=>String.fromCharCode(c.charCodeAt(0)+0xfee0)).join('')
        await p.focus('#coopCode')
        await p.keyboard.sendCharacter(full.slice(0,4)+' — '+full.slice(4))
      } else await p.type('#coopCode',code)
      await p.click('#coopJoin')
    }
    await join(guest)
    for (const p of initial) {
      await p.waitForFunction(()=>document.querySelector('#coopCount').textContent==='2/3 人')
      assert.equal(await p.$$eval('#coopSeats>div',rows=>rows.length),3)
      await p.click('#coopReady')
    }
    await host.waitForSelector('#coopGo:enabled')
    const nav=p=>p.waitForNavigation({waitUntil:'domcontentloaded',timeout:90000}).then(()=>loaded(p))
    const together=(group,n)=>Promise.all(group.map(p=>p.waitForFunction(n=>
      __G.state==='shore' && __G.coop.peers.size===n && __G.coop.trip.ids.length===n &&
      document.querySelector('#coopTeam header b')?.textContent===n+' / 3 人',
      {timeout:30000},n)))
    await Promise.all([nav(host),nav(guest),host.click('#coopGo')])
    await together(initial,2)
    console.log('PASS: two started without waiting for third')
    await Promise.all([nav(late),join(late)])
    await together(pages,3)
    for (const p of pages) {
      assert.equal(await p.evaluate(()=>__G.world.seed),2617)
      await p.waitForFunction(()=>__dbg.scene.children.filter(o=>o.name==='RemoteDiver' && o.visible).length===2)
    }
    assert(await late.evaluate(()=>__G.coop.trip.refill))
    assert.deepEqual(errors,[])
    console.log('PASS',lan?'LAN':'Web','private room, third joined by code, all see two other divers')
  } catch(err) {
    for(const p of pages) console.error(await p.evaluate(()=>[window.__G?.state,document.querySelector('#coopError')?.textContent,
      document.querySelector('#coopTeam header')?.textContent,__dbg.Coop.room?.members.length,__dbg.Coop.trip?.ids.length]))
    throw err
  } finally {
    rooms.forEach(r=>r.close())
    await browser?.close()
    server.close()
  }
}
test().catch(e=>{console.error(e);process.exitCode=1})
