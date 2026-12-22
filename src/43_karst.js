function compactNormals(geo) {
  const a=geo.attributes.normal;
  if (!a || !(a.array instanceof Float32Array)) return;
  const out=new Int8Array(a.array.length);
  for(let i=0;i<out.length;i++) out[i]=Math.round(a.array[i]*127);
  geo.setAttribute('normal',new THREE.BufferAttribute(out,3,true));
}

// 以洞室为单位合并静态地貌。环从下到上排列，石幔用开放截面。
class KarstMesh {
  constructor(defer=false) {
    if (defer) {
      this.strips=[];
      this.box=new THREE.Box3();
      this.vertices=this.indices=0;
    }
    this.pos = []; this.rgb = []; this.index = [];
  }
  strip(rows, sides, sample, closed = true) {
    const n = closed ? sides : sides + 1;
    // 静态地标先保存截面参数。碰撞和摆放仍在生成时完成，不为隔壁洞厅常驻大数组。
    if (this.strips) {
      this.strips.push({rows,sides,sample,closed});
      this.vertices+=n*(rows+1);
      this.indices+=rows*sides*6;
      const step=Math.max(1,Math.floor(sides/12));
      for(let i=0;i<=rows;i+=Math.max(1,Math.floor(rows/8))) {
        for(let j=0;j<n;j+=step) this.box.expandByPoint(sample(i,j,j*2*Math.PI/sides)[0]);
        this.box.expandByPoint(sample(i,n-1,(n-1)*2*Math.PI/sides)[0]);
      }
      return;
    }
    for (let i = 0; i <= rows; i++) for (let j = 0; j < n; j++) {
      const [p, color, value] = sample(i, j, j * 2 * Math.PI / sides);
      const k = this.pos.length / 3;
      this.pos.push(p.x,p.y,p.z);
      this.rgb.push(color[0]*value, color[1]*value, color[2]*value);
      if (i && j < sides) {
        const next = j + 1 < n ? k + 1 : k + 1 - n;
        this.index.push(k-n, k, next-n, next-n, k, next);
      }
    }
  }
  // 依次为高度、半径、明度。整个剖面共用轮廓扰动，唇缘不会错位。
  lathe(base, profile, sides, color, phase, eccentricity = 1, ripple = .07) {
    this.strip(profile.length-1, sides, (i,j,a) => {
      const [y,r,k] = profile[i];
      const f = 1 + ripple * (Math.sin(a*3+phase) + .45*Math.sin(a*9-phase) + .25*Math.sin(a*15));
      const p = base.clone().add(new THREE.Vector3(r*f*Math.cos(a),y,r*f*eccentricity*Math.sin(a)));
      return [p,color,k*(1 + (f-1)*.65)];
    });
  }
  // 六棱结晶与方解石柱。晶尖有两段收分和浅色生长带。
  prism(base, dir, length, radius, color, phase, crystal) {
    const u = new THREE.Vector3(dir.y,-dir.x,0).normalize(), v = u.clone().cross(dir);
    if (!crystal) {
      // 柱列的凸缘顺着水痕生长，在顶部并成圆钝的次峰。
      const rows=44;
      this.strip(rows,36,(i,j,a)=>{
        const t=1-(1-i/rows)**1.45, groove=Math.cos(8*a+phase+.34*Math.sin(t*7));
        const rim=Math.pow(.5+.5*Math.sin(29*t+.64*groove+phase+Math.sin(a*3)),3);
        const r=radius*(.83+.094*groove+.1*Math.cos(5*a+phase)+.159*rim
          +.29*Math.exp(-9*t)+.048*Math.sin(13*a+phase))*Math.sqrt(1-t**6);
        const p=base.clone().addScaledVector(dir,t*length)
          .addScaledVector(u,r*Math.cos(a)+radius*.1*Math.sin(8*t+phase)).addScaledVector(v,r*Math.sin(a));
        return [p,color,.68+.23*t+.14*groove+.12*rim];
      });
      return;
    }
    const rings = [[0,.86,.32],[.18,1,.55],[.7,.96,.85],[.74,.97,1.18],[.8,.91,.94],[1,.003,1.65]];
    this.strip(rings.length-1, 6, (i,j,a) => {
      const [t,r,k] = rings[i], angle = a+phase;
      const h = length*t;
      const p = base.clone().addScaledVector(dir,h).addScaledVector(u,Math.cos(angle)*radius*r).addScaledVector(v,Math.sin(angle)*radius*r);
      return [p,color,k*(.93+.14*Math.cos(3*a+phase))];
    });
  }
  // 方解石流幔。沿着实测顶板起伏，薄边矿物带跟随每一道褶皱。
  curtain(anchors, outward, length, phase) {
    const ivory = [.84,.79,.68], rows=26;
    this.strip(rows,anchors.length-1,(i,j) => {
      const s=j/(anchors.length-1), t=i/rows;
      const wave=Math.sin(s*29+phase+.65*t)+.32*Math.cos(s*53-phase);
      const fold=Math.sin(81*s+phase+.28*Math.sin(9*t))+ .51*Math.cos(144*s+t);
      const edge=.58+.24*Math.sin(s*Math.PI)+.12*Math.cos(15*s+phase)+.06*wave+.043*fold;
      const p=anchors[j].clone().addScaledVector(outward,length*.076*(wave+.23*fold)*(1-.68*t));
      p.y+=t*.48-(1-t)*length*edge;
      const vein=Math.cos(34*t+3*wave+fold);
      return [p,ivory,(.91-.37*t+.083*vein+.15*fold+.097*wave)];
    },false);
  }
  // 波纹石堤围住一窝洞珠，只有内壁反光。
  basin(base, size, phase, low, gems) {
    const profile = [[-1,.86,.38],[.04,1,.65],[.18,.92,.74],[.22,.97,1.12],[.26,.89,.71],
      [.45,.86,.93],[.5,.9,1.15],[.55,.84,1.22],[.53,.76,.9],[.36,.67,.47],[.33,.001,.45]];
    this.lathe(base,profile.map(([h,r,c])=>[h*size,r*size,c]),low?24:48,[.93,.79,.55],phase,.84,.11);
    for (let j=0;j<9;j++) {
      const a = phase+j*2.4, d = .16*size*Math.sqrt(j), r = (.077+.052*Math.sin(2.1*j+phase)**2)*size;
      const p = base.clone().add(new THREE.Vector3(Math.cos(a)*d,.335*size+.7*r,Math.sin(a)*d*.83));
      const rings = low ? 5 : 9;
      gems.strip(rings, low?7:12, (i,k,angle) => {
        const h = (i/rings-.5)*3.13, w = r*Math.cos(h);
        return [p.clone().add(new THREE.Vector3(w*Math.cos(angle),r*Math.sin(h),w*Math.sin(angle))),[1,.92,.73],.94+.36*Math.sin(h)];
      });
    }
  }
  // 半露在层岩中的菊石。螺旋管随生长加粗，肋线在外圈最明显。
  fossil(base, size, phase, low) {
    this.lathe(base,[[-size,size,.3],[.07*size,size,.52],[.21*size,.84*size,.79],[.24*size,.001,.72]],low?18:32,[.54,.44,.32],phase);
    const count = low ? 96 : 192;
    this.strip(count,low?7:12,(i,j,a) => {
      const t = i/count, angle = 15*t+phase, r = size*.58*Math.exp(2.3*(t-1));
      const rib = Math.cos(2*Math.PI*43*t + .45*Math.sin(a));
      const w = r*(.447+.038*rib)*(1-.25*(i===count));
      const xz = r+w*Math.cos(a);
      const p = base.clone().add(new THREE.Vector3(xz*Math.cos(angle),size*.236+w*.72*Math.sin(a),xz*Math.sin(angle)));
      return [p,[.95,.69,.4],.8+.24*rib];
    });
  }
  // 在进入可见范围时直接写最终缓冲，避免临时 JS 数组及其复制。
  prepare(geo) {
    const pos=new Float32Array(this.vertices*3), rgb=new Uint8Array(pos.length);
    const idx=this.vertices<65536 ? new Uint16Array(this.indices) : new Uint32Array(this.indices);
    let k=0, q=0;
    for (const {rows,sides,sample,closed} of this.strips) {
      const n=closed?sides:sides+1;
      for(let i=0;i<=rows;i++) for(let j=0;j<n;j++,k++) {
        const [p,c,v]=sample(i,j,j*2*Math.PI/sides);
        p.toArray(pos,3*k);
        for(let t=0;t<3;t++) rgb[3*k+t]=clamp(Math.round(c[t]*v*127.5),0,255);
        if(i && j<sides) {
          const next=j+1<n?k+1:k+1-n;
          idx[q++]=k-n; idx[q++]=k; idx[q++]=next-n;
          idx[q++]=next-n; idx[q++]=k; idx[q++]=next;
        }
      }
    }
    geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
    geo.setAttribute('color',new THREE.BufferAttribute(rgb,3,true));
    geo.setIndex(new THREE.BufferAttribute(idx,1));
    geo.deleteAttribute('normal');
    geo.computeVertexNormals();
    compactNormals(geo);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    for(const a of [...Object.values(geo.attributes),geo.index]) a.onUpload(releaseAttribute);
  }
  flush(group, material, name) {
    if(this.strips) {
      if(!this.vertices) return;
      const geo=new THREE.BufferGeometry(), mesh=new THREE.Mesh(geo,material);
      geo.boundingBox=this.box.expandByScalar(3);
      geo.boundingSphere=geo.boundingBox.getBoundingSphere(new THREE.Sphere());
      // 编译时保留顶点色的布局，第一次可见时才分配网格。
      geo.setAttribute('color',new THREE.BufferAttribute(new Uint8Array(0),3,true));
      mesh.name=name;
      mesh.matrixAutoUpdate=false;
      mesh.castShadow=mesh.receiveShadow=true;
      const prepare=()=>{ this.prepare(geo); mesh.prepareKarst=null; };
      mesh.prepareKarst=prepare;
      canvas.addEventListener('webglcontextrestored',()=>{
        if (geo.attributes.position && !geo.attributes.position.array) {
          mesh.prepareKarst=prepare;
          if(mesh.visible) prepare();
        }
      });
      group.add(mesh);
      return;
    }
    if (!this.index.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.rgb,3));
    geo.setIndex(this.index);
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo,material);
    mesh.name = name; mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

