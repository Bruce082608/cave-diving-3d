// node build.js && node tools/test_kit.cjs
// 侧挂位、装备音效、点亮提示。CAVE_SHOTS 可保存截图。
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--mute-audio','--autoplay-policy=no-user-gesture-required',...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]});
  try {
    const p=await browser.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.setViewport({width:1440,height:810});
    await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})));
    await p.goto(pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug&seed=2617');
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});
    const gpu=await p.evaluate(()=>{ const gl=__dbg.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info'); return e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    console.log('WebGL:',gpu);
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
    await p.waitForSelector('#loading.hidden',{timeout:60000});
    // 十二个短音效都能解码，且互不串到成就音效里
    await p.evaluate(()=>{ __dbg.audio.init(); });
    await p.waitForFunction(()=>__dbg.audio.gearSounds?.size===12,{timeout:8000});
    assert(await p.evaluate(()=>[...__dbg.audio.gearSounds.values()].every(b=>b.duration>.2 && b.duration<2.2 && b.getChannelData(0).some(v=>Math.abs(v)>.05))));
    await p.evaluate(()=>{ window.heard=[]; const a=__dbg.audio, play=a.gear.bind(a); a.gear=(n,v)=>{ heard.push(n); return play(n,v); }; });
    const heard=async()=>{ await wait(60); return p.evaluate(()=>heard.splice(0)); };
    const click=async sel=>{ await p.click(sel); return heard(); };
    await p.evaluate(()=>{ __dbg.setDifficulty('normal',true); Object.assign(__G.loadout,{stage:1,stageTx:0,bat:1,reel:1,glow:1,dpv:0,ccr:0}); __G.loadoutGrid=null; });
    assert.deepEqual(await click('#btnPack'),['open']);
    await wait(700);
    const rig=root=>p.evaluate(root=>{
      const r=document.querySelector(root+' .diverRig');
      return {bays:[...r.querySelectorAll('.bay')].map(b=>b.dataset.mount+(b.dataset.side?':'+b.dataset.side:'')),worn:[...r.querySelectorAll('.figTank')].map(e=>e.classList[1]).sort(),
        inside:[...r.querySelectorAll('.bay')].every(b=>{ const a=b.getBoundingClientRect(),o=r.getBoundingClientRect(); return a.width>30 && a.left>=o.left-1 && a.right<=o.right+1 && a.bottom<=o.bottom+1; })};
    },root);
    assert.deepEqual(await rig('#packBox'),{bays:['l1:1','l2','t','r2','r1'],worn:['l1'],inside:true});
    assert.deepEqual(await click('#packBox [data-k=stageTx][data-d="1"]'),['tank-on']);
    assert.deepEqual(await click('#packBox [data-k=stageO2][data-d="1"]'),['tank-on']);
    assert.deepEqual((await rig('#packBox')).bays,['l1:1','l2:3','t','r2','r1:2']);
    assert.deepEqual(await click('#packBox [data-k=bat][data-d="1"]'),['place']);
    assert.deepEqual(await click('#packBox [data-k=stageO2][data-d="-1"]'),['tank-off']);
    // 背包塞满后仍能挂满五瓶；气瓶不进背包格，也能换到指定的侧挂位
    const full16=await p.evaluate(()=>{
      Object.assign(__G.loadout,{stage:0,stageTx:0,stageO2:0,ccr:1,dpv:1,bat:2,reel:4,glow:2}); __G.loadoutGrid=null; __dbg.renderPack(document.querySelector('#packBox'));
      for(const k of ['stage','stageTx','stageDeep','stageEAN','stageO2']) document.querySelector(`#packBox [data-k=${k}][data-d="1"]`).click();
      return {n:document.querySelectorAll('#packBox .bay[data-side]').length,head:document.querySelector('#packBox .packHead b').textContent,inGrid:document.querySelectorAll('#packBox .packGrid [data-type^=stage]').length,
        more:document.querySelector('#packBox [data-k=stage][data-d="1"]').disabled};
    });
    assert.deepEqual(full16,{n:5,head:'16/16',inGrid:0,more:true});
    const place=()=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#packBox .bay[data-side]')].map(b=>[b.querySelector('.bayGas').textContent,b.dataset.mount])));
    const dragTo=async (from,to)=>{ const [a,b]=await p.evaluate((...s)=>s.map(q=>{ const r=document.querySelector(q).getBoundingClientRect(); return [r.x+r.width/2,r.y+r.height/2]; }),from,to); await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0]+12,a[1]); await p.mouse.move(...b,{steps:4}); await p.mouse.up(); };
    const was=await place(), gasAt=key=>Object.keys(was).find(k=>was[k]===key);
    await dragTo('#packBox .bay[data-mount=l1]','#packBox .bay[data-mount=t]');
    const now=await place(); assert.equal(now[gasAt('l1')],'t'); assert.equal(now[gasAt('t')],'l1');
    await p.hover('#packBox .bay[data-mount=t]'); await p.click('#packBox .bay[data-mount=t] .piRm');
    assert.equal(await p.$$eval('#packBox .bay[data-side]',e=>e.length),4);
    // 旧存档把气瓶记在背包格里，读进来改挂到侧挂位
    assert.deepEqual(await p.evaluate(()=>__dbg.PackGrid.fromLoadout({stage:2,bat:1,reel:0,glow:0},[{type:'stage',x:0,y:0},{type:'stage',x:3,y:0},{type:'bat',x:1,y:0}]).map(i=>[i.type,i.x,i.y])),[['stage',-1,0],['stage',-1,1],['bat',1,0]]);
    await heard();
    if(process.env.CAVE_SHOTS) await p.screenshot({path:path.join(process.env.CAVE_SHOTS,'kit-trunk.png')});
    assert.deepEqual(await click('#setClose'),['close']);
    assert.deepEqual(await click('#btnArchive'),['button']);
    await click('#btnAtlas');
    assert.deepEqual(await click('#atlasNext'),['page']);
    assert.equal(await p.$$eval('#atlasList .seal',e=>e.length),5);
    await click('#setClose');
    // 水下取走一瓶，其余瓶子留在原位；再补一瓶时先填空位
    await p.evaluate(()=>{
      Object.assign(__G.loadout,{stage:2,stageTx:1,stageEAN:1,stageO2:1,bat:1,reel:1,glow:1,dpv:0}); __G.loadoutGrid=null;
      __dbg.Dock.enter(0,false); const s=__dbg.shore,d=__G.diver;
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y;
      __dbg.Dock.update(0);
    });
    // 岸上按 M 看地图，L 只收起文字，关掉后仍能走动
    await p.evaluate(()=>{ const s=__dbg.shore; __dbg.Signs.add({pos:s.drop.clone().setY(-9),facing:s.u.clone(),wall:false,text:'此路不通',by:'',mine:true,id:'own:9'}); window.drawn=[]; const c=CanvasRenderingContext2D.prototype,f=c.fillText; c.fillText=function(t,...a){ drawn.push(t); return f.call(this,t,...a); }; });
    const words=()=>p.evaluate(()=>{ drawn.length=0; __dbg.UI.drawMap(__G); return drawn.includes('此路不通'); });
    await p.keyboard.press('KeyM'); assert(await p.$eval('#mapView',e=>!e.classList.contains('hidden')));
    await p.evaluate(()=>{ __dbg.UI.mapZoom=4; });
    assert.equal(await words(),true); await p.keyboard.press('KeyL'); assert.equal(await words(),false);
    assert.equal(await p.$eval('#btnMapLabels',e=>e.getAttribute('aria-pressed')),'false');
    await p.click('#btnMapLabels'); assert.equal(await words(),true);
    await p.keyboard.press('Escape'); assert.deepEqual(await p.evaluate(()=>[__G.mapOpen,__G.state,__dbg.Dock.walking()]),[false,'shore',true]);
    await p.evaluate(()=>{ const s=__dbg.shore;
      document.querySelector('#dockUse').click(); __dbg.beginDiving(); __dbg.tp(s.drop.x,-9,s.drop.z);
      heard.length=0; __dbg.togglePack(true);
    });
    assert.deepEqual(await heard(),['open']);
    const full=await rig('#packOverlay');
    assert.equal(full.worn.length,5); assert(full.inside);
    const moved=await p.evaluate(()=>{
      const d=__G.diver, at=()=>Object.fromEntries([...document.querySelectorAll('#packOverlay .bay[data-side]')].map(b=>[d.tanks[b.dataset.side].name,b.dataset.mount])), before=at();
      const gone=d.tanks[2]; d.detachTank(2); __dbg.renderDivePack();
      const after=at(); delete before[gone.name];
      return {before,after,empty:document.querySelectorAll('#packOverlay .bay.empty').length};
    });
    assert.deepEqual(moved.after,moved.before); assert.equal(moved.empty,1);
    await p.evaluate(()=>__dbg.togglePack(false));
    assert((await heard()).includes('close'));
    // 点亮提示只改透明度，位置始终不动
    const notice=await p.evaluate(async()=>{
      document.querySelector('#achievementNotices').innerHTML=''; __dbg.earnAchievement('crossing');
      const n=document.querySelector('.achievementNotice'), out=[];
      for(let i=0;i<9;i++){ const r=n.getBoundingClientRect(), s=n.querySelector('.seal').getBoundingClientRect(); out.push([r.x,r.y,r.width,s.x,s.y,s.width].map(v=>Math.round(v*10)).join()); await new Promise(r=>setTimeout(r,90)); }
      const names=[n,...n.querySelectorAll('*')].flatMap(e=>[getComputedStyle(e).animationName,getComputedStyle(e,'::before').animationName]).filter(v=>v!=='none');
      const frames=[...document.styleSheets].flatMap(s=>{ try{ return [...s.cssRules]; }catch{ return []; } }).find(r=>r.type===CSSRule.KEYFRAMES_RULE && r.name==='surfaceIn');
      return {still:new Set(out).size,names,props:[...new Set([...frames.cssRules].flatMap(k=>[...k.style]))]};
    });
    assert.deepEqual(notice,{still:1,names:['surfaceIn'],props:['opacity']});
    if(process.env.CAVE_SHOTS) await p.screenshot({path:path.join(process.env.CAVE_SHOTS,'kit-notice.png')});
    assert.deepEqual(errors,[]);
    console.log('PASS: five sidemount positions, stable bays, gear sounds, fade-only notices');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
