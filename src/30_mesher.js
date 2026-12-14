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
    jobs.push({ o: c, n: [N, N, N], h, ex: ex.length ? new Float32Array(ex) : null, pre });
  }
  return { jobs, nFine: fine.size };
}
const runJob = (W, c) => W.meshChunk(c.o[0], c.o[1], c.o[2], c.n[0], c.n[1], c.n[2], c.h, c.ex, c.pre);

async function meshWorld(world, h, N, onProgress) {
  const { jobs: chunks, nFine } = planChunks(world, h, N);
  console.log(`网格任务：${chunks.length} 块（其中窄洞精细块 ${nFine}）`);
  const results = [];
  let done = 0;
  const nW = clamp((navigator.hardwareConcurrency || 4) - 1, 1, MOBILE_RENDER ? 4 : 12);
  const src = `const W=(${WORLD_CODE.toString()})();
onmessage=(e)=>{const d=e.data;
 if(d.type==='init'){W.setup(d.prims,d.seed,d.bounds);postMessage({type:'ready'});return;}
 const out=[],tr=[];
 for(const c of d.chunks){const m=W.meshChunk(c.o[0],c.o[1],c.o[2],c.n[0],c.n[1],c.n[2],c.h,c.ex,c.pre);
  if(m){out.push({c:c.o,pos:m.pos,nor:m.nor,col:m.col,idx:m.idx});tr.push(m.pos.buffer,m.nor.buffer,m.col.buffer,m.idx.buffer);}}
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
    if (m) results.push({ c: c.o, pos: m.pos, nor: m.nor, col: m.col, idx: m.idx });
    done++;
    if (performance.now() - last > (MOBILE_RENDER ? 24 : 60)) { onProgress(done / chunks.length); await nextFrame(); last = performance.now(); }
  }
  onProgress(1);
  return results;
}

function buildChunkMeshes(results, material, group) {
  const meshes = [];
  let tris = 0;
  for (const r of results) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(r.col, 3));
    g.setIndex(new THREE.BufferAttribute(r.idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.matrixAutoUpdate = false;
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    meshes.push(m);
    tris += r.idx.length / 3;
  }
  return { meshes, tris };
}
