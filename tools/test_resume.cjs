// node build.js && node tools/test_resume.cjs
// 上岸弹窗被浏览器强制关掉后不会卡死；减压、深洞课程能开背包；存气瓶图例；荧光棒颜色。
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const shots=process.env.CAVE_SHOTS;
(async()=>{
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--mute-audio','--disable-background-timer-throttling','--disable-renderer-backgrounding',...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]});
  const errors=[], url=pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug&seed=2617';
  async function open(touch,profile) {
    const p=await (await browser.createBrowserContext()).newPage();
    p.on('pageerror',e=>{ if (!/localStorage/.test(e.message)) errors.push(e.message); });
    await p.setViewport(touch?{width:844,height:390,hasTouch:true,isMobile:true}:{width:1280,height:720});
    await p.evaluateOnNewDocument(()=>{ try { localStorage.getItem('wuguang_cave_settings_v1') || localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})); } catch {} });
    if (profile) await p.evaluateOnNewDocument(v=>{ try { localStorage.getItem('wuguang_cave_profile_v1') || localStorage.setItem('wuguang_cave_profile_v1',v); } catch {} },JSON.stringify(profile));
    await p.goto(url,{waitUntil:'domcontentloaded'});
    await p.waitForSelector('#loading.hidden',{timeout:60000});
    const gpu=await p.evaluate(()=>{ const gl=__dbg.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info'); return e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    console.log('WebGL:',gpu);
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
    return p;
  }
  const esc=async p=>{ for (let i=0;i<4;i++) { await p.keyboard.press('Escape'); await wait(80); } };
  async function shore() {
    const p=await open(false);
    const ashore=async pending=>{
      await p.evaluate(v=>{ document.querySelector('#menu').classList.add('hidden'); __dbg.setDifficulty('normal',true); __G.pendingRest=v; __dbg.Dock.enter(0,false); },pending);
      await p.waitForSelector(pending==='interrupted'?'#rescueDialog[open]':'#restClock[open]',{timeout:5000});
      await wait(250);
    };
    const free=()=>p.waitForFunction(()=>__dbg.Dock.walking() && !document.querySelector('dialog[open]'),{timeout:3000});
    await ashore('rest');
    await p.evaluate(()=>document.activeElement.blur());
    await esc(p); await wait(150);
    await p.waitForSelector('#restClock[open]',{timeout:3000}); // 休息时钟没选完不能消失
    await p.click('#restClock .primary'); await free();
    await ashore('interrupted');
    await esc(p); await wait(150);
    await p.waitForSelector('#rescueDialog[open]',{timeout:3000}); // 救援提示没确认不能消失
    await p.click('#rescueAccept');
    await p.waitForSelector('#restClock[open]');
    await p.click('#restClock .primary'); await free();
    const moved=await p.evaluate(()=>{ const a=__G.diver.pos.clone(); __G.keys.fwd=true; __dbg.step(20,1/30); __G.keys.fwd=false; return a.distanceTo(__G.diver.pos); });
    assert(moved>.2,'确认后能走动 '+moved);
  
    console.log('PASS shore dialogs survive forced close');

    const legend=await p.evaluate(()=>{
      const box=document.createElement('div'); box.className='plLegend'; box.innerHTML='<span class="stg">x</span>'; document.body.append(box);
      const s=getComputedStyle(box.firstChild,'::before'), r=[s.backgroundColor,s.borderRadius,s.transform!=='none']; box.remove(); return r;
    });
    assert.deepEqual(legend,['rgb(240, 186, 44)','1px',true]);
    console.log('PASS stage legend');

    // 荧光棒：装备台选色、投放、存档和联机编号
    await p.evaluate(()=>{ __G.loadout.glow=1; __G.loadoutGrid=null; __G.pendingRest=''; document.querySelector('#btnPack').click(); });
    assert.equal(await p.$$eval('#packBox [data-tint-next]',b=>b.length),2);
    assert(await p.evaluate(()=>{ const a=document.querySelector('#packBox .quickBar').getBoundingClientRect(),b=document.querySelector('#panelCard').getBoundingClientRect(); return a.bottom<=b.bottom; }),'快捷栏不能被颜色按钮挤出去');
    if (shots) { await wait(500); await p.screenshot({path:shots+'bench.png'}); }
    for (let i=0;i<2;i++) await p.$eval('#packBox [data-tint-next="glowColor"]',b=>b.click());
    assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('wuguang_cave_settings_v1')).glowColor),2);
    await p.evaluate(()=>{
      document.querySelector('#setClose').click(); __dbg.Dock.enter(0,false);
      const s=__dbg.shore,d=__G.diver;
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y;
      __dbg.Dock.update(0); document.querySelector('#dockUse').click(); __dbg.beginDiving();
      __G.keys={}; __dbg.togglePack(true);
    });
    await p.$eval('#packOverlay [data-tint-next="glowColor"]',b=>b.click());
    assert.equal(await p.evaluate(()=>__dbg.settings.glowColor),3);
    if (shots) { await wait(400); await p.screenshot({path:shots+'pack.png'}); }
    const glow=await p.evaluate(()=>{
      __dbg.togglePack(false);
      const out=[];
      for (let i=0;i<6;i++) { __dbg.settings.glowColor=i; __dbg.dropGlow(); out.push(__G.glowsticks.at(-1).color); }
      __dbg.step(1,1/60);
      const data=__dbg.U.uGlow.value.image.data, n=__dbg.U.uGlowCount.value;
      __dbg.writeSave();
      const saved=__dbg.loadAllSlots()[__G.slot].glowsticks.map(g=>g[4]??0);
      return {out,n,halos:new Set(Array.from({length:n},(_,i)=>[...data.slice((256+i)*4,(256+i)*4+3)].map(v=>v.toFixed(2)).join())).size,saved};
    });
    assert.deepEqual(glow.out,[0,1,2,3,4,5]); assert.deepEqual(glow.saved,glow.out); assert.equal(glow.n,6); assert.equal(glow.halos,6);
    if (shots) for (let c=0;c<6;c++) {
      await p.evaluate(c=>{
        for (const g of [...__G.glowsticks]) __dbg.removeGlow(g);
        const w=__G.world,t=w.tunnels[1],m=t.pts[t.pts.length>>1],q=t.pts[(t.pts.length>>1)+3];
        __dbg.tp(m.x,m.y,m.z,Math.atan2(m.x-q.x,m.z-q.z),0); __G.diver.light.mode='off';
        __dbg.settings.glowColor=c; __G.diver.glows=9; __dbg.dropGlow();
        const f=__G.diver.forward(new __dbg.THREE.Vector3()); __G.glowsticks[0].pos.copy(__G.diver.pos).addScaledVector(f,2.2); __G.glowsticks[0].settled=true;
        __G.diver.vel.set(0,0,0);
      },c);
      await wait(900); await p.screenshot({path:shots+'glow'+c+'.png'});
    }
    // 自配气调到 0% 氧：编辑框认 0，任何深度都算不能直接呼吸，但能接 CCR 稀释口
    const zero=await p.evaluate(()=>{
      __dbg.togglePack(false); __G.loadout.stageMix=1; __G.loadout.mixes=['m32-0']; __G.loadoutGrid=null;
      const box=document.createElement('div'); box.id='mixTest'; document.body.append(box); __dbg.renderPack(box);
      const set=(k,v)=>{ const e=box.querySelector('['+k+']'); e.value=v; e.dispatchEvent(new Event('change')); };
      set('data-mix-o2','0'); set('data-mix-he','50');
      const out={gas:__G.loadout.mixes[0],text:box.querySelector('.mixEditor small').textContent,o2:box.querySelector('[data-mix-o2]').value}; box.remove();
      const d=__G.diver; d.tanks.push({gas:out.gas,L:11,bar:200,name:'自配瓶1'}); d.active=d.tanks.length-1;
      
      for (let i=0;i<150;i++) __dbg.step(1,1/30);
      out.under=d.gasUnder; out.lean=d.lean; out.finite=[d.po2,d.lean,d.cns,d.co2].every(Number.isFinite); out.warn=document.querySelector('#warn').textContent;
      d.active=0; d.tanks.pop(); d.lean=0; return out;
    });
    assert.equal(zero.gas,'m0-50'); assert.equal(zero.o2,'0'); assert.match(zero.text,/只作稀释气/);
    assert(zero.under>100 && zero.lean>.2 && zero.finite,JSON.stringify(zero));
    console.log('PASS zero-oxygen mix',zero.warn);
    // 引导绳：按所选颜色布线，存档分开记颜色
    const ropes=await p.evaluate(()=>{
      const w=__G.world,t=w.tunnels[1],V=__dbg.THREE.Vector3; __G.lines=__G.lines.filter(l=>l.permanent);
      for (let c=0;c<6;c++) __G.lines.push({pts:[0,1,2].map(k=>new V(t.pts[0].x+c*.3-.8,t.pts[0].y+.2,t.pts[0].z+k*.5)),exitAtStart:true,permanent:false,color:c});
      __dbg.settings.ropeColor=3; __G.diver.reel.left=100; __dbg.startReel();
      const laying=__G.lines.at(-1).color; __dbg.stopReel(); __G.lines=__G.lines.filter(l=>l.permanent || l.pts.length===3 && !l.netKey).slice(0,__G.lines.filter(l=>l.permanent).length+6);
      __dbg.rebuildLaidLines();
      __dbg.writeSave(); return {laying,tags:Object.values(__dbg.loadAllSlots()[__G.slot].laidColors).sort()};
    });
    assert.deepEqual(ropes,{laying:3,tags:[1,2,3,4,5]});
    // 重新载入后颜色还在
    await p.evaluate(()=>{ for (const g of [...__G.glowsticks]) __dbg.removeGlow(g); __dbg.settings.glowColor=4; __G.diver.glows=3; __dbg.dropGlow(); __dbg.writeSave(); });
    await p.reload({waitUntil:'domcontentloaded'}); await p.waitForSelector('#loading.hidden',{timeout:60000});
    assert.deepEqual(await p.evaluate(()=>__G.glowsticks.map(g=>g.color)),[4]);
    assert.deepEqual(await p.evaluate(()=>__G.lines.filter(l=>!l.permanent).map(l=>l.color)),[0,1,2,3,4,5]);
    console.log('PASS glowstick and line colours: bench, pack, render, save');
  }
  async function school(touch) {
    const certs=Object.fromEntries(['ow','cavern','intro','mix','ccr','cave','deco'].map((k,i)=>[k,{at:1797800000000+i,no:'WG-TEST-'+i}]));
    const p=await open(touch,{career:1,school:{done:['deco.1','deep.1','deep.2'],certs}});
    for (const [cert,lesson,gas] of [['deco','2','ean'],['deep','3','tx']]) {
      // 选课后进入页面会按课程重载，再从水下开始
      await p.evaluate((c,l)=>{ __dbg.School.enter(c,l); },cert,lesson).catch(()=>{});
      await p.waitForFunction(()=>document.querySelector('#schoolGo')?.getClientRects().length && document.querySelector('#loading.hidden'),{timeout:45000});
      await wait(600); await p.$eval('#schoolGo',b=>b.click());
      await p.waitForFunction(()=>__dbg.School.run,{timeout:8000});
      // 课程从平台开始：翻过说明，按交互键跳水，跳过入水镜头
      for (let i=0;i<40 && await p.evaluate(()=>__G.state)!=='diving';i++) {
        await p.evaluate(()=>{
          const {School,shore:s,Dock}=__dbg, d=__G.diver, now=School.run?.steps[School.run.i];
          if (__G.state==='entering') __dbg.cineSkip();
          else if (now?.read) School.key({code:'Enter',preventDefault(){}});
          else if (__G.state==='shore' && now?.jump) { d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y; Dock.update(0); document.querySelector('#dockUse').click(); }
        });
        await wait(300);
      }
      await p.waitForFunction(()=>window.__G?.state==='diving' && window.__dbg?.School.run,{timeout:12000}).catch(async e=>{ throw Error(await p.evaluate(()=>JSON.stringify({state:__G.state,run:!!__dbg.School.run,i:__dbg.School.run?.i,go:!!document.querySelector('#schoolGo')?.getClientRects().length,panel:document.querySelector('#panelCard')?.innerText.slice(0,150)}))+e.message); });
      const opened=await p.evaluate(()=>{
        const b=document.querySelector('#tPack');
        return {shown:b?!!b.getClientRects().length:null};
      });
      if (touch) { assert(opened.shown,cert+' 触屏应显示背包按钮'); await p.tap('#tPack'); }
      else await p.keyboard.press('Tab');
      await p.waitForFunction(()=>__G.packOpen,{timeout:3000});
      const n=await p.evaluate(gas=>{ const i=__G.diver.tanks.findIndex(t=>t.gas===gas); document.querySelector('#packOverlay [data-side="'+i+'"]').click(); return [i,__G.diver.active]; },gas);
      assert(n[0]>0 && n[0]===n[1],cert+' 背包里点气瓶换气 '+n);
      if (shots) { await wait(400); await p.screenshot({path:shots+'school-'+cert+(touch?'-touch':'')+'.png'}); }
    }
    console.log('PASS school pack in deco and deep',touch?'touch':'desktop');
  }
  async function coop() {
    const server=require('../server/rooms.cjs').start({port:0});
    await require('node:events').once(server,'listening');
    const join=async()=>{
      const p=await (await browser.createBrowserContext()).newPage(); p.setDefaultTimeout(45000);
      p.on('pageerror',e=>errors.push(e.message));
      await p.setViewport({width:1100,height:650});
      await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low',qualityV2:true,qualityAuto:false})));
      await p.goto('http://127.0.0.1:'+server.address().port+'/?debug&seed=2617',{waitUntil:'domcontentloaded'});
      await p.waitForSelector('#loading.hidden'); return p;
    };
    const click=(p,s)=>p.$eval(s,b=>b.click());
    try {
      const host=await join(), guest=await join();
      // 房主存档里先有一条红绳
      await host.evaluate(()=>{ const t=__G.world.tunnels[1],V=__dbg.THREE.Vector3; __G.lines.push({pts:t.pts.slice(4,8).map(q=>new V(q.x,q.y+.2,q.z)),exitAtStart:true,permanent:false,color:1}); __dbg.setDifficulty('normal',true); });
      await click(host,'#btnCoop'); await host.type('#coopNick','阿澄'); await click(host,'#coopLan'); await host.waitForSelector('#coopId',{visible:true});
      await click(guest,'#btnCoop'); await guest.type('#coopNick','小鱼'); await guest.type('#coopCode',await host.$eval('#coopId',e=>e.value)); await click(guest,'#coopJoin');
      for (const p of [host,guest]) { await p.waitForSelector('#coopReady',{visible:true}); await click(p,'#coopReady'); }
      await host.waitForSelector('#coopGo:enabled');
      await Promise.all([...[host,guest].map(p=>p.waitForNavigation({waitUntil:'domcontentloaded'})),click(host,'#coopGo')]);
      await Promise.all([host,guest].map(p=>p.waitForFunction(()=>window.__G?.state==='shore' && __G.coop?.started)));
      assert(await guest.evaluate(()=>__G.lines.some(l=>l.netKey==='base:0' && l.color===1)),'房主旧绳的颜色');
      await host.evaluate(()=>{
        const V=__dbg.THREE.Vector3,p=__dbg.shore.drop.clone().setY(-3);
        const l={pts:[p.clone(),p.clone().add(new V(1,0,0))],exitAtStart:true,permanent:false,color:4}; __G.lines.push(l); __G.coop.lineUpdate(l); window.mine=l;
        __G.coop.glow(p,new V(0,0,1),2); __G.coop.glow(p,new V(0,0,1));
      });
      await guest.waitForFunction(()=>__G.lines.some(l=>l.color===4 && l.pts.length===2) && __G.glowsticks.length===2,{timeout:8000});
      assert.deepEqual(await guest.evaluate(()=>__G.glowsticks.map(g=>g.color).sort()),[0,2]);
      // 收回仍然对得上号
      await host.evaluate(()=>__G.coop.cutLine(window.mine));
      await guest.waitForFunction(()=>!__G.lines.some(l=>l.color===4),{timeout:8000});
      console.log('PASS co-op colours: saved line, new line, glowsticks, recover');
    } finally { server.close(); }
  }
  try {
    // PART 只跑一部分，可以同时开几个
    const jobs={shore,desktop:()=>school(false),touch:()=>school(true),coop};
    for (const [k,f] of Object.entries(jobs)) if (!process.env.PART || process.env.PART===k) await f();
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exit(1); });
