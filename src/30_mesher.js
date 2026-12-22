// =====================================================================
//  并行网格化：Web Worker 池（失败时退回主线程）
// =====================================================================
function candidateChunks(world, h, N) {
  const CSZ = N * h, b = world.bounds, P = world.prims;
  const set = new Set();
  const M = 4.5;
  for (let i = 0; i < P.length; i += 12) {
    let x0, y0, z0, x1, y1, z1;
    const t = P[i];
    if (t === 0) {
      const r = Math.max(P[i + 7], P[i + 8]) + M;
      x0 = Math.min(P[i + 1], P[i + 4]) - r; x1 = Math.max(P[i + 1], P[i + 4]) + r;
      y0 = Math.min(P[i + 2], P[i + 5]) - r; y1 = Math.max(P[i + 2], P[i + 5]) + r;
      z0 = Math.min(P[i + 3], P[i + 6]) - r; z1 = Math.max(P[i + 3], P[i + 6]) + r;
    } else if (t === 1) {
      x0 = P[i + 1] - P[i + 4] - M; x1 = P[i + 1] + P[i + 4] + M;
      y0 = P[i + 2] - P[i + 5] - M; y1 = P[i + 2] + P[i + 5] + M;
      z0 = P[i + 3] - P[i + 6] - M; z1 = P[i + 3] + P[i + 6] + M;
    } else {
      const R = P[i + 7] + P[i + 8] + 14;
      x0 = P[i + 1] - R; x1 = P[i + 1] + R; y0 = P[i + 2] - 4; y1 = 12; z0 = P[i + 3] - R; z1 = P[i + 3] + R;
    }
    for (let cx = Math.floor((x0 - b[0]) / CSZ); cx <= Math.floor((x1 - b[0]) / CSZ); cx++)
      for (let cy = Math.floor((y0 - b[1]) / CSZ); cy <= Math.floor((y1 - b[1]) / CSZ); cy++)
        for (let cz = Math.floor((z0 - b[2]) / CSZ); cz <= Math.floor((z1 - b[2]) / CSZ); cz++)
          set.add(cx + ',' + cy + ',' + cz);
  }
  const c0 = world.cenotes[0];
  return [...set].map(s => {
    const [cx, cy, cz] = s.split(',').map(Number);
    return [b[0] + cx * CSZ, b[1] + cy * CSZ, b[2] + cz * CSZ];
  }).sort((p, q) => Math.hypot(p[0] - c0.x, p[2] - c0.z) - Math.hypot(q[0] - c0.x, q[2] - c0.z));
}

