// 旧标签页、设置损坏、禁用本机存储：不覆盖别的进度，仍能带走本次探索。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const puppeteer = require('puppeteer-core');
const url = pathToFileURL(path.join(__dirname,'../洞穴潜水.html')).href + '?debug&seed=2617';
const temp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cave-storage-'));
const wait = n => new Promise(r => setTimeout(r, n));

async function run(browser, mode) {
  const ctx = await browser.createBrowserContext(), page = await ctx.newPage(), errors = [];
  const shot = name => process.env.CAVE_SHOTS && page.screenshot({path:path.join(process.env.CAVE_SHOTS,'storage-'+name+'.png')});
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport(mode === 'blocked' ? {width:740,height:360,isMobile:true,hasTouch:true} : {width:1280,height:720});
  await page.evaluateOnNewDocument(mode => {
    const key = 'wuguang_cave_settings_v1';
    if (mode === 'blocked') Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Storage disabled','SecurityError')}});
    if (mode === 'damaged') {
      localStorage.setItem(key, '{bad');
      localStorage.setItem('wuguang_cave_slots_v3','[invalid');
    }
    if (mode==='partial') {
      localStorage.setItem(key,JSON.stringify({quality:'low',qualityAuto:false,qualityV2:true}));
      localStorage.setItem('wuguang_cave_slots_v3',JSON.stringify([
        {seed:2617,dives:4,cells:{invalid:true},trails:[null]}, {seed:3662,dives:9}
      ]));
      localStorage.setItem('wuguang_cave_active_slot_v3','0');
    }
    if (mode === 'stale') localStorage.setItem(key, JSON.stringify({
      keymap:{fwd:123,back:'KeyI',interact:'Key?'}, fov:'bad', sens:-1, quality:'low', qualityAuto:false, qualityV2:true
    }));
  },mode);
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});
  const gpu = await page.evaluate(()=>{
    const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  console.log(mode,gpu);
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
  await page.waitForSelector('#loading.hidden',{timeout:120000});
  assert.equal(await page.evaluate(()=>__G.state),'menu');
  if (mode === 'stale') {
    assert.deepEqual(await page.evaluate(()=>[__dbg.settings.keymap,__dbg.settings.fov,__dbg.settings.sens]),[{back:'KeyI'},75,1]);
    assert(await page.$('#saveProblem.hidden'));
    // 另一个标签页切换、重随或导入。包括相同地图编号的更新。
    for (const seed of [2617,9632]) {
      const after=await page.evaluate(seed=>{
        const key='wuguang_cave_slots_v3', active='wuguang_cave_active_slot_v3';
        const slots=__dbg.loadAllSlots();
        slots[0]={seed,dives:14,updatedAt:Date.now()+1234,cells:[30]};
        localStorage.setItem(key,JSON.stringify(slots));
        localStorage.setItem(active,'2');
        if (seed===2617) {
          // 旧标签页收到了晚到的测绘，不能重新获得覆盖新档的权限。
          const saved=__dbg.CoopMap.settle({slot:0,seed},{cells:[31],disc:[],sq:[],trails:[],ropes:[]});
          if (!saved || __dbg.writeSave()!==false || __dbg.loadAllSlots()[0].cells.join()!=='30,31')
            throw Error('补交测绘后旧页面覆盖了新档');
        }
        dispatchEvent(new Event('pagehide'));
        return [__dbg.loadAllSlots()[0].seed,__dbg.loadAllSlots()[0].dives,localStorage.getItem(active)];
      },seed);
      assert.deepEqual(after,[seed,14,'2']);
    }
    assert.match(await page.$eval('#saveProblem',el=>el.innerText),/其他页面/);
  } else {
    assert.match(await page.$eval('#saveProblem',el=>el.innerText),/未保存/);
    if (mode==='damaged') assert.equal(await page.evaluate(()=>localStorage.getItem('wuguang_cave_slots_v3')),'[invalid');
  }
  await page.waitForSelector('#saveRescue',{visible:true});
  assert(await page.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect(), note=box('#saveProblem'), title=box('#menu h1'), btn=box('#saveRescue');
    return note.right<=innerWidth && note.left>=title.right && document.elementFromPoint(btn.x+btn.width/2,btn.y+btn.height/2).id==='saveRescue';
  }));
  await shot(mode);
  // 真正下载，不从 localStorage 取旧副本。
  await page._client().send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:temp,browserContextId:ctx.id});
  await page.evaluate(()=>{ __G.dives=8; __G.maxDepthEver=42; });
  await page.click('#saveRescue');
  let file;
  for (let i=0;i<70 && !file;i++) { file=fs.readdirSync(temp).find(f=>f.endsWith('.json')); await wait(100); }
  assert(file,mode+' 导出文件不存在');
  const data=JSON.parse(fs.readFileSync(path.join(temp,file),'utf8'));
  assert.deepEqual([data.slot.seed,data.slot.dives,data.slot.maxDepthEver],[2617,8,42]);
  fs.unlinkSync(path.join(temp,file));
  if (mode==='stale') {
    await page.click('#btnSchool');
    await page.waitForSelector('.schoolSteps [data-go="1"]',{visible:true});
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.animationName==='unpack').map(a=>a.finished)));
    await page.click('.schoolSteps [data-go="1"]');
    await page.waitForSelector('#stationConfirm[open]',{timeout:5000});
    await shot('school-cancel');
    await page.click('#confirmNo');
    await page.waitForSelector('#stationConfirm:not([open])');
    assert.deepEqual(await page.evaluate(()=>[__G.dives,sessionStorage.getItem('cave.school'),__dbg.loadAllSlots()[0].dives]),[8,null,14]);
  }
  if (mode==='partial') {
    await page.click('#btnArchive'); await page.click('#btnSlots');
    await page.waitForSelector('[data-slot-backup]',{visible:true,timeout:5000});
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>['unpack','turnLeaf'].includes(a.animationName)).map(a=>a.finished)));
    await shot('partial');
    assert.equal(await page.$('[data-slot-reset],[data-slot-del],[data-slot-in]'),null);
    for (const [width,height] of [[740,360],[568,320],[1280,720]]) {
      await page.setViewport({width,height});
      assert(await page.evaluate(()=>{
        const b=document.querySelector('[data-slot-backup]'), r=b.getBoundingClientRect();
        const leaf=document.querySelector('.logLeaf'), box=leaf.getBoundingClientRect();
        return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b &&
          r.bottom<=box.bottom+1 && r.right<=box.right+1 && leaf.scrollWidth<=leaf.clientWidth+1;
      }),width+' 原文件按钮应完整显示且可点击');
      if (width===740) await shot('partial-phone');
    }
    await page.click('[data-slot-backup]');
    let raw;
    for (let i=0;i<70 && !raw;i++) { raw=fs.readdirSync(temp).find(f=>f.endsWith('.json')); await wait(100); }
    assert(raw,'受损位置原文件未导出');
    const got=JSON.parse(fs.readFileSync(path.join(temp,raw),'utf8'));
    assert.deepEqual(got.slot,{seed:2617,dives:4,cells:{invalid:true},trails:[null]});
    await page.click('.bookIndex [data-leaf="2"]');
    const [chooser]=await Promise.all([page.waitForFileChooser(),page.click('[data-slot-in="2"]')]);
    await chooser.accept([path.join(temp,raw)]);
    await page.waitForSelector('#stationConfirm[open]');
    await page.click('#confirmYes');
    await page.waitForSelector('[data-slot-load="2"]');
    const slots=await page.evaluate(()=>JSON.parse(localStorage.getItem('wuguang_cave_slots_v3')));
    assert.deepEqual(slots[0],got.slot);
    assert.deepEqual(slots[1],{seed:3662,dives:9});
    assert.deepEqual([slots[2].seed,slots[2].dives,slots[2].cells,slots[2].trails],[2617,4,[],[]]);
    await shot('recovered');
    await page.click('[data-slot-load="2"]');
    await page.waitForSelector('#stationConfirm[open]');
    await page.click('#confirmNo');
    assert.equal(await page.evaluate(()=>__G.slot),0);
    fs.unlinkSync(path.join(temp,raw));
  }
  assert.deepEqual(errors,[]);
  await ctx.close();
}

(async()=>{
  const b=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu','--mute-audio']:['--mute-audio']});
  try { for (const mode of ['blocked','damaged','stale','partial']) await run(b,mode); }
  finally { await b.close(); fs.rmSync(temp,{recursive:true,force:true}); }
  console.log('PASS: blocked storage, settings, stale page, late survey, school, original export and recovery into another slot');
})().catch(e=>{console.error(e);process.exit(1)});
