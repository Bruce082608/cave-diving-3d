// 生涯与地图独立。新条件使用新 ID，旧勋章归档，保留已开放的观察权限。
const ACHIEVEMENTS = {
  homeWater: {name:'水面之下',detail:'同一潜达到 10 米深，游动至少 50 米后安全出水。'},
  firstLight: {name:'微光中的生命',detail:'累计点亮 5 项图鉴，至少包含一种生物和一种地质景观。'},
  reelReturn: {name:'一线归途',detail:'同一潜连续布线 30 米，沿这条自布线往回游 20 米，再安全出水。'},
  expedition: {name:'分段远征',detail:'距入水点至少 80 米处挂一只有余气的侧挂瓶，安全出水。后续潜次亲自取回并再次安全出水。'},
  crossing: {name:'另一片天空',detail:'从一座天坑入水，穿越洞穴水系，在另一座天坑安全出水。'},
  grottoReturn: {name:'岩缝之后',detail:'穿过极限窄洞进入密室，沿原路穿回并安全出水。'},
  deepReturn: {name:'百米归航',detail:'下潜至 100 米，完成当前难度要求的减压停留，安全出水。'},
  cartographer: {name:'黑暗中的制图师',detail:'亲自照亮巨人厅、大教堂和永夜殿的岩面，每次记录后安全出水。可跨地图累计。'}
};
const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS);
const HIDDEN_ACHIEVEMENTS = {
  catfishHunter: {name:'巨型鲶鱼猎手',detail:'追上被灯光惊动的巨型鲶鱼。',hint:'有些东西比你的灯光逃得更快。'},
  sharkDance: {name:'与鲨共舞',detail:'在 5 米内连续照亮同一条皱腮鲨 10 秒，全程未被扑咬并安全出水。',hint:'保持距离，耐心等待它经过。'},
  strata: {name:'地质年代',detail:'收录菊石化石、大鱼遗骸和洞珠池。',hint:'岩石也曾拥有生命。'},
  needle: {name:'穿针引线',detail:'穿过针眼进入地心厅，沿原路穿回并安全出水。',hint:'最狭窄的地方，也许真的能够通过。'},
  navigator: {name:'无光领航员',detail:'在完全拟真难度下，从另一座天坑安全出水。可使用推进器。',hint:'没有地图，指尖的绳索通往另一片天空。'},
  abyssEmissary: {name:'凝视深渊',detail:'抵达约 301 米深的永寂深渊岩底。',hint:'裂隙之后，还有更深的黑暗。'},
  whaleLight: {name:'鲸落之境',detail:'收录深渊巨鱼和鲸落，亲自唤醒鲸骨上的发光群落。',hint:'有一种死亡，孕育了光。'},
  daylight: {name:'重见天日',detail:'在正常或完全拟真难度抵达永寂深渊岩底，完成减压并安全出水。',hint:'抵达最深处，只完成了一半。'}
};
const SECRET_IDS=Object.keys(HIDDEN_ACHIEVEMENTS);
const LEGACY_IDS=['firstDive','safeReturn','newExit','layLine','stageTank','stagedPickup','hundredMeters','abyssEmissary'];
const CAREER_HALLS=['pillars','arches','bridge'];
function mainAchievementCount(earned) { return ACHIEVEMENT_IDS.filter(id=>earned.has(id)).length; }
function hasAllAchievements(earned) { return ACHIEVEMENT_IDS.every(id=>earned.has(id)); }
function canObserve(){ return DiveProfile.observer || hasAllAchievements(game.achievements); }
function restoreAchievements(save) {
  const ids=Array.isArray(save.achievements)?save.achievements:[];
  const earned=new Set(ids.filter(id=>LEGACY_IDS.includes(id)||ACHIEVEMENT_IDS.includes(id)||SECRET_IDS.includes(id)));
  return earned;
}