// 极限窄洞只有一米来宽，粗网格（0.9~1.15 m）表现不出来：窄洞周围改用 1/3 边长的精细网格。
// 精细块落在全局精细网格上（彼此无缝），对外多盖 EXT 格与粗网格重叠；粗网格块挖掉完全落在精细区里的格子。
function planChunks(world, h, N) {
  const b = world.bounds, hf = h / 3, FS = N * hf, EXT = 5;
  const fine = new Map();
  for (const sq of world.squeezes || []) {
    const x = sq.box;
    for (let i = Math.floor((x[0] - b[0]) / FS); i <= Math.floor((x[3] - b[0]) / FS); i++)
      for (let j = Math.floor((x[1] - b[1]) / FS); j <= Math.floor((x[4] - b[1]) / FS); j++)
        for (let k = Math.floor((x[2] - b[2]) / FS); k <= Math.floor((x[5] - b[2]) / FS); k++) fine.set(i + ',' + j + ',' + k, [i, j, k]);
  }
  const has = (i, j, k) => fine.has(i + ',' + j + ',' + k);
  const jobs = [], fb = [];
  for (const [i, j, k] of fine.values()) {
    const o = [b[0] + i * FS, b[1] + j * FS, b[2] + k * FS];
    const e = 1e-3;
    fb.push(o[0] - e, o[1] - e, o[2] - e, o[0] + FS + e, o[1] + FS + e, o[2] + FS + e);
    const lo = [!has(i - 1, j, k), !has(i, j - 1, k), !has(i, j, k - 1)], hi = [!has(i + 1, j, k), !has(i, j + 1, k), !has(i, j, k + 1)];
    jobs.push({ o: o.map((v, a) => v - (lo[a] ? EXT * hf : 0)), n: [0, 1, 2].map(a => N + (lo[a] ? EXT : 0) + (hi[a] ? EXT : 0)), h: hf, ex: null, pre: 3 });
  }
  const span = (N + 1) * h;
  for (const c of candidateChunks(world, h, N)) {
    const ex = [];
    for (let q = 0; q < fb.length; q += 6)
      if (fb[q] < c[0] + span && fb[q + 3] > c[0] && fb[q + 1] < c[1] + span && fb[q + 4] > c[1] && fb[q + 2] < c[2] + span && fb[q + 5] > c[2])
        ex.push(fb[q], fb[q + 1], fb[q + 2], fb[q + 3], fb[q + 4], fb[q + 5]);
    // 巨型洞厅的腹地大多只有水或岩石，先用稀疏采样跳过没有表面的区块。
    const pre = world.hiddenAbyss && c[1] + span < world.hiddenAbyss.mouth.y - 8 ? 4 : 0;
    jobs.push({ coarse: true, o: c, n: [N, N, N], h, ex: ex.length ? new Float32Array(ex) : null, pre });
  }
  return { jobs, nFine: fine.size };
}
// 噪声会在水里留下和洞壁不相连的石块。每块网格先找出尺寸不大的连通片，记下没有闭合的边，
// 主线程再把相邻网格块里的部分拼起来判断是否真的悬空。
function looseParts(m) {
  const {pos,idx,nor,center}=m, nv=pos.length/3, up=new Int32Array(nv);
  for(let i=0;i<nv;i++) up[i]=i;
  const find=a=>{ while(up[a]!==a) a=up[a]=up[up[a]]; return a; };
  for(let i=0;i<idx.length;i+=3) { up[find(idx[i])]=find(idx[i+1]); up[find(idx[i+1])]=find(idx[i+2]); }
  const parts=new Map();
  for(let i=0;i<idx.length;i++) {
    const v=idx[i], r=find(v);
    let p=parts.get(r);
    if(!p) parts.set(r,p={lo:[1e9,1e9,1e9],hi:[-1e9,-1e9,-1e9],tris:[]});
    if(i%3===0) p.tris.push(i);
    for(let a=0;a<3;a++) { const c=pos[3*v+a]; if(c<p.lo[a]) p.lo[a]=c; if(c>p.hi[a]) p.hi[a]=c; }
  }
  const out=[];
  for(const p of parts.values()) {
    // 16 m 以上的都是洞壁。水面以上的地表由井口的植被和岸线覆盖，不处理。
    if(p.hi.some((v,a)=>v-p.lo[a]>16*1024) || p.hi[1]/1024+center[1]>3) continue;
    const edges=new Map(), verts=new Set();
    for(const i of p.tris) for(let k=0;k<3;k++) {
      const a=idx[i+k], b=idx[i+(k+1)%3];
      verts.add(a);
      const key=Math.min(a,b)*nv+Math.max(a,b);
      edges.set(key,(edges.get(key)||0)+1);
    }
    const name=v=>[0,1,2].map(a=>pos[3*v+a]+center[a]*1024).join();
    const open=[];
    for(const [key,n] of edges) if(n%2) open.push([name(Math.floor(key/nv)),name(key%nv)].sort().join('/'));
    // 法线指向水。整体朝外的是石头，朝内的是封在岩层里的小水腔。
    const mid=p.lo.map((v,a)=>(v+p.hi[a])/2);
    let out3=0;
    for(const v of verts) for(let a=0;a<3;a++) out3+=(pos[3*v+a]-mid[a])*nor[3*v+a];
    out.push({verts:Uint32Array.from(verts),open,facing:out3});
  }
  return out;
}
function dropLoose(rows) {
  const parts=[], byEdge=new Map();
  for(const row of rows) {
    for(const p of row.loose||[]) {
      p.row=row; p.root=p; p.torn=false;
      parts.push(p);
      for(const e of p.open) { const a=byEdge.get(e); if(a) a.push(p); else byEdge.set(e,[p]); }
    }
    delete row.loose;
  }
  const find=p=>{ while(p.root!==p) p=p.root=p.root.root; return p; };
  for(const list of byEdge.values()) {
    for(const p of list) if(list.length%2) p.torn=true;
    if(list.length>1) for(const p of list) find(p).root=find(list[0]);
  }
  const groups=new Map();
  for(const p of parts) {
    const r=find(p);
    if(!groups.has(r)) groups.set(r,[]);
    groups.get(r).push(p);
  }
  const rocks=[];
  for(const list of groups.values()) {
    if(list.some(p=>p.torn) || list.reduce((s,p)=>s+p.facing,0)<=0) continue;
    const tris=[];
    for(const {row,verts} of list) {
      const inside=new Set(verts), at=v=>[0,1,2].map(a=>row.pos[3*v+a]/1024+row.center[a]);
      for(const key of ['idx','far']) {
        const src=row[key];
        if(!src) continue;
        const keep=[];
        for(let i=0;i<src.length;i+=3) {
          if(!inside.has(src[i]) && !inside.has(src[i+1]) && !inside.has(src[i+2])) keep.push(src[i],src[i+1],src[i+2]);
          else if(key==='idx') tris.push([at(src[i]),at(src[i+1]),at(src[i+2])]);
        }
        row[key]=new src.constructor(keep);
      }
    }
    rocks.push(rockCells(tris));
  }
  return rocks;
}
// 石块占住的 0.4 m 格子，向外多留一格余量，盖住网格与距离场之间的误差。
function rockCells(tris) {
  const S=.4, lo=[1e9,1e9,1e9], hi=[-1e9,-1e9,-1e9];
  for(const t of tris) for(const p of t) for(let a=0;a<3;a++) { lo[a]=Math.min(lo[a],p[a]); hi[a]=Math.max(hi[a],p[a]); }
  const o=lo.map(v=>v-2*S), n=hi.map((v,a)=>Math.ceil((v-o[a])/S)+3);
  const core=new Uint8Array(n[0]*n[1]*n[2]), id=(i,j,k)=>i+n[0]*(j+n[1]*k);
  // 竖直方向数穿过几层表面，填满内部；表面附近的格子直接标上。
  const cross=new Map();
  for(const [a,b,c] of tris) {
    const d=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
    const steps=Math.ceil(Math.max(Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]),Math.hypot(a[0]-c[0],a[1]-c[1],a[2]-c[2]))/S*1.5)+1;
    for(let u=0;u<=steps;u++) for(let v=0;v<=steps-u;v++) {
      const w=steps-u-v, q=[0,1,2].map(k=>Math.round(((a[k]*u+b[k]*v+c[k]*w)/steps-o[k])/S));
      core[id(...q)]=1;
    }
    if(Math.abs(d)<1e-9) continue;
    for(let i=Math.ceil((Math.min(a[0],b[0],c[0])-o[0])/S);i*S+o[0]<=Math.max(a[0],b[0],c[0]);i++)
      for(let k=Math.ceil((Math.min(a[2],b[2],c[2])-o[2])/S);k*S+o[2]<=Math.max(a[2],b[2],c[2]);k++) {
        const x=i*S+o[0]+1e-5, z=k*S+o[2]+1e-5;
        const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/d, v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/d;
        if(u<0 || v<0 || u+v>1) continue;
        const key=i+n[0]*k;
        if(!cross.has(key)) cross.set(key,[]);
        cross.get(key).push((u*a[1]+v*b[1]+(1-u-v)*c[1]-o[1])/S);
      }
  }
  for(const [key,ys] of cross) {
    ys.sort((a,b)=>a-b);
    for(let q=0;q+1<ys.length;q+=2) for(let j=Math.ceil(ys[q]);j<=ys[q+1];j++) core[id(key%n[0],j,Math.floor(key/n[0]))]=1;
  }
  const bits=new Uint8Array(core.length);
  for(let k=0;k<n[2];k++) for(let j=0;j<n[1];j++) for(let i=0;i<n[0];i++) {
    if(!core[id(i,j,k)]) continue;
    for(let c=-1;c<2;c++) for(let b=-1;b<2;b++) for(let a=-1;a<2;a++) {
      const x=i+a, y=j+b, z=k+c;
      if(x>=0 && y>=0 && z>=0 && x<n[0] && y<n[1] && z<n[2]) bits[id(x,y,z)]=1;
    }
  }
  return {o,n,bits};
}
function runJob(W, job) {
  const {o,n,h,ex,pre}=job;
  const water=job.coarse ? new Uint8Array(343) : null;
  const m=W.meshChunk(...o,...n,h,ex,pre,water);
  // 以整数米为局部原点，按世界坐标舍入到 1/1024 米。相邻块的公共顶点保持一致。
  if (m) {
    const center=o.map((v,i)=>Math.round(v+n[i]*h*.5));
    const local=new Int16Array(m.pos.length);
    for(let i=0;i<local.length;i++) local[i]=Math.round((m.pos[i]-center[i%3])*1024);
    m.center=center;
    m.pos=local;
  }
  return { job, water, ...m };
}

