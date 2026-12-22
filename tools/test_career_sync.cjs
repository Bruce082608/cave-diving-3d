// node build.js && node tools/test_career_sync.cjs [vault|coop|carry]
// 图鉴和成就在单人、联机、存储写满、旧版页面改写和换地址之后都保持一致。
const assert=require('node:assert/strict');
const {once}=require('node:events');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const puppeteer=require('puppeteer-core');
const {start}=require('../server/rooms.cjs');
const FILE=pathToFileURL(path.resolve(__dirname,'../洞穴潜水.html')).href;
const KEY='wuguang_cave_profile_v1';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[];
async function player(browser) {
  const page=await (await browser.createBrowserContext()).newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1280,height:800});
  await page.evaluateOnNewDocument(()=>{ if(location.protocol!=='about:' && !localStorage.getItem('wuguang_cave_settings_v1')) localStorage.setItem('wuguang_cave_settings_v1',JSON.stringify({quality:'low'})); });
  return page;
}
async function open(page,url) {
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:60000});
  await ready(page);
}
async function ready(page) {
  await page.waitForFunction(()=>window.__dbg?.renderer,{timeout:60000});
  const gpu=await page.evaluate(()=>{ const gl=__dbg.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info'); return e&&gl.getParameter(e.UNMASKED_RENDERER_WEBGL); });
  assert(gpu && !/swiftshader|llvmpipe|warp|microsoft basic render/i.test(gpu),gpu);
  await page.waitForSelector('#loading.hidden',{timeout:60000});
}
const read=page=>page.evaluate(()=>({atlas:[...__G.atlas.found.keys()].sort(),medals:[...__G.achievements].sort(),photos:[...__G.atlas.found.values()].filter(r=>r.photo).length}));
// 直接点亮条目，走和游戏里相同的保存入口。
const light=(page,atlas,medals,photo=true)=>page.evaluate((atlas,medals,photo)=>{
  for(const id of atlas) __G.atlas.found.set(id,{id,depth:12,photo:photo?'data:image/webp;base64,'+'A'.repeat(4000):null,date:Date.now(),difficulty:'normal',coop:!!__G.coop});
  for(const id of medals) __dbg.earnAchievement(id);
  __dbg.DiveProfile.collected();
},atlas,medals,photo);
const has=(state,atlas,medals,what)=>{
  for(const id of atlas) assert(state.atlas.includes(id),what+' 缺图鉴 '+id);
  for(const id of medals) assert(state.medals.includes(id),what+' 缺成就 '+id);
};

async function vault(browser) {
  const p=await player(browser);
  await open(p,FILE+'?debug&seed=2617');
  await light(p,['silver','bream','tite'],['homeWater','deepReturn']);
  await p.evaluate(()=>__dbg.CareerVault.settled());
  // 旧版页面只认识三个字段，会整份覆盖
  await p.evaluate(key=>{ __dbg.DiveProfile.save=()=>{}; localStorage.setItem(key,JSON.stringify({achievements:[],seconds:60,active:60})); },KEY);
  await p.evaluate(()=>{ __G.state='loading'; });
  await open(p,FILE+'?debug&seed=2617');
  has(await read(p),['silver','bream','tite'],['homeWater','deepReturn'],'旧版改写后');
  assert.equal((await read(p)).photos,3);
  assert.equal(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).atlas.length,KEY),3,'存储应当补回');
  // 另一个标签页里的旧版正在运行时，本页立即补写
  await p.evaluate(key=>{ const v=JSON.stringify({achievements:[],seconds:61,active:61}); localStorage.setItem(key,v); dispatchEvent(new StorageEvent('storage',{key,newValue:v})); },KEY);
  assert.equal(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).atlas.length,KEY),3);
  // 更新的版本多出的成就，写回时保留
  await p.evaluate(key=>{ const d=JSON.parse(localStorage.getItem(key)); d.achievements.push('futureMedal'); localStorage.setItem(key,JSON.stringify(d)); },KEY);
  await light(p,['pike'],[]);
  assert(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).achievements.includes('futureMedal'),KEY));
  // 五个大存档把约 5 MB 写满
  await p.evaluate(()=>{ let n=2**22,i=0; while(n>8) try{ localStorage.setItem('fill'+i++,'x'.repeat(n)); }catch{ n>>=1; } });
  await light(p,['bones','pool','fossil'],['expedition']);
  await p.evaluate(()=>__dbg.CareerVault.settled());
  await open(p,FILE+'?debug&seed=2617');
  has(await read(p),['silver','pike','bones','pool','fossil'],['homeWater','expedition','strata'],'存储写满后');
  // 数据库断开后自动重连；读得太慢时，迟到的那份仍会补上
  const slow=await p.evaluate(async()=>{
    const V=__dbg.CareerVault, late=[];
    const data=await V.soon(new Promise(r=>setTimeout(()=>r({achievements:['navigator']}),1800)),d=>late.push(d));
    await new Promise(r=>setTimeout(r,500));
    return {data,late:late.length,on:V.on,saved:await V.write({dives:1})};
  });
  assert.deepEqual(slow,{data:null,late:1,on:true,saved:true});
  console.log('PASS 旧版改写、存储写满、新版成就保留');
  // 同时点亮只响一次，成就声优先；间隔够久再响下一次
  const played=await p.evaluate(async()=>{
    const {audio,achievementNotice,earnAchievement}=__dbg, out=[];
    audio.init(); audio.playCollection=async n=>{ out.push(n); };
    audio.collection('fieldnote'); audio.collection('fieldnote'); audio.collection('medal'); audio.collection('medal'); audio.collection('fieldnote');
    await new Promise(r=>setTimeout(r,400));
    audio.collection('medal');
    await new Promise(r=>setTimeout(r,1300));
    audio.collection('fieldnote');
    await new Promise(r=>setTimeout(r,500));
    audio.collection('fieldnote'); audio.collection('medal');
    await new Promise(r=>setTimeout(r,150));
    return out;
  });
  assert.deepEqual(played,['medal','fieldnote','medal']);
  console.log('PASS 同时点亮只播放一次');
}