const DiveProfile=(()=>{
  const key='wuguang_cave_profile_v1', halls=new Set(), legacy=new Set();
  let ready=false, dirty=false, observer=false, wake=false;
  const totals={seconds:0,active:0,dives:0,distance:0,depth:0,brought:0};
  let elapsed=0, active=0, dives=0, distance=0;
  const positive=x=>Number.isFinite(x)&&x>0?x:0;
  function read(){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
  function accept(ids,old=false){
    for(const id of ids){
      if(old&&LEGACY_IDS.includes(id)) legacy.add(id);
      if(ACHIEVEMENT_IDS.includes(id)||SECRET_IDS.includes(id)) game.achievements.add(id);
    }
  }
  function merge(data){
    if(!data) return;
    for(const k in totals) totals[k]=Math.max(totals[k],positive(data[k]));
    for(const id of CAREER_HALLS) if(data.halls?.includes?.(id)) halls.add(id);
    accept(restoreAchievements(data),!data.career);
    accept(restoreAchievements({achievements:data.legacy||[]}),true);
    observer ||= data.observer===true || LEGACY_IDS.every(id=>legacy.has(id)) || hasAllAchievements(game.achievements);
    wake ||= data.wake===true;
    game.atlas.merge(data.atlas);
  }
  function collect(silent=false){
    const found=game.atlas.found;
    const check=(id,condition)=>{
      if(!condition||game.achievements.has(id)) return;
      if(silent){game.achievements.add(id); dirty=true;}else earnAchievement(id);
    };
    check('firstLight',found.size>=5 && ATLAS_ENTRIES.slice(0,10).some(e=>found.has(e.id)) &&
      ATLAS_ENTRIES.slice(10,19).some(e=>found.has(e.id)));
    check('strata',['fossil','bones','pool'].every(id=>found.has(id)));
    check('whaleLight',wake && found.has('giant') && found.has('whale'));
    check('cartographer',halls.size===3);
  }
  function load(slots){
    const data=read();
    merge(data);
    if(!data?.career){
      for(const slot of slots.filter(Boolean).sort((a,b)=>(a.updatedAt||0)-(b.updatedAt||0))){
        // 仅合并个人记录，地图上的共享地点、绳索不算成就。
        if(Array.isArray(slot.achievements)) accept(restoreAchievements(slot),true);
        game.atlas.merge(slot.atlas);
        totals.dives+=positive(slot.dives);
        totals.distance+=positive(slot.totalDist);
        totals.depth=Math.max(totals.depth,positive(slot.maxDepthEver));
        if(data) continue;
        const log=new Map();
        for(const r of slot.history||[]) if(r?.num>0) log.set(r.num,positive(r.seconds));
        for(const r of [...(slot.divelog?.list||[]),slot.divelog?.open])
          if(r?.n>0&&positive(r.time)) log.set(r.n,r.time);
        for(const t of log.values()) totals.seconds+=t;
      }
      observer ||= LEGACY_IDS.every(id=>legacy.has(id));
      dirty=true;
    }
    ready=true;
    collect(true);
    announced=witness();
    save();
  }
  function save(){
    if(!ready||!(dirty||elapsed||active||dives||distance)) return;
    merge(read());
    observer ||= hasAllAchievements(game.achievements);
    const next={...totals,seconds:totals.seconds+elapsed, active:totals.active+active,
      dives:totals.dives+dives,distance:totals.distance+distance};
    const data={...next,career:1,observer,wake,halls:[...halls],legacy:[...legacy],
      achievements:[...game.achievements],atlas:[...game.atlas.found.values()]};
    try{
      try{localStorage.setItem(key,JSON.stringify(data));}
      catch(err){
        if(err.name!=='QuotaExceededError') throw err;
        // 仅跳过新增的照片，优先保留已存的首见照片和所有条目。
        const saved=new Map((read()?.atlas||[]).map(r=>[r.id,r.photo]));
        data.atlas=data.atlas.map(r=>({...r,photo:saved.get(r.id)}));
        localStorage.setItem(key,JSON.stringify(data));
      }
      Object.assign(totals,next);
      elapsed=active=dives=distance=0; dirty=false;
    }catch{
      if(!saveFailWarned){
        saveFailWarned=true;
        UI.showToast('个人档案未能保存，请检查本机存储空间。','bad',8000);
      }
    }
  }
  // 存档文件里附带的生涯：只合并，不覆盖。勋章、图鉴取并集，累计数取较大的一份。
  function dump(){ save(); return read(); }
  function absorb(data){
    if(!ready||!data||typeof data!=='object') return;
    merge(data); collect(true); dirty=true;
    announced=witness();
    save();
    if(game.state==='menu') render();
  }
  const time=n=>[Math.floor(n/3600),Math.floor(n/60)%60,Math.floor(n)%60].map(v=>String(v).padStart(2,'0')).join(':');
  function render(){
    $('totalDiveTime').textContent=time(totals.seconds+elapsed);
    $('activeDiveTime').textContent=time(totals.active+active);
    $('btnObserve').disabled=!canObserve();
    $('observeLock').classList.toggle('hidden',canObserve());
    const count=mainAchievementCount(game.achievements);
    $('observeProgress').textContent=count+'/8';
    $('achievementLabel').textContent=count+' / 8　✦ '+SECRET_IDS.filter(id=>game.achievements.has(id)).length+' / 8';
    $('atlasLabel').textContent=game.atlas.found.size+' / '+ATLAS_ENTRIES.length;
    $('careerBadge').hidden=!witness();
    $('careerStats').textContent=(totals.dives+dives)+' 潜　'+((totals.distance+distance)/1000).toFixed(2)+' km　↓ '+totals.depth.toFixed(1)+' m'+(totals.brought?'　带回 '+totals.brought+' 人':'');
  }
  function witness(){return hasAllAchievements(game.achievements)&&SECRET_IDS.every(id=>game.achievements.has(id))&&game.atlas.found.size===ATLAS_ENTRIES.length;}
  function sync(e){
    if(!ready||e.key!==key||!e.newValue) return;
    merge(read()); collect(true); save();
    if(game.state==='menu') render();
  }
  let announced=false;
  function unlock(){
    dirty=true; save();
    if(ready&&game.state==='menu') render();
    if(ready&&!announced&&witness()){
      announced=true;
      achievementNotice('✦ 无光带的见证者 ✦');
      game.coop?.publishTitle();
    }
  }
  return {load,save,dump,absorb,render,sync,unlock,witness,halls, get observer(){return observer;}, get depth(){return totals.depth;},
    get brought(){return totals.brought;}, recovered(){totals.brought++; dirty=true; save();},
    begin(){dives++; save();},
    tick(sec,real,meters,depth){
      elapsed+=positive(sec); active+=positive(real); distance+=positive(meters);
      totals.depth=Math.max(totals.depth,positive(depth));
    },
    collected(){collect();unlock();},
    awaken(){if(!wake){wake=true;collect();unlock();}},
    returned(ids){for(const id of ids) halls.add(id); collect();unlock();}
  };
})();

// 单潜判定只读取本人动作。存瓶用单机瓶记录或联机账本中的 key + version 标识。
const CareerDive=(()=>{
  let run=null;
  const confirmed=new Map();
  function begin(){
    run={entry:game.lastCenote, origin:game.diver.pos.clone(), halls:new Set(), lines:[], stages:new Set(),
      holes:new Map(),shark:null,watch:0,back:0,laid:0};
    DiveProfile.begin();
  }
  function place(st){
    if(run&&!st.supply&&st.bar>3&&run.origin.distanceTo(st.np)>=80) run.stages.add(st);
  }
  function pickup(st){
    if(run && !st.supply && st.bar>3 && st.cacheReady && st.placedDive<game.dives) run.retrieved=true;
  }
  function network(key,version,np,bar){
    const record={np,bar,placedDive:game.dives,version};
    confirmed.set(key,record);
    place(record);
  }
  function take(key,version,bar){
    const st=confirmed.get(key);
    if(st?.version===version) pickup({...st,bar});
    confirmed.delete(key);
  }
  function line(line){
    if(!run) return;
    let length=0;
    const marks=line.pts.map((p,i,a)=>i?(length+=p.distanceTo(a[i-1])):0);
    run.laid=Math.max(run.laid,length);
    if(length>=30) run.lines.push({line,marks,from:length,last:length});
  }
  function trace(p,item){
    if(!game.lines.includes(item.line)) return;
    const {pts}=item.line, v=trace.v??=new THREE.Vector3(), q=trace.q??=new THREE.Vector3();
    let best=2.5**2, at=null;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1], b=pts[i];
      v.subVectors(b,a);
      const t=clamp(q.subVectors(p,a).dot(v)/(v.lengthSq()||1),0,1);
      const d=q.copy(a).addScaledVector(v,t).distanceToSquared(p);
      if(d<best){best=d;at=lerp(item.marks[i-1],item.marks[i],t);}
    }
    if(at===null){item.last=null;return;}
    if(item.last===null||Math.abs(at-item.last)>3) item.from=at;
    item.from=Math.max(item.from,at);
    item.last=at;
    run.back=Math.max(run.back,item.from-at);
  }
  function sample(p){
    if(!run || game.observer) return;
    if(run.back<20 && !game.achievements.has('reelReturn')) for(const item of run.lines) trace(p,item);
    for(const sq of game.world.squeezes){
      if(sq.kind!=='needle'&&sq.kind!=='grotto'&&sq.kind!=='fissure') continue;
      const step=run.holes.get(sq)||0;
      if(step===5) continue;
      // 必须依次经过入口、窄段中点、密室、中点、原入口。队友测绘不计。
      const pts=sq.pts, n=game.world.nodes[sq.to];
      const reached=step===2
        ? ((p.x-n.x)/n.rx)**2+((p.y-n.y)/n.ry)**2+((p.z-n.z)/n.rz)**2<.9
        : p.distanceToSquared(pts[step%2?Math.floor(pts.length/2):0])<2.4**2;
      if(reached){
        run.holes.set(sq,step+1);
        if(step===4){run.grotto=true;if(sq.kind==='needle') run.needle=true;}
      }
    }
  }
  function observe(hits,dt){
    if(!run || run.danced || run.bitten || game.achievements.has('sharkDance')) return;
    let target=null;
    for(const [key,id] of hits) if(id==='shark' &&
        game.diver.pos.distanceToSquared((observe.pos??=new THREE.Vector3()).setFromMatrixPosition(key.matrix))<=25){
      target=key; if(key===run.shark) break;
    }
    run.watch=target ? (target===run.shark?run.watch:0)+dt : 0;
    run.shark=target;
    if(run.watch+1e-6>=10) run.danced=true;
  }
  function surface(cen,safe){
    const r=run; run=null;
    if(!r || !safe || game.observer) return;
    const d=game.diver, different=cen.id!==r.entry;
    for(const st of r.stages) st.cacheReady=true;
    if(d.maxDepth>=10 && d.dist>=50) earnAchievement('homeWater');
    if(r.back>=20) earnAchievement('reelReturn');
    if(r.retrieved) earnAchievement('expedition');
    if(different) earnAchievement('crossing');
    if(r.grotto) earnAchievement('grottoReturn');
    if(d.maxDepth>=100 && d.ceil<=0) earnAchievement('deepReturn');
    if(r.danced&&!r.bitten&&game.atlas.found.has('shark')) earnAchievement('sharkDance');
    if(r.needle) earnAchievement('needle');
    if(different&&game.difficulty==='real') earnAchievement('navigator');
    if(r.floor&&game.difficulty!=='casual'&&d.ceil<=0) earnAchievement('daylight');
    DiveProfile.returned(r.halls);
  }
  function revisit(id){
    return !!run && ((CAREER_HALLS.includes(id)&&!DiveProfile.halls.has(id)&&!run.halls.has(id)) ||
      (id==='shark'&&!run.danced&&!run.bitten&&!game.achievements.has('sharkDance')));
  }
  return {begin,place,pickup,network,take,line,sample,observe,surface,revisit,
    get current(){return run;}, cancel(){run=null;},
    scan(id){if(run&&CAREER_HALLS.includes(id)) run.halls.add(id);},
    bite(){if(run) run.bitten=true;},
    floor(){if(run) run.floor=true;}
  };
})();