// 复用绳段索引，给水道中心、所有窄口、永久主绳和已有布线留出净空。
function karstClearance(world, lines, laid = []) {
  const routes = { ...LineIndex, segs:[], map:new Map() };
  for (const paths of [world.tunnels,world.bypasses,world.spurs,world.squeezes,lines]) {
    for (const path of paths) routes.addLine(path);
  }
  for (const n of world.nodes) if (n.shaftPts) routes.addLine({pts:n.shaftPts});
  for (const arr of laid || []) {
    const pts = [];
    for (let i=0; i<arr.length; i+=3) pts.push(new THREE.Vector3().fromArray(arr,i));
    routes.addLine({pts});
  }
  const p = new THREE.Vector3(), hit = new THREE.Vector3();
  return (a,b,r) => {
    const steps = Math.max(1, Math.ceil(a.distanceTo(b)/.7));
    for (let i=0;i<=steps;i++) {
      p.lerpVectors(a,b,i/steps);
      if (routes.nearest(p, Math.min(2.5,r+.88),hit)) return false;
    }
    return true;
  };
}

function buildKarst(world, group, clear, detail) {
  if (typeof detail === 'boolean') detail = detail ? 0 : 2;
  const low = detail === 0;
  const V = THREE.Vector3;
  const rockMat = patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,side:THREE.DoubleSide}),{tri:true,silt:.12});
  const gemMat = patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.23,metalness:.14,flatShading:true}));
  const boneMat = patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.87,side:THREE.DoubleSide}));
  ALL_PATCHED.push(boneMat);
  // 顶点色用 [0,2] 范围保留高光晶尖。
  rockMat.color.setScalar(2); gemMat.color.setScalar(2);
  ALL_PATCHED.push(rockMat,gemMat);
  const capsule = (a,b,r,id) => Colliders.add(a.x,a.y,a.z,b.x,b.y,b.z,r,id);
  const pockets = world.spurs.filter(s=>s.pocket).map(s=>s.pocket);
  let total = 0;
  for (const n of [...world.nodes,...pockets]) {
    const pocket = n.id == null, hall = n.type === 'hall', small = pocket || n.type === 'grotto';
    if (!pocket && !n.formation) continue;
    const seed = n.id ?? (Math.round(n.x*10) ^ Math.round(n.z*100));
    const random = mulberry32(world.seed ^ Math.imul(seed+1,0x6ac1e53));
    const R = (a,b) => a + random()*(b-a);
    const kind = pocket ? ['fossil','pool','crystal','drape'][Math.floor(random()*4)] : n.formation;
    const stone = new KarstMesh(true), gems = new KarstMesh(true);
    const phase = R(0,6.28), extent = Math.min(n.rx,n.rz);
    const at = (angle,r) => new V(n.x+Math.cos(angle)*r*n.rx,n.y,n.z+Math.sin(angle)*r*n.rz);
    const bed = (p,dir=-1) => {
      const y = marchY(p.x,n.y,p.z,dir,n.ry*1.4+1.2);
      return y == null ? null : new V(p.x,y,p.z);
    };
    function drape(a,r) {
      const center = at(a,r), normal = new V(Math.cos(a),0,Math.sin(a));
      const tangent = new V(-normal.z,0,normal.x), width = Math.min(8,extent*R(.48,.83));
      const length = Math.min(7,n.ry*R(.57,1.05));
      const anchors = [];
      for (let j=0;j<=12;j++) {
        const c = bed(center.clone().addScaledVector(tangent,width*(j/12-.5)),1);
        if (!c || c.y-length<n.y-n.ry*.39 || (j && Math.abs(anchors[j-1].y-c.y)>1.2)) return false;
        const toe = c.clone(); toe.y -= length;
        if (!clear(c,toe,length*.11+width/20)) return false;
        anchors.push(c);
      }
      // 碰撞与摆放在各画质下相同，细分只用于绘制褶边。
      const curve = new THREE.CatmullRomCurve3(anchors);
      stone.curtain(curve.getPoints([48,80,120][detail]),normal,length,a);
      for (let j=0;j<=12;j++) {
        const s = j/12, wave = Math.sin(s*29+a)+.32*Math.cos(s*53-a);
        const toe = anchors[j].clone().addScaledVector(normal,length*.076*wave);
        toe.y -= length*(.58+.24*Math.sin(s*Math.PI)+.12*Math.cos(15*s+a)+.06*wave);
        capsule(anchors[j],toe,Math.max(.065,width/24),'drape');
      }
      return true;
    }
    function cluster(p,crystal) {
      // 簇高同时驱动晶柱长度、直径、根部散布与碰撞胶囊。
      const height = crystal ? (hall?R(1,2.6):small?R(.49,1.16):R(1,2.62)) : n.ry*R(.69,1.16);
      const radius = crystal ? height*.115 : clamp(height*.105,.32,1.06);
      const mineral = /琥珀/.test(n.name) ? [1,.46,.09] : /永夜|幽晶/.test(n.name) ? [.24,.26,.58] : [.29,.84,.94];
      const axis = new V(R(-.11,.11),1,R(-.11,.11)).normalize();
      const count = crystal ? 12 : 19;
      let made = 0;
      for (let i=0;i<count;i++) {
        const t = Math.sqrt(i/count), a = phase+2.4*i;
        const spread = radius*t*(crystal?2.1:4.2);
        const base = bed(p.clone().add(new V(Math.cos(a)*spread,0,Math.sin(a)*spread)));
        if (!base || Math.abs(base.y-p.y)>height*.46) continue;
        const dir = crystal ? new V(Math.cos(a)*t*1.26,1,Math.sin(a)*t*1.26).normalize() : axis;
        const len = height*(1-t*.56)*R(.78,1.19), rad = radius*R(.76,1.12);
        const tip = base.clone().addScaledVector(dir,len);
        if (!clear(base,tip,rad*1.15) || WF.field(tip.x,tip.y,tip.z)<.12) continue;
        // 坡上的晶柱按最低的一侧往下接，根部不露在水里。
        const need = rootDepth(base.x,base.y,base.z,-1,rad*(crystal?1:1.6),Math.min(1.4,.3+len*.4));
        if (need == null) continue;
        const sunk = Math.max(rad*1.4+.18,need+.25), root = base.clone().addScaledVector(dir,-sunk);
        const tint = crystal ? mineral : (i%3 ? [.39,.45,.51] : [.56,.46,.35]);
        (crystal?gems:stone).prism(root,dir,len+sunk,rad,tint,a,crystal);
        capsule(base,tip.addScaledVector(dir,-rad),rad*.94,crystal?'crystal':'col');
        made++;
      }
      return made>0;
    }
    function find(kind,a,r) {
      if (kind==='drape') return drape(a,r);
      const p = bed(at(a,r));
      if (!p) return false;
      if (kind==='organ' || kind==='crystal') return cluster(p,kind==='crystal');
      const size = (small ? .63 : 1.15)*R(.78,1.24);
      WF.grad(p.x,p.y,p.z,_g3);
      if (_g3[1]<.86 || !clear(p,p,size*1.14)) return false;
      // 池沿和化石座只放在平整的地面，不留悬空的底座。
      const low = rootDepth(p.x,p.y,p.z,-1,size*.95,size*.24);
      if (low == null) return false;
      p.y -= low*.4;
      if (kind==='fossil') stone.fossil(p,size,a,low);
      else stone.basin(p,size,a,low,gems);
      // 扁平池沿以并列胶囊近似，避免球形碰撞把玩家悬在池面上。
      for (let j=-1;j<=1;j++) {
        const c = p.clone(); c.y += size*.08; c.z += j*size*.45;
        const v = new V(size*(j ? .39 : .66),0,0);
        capsule(c.clone().sub(v),c.clone().add(v),size*.34,kind);
      }
      return true;
    }
    let made = 0;
    if (kind==='remains' || (hall && seed%3===0)) {
      const remains = buildFishRemains(n,bed,clear,low,world.seed);
      if (remains) {
        remains.mesh.flush(group,boneMat,'karst/fish-bones/'+(n.name || seed));
        for (const [a,b,r] of remains.contacts) capsule(a,b,r,'bones');
        made++;
      }
    }
    const want = hall?(kind==='organ'?5:8):small?(pocket?1:3):5;
    const motif = kind==='remains' ? 'drape' : kind;
    // 交错近景和外圈，沿主绳也能在一束手电范围内发现地标。
    // 水洼、化石和石柱要挑平整的地面，多找几处；石幔和晶簇照旧。
    const tries = want*(motif==='drape' || motif==='crystal' ? 3 : 14);
    for (let i=0;i<tries && made<want;i++) {
      const a = phase + i*2.4;
      const r = i%3===0 && !small ? R(.15,.36) : R(.39,.76);
      if (find(motif,a,r)) made++;
    }
    if (!made && small && find('crystal',phase,.48)) made++;
    const label = 'karst/'+kind+'/'+(n.name || seed);
    stone.flush(group,rockMat,label);
    gems.flush(group,gemMat,label+'/mineral');
    total += made;
  }
  return total;
}