async function carry(browser,url) {
  const p=await player(browser);
  await open(p,FILE+'?debug&seed=2617');
  await light(p,['cat','whale'],['crossing']);
  assert(await p.$eval('#btnCarry',b=>!b.hidden));
  const link=await p.evaluate(async()=>__dbg.CareerVault.link(__dbg.DiveProfile.dump()));
  assert(link.startsWith('https://cavediving3d.com/#career='));
  const q=await player(browser);
  await open(q,url+'?debug&seed=3061');
  assert(await q.$eval('#btnCarry',b=>b.hidden));
  await light(q,['shark'],['homeWater']);
  await q.goto('about:blank');
  await open(q,url+'?debug&seed=3061'+link.slice(link.indexOf('#')));
  await q.waitForSelector('#stationConfirm[open]',{timeout:8000});
  // 还没答复就刷新，再次进入仍会询问
  await q.reload({waitUntil:'domcontentloaded'}); await ready(q);
  await q.waitForSelector('#stationConfirm[open]',{timeout:8000});
  assert.match(await q.$eval('#confirmDetail',e=>e.textContent),/图鉴 2 项、成就 1 项/);
  await q.click('#confirmYes');
  await wait(300);
  assert.equal(await q.evaluate(()=>location.hash),'');
  has(await read(q),['cat','whale','shark'],['crossing','homeWater'],'换地址后');
  // 坏数据不影响进入游戏
  await q.goto('about:blank');
  await open(q,url+'?debug&seed=3061#career=zAAAAAAAA');
  await wait(300);
  assert.equal(await q.$('#stationConfirm[open]'),null);
  has(await read(q),['cat','whale','shark'],['crossing','homeWater'],'坏链接后');
  assert.equal(await q.evaluate(()=>location.hash),'');
  // 离谱的累计数不能盖掉真实记录，压缩炸弹在解压途中停下
  const checked=await q.evaluate(async()=>{
    const V=__dbg.CareerVault, P=__dbg.DiveProfile, before=P.dump();
    P.absorb({career:1,seconds:1e300,dives:1e300,distance:1e300,depth:1e300,atlas:'x',achievements:{},halls:5,legacy:7});
    const after=P.dump(), u=V.union({dives:3,atlas:[null,{id:'cat'}]},{dives:1e300,atlas:5});
    const zip=new Uint8Array(await new Response(new Blob([new Uint8Array(3e7)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    let s=''; for(const b of zip) s+=String.fromCharCode(b);
    location.hash='career=z'+btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    return {same:['seconds','dives','distance','depth'].every(k=>before[k]===after[k]),dives:u.dives,atlas:u.atlas.length,bomb:await V.arrive(),hash:location.hash};
  });
  assert.deepEqual(checked,{same:true,dives:3,atlas:1,bomb:null,hash:''});
  console.log('PASS 换地址带走并合并');
}

async function coop(browser,url) {
  const pages=[await player(browser),await player(browser)];
  await Promise.all(pages.map((p,i)=>open(p,url+'?debug&seed='+[2617,3061][i])));
  const [host,guest]=pages;
  await light(host,['silver','bream','shark'],['homeWater','deepReturn']);
  await light(guest,['tite','crystal'],['reelReturn']);
  for(const p of pages) await p.click('#btnCoop');
  await host.click('#coopPrivate');
  await host.click('#coopLan');
  await host.waitForSelector('#coopId',{visible:true,timeout:12000});
  const code=await host.$eval('#coopId',e=>e.value);
  await guest.type('#coopCode',code); await guest.click('#coopJoin');
  await guest.waitForSelector('#coopReady',{visible:true,timeout:12000});
  for(const p of pages) await p.click('#coopReady');
  await host.waitForSelector('#coopGo:enabled',{timeout:12000});
  await Promise.all([...pages.map(p=>p.waitForNavigation({waitUntil:'domcontentloaded',timeout:60000})),host.click('#coopGo')]);
  await Promise.all(pages.map(ready));
  assert(await host.evaluate(()=>!!__G.coop));
  has(await read(host),['silver','bream','shark'],['homeWater','deepReturn'],'房主进联机后');
  has(await read(guest),['tite','crystal'],['reelReturn'],'队友进联机后');
  await light(host,['whale'],['crossing']); await light(guest,['pool'],[]);
  // 直接关页离开和正常退出都要留下联机里点亮的条目
  await Promise.all([host.waitForNavigation({waitUntil:'domcontentloaded',timeout:60000}),host.evaluate(()=>{ __G.coop.leave(); })]);
  await Promise.all([ready(host),open(guest,url+'?debug&seed=3061')]);
  assert(await host.evaluate(()=>!__G.coop));
  has(await read(host),['silver','bream','shark','whale'],['homeWater','deepReturn','crossing'],'房主回到单人后');
  has(await read(guest),['tite','crystal','pool'],['reelReturn'],'队友回到单人后');
  console.log('PASS 单人、联机、返回单人进度一致');
}

(async()=>{
  const only=process.argv[2];
  const server=start({port:0});
  await once(server,'listening');
  const url=`http://127.0.0.1:${server.address().port}/`;
  const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    args:['--mute-audio','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling','--disable-renderer-backgrounding',...(process.platform==='win32'?['--use-angle=d3d11','--force_high_performance_gpu']:[])]});
  try {
    for(const [name,test] of Object.entries({vault,carry,coop})) if(!only || only===name) await test(browser,url);
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); server.close(); }
  process.exit(0);
})().catch(e=>{ console.error(e); process.exit(1); });
