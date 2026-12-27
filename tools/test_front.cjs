// node build.js && node tools/test_front.cjs. Chrome incl. touch emulation, never a phone GPU benchmark.
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');
const puppeteer = require('puppeteer-core');

async function check(browser, touch) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage(), errors = [];
  const shot = async name => {
    if (process.env.CAVE_SHOTS) await page.screenshot({path:path.join(process.env.CAVE_SHOTS,name+'.png')});
  };
  const press = sel => touch ? page.tap(sel) : page.click(sel);
  const size = async (width,height) => {
    await page.setViewport({width,height,hasTouch:touch,isMobile:touch});
    await new Promise(r=>setTimeout(r,300));
  };
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{
    if (/Shader Error|INVALID_OPERATION|主菜单水下镜头/.test(m.text())) errors.push(m.text());
  });
  await size(...(touch?[844,390]:[1440,810]));
  const url = pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html'));
  url.search='?debug&seed=2617';
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});
  const gpu=await page.evaluate(()=>{
    const gl=__dbg.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
    return ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  });
  console.log(touch?'touch':'desktop',gpu);
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
  await shot(touch?'mobile-load':'load');
  await page.waitForSelector('#loading.hidden',{timeout:90000});
  assert.equal(await page.$eval('#loadbar',e=>e.getAttribute('aria-valuenow')),'100');
  await page.waitForFunction(()=>__dbg.renderer.info.render.points>0 && __dbg.renderer.info.render.calls<=12);
  async function visible(sel) {
    assert(await page.$eval(sel,e=>{
      const b=e.getBoundingClientRect();
      return b.width>0 && b.left>=0 && b.right<=innerWidth+1 && b.height>0 &&
        e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    }),sel+' blocked at '+page.viewport().width);
  }
  const start=await page.evaluate(()=>[__dbg.renderer.info.render.frame,performance.now()]);
  await new Promise(r=>setTimeout(r,2000));
  const stats=await page.evaluate(([frame,t])=>{
    const {calls,triangles,points,frame:n}=__dbg.renderer.info.render;
    return {calls,triangles,points,rendered:n-frame,ms:Math.round(performance.now()-t)};
  },start);
  console.log(stats);
  assert(stats.rendered>0 && stats.calls<=12 && stats.triangles>1000);
  await visible('#btnContinue');
  await visible('#btnUpdates');
  await visible('#btnFeedback');
  await shot(touch?'landscape':'title');
  const map = await page.$eval('#menuMapCanvas',e=>{
    const r=e.getBoundingClientRect();
    return {left:r.left,width:r.width,x:r.x+r.width/2,y:r.y+r.height/2,yaw:__dbg.HoloMap.view.yaw};
  });
  assert(map.left>page.viewport().width/2 && map.width>190);
  await visible('#menuMapCanvas');
  await visible('#surveyExpand');
  if (touch) {
    await page.evaluate(()=>{
      window.topClicks=0;
      document.querySelector('[data-holo=top]').addEventListener('click',()=>topClicks++);
    });
    await page.touchscreen.touchStart(map.x,map.y);
    await page.touchscreen.touchMove(map.x+48,map.y+12);
    await page.touchscreen.touchEnd();
  } else {
    await page.mouse.move(map.x,map.y);
    await page.mouse.down();
    await page.mouse.move(map.x+48,map.y+12);
    await page.mouse.up();
    await page.mouse.wheel({deltaY:-110});
    await page.waitForFunction(()=>__dbg.HoloMap.view.zoom>1);
  }
  await page.waitForFunction(yaw=>Math.abs(__dbg.HoloMap.view.yaw-yaw)>.1,{},map.yaw);
  await press('[data-holo=top]');
  await page.waitForFunction(()=>__dbg.HoloMap.view.pitch>1.4);
  if (touch) assert.equal(await page.evaluate(()=>topClicks),1,'拖动后轻点一次应只切换一次');
  await press('#surveyExpand');
  await visible('#surveyBack');
  assert(await page.$eval('#menuMapCanvas',e=>e.clientWidth===innerWidth && __dbg.HoloMap.view.pitch>1.4));
  await press('#surveyBack');
  await press('[data-holo=reset]');
  await page.waitForFunction(()=>__dbg.HoloMap.view.zoom===1 && __dbg.HoloMap.view.pitch<.5);
  await press('#btnArchive');
  await visible('#btnSlots');
  await press('#archiveNav [data-home]');
  if (touch) {
    await size(667,375);
    await visible('#btnContinue');
    await visible('#btnFeedback');
    await visible('#surveyExpand');
    await visible('[data-holo=iso]');
    await shot('small');
    await size(568,320);
    for (const language of ['zh','en']) {
      if (language==='en') await press('#btnLangQuick');
      for (const s of ['#btnCarry','#btnSurvey','#btnUpdates','#btnFeedback','#btnLangQuick','[data-holo=iso]','#surveyExpand']) await visible(s);
      assert(await page.$eval('#btnFeedback',b=>parseFloat(getComputedStyle(b,'::before').width)>=50),'信箱图标太小');
      const issues=await page.evaluate(()=>{
        const buttons=[...document.querySelectorAll('#titleFoot button,#menu .holoBtns button')].filter(b=>b.offsetWidth);
        return buttons.flatMap((el,i)=>{
          const r=el.getBoundingClientRect();
          const name=b=>b.id||b.dataset.holo;
          if (r.bottom>innerHeight+1 || r.top<0) return [name(el)+' clipped'];
          return buttons.slice(i+1).filter(b=>{
            const q=b.getBoundingClientRect();
            return Math.min(r.right,q.right)>Math.max(r.left,q.left)+1 && Math.min(r.bottom,q.bottom)>Math.max(r.top,q.top)+1;
          }).map(b=>name(el)+' overlaps '+name(b));
        });
      });
      await shot('smallest-'+language);
      assert.deepEqual(issues,[],'568x320 '+language+' '+issues.join(', '));
    }
    await press('#btnLangQuick');
    await size(844,390);
  }
  await press('#btnUpdates');
  assert.equal(await page.$eval('#updateLog article h2',e=>e.textContent),require('./updates.cjs').archive()[0].title);
  if (touch) {
    // 横屏限制必须盖住原生对话框，转回后应能继续阅读。
    await size(390,844);
    assert(await page.evaluate(()=>document.elementFromPoint(195,422).closest('#rotateHint[open]')!==null));
    await size(844,390);
    assert(await page.$eval('#updateLog',d=>d.open));
  }
  await press('#notesClose');
  for(const sel of ['#btnContinue','#regionGo','[data-diff=normal]','#diffGo','#btnKitGo']){
    await page.waitForSelector(sel,{visible:true});
    await press(sel);
    await new Promise(r=>setTimeout(r,360));
  }
  if(await page.$eval('#entryGuide',e=>e.checked)) await press('#entryGuide');
  await press('#btnLaunchDive');
  await page.waitForFunction(()=>__G.state==='shore');
  await page.evaluate(()=>{
    const s=__dbg.shore;
    __G.diver.yaw=s.yaw;
    for(let i=0;i<250 && __dbg.Dock.target()!=='jump';i++){
      const side=__G.diver.pos.clone().sub(s.origin).dot(s.v);
      __G.keys=side>.05?{right:true}:{fwd:true};
      __dbg.Dock.update(1/60);
    }
    __G.keys={};
    document.querySelector('#dockUse').click();
    __dbg.step(12,1/20);
  });
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>__G.state==='diving',{timeout:12000});
  const toggle=()=>touch?press('#tPause'):page.keyboard.press('Escape');
  await new Promise(r=>setTimeout(r,500));
  await toggle();
  await page.waitForFunction(()=>__G.paused,{timeout:4000});
  const gas=await page.evaluate(()=>__G.diver.bar);
  await new Promise(r=>setTimeout(r,350));
  async function checkKeys(count) {
    const buttons=await page.$$eval('#pause button',els=>els.filter(el=>el.offsetWidth).map(el=>{
      const r=el.getBoundingClientRect(), s=getComputedStyle(el), card=el.closest('.pauseCard').getBoundingClientRect();
      return {id:el.id,framed:['Top','Left','Bottom','Right'].every(side=>parseFloat(s['border'+side+'Width'])>=1),
        inside:r.top>=card.top-1 && r.bottom<=card.bottom+1 && r.left>=card.left-1 && r.right<=card.right+1};
    }));
    assert.equal(buttons.length,count);
    for (const b of buttons) {
      assert(b.framed && b.inside,page.viewport().width+' '+JSON.stringify(b));
      await visible('#'+b.id);
    }
  }
  await checkKeys(8);
  await shot(touch?'mobile-pause':'wrist');
  assert.equal(await page.evaluate(()=>__G.diver.bar),gas);
  if(touch) {
    await size(667,375);
    await checkKeys(8);
    await size(568,320);
    await shot('tiny-pause');
    await checkKeys(8);
  }
  await press('#btnAbort');
  await checkKeys(2);
  await shot(touch?'tiny-confirm':'confirm');
  await press('#abortCancel');
  if(touch) await size(844,390);
  await press('#btnResume');
  assert(await page.evaluate(()=>!__G.paused));
  if (touch) {
    await size(390,844);
    await page.waitForFunction(()=>__G.paused && document.querySelector('#rotateHint').open);
    await size(844,390);
    await page.waitForFunction(()=>document.querySelector('#pause:not(.hidden)') && !document.querySelector('#rotateHint').open &&
      document.querySelector('.wristShell').getAnimations().every(a=>a.playState==='finished'),{timeout:4000});
    await visible('#btnResume');
    await press('#btnResume');
    assert(await page.evaluate(()=>!__G.paused));
  }
  assert.deepEqual(errors,[]);
  await ctx.close();
}
(async()=>{
  const browser=await puppeteer.launch({
    ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[]
  });
  try{await check(browser,false);await check(browser,true);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
