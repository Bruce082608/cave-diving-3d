// node build.js && node tools/test_saves.cjs [截图前缀] —— 存档导出成文件，再导入到别的存档位；坏文件和夹带代码的文件不能进游戏
const assert=require('node:assert/strict')
const fs=require('node:fs'), os=require('node:os'), path=require('node:path')
const {pathToFileURL}=require('node:url')
const puppeteer=require('puppeteer-core')
const shots=process.argv[2]
const url=pathToFileURL(path.join(__dirname,'../洞穴潜水.html')).href+'?debug'

async function main() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cave-saves-'))
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]})
  try {
    const p=await browser.newPage(), errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    await p.setViewport({width:1280,height:800})
    await p._client().send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:dir})
    await p.evaluateOnNewDocument(()=>{
      localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low',qualityV2:true,qualityAuto:false,autoLevelV2:true}))
      if (localStorage.getItem('wuguang_cave_slots_v3')) return
      localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify([{seed:2617,difficulty:'normal',dives:3,maxDepthEver:41.5,totalDist:812,clockMinutes:900,
        discovered:[0,1,2],cells:[100,101,102],supplyInstalled:true,laid:[[1,-5,2,3,-6,2]],trails:[[0,-3,0,1,-9,0,2,-4,0]],
        signs:[[2,-9,3,0,0,1,0,'往右走 <b>有出口</b>']],glowsticks:[[1,-4,1,Date.now()]],
        staged:[{x:-5.578,y:-2.34,z:-6.719,d:[0,-1,0],bar:150,L:11,gas:'air',placedDive:1},{x:-5.578,y:-4.34,z:-6.719,d:[0,-1,0],bar:140,L:11,gas:'m32-0',placedDive:1}],
        corpses:[{id:7,x:0,y:-12,z:0,yaw:1,cause:'cns',diveNum:2,depth:12,time:1700000000000,loot:{tanks:[{gas:'tx',bar:120,L:11},{gas:'m21-35',bar:90,L:11}],dpv:null,bat:1,reel:20,glow:3}}],
        history:[{num:3,start:0,exit:0,result:'safe',seconds:600,depth:20,distance:120,ended:900}],
        divelog:{v:1,list:[{n:3,at:1700000000000,mode:'normal',cen:'始源',time:600,max:20,p:[0,0,0,300,200,0,600,10,0],ev:[],tanks:[{name:'主背瓶',gas:'air',L:24,s:200,e:120,from:'back',fate:'kept'},{name:'自配瓶1',gas:'m18-45',L:11,s:207,e:100,from:'side',fate:'kept'}],
          end:{kind:'surface',title:'始源'},liters:1900,sac:20,avg:11,dist:120,disc:1,cns0:0,cns1:3}]},
        plan:{S:{cen:0,bottom:9,reserve:'half'}},loadout:{stage:1,stageMix:1,mixes:['m18-45'],bat:1,reel:2,glow:1,sign:3}}]))
      localStorage.setItem('wuguang_cave_profile_v1',JSON.stringify({career:1,seconds:3600,active:300,dives:9,distance:4000,depth:52,achievements:['homeWater'],atlas:[{id:'cat',depth:24}]}))
      localStorage.setItem('wuguang_cave_ocean_v2',JSON.stringify([{v:2,seed:7170419,home:2617,dives:7,
        difficulty:'casual',zones:['pot','gate'],lastCenote:2,discovered:[0,2,8,81],discSq:[0,12],cells:[345,678],plan:{S:{cen:2}}}]))
    })
    async function boot(slot='') {
      await p.goto(url+slot,{waitUntil:'domcontentloaded',timeout:90000})
      await ready()
    }
    async function ready() {
      await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:90000})
      await p.waitForSelector('#loading.hidden',{timeout:120000})
    }
    await boot()
    const gpu=await p.evaluate(()=>{ const g=__dbg.renderer.getContext(); return g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) })
    console.log('WebGL:',gpu)
    assert(!/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu))

    const note=()=>p.$eval('.leafNote',e=>e.textContent)
    await p.evaluate(()=>__dbg.openSlotsPanel())
    for (const [w,h,name] of [[844,390,'phone'],[740,360,'small'],[568,320,'compact'],[1280,800,'desktop']]) {
      await p.setViewport({width:w,height:h})
      const fits=()=>p.evaluate(()=>{
        const leaf=document.querySelector('.logLeaf').getBoundingClientRect(), r=e=>e.getBoundingClientRect()
        return [...document.querySelectorAll('.logLeaf footer button,.leafFiles button,[data-record-map]')].every(b=>r(b).bottom<=leaf.bottom+2 && r(b).right<=leaf.right+2 && r(b).height>=20) &&
          document.querySelector('.logLeaf').scrollWidth<=leaf.width+2 &&
          r(document.querySelector('.leafFiles')).top>=r(document.querySelector('.logLeaf footer')).bottom-1 && r(document.querySelector('.logLeaf footer')).top>=r(document.querySelector('.logLeaf dl')).bottom-1
      })
      assert(await fits(),name+' 洞穴存档页按钮放得下')
      if (shots) await p.screenshot({path:shots+'saves-'+name+'.png'})
      await p.click('[data-record-map=sea]')
      await p.waitForSelector('[data-record-map=sea][aria-pressed=true]')
      assert.equal(await p.$eval('.logLeaf em',e=>e.textContent),'休闲')
      assert.equal(await p.$eval('.logLeaf dl div:nth-child(3) dd',e=>e.textContent),'7')
      assert(await fits(),name+' 帕劳存档页按钮放得下')
      if (shots) await p.screenshot({path:shots+'saves-sea-'+name+'.png'})
      await p.click('[data-record-map=cave]')
      assert.equal(await p.$eval('.logLeaf dl div:nth-child(3) dd',e=>e.textContent),'3')
      assert(await p.evaluate(()=>!__G.world.sea && __G.slot===0 && __G.difficulty==='normal'))
    }

    await p.click('[data-slot-out="0"]')
    await p.waitForFunction(()=>document.querySelector('.leafNote').textContent.startsWith('已导出'),{timeout:5000})
    let file
    for (let i=0;i<50 && !file;i++) { file=fs.readdirSync(dir).find(f=>f.endsWith('.json')); await new Promise(r=>setTimeout(r,100)) }
    assert.match(file,/^洞潜存档1-洞穴2617-\d{8}-\d{4}\.json$/)
    const raw=fs.readFileSync(path.join(dir,file),'utf8'), data=JSON.parse(raw)
    assert.equal(data.kind,'cave-diving-save'); assert.equal(data.slot.seed,2617); assert.equal(data.career.dives,9)
    assert.equal(data.sea.dives,7)
    const packed=await p.evaluate(s=>{
      const {PackGrid,SaveFile}=__dbg
      const loadout={reel:6,glow:4,bat:4,sign:2,stage:4,stageMix:1,mixes:['m18-45']}
      const grid=PackGrid.toLayout(PackGrid.fromLoadout(loadout))
      const items=grid.filter(i=>i.x!==-1), tanks=grid.filter(i=>i.x===-1)
      for (const t of tanks) t.y=4-t.y
      const layout=[...items,...tanks]
      const clean=SaveFile.clean({...s,loadout,loadoutGrid:layout})
      return {length:clean.loadoutGrid.length, original:layout, restored:PackGrid.toLayout(PackGrid.fromLoadout(clean.loadout,clean.loadoutGrid))}
    },data.slot)
    assert.equal(packed.length,21)
    assert.deepEqual(packed.restored,packed.original,'满背包时也要恢复自定义挂位和配气')

    // 坏文件：说明原因，不弹确认，不改动任何存档位
    async function feed(name,body,index) {
      const f=path.join(dir,name); fs.writeFileSync(f,body)
      await p.evaluate(i=>document.querySelector(`[data-leaf="${i}"]`)?.click(),index)
      const [chooser]=await Promise.all([p.waitForFileChooser({timeout:8000}),p.click(`[data-slot-in="${index}"]`)])
      await chooser.accept([f])
    }
    const slots=()=>p.evaluate(()=>localStorage.getItem('wuguang_cave_slots_v3'))
    const regions=()=>p.evaluate(()=>localStorage.getItem('wuguang_cave_ocean_v2'))
    const before=await slots()
    const beforeSea=await regions()
    for (const [name,body] of [['a.json','not json'],['b.json','{"slot":{"seed":5}}'],['c.json',JSON.stringify({...data,version:9})],['d.json',JSON.stringify({...data,slot:{seed:'2617'}})],
      ['sea-wrong.json',JSON.stringify({...data,sea:{...data.sea,home:12345}})],['sea-new.json',JSON.stringify({...data,sea:{v:3}})]]) {
      await feed(name,body,1)
      await p.waitForSelector('.leafNote.bad',{timeout:5000})
      assert((await note()).length>5)
      assert(!await p.$('#stationConfirm[open]'))
    }
    assert.equal(await slots(),before,'坏文件不改动存档')
    assert.equal(await regions(),beforeSea)

    // 首页没带海域模型，也要能还原两张图。先取消，再让第二次写入失败，两份原档都应留下。
    await feed('cancel.json',raw,1)
    await p.waitForSelector('#stationConfirm[open]')
    assert.match(await p.$eval('#confirmDetail',e=>e.textContent),/帕劳.*7 次/)
    await p.click('#confirmNo')
    assert.equal(await slots(),before)
    assert.equal(await regions(),beforeSea)
    await feed('quota.json',raw,1)
    await p.waitForSelector('#stationConfirm[open]')
    await p.evaluate(()=>{
      const orig=Storage.prototype.setItem
      window.slotWrites=0
      Storage.prototype.setItem=function(k,v){
        if (/^wuguang_cave_(slots_v3|ocean_v2)$/.test(k) && ++window.slotWrites===2) {
          Storage.prototype.setItem=orig
          throw new DOMException('No space','QuotaExceededError')
        }
        return orig.call(this,k,v)
      }
    })
    await p.click('#confirmYes')
    await p.waitForSelector('.leafNote.bad')
    assert.equal(await p.evaluate(()=>window.slotWrites),2)
    assert.equal(await slots(),before,'写入失败还原洞穴')
    assert.equal(await regions(),beforeSea,'写入失败还原帕劳')

    // 夹带代码、越界编号和超大数值：危险部分去掉，其余照常导入
    const bad=structuredClone(data)
    bad.slot.divelog.list[0].cen='<img src=x onerror=window.hacked=1>'
    bad.slot.divelog.list[0].tanks[0].name='"><script>window.hacked=1</script>'
    bad.slot.divelog.list.push({n:4,p:[1]},null,7)
    bad.slot.discovered.push(99999,-1); bad.slot.discSq=[9999]; bad.slot.lastCenote=77
    bad.slot.loadout.reel=1e9; bad.slot.history.push({num:'x'}); bad.slot.gen=[{p:['a'],n:1}]
    bad.slot.trails.push([1,2],['a','b','c','d','e','f']); bad.slot['__proto__x']=1
    bad.career.achievements.push('<b>'); bad.career.dives=40
    bad.sea.zones.push('unknown','pot'); bad.sea.discovered.push(82); bad.sea.discSq.push(13)
    await feed('evil.json',JSON.stringify(bad),2)
    await p.waitForSelector('#stationConfirm[open]',{timeout:8000})
    assert.match(await p.$eval('#confirmDetail',e=>e.textContent),/洞穴 #2617 · 正常 · .*下潜 3 次/)
    assert(await p.$eval('#confirmOption',e=>!e.hidden && e.querySelector('input').checked))
    if (shots) await p.screenshot({path:shots+'saves-confirm.png'})
    await p.click('#confirmOption input')
    await p.click('#confirmYes')
    await p.waitForFunction(()=>document.querySelector('.leafNote').textContent.startsWith('已导入'),{timeout:5000})
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('wuguang_cave_profile_v1')).dives),9,'取消勾选时不动生涯')
    const got=JSON.parse(await slots())
    assert.equal(got[2].dives,3); assert.deepEqual(got[2].discovered,[0,1,2]); assert.equal(got[2].lastCenote,0)
    assert.equal(got[2].signs[0][7],'往右走 <b>有出口</b>'); assert.equal(got[2].divelog.list.length,1); assert.equal(got[2].history.length,1)
    assert.equal(got[2].corpses[0].loot.tanks[0].gas,'tx'); assert.equal(got[2].plan.S.reserve,'half'); assert.equal(got[2].loadout.reel,0)
    // 自配气瓶的配比在装备、存瓶、遗体和日志里都要保留
    assert.deepEqual(got[2].staged.map(t=>t.gas),['air','m32-0']); assert.equal(got[2].corpses[0].loot.tanks[1].gas,'m21-35')
    assert.equal(got[2].divelog.list[0].tanks[1].gas,'m18-45'); assert.deepEqual(got[2].loadout.mixes,['m18-45'])
    assert.equal(got[2].loadoutGrid.find(i=>i.type==='stageMix').gas,'m18-45')
    assert(!/[<>]/.test(JSON.stringify(got[2].divelog)))
    assert.equal(JSON.stringify(got[0]).length>100,true)
    const sea=JSON.parse(await regions())[2]
    assert.equal(sea.home,2617); assert.equal(sea.dives,7); assert.equal(sea.lastCenote,2)
    assert.deepEqual(sea.zones,['pot','gate']); assert.deepEqual(sea.cells,[345,678])
    assert.deepEqual(sea.discovered,[0,2,8,81]); assert.deepEqual(sea.discSq,[0,12]); assert.equal(sea.plan.S.cen,2)
    // 用不带帕劳的同种子存档覆盖：明确提示，并且不会复活这张图上一次的进度。
    await feed('cave-only.json',JSON.stringify({...data,career:null,sea:undefined}),2)
    await p.waitForSelector('#stationConfirm[open]')
    assert.match(await p.$eval('#confirmDetail',e=>e.textContent),/帕劳.*清除/)
    await p.click('#confirmYes')
    await p.waitForFunction(()=>document.querySelector('.leafNote').textContent.startsWith('已导入'))
    assert.equal(JSON.parse(await regions())[2],null)
    assert.equal(JSON.parse(await regions())[0].dives,7)

    // 切到导入的存档能正常进游戏，内容一致
    await boot('&slot=3')
    const live=await p.evaluate(()=>({seed:__G.world.seed,dives:__G.dives,signs:__dbg.Signs.list.map(s=>s.text),corpses:__G.corpses.length,lines:__G.lines.filter(l=>!l.permanent).length,
      hacked:!!window.hacked,clock:__G.clockMinutes,sign:__G.loadout.sign,mixes:__G.loadout.mixes}))
    assert.deepEqual(live,{seed:2617,dives:3,signs:['往右走 <b>有出口</b>'],corpses:1,lines:1,hacked:false,clock:900,sign:3,mixes:['m18-45']})
    // 日志和告示牌是可能夹带代码的显示位置
    await p.evaluate(()=>{ __dbg.Dock.enter(0,false); const s=__dbg.shore; __G.diver.pos.copy(s.pc||s.stand) ; document.querySelector('#pcLog').click() })
    await new Promise(r=>setTimeout(r,300))
    assert.equal(await p.evaluate(()=>window.hacked),undefined)
    assert(await p.$$eval('#pcRecords .lgRow',a=>a.length===1 && a[0].textContent.includes('#3')))

    // 覆盖正在使用的存档：替换后自动重新载入，并合并生涯
    await boot('&slot=1')
    await p.evaluate(()=>__dbg.openSlotsPanel())
    bad.slot.dives=12
    await feed('again.json',JSON.stringify(bad),0)
    await p.waitForSelector('#stationConfirm[open]',{timeout:8000})
    assert.match(await p.$eval('#confirmDetail',e=>e.textContent),/会被替换，无法撤销/)
    await Promise.all([p.waitForNavigation({timeout:60000}),p.click('#confirmYes')])
    await ready()
    assert.deepEqual(await p.evaluate(()=>[__G.dives,JSON.parse(localStorage.getItem('wuguang_cave_profile_v1')).dives,[...__G.achievements]]),[12,40,['homeWater']])
    assert.deepEqual(errors,[])
    await p.goto('about:blank')
    console.log('PASS: export, both maps, cancel, quota rollback, bad files refused, other/current slots, career merge')
  } finally { await browser.close(); fs.rmSync(dir,{recursive:true,force:true}) }
}
main().catch(e=>{ console.error(e); process.exit(1) })
