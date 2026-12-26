// 生涯的第二份存放处。localStorage 只有约 5 MB，大存档写满后新点亮的条目会写不进去；
// 旧版页面还会用旧格式覆盖同一个键。图鉴、成就同时写进 IndexedDB，载入时两份取并集。
const CareerVault=(()=>{
  const NAME='wuguang_cave_career', STORE='career', ID='main', SEAT='career';
  const list=v=>Array.isArray(v)?v:[];
  // 累计数的合理上限，与导入存档一致。超出的当作没有，免得一条坏数据把真实记录永久盖掉。
  const LIMIT={seconds:1e9,active:1e9,dives:1e7,distance:1e9,depth:400,brought:1e7};
  const total=(k,v)=>Number.isFinite(v)&&v>0&&v<=LIMIT[k]?v:0;
  // 桌面版另有磁盘存档，跟着 Steam 账号走。这里再存一份会把两个账号的进度混在一起。
  const on=typeof indexedDB!=='undefined' && !window.caveSaves;
  let db, last=Promise.resolve(true);
  // 只增不减：条目取首见，累计数取较大的一份。不认识的编号来自更新的版本，照样留着。
  function union(a,b){
    if(!a||typeof a!=='object') return b;
    if(!b||typeof b!=='object') return a;
    const out={...a,...b};
    for(const k in LIMIT) out[k]=Math.max(total(k,a[k]),total(k,b[k]));
    for(const k of ['achievements','legacy','halls']) out[k]=[...new Set([...list(a[k]),...list(b[k])])];
    for(const k of ['observer','wake']) out[k]=a[k]===true||b[k]===true;
    const found=new Map();
    for(const r of [...list(a.atlas),...list(b.atlas)]){
      if(typeof r?.id!=='string') continue;
      const old=found.get(r.id), first=!old || (r.date && (!old.date || r.date<old.date)) ? r : old;
      found.set(r.id,{...first,photo:first.photo||old?.photo||r.photo||null});
    }
    out.atlas=[...found.values()];
    if((a.school||b.school)&&typeof SchoolRecord!=='undefined') out.school=SchoolRecord.union(a.school,b.school);
    if((a.sea||b.sea)&&typeof RegionRecord!=='undefined') out.sea=RegionRecord.union(a.sea,b.sea);
    return out;
  }
  function open(){
    return db||=new Promise((resolve,reject)=>{
      const r=indexedDB.open(NAME,1);
      r.onupgradeneeded=()=>r.result.createObjectStore(STORE);
      r.onsuccess=()=>{ r.result.onversionchange=()=>{ r.result.close(); db=null; }; r.result.onclose=()=>{ db=null; }; resolve(r.result); };
      r.onerror=()=>reject(r.error);
    }).catch(e=>{ db=null; throw e; });
  }
  const within=(work,ms,fallback)=>Promise.race([work,new Promise(r=>setTimeout(()=>r(fallback),ms))]);
  // 手机切到后台后，浏览器可能悄悄断开数据库。断了就重连一次再试。
  const attempt=job=>open().then(job).catch(()=>{ db=null; return open().then(job); });
  function read(){
    if(!on) return Promise.resolve(null);
    return attempt(d=>new Promise((resolve,reject)=>{
      const r=d.transaction(STORE).objectStore(STORE).get(ID);
      r.onsuccess=()=>resolve(r.result||null); r.onerror=()=>reject(r.error);
    })).catch(()=>null);
  }
  // 个别浏览器打开数据库很慢，用到时最多再等一秒半，不耽误进游戏。没等到的那份由 late 收下。
  function soon(work,late){
    let waiting=true;
    return within(work,1500,null).then(data=>{
      waiting=false;
      if(!data) work.then(d=>{ if(d&&!waiting) late(d); });
      return data;
    });
  }
  // 在同一个事务里读出、合并、写回。多个标签页同时写也不会互相覆盖。
  function write(data){
    if(!on) return Promise.resolve(false);
    const copy=JSON.parse(JSON.stringify(data));
    return last=attempt(d=>new Promise((resolve,reject)=>{
      const t=d.transaction(STORE,'readwrite'), s=t.objectStore(STORE), r=s.get(ID);
      r.onsuccess=()=>s.put(union(r.result,copy),ID);
      t.oncomplete=()=>resolve(true); t.onerror=t.onabort=()=>reject(t.error);
    })).catch(()=>false);
  }
  // 刷新前等最后一次写入落盘。
  const settled=(ms=600)=>within(last,ms,false);
  // 帕劳的页面里接下来要去洞穴时，改开首页
  function reload(to){ if(!to && SEA_EDITION==='web' && nextRegion()==='cave') to='/'+location.search; settled().then(()=>to?location.assign(to):location.reload()); }

  // 下载版和旧地址各有自己的浏览器存储，网页读不到彼此。用网址 # 后的内容把生涯带到正式站，这部分不会发给服务器。
  const HOME='https://cavediving3d.com/';
  const away=()=>location.protocol==='file:' || location.origin==='http://43.129.24.162:8080';
  const b64=u=>{ let s=''; for(let i=0;i<u.length;i+=32768) s+=String.fromCharCode(...u.subarray(i,i+32768)); return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); };
  const bytes=t=>Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  // 链接可能是别人给的，解压到 4 MB 就停。
  async function pipe(u,s,max=4e6){
    const reader=new Blob([u]).stream().pipeThrough(s).getReader(), parts=[];
    let size=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done) break;
      size+=value.length;
      if(size>max){ reader.cancel().catch(()=>{}); throw Error('生涯数据过大'); }
      parts.push(value);
    }
    const out=new Uint8Array(size);
    let at=0;
    for(const p of parts){ out.set(p,at); at+=p.length; }
    return out;
  }
  async function link(data){
    const make=async d=>{
      const raw=new TextEncoder().encode(JSON.stringify(d));
      return typeof CompressionStream==='function' ? 'z'+b64(await pipe(raw,new CompressionStream('gzip'))) : 'j'+b64(raw);
    };
    let text=await make(data);
    // 地址过长时只带条目，照片留在原处。
    if(text.length>1500000) text=await make({...data,atlas:list(data.atlas).map(r=>({...r,photo:null}))});
    return HOME+'#'+SEAT+'='+text;
  }
  // 地址里的内容等玩家答复后才清掉，载入途中刷新或崩溃也不会丢。
  const clear=()=>{ if(location.hash.startsWith('#'+SEAT+'=')) history.replaceState(null,'',location.pathname+location.search); };
  async function arrive(){
    const m=location.hash.match(/^#career=([zj])([\w-]{4,1600000})$/);
    if(!m){ clear(); return null; }
    try{
      const u=bytes(m[2]), raw=m[1]==='z'?await pipe(u,new DecompressionStream('gzip')):u;
      const data=JSON.parse(new TextDecoder().decode(raw));
      if(data&&typeof data==='object') return data;
    }catch(e){ console.warn('带来的生涯无法读取',e.message); }
    clear();
    return null;
  }
  return {on,read,soon,write,union,total,settled,reload,link,arrive,clear,away};
})();