function earnAchievement(id){
  if(game.observer || game.achievements.has(id)) return false;
  const a=ACHIEVEMENTS[id]||HIDDEN_ACHIEVEMENTS[id];
  if(!a) return false;
  const wasOpen=canObserve();
  game.achievements.add(id);
  DiveProfile.unlock();
  achievementNotice(a.name,id);
  if(!wasOpen&&canObserve()) achievementNotice('自由观察模式已解锁');
  return true;
}
function catfishMedal() {
  return `<svg viewBox="0 0 120 120" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <defs><linearGradient id="medalGold" x1="0" x2=".35" y1="0" y2="1">
      <stop stop-color="#a96e32"/><stop offset=".29" stop-color="#fff0ae"/>
      <stop offset=".58" stop-color="#d69441"/><stop offset=".78" stop-color="#ffe49c"/>
      <stop offset="1" stop-color="#aa6e33"/>
    </linearGradient></defs>
    <g stroke="url(#medalGold)">
      <circle cx="60" cy="60" r="57" stroke-width="2" stroke-dasharray=".25 4.46"/>
      <circle cx="60" cy="60" r="52" stroke-width="1"/>
      <path stroke-width="1.6" d="M42 31Q60 23 78 31M42 89Q60 97 78 89"/>
      <path stroke-width="2.6" fill="#173b40" d="M26 60C31 44 49 39 64 44S84 53 95 42Q90 54 96 66Q86 57 74 62C56 71 41 76 26 60Z"/>
      <path stroke-width="2" d="M48 45Q56 36 66 38L63 43M51 67Q58 72 68 69L76 62M49 51Q58 57 49 68M55 57Q65 53 73 56L57 62M26 60Q36 63 45 59M32 61C18 62 18 75 31 79M40 61C50 60 56 79 40 83M32 65Q29 71 35 74M37 66Q44 70 41 76"/>
      <circle cx="39" cy="53" r="2.6" fill="currentColor"/>
    </g>
    <path fill="currentColor" d="M60 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z M60 96l2 4 5 2-5 2-2 4-2-4-5-2 5-2Z"/>
  </svg>`;
}


