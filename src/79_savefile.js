// 存档文件：把一个存档位连同个人生涯存成文件，再从文件读回来。
// 文件来自外部，只认下面列出的字段，类型和范围逐项核对。文字里能拼成网页标签的符号一律去掉。
const SaveFile = (() => {
  const KIND='cave-diving-save', VERSION=1, MAX_BYTES=24*1024*1024;
  const fin=(v,min=-1e7,max=1e7)=>Number.isFinite(v) && v>=min && v<=max;
  const num=(v,fallback=0,min=0,max=1e7)=>fin(v,min,max)?v:fallback;
  const count=(v,fallback=0,max=1e7)=>Number.isInteger(v) && v>=0 && v<=max?v:fallback;
  const text=(v,max=60)=>typeof v==='string'?[...v.replace(/[<>&"'`\\\p{Cc}\p{Cf}]/gu,'')].slice(0,max).join(''):'';
  const list=(v,max,ok)=>Array.isArray(v)?v.slice(0,max).filter(ok):[];
  const xyz=(a,max=1e5)=>Array.isArray(a) && a.length>=6 && a.length<=max && a.length%3===0 && a.every(v=>fin(v,-20000,20000));
  // 日志和规划里字段多，按原样复制数字、短文字和浅层结构。
  function plain(v,depth=0) {
    if (v===null || typeof v==='boolean') return v;
    if (typeof v==='number') return fin(v,-1e15,1e15)?v:0;
    if (typeof v==='string') return text(v,120);
    if (depth>5) return null;
    if (Array.isArray(v)) return v.slice(0,20000).map(x=>plain(x,depth+1));
    if (typeof v!=='object') return null;
    const out={};
    for (const k of Object.keys(v).slice(0,80)) if (/^[A-Za-z]\w{0,23}$/.test(k) && k!=='constructor' && k!=='prototype') out[k]=plain(v[k],depth+1);
    return out;
  }
  function loot(l) {
    l=l && typeof l==='object'?l:{};
    return {tanks:list(l.tanks,8,t=>t && isGas(t.gas) && fin(t.bar,0,300)).map(t=>({gas:t.gas,bar:t.bar,L:STAGE_L})),
      dpv:l.dpv && fin(l.dpv.bat,0,100)?{bat:l.dpv.bat}:null, bat:count(l.bat,0,16), reel:num(l.reel,0,0,2000), glow:count(l.glow,0,200)};
  }
  function dive(r) {
    if (!r || typeof r!=='object' || !Array.isArray(r.p) || r.p.length%3 || !r.p.every(Number.isFinite) || !Array.isArray(r.ev) ||
        !Array.isArray(r.tanks) || !r.tanks.every(t=>t && isGas(t.gas) && [t.s,t.e,t.L].every(Number.isFinite)) ||
        !r.end || typeof r.end.kind!=='string' || ![r.n,r.at,r.time,r.max].every(Number.isFinite)) return null;
    const out=plain(r);
    out.p=r.p.slice(0,3000);
    if (out.plan && !(Array.isArray(out.plan.prof) && out.plan.prof.every(q=>Array.isArray(q) && q.length>=2 && q.every(Number.isFinite)))) out.plan=null;
    out.ev=out.ev.filter(Array.isArray);
    if (!Object.hasOwn(DIFFICULTIES,out.mode)) out.mode='normal';
    return out;
  }
  // 固定地图只需要核对编号范围。随机洞穴要先按种子生成，窄洞编号可能不连续。
  function clean(s, region=null) {
    if (!s || typeof s!=='object' || !Number.isSafeInteger(s.seed) || !s.seed) throw Error('文件里没有可用的存档');
    const gen=Array.isArray(s.gen) && s.gen.length<=8 && s.gen.every(g=>g===null || (g && Array.isArray(g.p) && g.p.length<=512 &&
      g.p.every(Number.isSafeInteger) && Number.isSafeInteger(g.n))) ? s.gen.map(g=>g && {p:[...g.p],n:g.n}) : undefined;
    // 先生成一遍这座洞穴。编号对不上的地点和窄洞不带进来，免得进游戏后才出错。
    let w;
    if (!region) try { w=generateWorld(s.seed,WORLD_CODE(),gen||false); } catch { throw Error('存档里的洞穴无法生成，文件可能已损坏'); }
    const int=max=>v=>Number.isSafeInteger(v) && v>=0 && v<max;
    const sites=region ? region.sites : w.cenotes.length;
    const difficulty=Object.hasOwn(DIFFICULTIES,s.difficulty)?s.difficulty:undefined;
    const out={
      seed:s.seed, gen:gen||w?.gen, updatedAt:num(s.updatedAt,Date.now(),1,864e13), difficulty,
      discovered:[...new Set(list(s.discovered,4096,int(region ? region.places : w.nodes.length)))],
      cells:list(s.cells,400000,k=>Number.isSafeInteger(k) && k>=-16777216 && k<33554432),
      discSq:list(s.discSq,4096,region ? int(region.squeezes) : i=>w.squeezes.some(q=>q.id===i)),
      exploreFrac:num(s.exploreFrac,0,0,1), discoveredNamed:count(s.discoveredNamed,0,4096), namedTotal:region ? region.named : w.nodes.filter(n=>n.name).length,
      trails:list(s.trails,60,a=>xyz(a,60000)).map(a=>[...a]), laid:list(s.laid,2000,a=>xyz(a,60000)).map(a=>[...a]), laidColors:cleanLaidColors(s.laidColors),
      lastCenote:int(sites)(s.lastCenote)?s.lastCenote:0,
      dives:count(s.dives), maxDepthEver:num(s.maxDepthEver,0,0,400), totalDist:num(s.totalDist,0,0,1e9),
      cns:num(s.cns,0,0,1000), restMinutes:count(s.restMinutes,720,1440), inWater:s.inWater===true, supplyInstalled:s.supplyInstalled===true,
      pendingRest:['rescue','rest','interrupted'].includes(s.pendingRest)?s.pendingRest:'',
      staged:list(s.staged,200,t=>t && [t.x,t.y,t.z].every(v=>fin(v,-20000,20000)) && fin(t.bar,0,300) && isGas(t.gas??'air')).map(t=>({
        x:t.x,y:t.y,z:t.z,d:Array.isArray(t.d) && t.d.length===3 && t.d.every(v=>fin(v,-1,1))?[...t.d]:[1,0,0],
        bar:t.bar,L:STAGE_L,gas:t.gas||'air',placedDive:count(t.placedDive),cacheReady:t.cacheReady===true||undefined,supply:t.supply===true||undefined})),
      glowsticks:list(s.glowsticks,2000,g=>Array.isArray(g) && g.length>=3 && g.length<=5 && g.every(Number.isFinite)).map(g=>[...g]),
      signs:Signs.clean(s.signs),
      corpses:list(s.corpses,12,c=>c && [c.x,c.y,c.z].every(v=>fin(v,-20000,20000))).map((c,i)=>({id:count(c.id,i+1),x:c.x,y:c.y,z:c.z,yaw:num(c.yaw,0,-10,10),ccr:c.ccr===true,
        cause:Object.hasOwn(CORPSE_CAUSE_LABEL,c.cause)?c.cause:'drown',diveNum:count(c.diveNum,1),depth:num(c.depth,0,0,400),
        time:num(c.time,Date.now(),1,864e13),inspected:c.inspected===true,loot:loot(c.loot)})),
      history:list(s.history,50,r=>r && Number.isInteger(r.num) && fin(r.depth) && fin(r.distance) && fin(r.seconds,0)).map(r=>({
        num:r.num,start:count(r.start,0,99),exit:Number.isInteger(r.exit)?r.exit:null,result:text(r.result,8),ended:num(r.ended,0,0,1e9),
        seconds:Math.floor(r.seconds),depth:r.depth,distance:Math.round(r.distance),
        rest:Number.isInteger(r.rest)?r.rest:undefined,recovery:Number.isInteger(r.recovery)?r.recovery:undefined})),
    };
    if (Array.isArray(s.T) && [16,32].includes(s.T.length) && s.T.every(p=>fin(p,0,100))) out.T=[...s.T];
    if (fin(s.clockMinutes,0,1e9)) out.clockMinutes=s.clockMinutes;
    if (s.setup) out.setup=diveSetup(difficulty||'normal',s.setup);
    if (s.lastRoute && Number.isInteger(s.lastRoute.num) && xyz(s.lastRoute.pts,60000)) out.lastRoute={num:s.lastRoute.num,pts:[...s.lastRoute.pts]};
    if (s.loadout && typeof s.loadout==='object') {
      out.loadout={};
      for (const k of Object.keys(PACK_ITEMS)) out.loadout[k]=count(s.loadout[k],0,PACK_ITEMS[k].max);
      out.loadout.mixes=list(s.loadout.mixes,STAGE_MAX,isGas);
      if (Object.hasOwn(CCR.presets,s.loadout.diluent)) out.loadout.diluent=s.loadout.diluent;
      if (CCR.setpoints.includes(s.loadout.setpoint)) out.loadout.setpoint=s.loadout.setpoint;
      // 五个侧挂位不占背包格，装满时布局里最多有 21 件。
      out.loadoutGrid=list(s.loadoutGrid,PACK_CAP+STAGE_MAX,i=>i && Object.hasOwn(PACK_ITEMS,i.type) && Number.isInteger(i.x) && Number.isInteger(i.y)).map(({type,x,y,gas})=>({type,x,y,...(type==='stageMix' && isGas(gas)?{gas}:{})}));
    }
    if (s.divelog && typeof s.divelog==='object') {
      out.divelog={v:1,list:list(s.divelog.list,80,r=>r).map(dive).filter(Boolean)};
      const open=dive(s.divelog.open);
      if (open) out.divelog.open=open;
    }
    out.plan=DivePlanner.restore(s.plan,sites);
    return out;
  }
  function read(raw) {
    let data;
    try { data=JSON.parse(raw); } catch { throw Error('这不是本游戏导出的存档文件'); }
    if (data?.kind!==KIND) throw Error('这不是本游戏导出的存档文件');
    if (!(data.version<=VERSION)) throw Error('存档来自更新的游戏版本，请先更新游戏');
    const slot=clean(data.slot), rawSea=data.sea;
    let sea=null;
    if (rawSea != null) {
      if (!REGION_LAYOUT || rawSea.v!==2 || (rawSea.home != null && rawSea.home!==slot.seed))
        throw Error(bi('帕劳进度与这个存档不匹配，未导入', 'Palau progress does not match this save. Nothing was imported.'));
      const zones=[...new Set(list(rawSea.zones,200,id=>REGION_LAYOUT.zones.includes(id)))];
      sea={v:2,home:slot.seed,zones,...clean({...rawSea,seed:REGION_LAYOUT.seed,gen:undefined},REGION_LAYOUT)};
    }
    return {slot,sea,career:data.career && typeof data.career==='object'?data.career:null};
  }
  function pack(slot,career,sea=null) {
    return JSON.stringify({kind:KIND,version:VERSION,exportedAt:new Date().toISOString(),slot,career,...(sea?{sea}:{})});
  }
  function filename(slot,index) {
    const d=new Date(), two=n=>String(n).padStart(2,'0');
    return `洞潜存档${index+1}-洞穴${slot.seed}-${d.getFullYear()}${two(d.getMonth()+1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.json`;
  }
  // 手机优先走系统分享，可以存进“文件”或发给另一台设备。其余情况直接下载。
  async function deliver(name,body) {
    if (/MicroMessenger/i.test(navigator.userAgent)) throw Error('微信内不能保存文件，请点右上角用浏览器打开后再导出');
    const file=new File([body],name,{type:'application/json'});
    if (IS_TOUCH && navigator.canShare?.({files:[file]})) {
      try { await navigator.share({files:[file]}); return true; }
      catch (e) { if (e.name==='AbortError') return false; }
    }
    const a=document.createElement('a'), url=URL.createObjectURL(file);
    a.href=url; a.download=name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return true;
  }
  async function backup(index) {
    const caves=loadAllSlots(), regions=loadRegionSlots();
    if (!StoredSlots.broken(caves,index) && !StoredSlots.broken(regions,index))
      throw Error(bi('存档已变化，请重新打开','Save changed. Reopen the archive.'));
    const slot=StoredSlots.original(caves,index), sea=StoredSlots.original(regions,index);
    return deliver('洞潜存档'+(index+1)+'-待恢复.json',pack(slot,DiveProfile.dump(),sea));
  }
  async function save(index) {
    const failed=index===game.slot && writeSave()===false;
    if (index!==game.slot) DiveProfile.save();
    // 浏览器额度用完或标签页有冲突时，仍然能从内存中带走这次潜水。
    let slot=loadAllSlots()[index], sea=regionProgress(index);
    if (failed) {
      if (SEA) ({slot,sea}=SEA.exportSave());
      else {
        if (slot?.seed!==game.world.seed) sea=null;
        slot=slotData();
      }
    }
    if (!slot) throw Error('这个存档位是空的');
    return deliver(filename(slot,index),pack(slot,DiveProfile.dump(),sea));
  }
  function choose() {
    return new Promise(resolve=>{
      const input=document.createElement('input');
      input.type='file'; input.accept='.json,application/json'; input.id='saveFileInput'; input.hidden=true;
      const done=file=>{ input.remove(); resolve(file); };
      input.onchange=()=>done(input.files[0]);
      input.oncancel=()=>done(null);
      document.getElementById('saveFileInput')?.remove();
      document.body.append(input); input.click();
    });
  }
  // 导入总是替换整个存档位。即使洞穴种子相同，也不拼上旧档里的帕劳地图。
  async function load(index) {
    const file=await choose();
    if (!file) return false;
    if (file.size>MAX_BYTES) throw Error('文件过大，不是本游戏的存档');
    const {slot,career,sea}=read(await file.text()), old=loadAllSlots()[index];
    const about=`洞穴 #${slot.seed} · ${logDifficulty(slot)} · 探索 ${(slot.exploreFrac*100).toFixed(1)}% · 下潜 ${slot.dives} 次 · 保存于 ${fmtSaveTime(slot.updatedAt)}`;
    const oldSea=regionProgress(index);
    const regionNote=sea ? bi(`\n同时导入帕劳 · 下潜 ${sea.dives} 次`, `\nIncludes Palau · ${sea.dives} dives`)
      : oldSea ? bi('\n文件不含帕劳，原有帕劳进度会被清除。','\nThis file has no Palau save. Existing Palau progress will be cleared.') : '';
    const answer=await stationConfirm(`导入到存档位 ${index+1}`,about+regionNote+'\n'+(old?`存档位 ${index+1} 里的洞穴 #${Number(old.seed)} 会被替换，无法撤销。`:'这个存档位目前是空的。'),
      old?'替换并导入':'导入',career?'同时合并生涯档案（勋章、图鉴、累计记录）':'');
    if (!answer) return false;
    const slots=loadAllSlots();
    if (slotRevision(slots[index])!==slotRevision(old) || slotRevision(regionProgress(index))!==slotRevision(oldSea))
      throw Error(bi('确认期间存档已变化，请重新选择', 'This save changed. Please select it again.'));
    slots[index]={...slot, updatedAt:Date.now()};
    try { replaceSlot(slots,index,sea && {...sea,updatedAt:Date.now()}); }
    catch { throw Error(bi('写入失败，原存档未更改。请检查浏览器存储空间。','Import failed. Original save kept. Check browser storage.')); }
    if (career && answer.checked) DiveProfile.absorb(career);
    if (index===game.slot) reloadForSlots();
    return true;
  }
  return {save,backup,load,read,pack,clean,filename};
})();
