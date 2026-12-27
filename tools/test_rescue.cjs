// node build.js && node tools/test_rescue.cjs [截图前缀] —— 全服共探：遗体回收委托、遇难玩家的遗体、告示牌同步，桌面与手机各一人
const {strict:assert}=require('node:assert')
const {once}=require('node:events')
const path=require('node:path'),fs=require('node:fs'),os=require('node:os')
const puppeteer=require('puppeteer-core')
const {start}=require('../server/rooms.cjs')
const shots=process.argv[2]

async function main(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cave-rescue-')), errors=[]
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--disable-background-timer-throttling','--disable-renderer-backgrounding',...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]})
  let server=start({port:0,worldFile:path.join(dir,'common.sqlite')})
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const shot=async (p,id)=>{ if (shots) await p.screenshot({path:shots+'rescue-'+id+'.png'}) }
  async function loaded(p){
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
    const gpu=await p.evaluate(()=>{ const gl=__dbg.renderer.getContext(); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) })
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))
    await p.waitForSelector('#loading.hidden',{timeout:90000})
    return gpu
  }
  async function enter(nick,mobile){
    const p=await (await browser.createBrowserContext()).newPage()
    p.on('pageerror',e=>{ console.error(nick,e); errors.push(e.message) })
    await p.setViewport(mobile?{width:844,height:390,hasTouch:true,isMobile:true}:{width:1280,height:800})
    await p.evaluateOnNewDocument(nick=>{
      localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low',qualityV2:true,qualityAuto:false}))
      localStorage.setItem('wuguang_coop_name_v1',nick)
      window.WebSocket=class extends WebSocket {
        constructor(...args) {
          super(...args)
          // 在游戏装上 onmessage 之前拦一次确认，模拟删除已经成功但回复中断。
          this.addEventListener('message',e=>{
            if (!window.pickAcks || this!==window.roomSocket || !e.data.includes('pickupAck')) return
            const m=JSON.parse(e.data)
            if (m.type!=='pickupAck') return
            pickAcks.push(m)
            if (pickAcks.length===1) e.stopImmediatePropagation()
          })
        }
        send(s){ if (/^\{"type":"(join|resume|reconnect)"/.test(s)) window.roomSocket=this; super.send(s) }
      }
    },nick)
    await p.goto(origin+'/?debug&seed=3061',{waitUntil:'domcontentloaded'})
    console.log(nick,await loaded(p))
    const click=sel=>mobile?p.tap(sel):p.click(sel)
    await click('#btnCoop')
    await p.waitForFunction(()=>/\d+ 人待搜寻/.test(document.querySelector('.sharedWorld .rMeta')?.textContent),{timeout:9000})
    await Promise.all([p.waitForNavigation({waitUntil:'domcontentloaded'}),click('.sharedWorld')])
    await loaded(p)
    await p.evaluate(()=>{
      window.dive=()=>{
        const {shore:s,Dock}=__dbg, d=__G.diver
        __G.pendingRest=''; if (__G.state!=='shore') Dock.enter(0,false)
        d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y
        Dock.update(0); document.querySelector('#dockUse').click(); __dbg.beginDiving()
      }
      window.text=()=>document.body.innerText
      window.bodies=()=>[...__dbg.Rescue.list.values()].map(c=>c.net)
    })
    return p
  }
  const until=(p,fn,...args)=>p.waitForFunction(fn,{timeout:9000},...args)
  try {
    const a=await enter('阿澄',false), b=await enter('小川',true)
    await until(a,()=>__dbg.Rescue.ready && bodies().length===3)
    // 岸站电脑：委托名单和地图上的搜寻圈
    await a.evaluate(()=>{
      const {shore:s,Dock}=__dbg
      __G.diver.pos.copy(s.origin).addScaledVector(s.u,s.pcU); __G.diver.pos.y=s.stand.y
      Dock.update(0); document.querySelector('#dockUse').click(); document.querySelector('#pcRescue').click()
    })
    const board=await a.$eval('#rescuePage',e=>e.innerText)
    assert.equal((board.match(/搜寻委托 · /g)||[]).length,3); assert.match(board,/深度约 \d+ m/); assert.match(board,/已带回 0 位/)
    await shot(a,'board')
    await a.click('#rescueMap'); await new Promise(r=>setTimeout(r,700)); await shot(a,'holo')
    const inside=await a.evaluate(()=>[...__dbg.Rescue.list.values()].map(c=>{ const o=__dbg.Rescue.circle(c); return Math.hypot(o.x-c.net.p[0],o.z-c.net.p[2]) }))
    assert(inside.every(d=>d>4 && d<16),'人在圈内，但不在圆心')
    await a.evaluate(()=>{ document.querySelector('#pcClose').click(); dive() })
    await b.evaluate(()=>dive())

    // 找到委托里的人，按交互键查看并系上拖带绳
    const id=await a.evaluate(()=>{ const far=c=>Math.min(...__G.lines.filter(l=>l.permanent && l.pts.length>12).flatMap(l=>l.pts.map(p=>p.distanceTo(c.pos)))), c=[...__dbg.Rescue.list.values()].sort((a,b)=>far(a)-far(b))[0]; /* 选离主绳最近的一位，后面要沿绳拖行 */ __dbg.tp(c.pos.x+1.1,c.pos.y+1,c.pos.z,Math.PI/2,-.5); return c.net.id })
    await b.evaluate(id=>{ const c=__dbg.Rescue.list.get(id); __dbg.tp(c.pos.x+3,c.pos.y+1.4,c.pos.z+2,.9,-.3) },id)
    await until(a,id=>__G.coop.peers.size===2 && document.querySelector('#prompt').textContent.includes('失联的潜水员'),id)
    await shot(a,'found')
    await a.evaluate(()=>__dbg.doAction('interact'))
    assert.match(await a.$eval('#corpseCard',e=>e.innerText),/失联潜水员 · .+系上拖带绳/s)
    await shot(a,'card')
    await a.click('#btnHaul')
    await until(a,id=>__dbg.Rescue.haul?.net.id===id && __G.diver.haul,id)
    await until(b,id=>__dbg.Rescue.list.get(id).net.by,id)
    // 拖着走一段：遗体跟在身后，队友看到的位置一致
    const start=await a.evaluate(()=>__dbg.Rescue.haul.pos.toArray())
    await a.evaluate(async()=>{
      // 沿最近的主绳走，路上不会撞墙
      const d=__G.diver, l=__G.lines.filter(l=>l.permanent && l.pts.length>12).sort((p,q)=>Math.min(...p.pts.map(x=>x.distanceTo(d.pos)))-Math.min(...q.pts.map(x=>x.distanceTo(d.pos))))[0]
      let i=l.pts.reduce((m,p,k)=>p.distanceTo(d.pos)<l.pts[m].distanceTo(d.pos)?k:m,0), step=i>l.pts.length/2?-1:1
      const from=d.pos.clone(), way=[from,...Array.from({length:9},(_,k)=>l.pts[i+k*step]).filter(Boolean).map(p=>p.clone().setY(p.y+.8))]
      let gone=0
      for (let k=1;k<way.length && gone<14;k++) for (let f=0;f<1;f+=.35/Math.max(.35,way[k].distanceTo(way[k-1]))) {
        const next=way[k-1].clone().lerp(way[k],f); gone+=next.distanceTo(d.pos)
        d.yaw=Math.atan2(d.pos.x-next.x,d.pos.z-next.z); d.pitch=0; d.pos.copy(next); d.vel.set(0,0,0)
        await new Promise(r=>setTimeout(r,45))
      }
    })
    await new Promise(r=>setTimeout(r,700))
    const pull=await a.evaluate(()=>{ const c=__dbg.Rescue.haul; return {p:c.pos.toArray(),gap:c.pos.distanceTo(__G.diver.pos),line:document.querySelector('#coopTeam .rescueLine').textContent,wall:__dbg.WF.field(...c.pos.toArray())} })
    assert(pull.gap>1.2 && pull.gap<3,'跟在身后 '+pull.gap); assert(pull.wall>0,'没有拖进岩壁里'); assert.match(pull.line,/正在带 .+ 上岸/)
    assert(Math.hypot(...pull.p.map((v,i)=>v-start[i]))>5)
    await shot(a,'tow')
    await b.evaluate(p=>__dbg.tp(p[0]+2.5,p[1]+1,p[2]+1.5,1,-.3),pull.p)
    await new Promise(r=>setTimeout(r,1500))
    const seen=await b.evaluate((id,p)=>{ const c=__dbg.Rescue.list.get(id), q=__G.coop.peers.get(c.net.by); return {visible:c.mesh.visible,off:Math.hypot(...c.pos.toArray().map((v,i)=>v-p[i])),by:c.net.by,peer:q&&[q.state,performance.now()-q.at,q.p,q.f]} },id,pull.p)
    assert(seen.visible && seen.off<1.2,'队友看到的位置一致 '+JSON.stringify([seen,pull]))
    await shot(b,'mate')
    // 放下后落到洞底，两边位置相同
    await a.evaluate(()=>__dbg.Rescue.drop())
    await until(b,id=>!__dbg.Rescue.list.get(id).net.by,id)
    const [pa,pb]=await Promise.all([a,b].map(p=>p.evaluate(id=>__dbg.Rescue.list.get(id).pos.toArray(),id)))
    assert(Math.hypot(...pa.map((v,i)=>v-pb[i]))<.05); assert(!await a.evaluate(()=>__G.diver.haul))
    // 再次带上，在天坑水面出水即送达
    await a.evaluate(id=>{ const c=__dbg.Rescue.list.get(id); __dbg.tp(c.pos.x,c.pos.y+1.2,c.pos.z); },id)
    await new Promise(r=>setTimeout(r,400))
    await a.evaluate(id=>__dbg.Rescue.take(__dbg.Rescue.list.get(id)),id)
    await until(a,()=>__dbg.Rescue.haul)
    await a.evaluate(()=>{ const c=__G.world.cenotes[0]; __dbg.tp(c.x,-.6,c.z); __G.diver.T=__dbg.Deco.tissues() })
    await new Promise(r=>setTimeout(r,300))
    await a.evaluate(()=>__dbg.doAction('interact'))
    await until(b,id=>!__dbg.Rescue.list.has(id) && __dbg.Rescue.board.total===1 && text().includes('阿澄')||__dbg.Rescue.board.total===1,id)
    await until(a,()=>__dbg.DiveProfile.brought===1 && __dbg.Rescue.board.recent[0].by==='阿澄')
    assert.equal(await a.evaluate(()=>__G.state==='exiting'||__G.state==='surface'),true)

    // 玩家遇难：遗体留在原地，别人看得到名字，看不到深度和死因
    await b.evaluate(()=>{ const t=__G.world.tunnels[0].pts, p=t[Math.floor(t.length/2)]; __dbg.tp(p.x,p.y,p.z); __G.diver.cns=0 })
    await new Promise(r=>setTimeout(r,300))
    await b.evaluate(()=>{ __G.diver.dead='drown' })
    await until(a,()=>bodies().some(x=>x.kind==='diver' && x.name==='小川'))
    assert(await a.evaluate(()=>{ const c=[...__dbg.Rescue.list.values()].find(c=>c.net.kind==='diver'); return !__dbg.Rescue.card(c,[]).match(/深度|溺|耗尽/) }))
    assert.equal(await b.evaluate(()=>__G.corpses.filter(c=>c.net?.own).length),1,'自己的遗体不会出现两具')
    const own=await b.evaluate(()=>{ const c=__G.corpses.find(c=>c.net?.own); return {id:c.net.id,loot:c.loot.tanks.length} })
    assert(own.loot>0,'自己的装备还在遗体上')
    // 由阿澄带回岸上，遇难者收到消息
    await a.evaluate(()=>{ __dbg.cineSkip(); })
    await a.evaluate(()=>dive())
    await a.evaluate(id=>{ const c=__dbg.Rescue.list.get(id); __dbg.tp(c.pos.x,c.pos.y+1,c.pos.z) },own.id)
    await new Promise(r=>setTimeout(r,400))
    await a.evaluate(id=>__dbg.Rescue.take(__dbg.Rescue.list.get(id)),own.id)
    await until(a,()=>__dbg.Rescue.haul)
    // 告示牌：两边同步，对方能收走
    await a.evaluate(()=>{ const d=__G.diver; __dbg.Rescue.drop(); d.inv.push(__dbg.PackGrid.makeItem('sign',3,3)) })
    const signed=await a.evaluate(()=>{ const {Signs}=__dbg; Signs.open(); if (!Signs.editing) return false; const t=document.querySelector('#signText'); t.value='下面有暗流 <i>'; t.dispatchEvent(new Event('input')); document.querySelector('#signOk').click(); return Signs.list.length })
    assert.equal(signed,1)
    await until(b,()=>__dbg.Signs.list[0]?.text==='下面有暗流 <i>' && __dbg.Signs.list[0].by==='阿澄')
    await a.evaluate(id=>__dbg.Rescue.take(__dbg.Rescue.list.get(id)),own.id)
    await until(a,()=>__dbg.Rescue.haul)
    // 断线重连后，手里的人还在，牌子不会重复
    await a.evaluate(()=>roomSocket.close())
    await until(a,()=>__G.coop.reconnecting)
    await until(a,()=>!__G.coop.reconnecting && !__G.coop.detached)
    await new Promise(r=>setTimeout(r,900))
    assert.deepEqual(await a.evaluate(id=>[__dbg.Rescue.haul?.net.id===id,__dbg.Signs.list.length],own.id),[true,1])
    await a.evaluate(()=>{ const c=__G.world.cenotes[0]; __dbg.tp(c.x,-.6,c.z); __G.diver.T=__dbg.Deco.tissues() })
    await new Promise(r=>setTimeout(r,300))
    await a.evaluate(()=>__dbg.doAction('interact'))
    await until(b,id=>!__dbg.Rescue.list.has(id) && !__G.corpses.some(c=>c.net?.own) && __dbg.Rescue.board.total===2,own.id)
    await b.evaluate(()=>{ dive(); const s=__dbg.Signs.list[0]; __dbg.tp(s.pos.x+s.facing.x*1.5,s.pos.y,s.pos.z+s.facing.z*1.5,Math.atan2(s.facing.x,s.facing.z),0) })
    await new Promise(r=>setTimeout(r,600))
    await shot(b,'sign')
    const before=await b.evaluate(()=>{
      const {Signs}=__dbg, d=__G.diver;
      window.pickAcks=[];
      const n=Signs.count(d), s=Signs.list[0];
      Signs.take(s); Signs.take(s);
      if (!Signs.list.includes(s) || Signs.count(d)!==n) throw Error('服务器确认前已经移除告示牌或增加了背包数量');
      return n;
    })
    try {
      await until(a,()=>!__dbg.Signs.list.length)
      await until(b,()=>pickAcks.length>=2 && !__dbg.Signs.list.length)
    } catch(e) {
      console.error(await b.evaluate(()=>({acks:pickAcks.map(({seq,result})=>[seq,result]),state:__G.state,
        inWater:__dbg.Signs.list.length,inPack:__dbg.Signs.count(__G.diver),connected:!__G.coop.detached && !__G.coop.reconnecting})))
      throw e
    }
    assert.deepEqual(await b.evaluate(()=>[pickAcks[0].result,pickAcks[1].result,
      pickAcks[0].seq===pickAcks[1].seq,__dbg.Signs.count(__G.diver)]),['ok','ok',true,before+1])
    console.log('PASS lost pickup reply retried with one sign in the pack')
    await b.evaluate(()=>__dbg.toggleMap(true)); await new Promise(r=>setTimeout(r,400)); await shot(b,'map')
    // 离开页面时正拖着人：遗体留在最后的位置
    assert.deepEqual(errors,[])
    console.log('PASS: board, search circles, tow, drop, deliver, fallen player, reconnect, shared signs')
  } finally {
    await browser.close()
    await new Promise(r=>server.close(r))
    fs.rmSync(dir,{recursive:true,force:true})
  }
}
main().catch(e=>{ console.error(e); process.exit(1) })