async function generateChunks(world, chunks, onProgress) {
  const results = [];
  let done = 0;
  const nW = clamp((navigator.hardwareConcurrency || 4) - 1, 1, MOBILE_RENDER ? 4 : 12);
  const src = `const W=(${WORLD_CODE.toString()})();
${runJob.toString()}
${looseParts.toString()}
onmessage=(e)=>{const d=e.data;
 if(d.type==='init'){W.setup(d.prims,d.seed,d.bounds);postMessage({type:'ready'});return;}
 const out=d.chunks.map(c=>{const m=runJob(W,c);if(m.pos)m.loose=looseParts(m);return m;}), tr=[];
 for(const m of out) for(const v of Object.values(m)) if(ArrayBuffer.isView(v)) tr.push(v.buffer);
 postMessage({type:'done',out,n:d.chunks.length},tr);};`;
  const workers = [];
  let url, initTimeout;
  try {
    url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    for (let i = 0; i < nW; i++) workers.push(new Worker(url));
    await Promise.race([
      Promise.all(workers.map(w => new Promise((res, rej) => {
        w.onmessage = (e) => { if (e.data.type === 'ready') res(); };
        w.onerror = (e) => rej(e);
        w.postMessage({ type: 'init', prims: world.prims, seed: world.seed, bounds: world.bounds });
      }))),
      new Promise((_, rej) => { initTimeout = setTimeout(() => rej(new Error('worker timeout')), 8000); }),
    ]);
    clearTimeout(initTimeout);
    const BATCH = 3;
    let next = 0;
    await new Promise((resolve, reject) => {
      // Worker 被浏览器杀掉（内存不足）时可能不触发 onerror：太久没有任何进度就改用主线程，不在加载页卡死。
      const STALL_MS = 45000;
      let stallTimer = 0;
      const armStall = () => { clearTimeout(stallTimer); stallTimer = setTimeout(() => reject(new Error('worker stall')), STALL_MS); };
      const finish = () => { clearTimeout(stallTimer); resolve(); };
      const fail = (e) => { clearTimeout(stallTimer); reject(e); };
      armStall();
      const feed = (w) => {
        if (next >= chunks.length) { w.idle = true; if (workers.every(x => x.idle)) finish(); return; }
        const job = chunks.slice(next, next + BATCH); next += BATCH;
        w.postMessage({ type: 'chunk', chunks: job });
      };
      for (const w of workers) {
        w.onerror = fail;
        w.onmessageerror = fail;
        w.onmessage = (e) => {
          const d = e.data;
          if (d.type !== 'done') return;
          armStall();
          for (const o of d.out) results.push(o);
          done += d.n;
          onProgress(done / chunks.length);
          feed(w);
        };
        feed(w);
      }
    });
    return results;
  } catch (e) {
    console.warn('Worker 不可用，改用主线程生成：', e);
  } finally {
    clearTimeout(initTimeout);
    if (url) URL.revokeObjectURL(url);
    for (const w of workers) w.terminate();
  }
  results.length = 0; done = 0;
  const W = WORLD_CODE();
  W.setup(world.prims, world.seed, world.bounds);
  let last = performance.now();
  for (const c of chunks) {
    const m = runJob(W, c);
    if (m.pos) m.loose = looseParts(m);
    results.push(m);
    done++;
    if (performance.now() - last > (MOBILE_RENDER ? 24 : 60)) { onProgress(done / chunks.length); await nextFrame(); last = performance.now(); }
  }
  onProgress(1);
  return results;
}

