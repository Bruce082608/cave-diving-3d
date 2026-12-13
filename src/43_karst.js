// 以洞室为单位合并静态地貌。环从下到上排列，石幔用开放截面。
class KarstMesh {
  constructor() {
    this.pos = []; this.rgb = []; this.index = [];
  }
  strip(rows, sides, sample, closed = true) {
    const n = closed ? sides : sides + 1;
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
  // 带纵向溶沟的天然桥。左右岸高差、拱肩厚度与拱顶的偏移随地势变化。
  arch(path, radii, low, phase) {
    const sides = low ? 12 : 24, chalk = [.86,.74,.53];
    const axis = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
    this.strip(path.length-1, sides, (i,j,a) => {
      if (!j) {
        axis.subVectors(path[Math.min(i+1,path.length-1)],path[Math.max(0,i-1)]).normalize();
        u.subVectors(path.at(-1),path[0]); u.set(-u.z,0,u.x).normalize();
        v.crossVectors(u,axis).normalize();
      }
      const groove = .12*Math.sin(5*a+phase+i*.06) + .06*Math.cos(9*a-i*.13);
      const r = radii[i]*(1 + groove + .09*Math.sin(i*1.44+phase+a*2));
      const p = path[i].clone().addScaledVector(u,r*Math.cos(a)).addScaledVector(v,r*Math.sin(a)*.85);
      return [p,chalk,.8+groove+Math.sin(a*3+i*.53)*.14];
    });
  }
  // 六棱结晶与柱状节理。断口带斜度，晶尖有两段收分和浅色生长带。
  prism(base, dir, length, radius, color, phase, crystal) {
    const u = new THREE.Vector3(dir.y,-dir.x,0).normalize(), v = u.clone().cross(dir);
    const rings = crystal ? [[0,.86,.32],[.18,1,.55],[.7,.96,.85],[.74,.97,1.18],[.8,.91,.94],[1,.003,1.65]]
      : [[0,1.1,.36],[.35,1,.63],[.37,.95,.44],[.39,1,.75],[.91,.99,.92],[.98,.91,1.18],[1,.015,.79]];
    this.strip(rings.length-1, 6, (i,j,a) => {
      const [t,r,k] = rings[i], angle = a+phase;
      const h = length*t + (crystal ? 0 : t*radius*.24*Math.cos(a+phase*3));
      const p = base.clone().addScaledVector(dir,h).addScaledVector(u,Math.cos(angle)*radius*r).addScaledVector(v,Math.sin(angle)*radius*r);
      return [p,color,k*(.93+.14*Math.cos(3*a+phase))];
    });
  }
  // 方解石流幔。沿着实测顶板起伏，薄边矿物带跟随每一道褶皱。
  curtain(anchors, outward, length, phase) {
    const amber = [1,.57,.23], ivory = [.94,.86,.7];
    const folds = [[0,1.23],[.04,.76],[.07,1.12],[.13,.87],[.17,1.2],[.35,.9],[.65,.82],[1,.53]];
    this.strip(folds.length-1,anchors.length-1,(i,j) => {
      const s = j/(anchors.length-1), [t,k] = folds[i];
      const wave = Math.sin(s*29+phase+.65*t) + .32*Math.cos(s*53-phase);
      const edge = .58+.24*Math.sin(s*Math.PI)+.12*Math.cos(15*s+phase)+.06*wave;
      const p = anchors[j].clone().addScaledVector(outward, length*.076*wave*(1-.68*t));
      p.y += t*.48 - (1-t)*length*edge;
      return [p,i===1 || i===3 ? amber : ivory,k*(.86+.12*wave)];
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
  flush(group, material, name) {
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

function buildKarst(world, group, clear, low) {
  const V = THREE.Vector3;
  const rockMat = patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.8,side:THREE.DoubleSide}),{tri:true,silt:.12});
  const gemMat = patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.23,metalness:.14,flatShading:true}));
  ALL_PATCHED.push(rockMat,gemMat);
  const capsule = (a,b,r) => Colliders.add(a.x,a.y,a.z,b.x,b.y,b.z,r);
  const pockets = world.spurs.filter(s=>s.pocket).map(s=>s.pocket);
  let total = 0;
  for (const n of [...world.nodes,...pockets]) {
    const pocket = n.id == null, hall = n.type === 'hall', small = pocket || n.type === 'grotto';
    if (!pocket && !n.formation) continue;
    const seed = n.id ?? (Math.round(n.x*10) ^ Math.round(n.z*100));
    const random = mulberry32(world.seed ^ Math.imul(seed+1,0x6ac1e53));
    const R = (a,b) => a + random()*(b-a);
    const kind = pocket ? ['fossil','pool','crystal','drape'][Math.floor(random()*4)] : n.formation;
    const stone = new KarstMesh(), gems = new KarstMesh();
    const phase = R(0,6.28), extent = Math.min(n.rx,n.rz);
    const at = (angle,r) => new V(n.x+Math.cos(angle)*r*n.rx,n.y,n.z+Math.sin(angle)*r*n.rz);
    const bed = (p,dir=-1) => {
      const y = marchY(p.x,n.y,p.z,dir,n.ry*1.4+1.2);
      return y == null ? null : new V(p.x,y,p.z);
    };
    // 主拱跨过沟谷。拱脚、拱肩和拱顶分别用短胶囊，保留中间可游过的开口。
    function bridge(offset) {
      for (let trial=0;trial<14;trial++) {
        const a = (n.crosswise ? Math.PI/2 : 0) + R(-.22,.22) + (trial>6 ? trial*.69 : 0);
        const w = extent*R(.29,.46), thick = clamp(w*.155,.34,1.12);
        const mid = at(a+Math.PI/2,offset+R(-.08,.08));
        const across = new V(Math.cos(a),0,Math.sin(a));
        const l = bed(mid.clone().addScaledVector(across,-w)), r = bed(mid.clone().addScaledVector(across,w));
        const roof = bed(mid,1);
        if (!l || !r || !roof) continue;
        const h = Math.min(roof.y-thick*1.5,n.y+n.ry*R(.28,.66));
        if (h-Math.max(l.y,r.y) < thick*3+1.4) continue;
        const path = [], radii = [], skew = R(-.13,.13);
        for (let i=0;i<=24;i++) {
          const t = i/24, s = Math.sin(Math.PI*t), f = .5-.5*Math.cos(Math.PI*t);
          const p = l.clone().lerp(r,f).addScaledVector(across,w*skew*s);
          p.y = lerp(p.y-thick*1.6,h,Math.pow(s,.86));
          const rad = thick*(1.32-.5*s+.09*Math.cos(i+phase));
          if (i && !clear(path[i-1],p,Math.max(rad,radii[i-1])*1.13)) break;
          path.push(p); radii.push(rad);
        }
        if (path.length!==25) continue;
        stone.arch(path,radii,low,phase+trial);
        for (let i=1;i<path.length;i++) capsule(path[i-1],path[i],.93*radii[i]);
        return true;
      }
      return false;
    }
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
      stone.curtain(curve.getPoints(low?30:60),normal,length,a);
      for (let j=0;j<=12;j++) {
        const s = j/12, wave = Math.sin(s*29+a)+.32*Math.cos(s*53-a);
        const toe = anchors[j].clone().addScaledVector(normal,length*.076*wave);
        toe.y -= length*(.58+.24*Math.sin(s*Math.PI)+.12*Math.cos(15*s+a)+.06*wave);
        capsule(anchors[j],toe,Math.max(.065,width/24));
      }
      return true;
    }
    function cluster(p,crystal) {
      const height = crystal ? (hall?R(3.2,7.5):small?R(.65,1.55):R(1.35,3.5)) : n.ry*R(.69,1.16);
      const radius = crystal ? height*.115 : clamp(height*.105,.32,1.06);
      const mineral = /琥珀/.test(n.name) ? [1,.46,.09] : /永夜|幽晶/.test(n.name) ? [.43,.38,1] : [.29,.84,.94];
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
        const root = base.clone().addScaledVector(dir,-rad*1.4-.18);
        const tint = crystal ? mineral : (i%3 ? [.39,.45,.51] : [.56,.46,.35]);
        (crystal?gems:stone).prism(root,dir,len+rad*1.4+.18,rad,tint,crystal?a:phase,crystal);
        capsule(base,tip.addScaledVector(dir,-rad),rad*.94);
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
      if (_g3[1]<.74 || !clear(p,p,size*1.14)) return false;
      if (kind==='fossil') stone.fossil(p,size,a,low);
      else stone.basin(p,size,a,low,gems);
      // 扁平池沿以并列胶囊近似，避免球形碰撞把玩家悬在池面上。
      for (let j=-1;j<=1;j++) {
        const c = p.clone(); c.y += size*.08; c.z += j*size*.45;
        const v = new V(size*(j ? .39 : .66),0,0);
        capsule(c.clone().sub(v),c.clone().add(v),size*.34);
      }
      return true;
    }
    let made = 0;
    if (kind==='arch') for (const off of hall ? [0,-.37,.37] : [0]) if (bridge(off)) made++;
    const want = hall?10:small?(pocket?1:3):5;
    const motif = kind==='arch' ? 'drape' : kind;
    // 交错近景和外圈，沿主绳也能在一束手电范围内发现地标。
    for (let i=0;i<want*3 && made<want;i++) {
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
