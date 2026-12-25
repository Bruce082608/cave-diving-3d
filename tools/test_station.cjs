// node build.js && node tools/test_station.cjs
// Isolated saves, desktop and landscape touch. CAVE_SHOTS optionally captures the live UI.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function run(browser,touch) {
  const context=await browser.createBrowserContext(),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const viewport=async (width,height)=>page.setViewport({width,height,hasTouch:touch,isMobile:touch});
  const size=touch?[844,390]:[1440,810];
  const shot=async name=>{
    await delay(315);
    const overflow=await page.evaluate(()=>[...document.querySelectorAll('.diffList,.bookIndex,.logLeaf,.kitTray,.achievementList,.boardSheet,.atlasIndex,.controls')].filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+2).map(e=>e.className+':'+(e.scrollWidth-e.clientWidth)));
    assert.deepEqual(overflow,[],name+' horizontal overflow');
    if (process.env.CAVE_SHOTS) await page.screenshot({path:path.join(process.env.CAVE_SHOTS,name+'.png')});
  };
  const capture=async name=>{
    await shot((touch?'phone-':'')+name);
    if (touch) {
      await viewport(667,375);
      await shot('compact-'+name);
      await viewport(568,320);
      await shot('tiny-'+name);
      if (name==='board') {
        assert(await page.$eval('#btnEntryBack',e=>{
          const r=e.getBoundingClientRect();
          return r.bottom<=innerHeight && e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }),'entry return button must stay reachable');
      }
      await viewport(...size);
      await delay(180);
    }
  };
  const click=async sel=>{
    await page.waitForSelector(sel,{visible:true,timeout:4000});
    await (touch?page.tap(sel):page.click(sel));
    await delay(320);
  };
  await viewport(...size);
  const url=pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html'));
  url.search='?debug&seed=2617';
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});
  const gpu=await page.evaluate(()=>{
    const gl=__dbg.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  console.log(touch?'touch':'desktop',gpu);
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
  await page.waitForSelector('#loading.hidden',{timeout:90000});
  await click('#btnArchive');
  await click('#btnSlots');
  const drawCount=()=>page.evaluate(()=>__dbg.renderer.info.render.frame);
  const firstFrame=await drawCount();
  await capture('archive');
  assert.equal(await drawCount(),firstFrame,'occluded title should not render');
  const before=await page.evaluate(()=>localStorage.getItem('wuguang_cave_slots_v3'));
  await click('[data-slot-del="0"]');
  await capture('confirm');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#stationConfirm:not([open])');
  assert.equal(await page.evaluate(()=>localStorage.getItem('wuguang_cave_slots_v3')),before);
  await click('.bookIndex [data-leaf="4"]');
  await capture('empty');
  await click('#setClose');
  await page.waitForFunction(n=>__dbg.renderer.info.render.frame>n,{timeout:3000},firstFrame);
  await click('#btnAchievements');
  await capture('medals');
  assert.equal(await page.$$eval('.achievementList:not([hidden]) li',a=>a.length),8);
  assert(await page.$eval('#medalTip',el=>el.hidden));
  if(touch) await click('.achievementList li:first-child');
  else await page.hover('.achievementList li:first-child');
  assert(await page.$eval('#medalTip',el=>!el.hidden&&el.textContent.includes('50')));
  await shot(touch?'phone-details':'details');
  await click('#medalTurn');
  await page.waitForSelector('.secrets',{visible:true,timeout:2000});
  assert.equal(await page.$$eval('.secrets li',a=>a.length),8);
  assert(await page.$eval('#medalTip',el=>el.hidden));
  await shot(touch?'phone-secret':'secret');
  await page.focus('.secrets li:nth-child(5)');
  await page.keyboard.press('Enter');
  assert(await page.$eval('#medalTip',el=>!el.hidden&&el.textContent.includes('绳索')));
  await page.waitForSelector('.achievementList',{hidden:true,timeout:2000});
  await click('#medalTurn');
  await click('#setClose');
  await click('#btnAtlas');
  await capture('atlas');
  await click('#atlasNext');
  await click('#setClose');
  await click('#archiveNav [data-home]');
  await click('#btnOptions');
  await click('#btnSettings');
  await capture('console');
  await click('#setAdaptive');
  await click('#setClose');
  await click('#optionsNav [data-home]');
  await click('#btnContinue');
  await click('#regionGo');
  await capture('tags');
  await click('[data-diff=real]');
  assert.equal(await page.$eval('.diffCard.active',e=>e.dataset.diff),'real');
  await click('[data-diff=normal]');
  await click('#diffGo');
  await capture('trunk');
  await click('#packBox [data-k=ccr][data-d="1"]');
  await page.waitForSelector('#packBox [data-loop=diluent]',{visible:true,timeout:3000});
  await page.$eval('.kitTray',e=>e.scrollTop=0);
  await capture('ccr');
  await click('#btnKitGo');
  await capture('board');
  await click('#btnEntryBack');
  await page.waitForSelector('#menu:not(.hidden)');
  assert.deepEqual(errors,[]);
  await context.close();
}
(async()=>{
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  });
  try{await run(browser,false);await run(browser,true);}finally{await browser.close();}
  console.log('Station, archive, cancel, atlas, console, tags, tray and entry passed.');
})().catch(e=>{console.error(e);process.exitCode=1;});