// 一份记录包含整张图，事务失败不会留下半张图。缓存最多两份，与存档分开。
async function meshCache(key, data) {
  let timer;
  const operation = new Promise((resolve, reject) => {
    const req = indexedDB.open('cave-mesh', 1);
    let expired = false;
    timer = setTimeout(() => { expired = true; reject(new Error('缓存超时')); }, 4000);
    req.onupgradeneeded = () => req.result.createObjectStore('maps');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      if (expired) { db.close(); return; }
      try {
        const tx = db.transaction('maps', data ? 'readwrite' : 'readonly');
        const maps = tx.objectStore('maps');
        tx.onabort = () => reject(tx.error);
        if (!data) {
          const get = maps.get(key);
          tx.oncomplete = () => resolve(get.result);
        } else {
          const keys = maps.getAllKeys();
          keys.onsuccess = () => {
            for (const old of keys.result.filter(k => k !== key).slice(0,-1)) maps.delete(old);
          };
          maps.put(data, key);
          tx.oncomplete = () => resolve(true);
        }
      } catch (e) { reject(e); }
      finally { db.close(); }
    };
  });
  try { return await operation; }
  catch (e) { console.warn('网格缓存不可用', e); }
  finally { clearTimeout(timer); }
}

async function meshWorld(world,h,N,onProgress) {
  const {jobs,nFine}=planChunks(world,h,N);
  // 同种子可能有不同联机生成记录。核对实际几何输入，网格算法或格式变化时递增版本。
  const key=JSON.stringify([6, world.seed, h, N, world.bounds, (world.squeezes||[]).map(s=>s.box)]);
  const cached=await meshCache(key);
  if (cached?.prims instanceof Float32Array && cached.prims.length===world.prims.length &&
      world.prims.every((v,i)=>v===cached.prims[i]) && Array.isArray(cached.rows) &&
      cached.rows.length===jobs.length && cached.rows.every(r=>r?.job?.o?.length===3 &&
        (!r.job.coarse || (r.water instanceof Uint8Array && r.water.length===343)) &&
        (!r.pos || (r.center?.length===3 && r.pos instanceof Int16Array && r.nor instanceof Int8Array &&
          r.col instanceof Uint8Array && r.pos.length===r.nor.length && r.pos.length===r.col.length &&
          (r.idx instanceof Uint16Array || r.idx instanceof Uint32Array) && r.idx.length%3===0)))) {
    console.log('网格缓存命中',world.seed);
    WF.clearRocks(cached.rocks || []);
    onProgress(1);
    return cached.rows;
  }
  console.log(`网格任务：${jobs.length} 块（其中窄洞精细块 ${nFine}）`);
  const rows=await generateChunks(world,jobs,onProgress);
  const rocks=dropLoose(rows);
  WF.clearRocks(rocks);
  console.log('清掉悬空石块',rocks.length);
  meshCache(key,{prims:world.prims,rows,rocks});
  return rows;
}

