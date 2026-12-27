// node build.js && node tools/test_pack_phone.cjs
// 手机横屏的水下背包：各种尺寸都要一屏放下，字不互相压，两页能切换，拖动时标题栏变成丢弃区。
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url'),puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),args:['--mute-audio',...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]});
  try{
    const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
    const size=(width,height)=>p.setViewport({width,height,isMobile:true,hasTouch:true,isLandscape:true});
    await size(915,423);
    await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low',qualityAuto:false,qualityV2:true,controls:'touch'})));
    await p.goto(pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug&seed=2617');
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});await p.waitForSelector('#loading.hidden',{timeout:60000});
    const gpu=await p.evaluate(()=>{const g=__dbg.renderer.getContext(),e=g.getExtension('WEBGL_debug_renderer_info');return e&&g.getParameter(e.UNMASKED_RENDERER_WEBGL);});
    console.log('WebGL:',gpu);assert(gpu&&!/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
    const dive=kit=>p.evaluate(kit=>{
      __dbg.togglePack(false);__dbg.setDifficulty('normal',true);
      Object.assign(__G.loadout,{stage:0,stageTx:0,stageDeep:0,stageEAN:0,stageO2:0,stageMix:0,dpv:1,ccr:0,sign:0,bat:2,reel:3,glow:2},kit);__G.loadoutGrid=null;
      const {Dock}=__dbg;Dock.enter(0,false);const s=__dbg.shore,d=__G.diver;d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV);d.pos.y=s.stand.y;Dock.update(0);
      document.querySelector('#dockUse').click();__dbg.beginDiving();
      const q=__G.lines.find(l=>l.permanent).pts.find(q=>q.y<-6);__dbg.tp(q.x,q.y,q.z);__dbg.togglePack(true);
    },kit);
    const look=()=>p.evaluate(()=>{
      const box=e=>e.getBoundingClientRect(),q=s=>document.querySelector('#packOverlay '+s),all=s=>[...document.querySelectorAll('#packOverlay '+s)].filter(e=>e.offsetParent);
      const tray=box(q('.kitTray')),inside=e=>{const b=box(e);return b.left>=tray.left-2&&b.right<=tray.right+2&&b.top>=tray.top-2&&b.bottom<=tray.bottom+2;};
      const out=all('button,.bay,.packItem,.quickSlot,.hook').filter(e=>!inside(e)).map(e=>e.className||e.textContent.trim());
      // 每个瓶位里的字：不出框，彼此不重叠
      const text=e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();},bad=[];
      for(const bay of all('.bay')){
        const b=box(bay),t=[...bay.querySelectorAll('.bayGas,strong,.bayFit')].filter(e=>e.offsetParent).map(text);
        if(t.some(r=>r.left<b.left-4||r.right>b.right+4||r.bottom>b.bottom+1))bad.push('出框 '+bay.textContent.trim());
        for(let i=0;i<t.length;i++)for(let j=i+1;j<t.length;j++)if(Math.min(t[i].right,t[j].right)-Math.max(t[i].left,t[j].left)>1&&Math.min(t[i].bottom,t[j].bottom)-Math.max(t[i].top,t[j].top)>3)bad.push('重叠 '+bay.textContent.trim());
      }
      const small=all('.packTabs button,.packClose,.quickSlot,.loopFeeds button').map(e=>[box(e).height,e.textContent.trim()]).filter(v=>v[0]<28);
      const controls=all('.loopFeeds button').map(box),cross=controls.some((a,i)=>controls.some((b,j)=>j>i&&Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1));
      return {top:box(q('.packTop')).height,out,bad,small,cross,bays:all('.bay').length,cells:all('.packItem').length,loop:all('.loopFeeds').length,po2:q('[data-live=tabPo2]')?.textContent};
    });
    const sizes=[[915,423],[844,390],[740,360],[667,375]];
    await dive({stage:1,stageTx:3,stageDeep:1,ccr:1,diluent:'tx'});
    for(const [w,h] of sizes){
      await size(w,h);await wait(200);
      await p.click('#packOverlay [data-pack-tab=gear]');
      const gear=await look();
      assert(gear.top<=44&&gear.bays===5&&gear.cells>=7&&!gear.loop,w+' 装备页 '+JSON.stringify(gear));
      assert.deepEqual([gear.out,gear.bad,gear.small],[[],[],[]],w+' 装备页');
      assert.match(gear.po2,/^\d\.\d\d$/);
      await p.click('#packOverlay [data-pack-tab=loop]');
      const loop=await look();
      assert(loop.loop===1&&!loop.bays&&!loop.cross,w+' 回路页 '+JSON.stringify(loop));
      assert.deepEqual([loop.out,loop.small],[[],[]],w+' 回路页');
    }
    // 回路页上的操作有效，重画后仍停在这一页；重新打开回到装备页
    await p.click('#packOverlay [data-sp="1"]');
    assert.deepEqual(await p.evaluate(()=>[__G.diver.loop.sp,document.querySelector('.packModal').dataset.tab]),[1,'loop']);
    await p.evaluate(()=>{__dbg.togglePack(false);__dbg.togglePack(true);});
    assert.equal(await p.$eval('.packModal',e=>e.dataset.tab),'gear');
    // 课上要点回路里的东西时，圈出标签
    await p.evaluate(()=>document.querySelector('#loopFlush').classList.add('schoolHere'));
    assert.equal(await p.$eval('[data-pack-tab=loop]',e=>getComputedStyle(e).outlineStyle),'solid');
    // 拖起物品时标题栏整条变成丢弃区，放回原处不丢东西
    const from=await (await p.$('#packOverlay .packItem[data-type=glow]')).boundingBox(),x=from.x+from.width/2,y=from.y+from.height/2,n=await p.evaluate(()=>__G.diver.inv.length);
    assert.equal(await p.$eval('.packDiscard',e=>getComputedStyle(e).display),'none');
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(300,150,{steps:4});await p.mouse.move(300,55,{steps:4});
    assert.deepEqual(await p.evaluate(()=>{const e=document.querySelector('.packDiscard'),b=e.getBoundingClientRect(),t=document.querySelector('.packTop').getBoundingClientRect();return [e.classList.contains('over'),b.width>t.width*.98];}),[true,true]);
    await p.mouse.move(x,y,{steps:4});await p.mouse.up();
    assert.equal(await p.evaluate(()=>__G.diver.inv.length),n);
    await size(915,423);await dive({stage:1,stageTx:1,stageEAN:1,ccr:0});await wait(200);
    const oc=await look();assert(!oc.loop&&oc.bays===5&&oc.po2===undefined);assert.deepEqual([oc.out,oc.bad],[[],[]],'开放式');
    // 平板够高，两页同时显示
    await size(1180,820);await dive({stage:1,stageTx:1,ccr:1,diluent:'tx'});await wait(200);
    const pad=await look();assert(pad.loop===1&&pad.bays===5);
    assert.deepEqual(errors,[]);console.log('PASS: 手机背包在四种尺寸下一屏放下，切页、拖动丢弃、课程提示和平板都正常');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