// 珐琅章上的线刻。未发现的秘密只渲染问号。
const MEDAL_ART={
  homeWater:'M20 47q10-8 20 0t20 0t20 0 M24 57q9-6 18 0t18 0t16 0 M35 41a15 15 0 0 1 30 0 M50 16v5 M28 25l5 5 M72 25l-5 5 M50 64v16m-7-7 7 7 7-7',
  firstLight:'M22 51Q42 24 65 48L79 36 75 53 79 68 65 57Q43 74 22 51Z M39 41q10 11 0 22 M32 50h2 M45 39l10-9 5 12 M62 23v10m-5-5h10 M31 32v5m-3-2h6',
  reelReturn:'M30 42a20 20 0 1 0 40 0a20 20 0 1 0-40 0 M42 42a8 8 0 1 0 16 0a8 8 0 1 0-16 0 M50 23v10m0 18v10M31 42h10m18 0h10 M70 42q0 32-26 32H25m9-8-9 8 9 8',
  expedition:'M28 35q0-8 10-8t10 8v35q-10 7-20 0zM38 27V17m-6 0h12 M28 41h20M28 60h20 M55 40q0-7 8-7t8 7v30q-8 7-16 0zM63 33V23h6 M55 46h16M55 60h16',
  crossing:'M19 48Q28 47 32 30L36 20 M81 48Q72 47 68 30L64 20 M27 66Q39 53 41 25 M73 66Q61 53 59 25 M24 56Q35 49 45 56T76 56 M50 45V22m-7 7 7-7 7 7 M36 75l14-6 14 6',
  grottoReturn:'M40 19L20 43l3 19 16 17-4-19 10-9-8-8 7-13z M60 19l18 18 1 27-18 16 4-20-10-10 8-8-6-10z M50 29v7m0 28v9',
  deepReturn:'M21 49a29 29 0 1 1 58 0 M28 34l5 3m34 0 5-3M50 20v6 M50 44l14-15 M31 53h5v17 M44 54h9v16h-9z M61 54h9v16h-9z M42 78h16',
  cartographer:'M21 69V36Q32 16 43 36V70 M57 70V36Q68 16 79 36V69 M34 70V39Q50 3 66 39V70 M18 70h64M24 77h52 M43 49l7-10 7 10-7 13z',
  sharkDance:'M18 52Q28 40 44 41L57 27 56 42 71 49 82 33 78 54 81 67 69 57 52 59 44 71 42 59 24 56z M33 47h2 M42 46l-2 8m7-8-2 8m7-8-2 8',
  strata:'M76 60C94 15 31 9 22 45S66 90 69 57 37 31 36 52 59 68 55 53Q53 46 47 51 M28 33l10 9M46 22l1 15M62 24l-5 14M76 35l-12 9M69 55l7 5M23 58l13-3M32 71l9-9M49 76V65',
  needle:'M38 21L25 38l7 14-6 9 12 16M62 21l13 17-7 14 6 9-12 16 M50 80V41 M45 31a5 11 0 1 0 10 0a5 11 0 1 0-10 0 M21 48Q33 23 50 31T79 51',
  navigator:'M22 50a28 28 0 1 1 56 0a28 28 0 1 1-56 0 M50 17v11m0 44v11M17 50h11m44 0h11 M68 31l-11 26-25 12 11-26z M43 43l14 14',
  abyssEmissary:'M18 46Q50 9 82 46 50 78 18 46Z M37 45a13 13 0 1 0 26 0a13 13 0 1 0-26 0 M50 41v10 M30 66l20 14 20-14M42 65l8 5 8-5',
  whaleLight:'M18 40Q30 60 67 48L80 31 77 49 83 60 67 54Q32 70 18 40Z M26 38l10 14 M35 35l9 19 M45 34l7 19 M55 36l6 15 M50 17v10m-5-5h10 M28 71q11-5 22 0t22 0',
  daylight:'M20 67L32 45 27 35 43 20 39 50 47 79 M80 67L68 45 73 35 57 20 61 50 53 79 M50 65V20m-6 8 6-8 6 8 M25 70l9-5 8 6m16 0 8-6 9 5'
};
function medalArt(id,locked=false){
  const i=ACHIEVEMENT_IDS.indexOf(id), secret=i<0;
  const art=secret&&locked?'<strong>?</strong>':id==='catfishHunter'?catfishMedal():
    `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${MEDAL_ART[id]}"/></svg>`;
  return `<div aria-hidden="true" class="medal alloy${secret?4:Math.floor(i/2)} ${locked?'sealed':id}">${art}</div>`;
}
function achievementNotice(text,id){
  if(typeof document==='undefined') return;
  const atlas=id==='atlas';
  // 同一次出水可能获得多枚勋章，仅敲响一次。
  const now=performance.now();
  if(atlas) audio.collection('fieldnote');
  else if(id && now-(achievementNotice.last??-Infinity)>500){
    achievementNotice.last=now;
    audio.collection('medal');
  }
  const notice=document.createElement('div');
  notice.className='achievementNotice '+(atlas?'fieldFlash':'medalFlash');
  if(id) notice.innerHTML=(atlas?'<i>✧</i>':medalArt(id))+
    `<div><small>${atlas?'图鉴点亮':HIDDEN_ACHIEVEMENTS[id]?'隐藏成就解锁':'成就解锁'}</small><b></b></div>`;
  (notice.querySelector('b')||notice).textContent=text;
  $('achievementNotices').appendChild(notice);
  setTimeout(()=>notice.remove(),4600);
}
function medalProgress(id){
  const r=CareerDive.current;
  if(id==='firstLight') return Math.min(5,game.atlas?.found.size||0)+' / 5';
  if(id==='cartographer') return DiveProfile.halls.size+' / 3';
  if(id==='deepReturn') return DiveProfile.depth>=100?'待安全归航':Math.floor(DiveProfile.depth)+' / 100 m';
  if(id==='expedition' && (r?.retrieved||game.staged?.some(s=>s.cacheReady))) return r?.retrieved?'待出水':'待取回';
  if(id==='reelReturn'&&r?.laid) return r.laid<30?Math.floor(r.laid)+' / 30 m':'↩ '+Math.min(20,Math.floor(r.back))+' / 20 m';
  return '未解锁';
}
function achievementsHTML(earned){
  const count=mainAchievementCount(earned);
  const list=secret=>(secret?SECRET_IDS:ACHIEVEMENT_IDS).map((id,i)=>{
    const a=(secret?HIDDEN_ACHIEVEMENTS:ACHIEVEMENTS)[id], got=earned.has(id), hidden=secret&&!got;
    return `<li class="${got?'unlocked':'locked'}" tabindex="0" role="button" aria-expanded="false" data-index="${i}">
      ${medalArt(id,!got)}<b>${hidden?'？？？':a.name}</b><small>${got?'已解锁':hidden?'隐藏成就':medalProgress(id)}</small></li>`;
  }).join('');
  return `<div class="achievementBook ${DiveProfile.witness()?'laureate':''}">
    <header class="stationHead"><h2>成就收藏</h2><span class="stationCode">CAVE DIVING　 /　 ${count} OF 8</span><button class="sm" id="setClose">返回</button></header>
    <ul class="achievementList">${list(false)}</ul>
    <ul class="achievementList secrets" hidden>${list(true)}</ul>
    <div class="medalTip" id="medalTip" role="tooltip" hidden></div>
    <footer><span id="medalSummary"></span><nav aria-label="成就翻页"><output id="medalPage">1 / 2</output>
    <button type="button" id="medalTurn">隐藏成就 ›</button></nav></footer></div>`;
}
function openAchievements(){
  const earned=game.achievements;
  openPanel(achievementsHTML(earned),null,'cabinet');
  const book=document.querySelector('.achievementBook');
  const [main,secret]=book.querySelectorAll('.achievementList');
  const turn=$('medalTurn'),tip=$('medalTip');
  let owner=null;
  function hide(){
    if(owner){owner.setAttribute('aria-expanded','false');owner.removeAttribute('aria-describedby');}
    owner=null; tip.hidden=true;
  }
  function show(el){
    if(el===owner) return;
    hide();
    owner=el;
    const i=Number(el.dataset.index), hidden=!secret.hidden;
    const id=(hidden?SECRET_IDS:ACHIEVEMENT_IDS)[i];
    const a=(hidden?HIDDEN_ACHIEVEMENTS:ACHIEVEMENTS)[id];
    const level=hidden?'隐藏成就':['入门','进阶','专家','大师'][Math.floor(i/2)];
    tip.innerHTML=`<b>${level}</b><div>${hidden&&!earned.has(id)?a.hint:a.detail}</div>`;
    tip.hidden=false;
    el.setAttribute('aria-expanded','true');el.setAttribute('aria-describedby','medalTip');
    const b=book.getBoundingClientRect(),t=el.getBoundingClientRect(),w=tip.offsetWidth;
    tip.style.left=clamp(t.left-b.left+(t.width-w)/2,0,b.width-w)+'px';
    tip.style.top=clamp(t.top-b.top>tip.offsetHeight+6?t.top-b.top-tip.offsetHeight-6:t.bottom-b.top+6,0,b.height-tip.offsetHeight)+'px';
  }
  function page(hidden){
    hide();
    main.hidden=hidden;secret.hidden=!hidden;
    const count=hidden?SECRET_IDS.filter(id=>earned.has(id)).length:mainAchievementCount(earned);
    $('medalPage').textContent=hidden?'2 / 2':'1 / 2';
    book.querySelector('h2').textContent=hidden?'秘密收藏':'成就收藏';
    book.querySelector('.stationCode').textContent='CAVE DIVING　 /　 '+count+' OF 8';
    turn.textContent=hidden?'‹ 主成就':'隐藏成就 ›';
    $('medalSummary').textContent=hidden?'隐藏成就 '+count+' / 8':('主成就 '+count+' / 8 · '+(canObserve()?'自由观察模式已解锁':'集齐后解锁自由观察模式'));
  }
  for(const el of book.querySelectorAll('li')){
    el.onpointerenter=e=>{if(e.pointerType==='mouse') show(el);};
    el.onpointerleave=e=>{if(e.pointerType==='mouse'&&owner===el) hide();};
    el.onfocus=()=>{if(el.matches(':focus-visible')) show(el);};
    el.onblur=()=>{if(owner===el) hide();};
    el.onclick=()=>show(el);
    el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();show(el);}};
  }
  for(const list of [main,secret]) list.onscroll=hide;
  book.onpointerdown=e=>{if(!e.target.closest('li'))hide();};
  turn.onclick=()=>page(secret.hidden);
  book.onkeydown=e=>{
    if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();page(e.key==='ArrowRight');turn.focus();}
    if(e.key==='Escape'&&owner){e.stopPropagation();hide();}
  };
  page(false);
}