// 渲染后卸掉静态洞壁的数组。布绳只查询少量局部块，按原任务精确恢复，不用远景索引。
// 保留最近上传或查询过的少数块，避免连续试探同一岩壁时重复采样。
const rayChunks = new Map();
function rememberChunk(m,pos,idx) {
  rayChunks.delete(m);
  const world=new Float32Array(pos.length);
  for(let i=0;i<pos.length;i+=3) {
    world[i]=m.position.x+pos[i]/1024;
    world[i+1]=m.position.y+pos[i+1]/1024;
    world[i+2]=m.position.z+pos[i+2]/1024;
  }
  rayChunks.set(m,{pos:world,idx});
  if (rayChunks.size>24) rayChunks.delete(rayChunks.keys().next().value);
}
function rayData(m) {
  const g=m.fineGeo || m.geometry;
  const old=rayChunks.get(m);
  if (old) return old;
  const r=g.attributes.position.array && g.index.array ?
    {pos:g.attributes.position.array,idx:g.index.array} : runJob(WF,m.chunkJob);
  rememberChunk(m,r.pos,r.idx);
  return rayChunks.get(m);
}
function releaseAttribute() { this.array=null; }
function buildChunkMeshes(results, material, group) {
  const meshes = [];
  let tris = 0;
  for (const r of results) {
    if (!r.pos) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.pos,3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.nor,3,true).onUpload(releaseAttribute));
    g.setAttribute('color', new THREE.BufferAttribute(r.col,3,true).onUpload(releaseAttribute));
    g.setIndex(new THREE.BufferAttribute(r.idx,1).onUpload(releaseAttribute));
    g.computeBoundingSphere();
    const m=new THREE.Mesh(g,material);
    m.position.fromArray(r.center);
    m.scale.setScalar(1/1024);
    m.updateMatrix();
    m.matrixWorld.copy(m.matrix);
    m.worldSphere=g.boundingSphere.clone().applyMatrix4(m.matrixWorld);
    m.chunkJob=r.job;
    m.fineGeo=g;
    if (r.far) {
      const far=m.farGeo=new THREE.BufferGeometry();
      far.attributes={...g.attributes};
      far.boundingSphere=g.boundingSphere;
      far.setIndex(new THREE.BufferAttribute(r.far,1).onUpload(releaseAttribute));
    }
    g.attributes.position.onUpload(function(){
      if (g.index.array) rememberChunk(m,this.array,g.index.array);
      this.array=null;
    });
    m.matrixAutoUpdate=false; m.matrixWorldAutoUpdate=false;
    m.castShadow=m.receiveShadow=true;
    group.add(m);
    meshes.push(m);
    tris+=r.idx.length/3;
  }
  // WebGL 上下文恢复后，three.js 会重新上传可见块。其余块等重新进入视野时再还原。
  canvas.addEventListener('webglcontextrestored',()=>{
    for (const m of meshes) {
      if (!m.fineGeo.attributes.position.array) {
        m.restoreChunk=true;
        if (m.visible) restoreChunk(m);
      }
    }
    cullTimer=0;
    shadowLast.dirty=true;
  });
  return {meshes,tris};
}
function restoreChunk(m) {
  const r=runJob(WF,m.chunkJob), g=m.fineGeo;
  g.attributes.position.array=r.pos;
  g.attributes.normal.array=r.nor;
  g.attributes.color.array=r.col;
  g.index.array=r.idx;
  if (m.farGeo) m.farGeo.index.array=r.far;
  m.restoreChunk=false;
}

