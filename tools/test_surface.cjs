// node build.js && node tools/test_surface.cjs
// 探头出水、水面呼吸、队友在水面的姿势，以及高精度遗体。
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
(async()=>{
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--mute-audio',...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]});
  try {
    const p=await browser.newPage(), errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.setViewport({width:1280,height:720});
    await p.evaluateOnNewDocument(()=>localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})));
    await p.goto(pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href+'?debug&seed=2617');
    await p.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});
    const gpu=await p.evaluate(()=>{ const gl=__dbg.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info'); return e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
    console.log('WebGL:',gpu);
    assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu));
    await p.waitForSelector('#loading.hidden',{timeout:90000});
    await p.evaluate(()=>{
      window.requestAnimationFrame=()=>0;
      __dbg.setDifficulty('normal',true);
      Object.assign(__G.loadout,{stage:2,stageTx:1,dpv:1,glow:1,bat:1,reel:1}); __G.loadoutGrid=null;
      __dbg.Dock.enter(0,false); const s=__dbg.shore,d=__G.diver;
      d.pos.copy(s.origin).addScaledVector(s.u,s.front+.45).addScaledVector(s.v,s.jumpV); d.pos.y=s.stand.y;
      __dbg.Dock.update(0); document.querySelector('#dockUse').click(); __dbg.beginDiving();
      d.dpvOn=false; __dbg.tp(s.drop.x-s.u.x*4,-2.2,s.drop.z-s.u.z*4,s.yaw+Math.PI,0); __dbg.step(1,.001);
      window.run=(n,keys={})=>{ Object.assign(__G.keys,{up:false,down:false,fwd:false},keys); let low=9,high=-9,jump=0,last=d.pos.y;
        for(let i=0;i<n;i++) { __dbg.step(1,1/30); jump=Math.max(jump,Math.abs(d.pos.y-last)); last=d.pos.y; low=Math.min(low,last); high=Math.max(high,last); }
        return {y:last,low,high,jump,out:d.headOut,float:d.afloat,bar:d.tanks[0].bar,gas:d.gasDef.id,dead:d.dead,lean:d.lean}; };
    });
    const run=(n,keys)=>p.evaluate((n,k)=>run(n,k),n,keys);
    let r=await run(140,{up:true});
    assert(r.out && r.float && r.y>.05 && r.y<.3 && r.jump<.12,JSON.stringify(r));
    const bar=r.bar;
    r=await run(150);
    assert(r.out && r.low>.05 && r.high<.3,'松手后浮在水面');
    assert.equal(r.bar,bar,'露出水面不耗气瓶');
    // 吸着低氧混合气浮出水面不会缺氧，气瓶吸空也能呼吸
    r=await p.evaluate(()=>{ const d=__G.diver, i=d.tanks.findIndex(t=>t.gas==='tx'); d.switchToTank(i); d.tanks[i].bar=0; const r=run(200); d.tanks[i].bar=200; d.switchToTank(0); return {...r,out:d.outOfGas}; });
    assert(r.gas==='air' && !r.dead && r.lean<.05 && !r.out,JSON.stringify(r));
    r=await run(45,{down:true});
    assert(!r.out && !r.float && r.y<-.4 && r.jump<.12,'下潜时平稳没入');
    assert((await run(60)).bar<bar,'回到水下恢复耗气');
    // 远处的水道顶上没有空气，不会浮出去
    assert(await p.evaluate(()=>{ const n=__G.world.nodes.find(n=>n.type==='chamber'); __dbg.tp(n.x,n.y,n.z); return !run(20,{up:true}).float; }));
    // 队友浮在水面时竖起身子，水下仍是平趴；岸上的人照常可见
    const team=await p.evaluate(()=>{
      const R=__dbg.RemoteDivers, s=__dbg.shore, a=s.drop, d=__G.diver; __dbg.tp(a.x-s.u.x*4,.17,a.z-s.u.z*4,s.yaw+Math.PI,0); __dbg.step(1,.001);
      R.prepare(3);
      const mk=(id,slot,p,state,wet)=>({id,slot,p,f:[-s.u.x,0,-s.u.z],state,wet,roll:0,speed:0,light:0,kit:[],at:performance.now()});
      for(let i=0;i<40;i++) R.update(1/30,[mk('a',0,[a.x,.17,a.z],'diving',1),mk('b',1,[a.x+1.5,-1.2,a.z],'diving',1),mk('c',2,[s.origin.x,s.stand.y,s.origin.z],'shore',0)]);
      const all=[]; __dbg.scene.traverse(o=>{ if(o.name==='RemoteDiver'){ let body; o.traverse(b=>{ if(b.name==='Body') body=b; }); all.push({visible:o.visible,tilt:body.rotation.x}); } });
      R.clear(); return all;
    });
    assert.equal(team.length,3); assert(team.every(t=>t.visible));
    assert(Math.abs(team[0].tilt)<.4 && team[1].tilt<-1.4 && Math.abs(team[2].tilt)<.2,JSON.stringify(team));
    // 遗体与玩家同一套模型，余留装备取走一件少一件，身体贴着洞底
    const body=await p.evaluate(()=>{
      const n=__G.world.nodes.find(n=>n.type==='grotto'), d=__G.diver, T=__dbg.THREE; __dbg.tp(n.x,n.y,n.z);
      const c=__dbg.leaveCorpse('drown'), m=c.mesh.userData.model, tris=()=>m.mesh.geometry.drawRange.count/3, full=tris();
      c.mesh.updateMatrixWorld(true);
      const heights=['Head','LeftHip','RightHip','LeftFin','RightFin'].map(k=>{ let b; m.mesh.traverse(o=>{ if(o.name===k) b=o; }); const v=b.getWorldPosition(new T.Vector3()); return __dbg.WF.field(v.x,v.y,v.z); });
      const steps=[full]; __G.diver.tanks.splice(1); __G.diver.worn.length=0; d.renumber();
      __dbg.openCorpseModal(c); const take=k=>{ document.querySelector(`#corpseCard [data-lk=${k}]`).click(); steps.push(tris()); };
      take('tank'); take('tank'); __dbg.closeCorpseModal();
      return {full,steps,heights,verts:m.mesh.geometry.attributes.position.count};
    });
    console.log('遗体',JSON.stringify(body));
    assert(body.full>100000,'高精度模型');
    assert(body.steps[0]>body.steps[1] && body.steps[1]>body.steps[2]);
    assert(body.heights.every(v=>v>-.12 && v<.75),'身体没有埋进洞底或悬空');
    assert.deepEqual(errors,[]);
    console.log('PASS: head above water, surface breathing, floating teammates, detailed bodies');
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