// 直视线沿每条坐标轴只会向一个方向前进。按这个条件遍历相通的水格，
// 允许多余的折线，避免用稀疏射线误删细小的洞口。只在相机换格时重新遍历。
class CaveVisibility {
  constructor(world,rows) {
    this.h=world.voxel*4;
    this.origin=new THREE.Vector3().fromArray(world.bounds);
    this.cells=new Map();
    this.items=[];
    this.stamp=0;
    // 编号从 1 起，0 表示实心。用连续数组保存格子和访问标记，避免每格一个对象和列表。
    let count=0;
    for(const {water} of rows) if(water) for(const bit of water) count+=bit;
    this.xyz=new Int16Array((count+1)*3);
    this.visited=new Uint32Array(count+1);
    this.queue=new Uint32Array(count);
    this.here=new THREE.Vector3();
    for (const {job,water} of rows) if (water) {
      const o=job.o.map((v,i)=>Math.round((v-world.bounds[i])/this.h));
      for(let i=0;i<343;i++) if(water[i]) {
        const x=o[0]+i%7,y=o[1]+Math.floor(i/7)%7,z=o[2]+Math.floor(i/49);
        const id=this.cells.size+1;
        this.cells.set(this.key(x,y,z),id);
        this.xyz[id*3]=x; this.xyz[id*3+1]=y; this.xyz[id*3+2]=z;
      }
    }
  }
  key(x,y,z) { return x+1024*y+1048576*z; }
  grid(v) { return v.sub(this.origin).divideScalar(this.h).floor(); }
  add(mesh) {
    const box=new THREE.Box3().setFromObject(mesh);
    if (box.isEmpty()) return;
    const sphere=box.getBoundingSphere(new THREE.Sphere());
    // 也登记到邻近水格，覆盖表面插值、运动和阴影边缘。
    box.expandByScalar(this.h*.65);
    const a=this.grid(box.min), b=this.grid(box.max);
    const ids=[];
    for(let z=a.z;z<=b.z;z++) for(let y=a.y;y<=b.y;y++) for(let x=a.x;x<=b.x;x++) {
      const cell=this.cells.get(this.key(x,y,z));
      if(cell) ids.push(cell);
    }
    this.items.push({mesh,sphere,ids:new Uint32Array(ids),stamp:0});
  }
  update(p,observer,detailScale) {
    const {x,y,z}=this.grid(this.here.copy(p));
    const start=observer || p.y>=0 ? null : this.cells.get(this.key(x,y,z));
    if (start && this.last!==start) {
      const stamp=++this.stamp, {queue,visited,xyz}=this;
      let tail=0;
      const enqueue=(i,j,k)=>{
        const cell=this.cells.get(this.key(i,j,k));
        if (!cell || visited[cell]===stamp) return;
        visited[cell]=stamp;
        queue[tail++]=cell;
      };
      enqueue(x,y,z);
      const max2=(130/this.h+2)**2;
      for(let n=0;n<tail;n++) {
        const offset=queue[n]*3, i=xyz[offset],j=xyz[offset+1],k=xyz[offset+2];
        if((i-x)**2+(j-y)**2+(k-z)**2>max2) continue;
        if(i>=x) enqueue(i+1,j,k);
        if(i<=x) enqueue(i-1,j,k);
        if(j>=y) enqueue(i,j+1,k);
        if(j<=y) enqueue(i,j-1,k);
        if(k>=z) enqueue(i,j,k+1);
        if(k<=z) enqueue(i,j,k-1);
      }
      for(const item of this.items) {
        const ids=item.ids;
        for(let i=0;i<ids.length;i++) if(visited[ids[i]]===stamp) { item.stamp=stamp; break; }
      }
    }
    this.last=start;
    for(const item of this.items) {
      const m=item.mesh,s=item.sphere,d=s.center.distanceTo(p)-s.radius;
      const show=d<120 && (d<12 || !start || !item.ids.length || item.stamp===this.stamp);
      if(m.visible!==show) { m.visible=show; shadowLast.dirty=true; }
      if(!show) continue;
      if(m.restoreChunk) restoreChunk(m);
      if(m.prepareKarst) m.prepareKarst();
      if(m.farGeo) {
        const limit=38*detailScale+(m.geometry===m.fineGeo?4:0);
        const g=d>limit ? m.farGeo : m.fineGeo;
        if(m.geometry!==g) { m.geometry=g; shadowLast.dirty=true; }
      }
    }
  }
}
