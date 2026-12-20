// =====================================================================
//  深渊鱼：大型、缓慢巡游的生物，只参与水下渲染和声场
// =====================================================================
// 两条半椭圆分别从脊背和腹部延伸到唇缘。过了颌关节以后，两半分离，形成口腔。
function abyssFishGeometry() {
  const rnd = mulberry32(9638), V = THREE.Vector3;
  const xyz = [], tint = [], parts = [], indices = [];
  const color = hex => new THREE.Color(hex);
  const hide = color(0x354752), ridge = color(0x58666a), dark = color(0x111923);
  const belly = color(0x796f69), palate = color(0x271821), lip = color(0x625358);
  // 横截面，单位米：X、背高、腹底、半宽、上唇、下唇。鱼吻朝 +X。
  const profile = [
    [-5.67,.07,.04,.01,.06,.06], [-5.52,.22,-.10,.12,.06,.06],
    [-4.92,.27,-.20,.18,.03,.03], [-4.18,.32,-.28,.24,.01,.01],
    [-3.32,.47,-.45,.37,0,0], [-2.35,.77,-.68,.55,0,0],
    [-1.35,1.07,-.92,.72,-.04,-.04], [-.15,1.35,-1.19,.95,-.08,-.08],
    [.95,1.48,-1.39,1.13,-.18,-.18], [1.65,1.48,-1.42,1.23,-.34,-.34],
    [2.03,1.42,-1.39,1.24,-.50,-.50], [2.28,1.34,-1.34,1.22,-.38,-.69],
    [2.64,1.16,-1.26,1.17,-.24,-.89], [3.03,.95,-1.19,1.10,-.22,-.97],
    [3.54,.73,-1.13,.97,-.18,-.98], [3.99,.51,-1.04,.79,-.09,-.88],
    [4.32,.37,-.95,.56,-.07,-.72], [4.51,.28,-.83,.31,-.11,-.59],
    [4.61,.16,-.72,.13,-.16,-.51], [4.65,-.10,-.55,.008,-.19,-.47]
  ];
  const spine = new THREE.CatmullRomCurve3(profile.map(([x,y,b,w]) => new V(y,b,w)), false, 'catmullrom', .38);
  function section(x) {
    let i = 0;
    while (i < profile.length-2 && x > profile[i+1][0]) i++;
    const a = profile[i], b = profile[i+1], f = clamp((x-a[0])/(b[0]-a[0]),0,1);
    const p = spine.getPoint((i+f)/(profile.length-1));
    return { top:p.x, bottom:p.y, w:p.z, upper:lerp(a[4],b[4],f), lower:lerp(a[5],b[5],f) };
  }
  function flank(x, y, side, lift = 0) {
    const s = section(x);
    const h = y > s.upper ? (y-s.upper)/(s.top-s.upper) : Math.max(0,s.lower-y)/(s.lower-s.bottom);
    return new V(x,y,side * (lift + s.w * Math.sqrt(Math.max(0,1-h*h))));
  }
  // aPart.x 标记组织类型（皮肤、牙齿、眼睛、口腔、发光点），y 为下颌或鳍的形变权重。
  function point(p, c, part = 0, motion = 0) {
    xyz.push(p.x,p.y,p.z); tint.push(c.r,c.g,c.b); parts.push(part,motion);
    return xyz.length/3 - 1;
  }
  function grid(rows, cols, sample) {
    for (let i=0;i<=rows;i++) for (let j=0;j<=cols;j++) {
      const k = sample(i/rows,j/cols,i,j);
      if (i && j) indices.push(k-cols-2,k-1,k, k-cols-2,k,k-cols-1);
    }
  }
  // 弯曲的锥形结构也用于眼眶、鳃盖、鳍棘和唇缘。相邻截面共用顶点。
  function pipe(path, radii, base, end = base, part = 0, motion = 0, sides = 7) {
    const curve = new THREE.CatmullRomCurve3(path);
    const rows = (path.length-1)*2, frames = curve.computeFrenetFrames(rows,false);
    const pts = curve.getSpacedPoints(rows);
    grid(rows,sides,(t,u,i) => {
      const q = t*(radii.length-1), k = Math.min(radii.length-2,Math.floor(q));
      const r = lerp(radii[k],radii[k+1],q-k), a = u*2*Math.PI;
      const p = pts[i].clone().addScaledVector(frames.normals[i],r*Math.cos(a)).addScaledVector(frames.binormals[i],r*Math.sin(a));
      return point(p,base.clone().lerp(end,t),part,motion > 0 ? motion*t : motion);
    });
  }
  for (const sign of [1,-1]) {
    const up = sign > 0, jaw = up ? 0 : -1;
    grid((profile.length-1)*4,32,(t,u) => {
      const q = t*(profile.length-1), i = Math.min(profile.length-2,Math.floor(q));
      const x = lerp(profile[i][0],profile[i+1][0],q-i), s = section(x);
      const a = (u-.5)*Math.PI, h = Math.cos(a), edge = up ? s.upper : s.lower;
      const y = lerp(edge,up ? s.top : s.bottom,h);
      const c = hide.clone().lerp(up ? dark : belly,h*(up ? .56 : .78));
      c.lerp(lip,smooth(1.85,2.45,x)*(1-smooth(.02,.3,h)));
      return point(new V(x,y,s.w*Math.sin(a)),c,0,jaw);
    });
    // 口腔顶、舌床和咽部。向内逐渐压暗，前端沿弧形牙床收口。
    grid(42,18,(t,u) => {
      const x = lerp(2.03,4.65,1-(1-t)*(1-t)), s = section(x);
      const z = u*2-1, lipY = up ? s.upper : s.lower;
      const depth = (1-z*z)*Math.sin(Math.PI*t);
      return point(new V(x,lipY+sign*depth*(up ? .29 : .12),z*s.w),
        dark.clone().lerp(palate,.6*t).lerp(lip,Math.pow(Math.abs(z),12)*.46),3,jaw);
    });
    for (const side of [-1,1]) {
      const edge = x => {
        const s = section(x);
        return new V(x,up ? s.upper : s.lower,side*s.w);
      };
      const gum = Array.from({length:23},(_,i) => edge(4.65-2.62*(1-i/22)**1.5));
      pipe(gum,[.025,.058,.063,.048,.028],dark,lip,3,jaw);
      // 两排向咽部弯曲的细牙，前排犬齿故意交错，根部染上牙床的暗色。
      const row = new THREE.CatmullRomCurve3(gum);
      for (let layer=0;layer<2;layer++) {
        const count = layer ? 24 : 19;
        for (let i=0;i<count;i++) {
          const t = .105+.889*(i+(up ? .21 : .67)+.19*(rnd()-.5))/count;
          const p = row.getPointAt(t);
          const fang = (i + (up ? 1 : 0))%4===0;
          const gap = section(p.x).upper-section(p.x).lower;
          const length = Math.min(gap+.01,(.18+rnd()*.19+(fang ? .30 : 0))*(layer ? .54 : 1)*smooth(0,.28,t));
          const r = (fang ? .067 : .043)*(layer ? .61 : 1)*(.76+.37*rnd());
          p.z -= side*(layer ? .19 : .072); p.y += sign*.054;
          p.x -= .055*smooth(.69,1,t);
          if (layer) p.x -= .07;
          const tip = p.clone().add(new V(-length*(.21+.24*rnd()),-sign*length,-side*length*.12));
          const mid = p.clone().lerp(tip,.44).add(new V(.048,0,side*.012));
          pipe([p,mid,tip],[r,r*.55,.002],color(layer ? 0x57454a : 0x6f5441),color(layer ? 0x9f937c : 0xd3c49d),1,jaw,5);
        }
      }
    }
  }
  // 咽部两侧的薄膜在呼吸时随下颌展开，后排牙齿隐入阴影。
  grid(12,36,(t,u)=>{
    const f = 2*u-1, x = 2.055+1.08*f*f, s = section(x);
    return point(new V(x,lerp(s.upper,s.lower,t),f*(s.w-.135)),
      dark.clone().lerp(palate,.24+.55*Math.abs(f)),3,-t);
  });
  for (const side of [-1,1]) {
    // 眼窝后高前低，眼睑收窄。深色的瞳孔和外圈共用曲面，紧贴颅骨。
    const face = (path,r,c,end=c) => pipe(path.map(([x,y,d])=>flank(x,y,side,d)),r,c,end);
    grid(12,32,(t,u) => {
      const a = u*2*Math.PI, dx = .35*t*Math.cos(a);
      const y = .356 - dx*.36 + .169*t*Math.sin(a);
      return point(flank(3.16+dx,y,side,.032+.087*(1-t*t)),dark,2);
    });
    face([[2.13,.91,.0],[2.54,.81,.04],[2.94,.55,.104],[3.22,.43,.102],[3.52,.31,.06],[3.91,.21,.0]],
      [.002,.118,.137,.102,.068,.002],hide,ridge);
    face([[2.43,.47,0],[2.88,.32,.05],[3.16,.213,.078],[3.54,.20,.01]],
      [.001,.073,.045,.002],ridge,hide);
    face([[2.18,-.34,0],[2.52,-.011,.035],[2.95,.087,.019],[3.35,.067,0]],
      [.012,.09,.057,.003],hide,ridge);
    face([[3.73,.19,.02],[3.91,.137,.03],[4.07,.132,.02]],[.002,.051,.005],dark);
    for (let i=0;i<5;i++) {
      const x = 2.28-i*.256, w = i*.037;
      const slit = [[x,.85-w,.002],[x-.159,.49,.017],[x-.205,.05,.022],[x-.13,-.34,.013],[x+.015,-.7+w,.001]];
      face(slit,[.003,.052,.067,.043,.002],dark);
      face(slit.map(([x,y,z])=>[x+.085,y,z]),[.002,.06,.095,.067,.002],ridge,hide);
    }
    // 胸鳍被长鳍棘撑开，外缘逐渐变薄，末端有缺刻。
    grid(22,7,(t,u,i)=>{
      const root = flank(1.39-t*.83,-.49-t*.32,side,-.032);
      const tip = new V(-1.64+1.12*t,-1.48-t*.18,side*(3-1.94*t));
      const p = root.lerp(tip,u*(1-(i%2)*.075));
      p.y += .20*Math.sin(u*Math.PI);
      return point(p,hide.clone().lerp(dark,t*.58+(i%2)*.29),0,u);
    });
    const leading = flank(1.39,-.49,side,-.032), end = new V(-1.64,-1.48,side*3);
    pipe([leading,leading.clone().lerp(end,.5).add(new V(0,.20,0)),end],
      [.136,.084,.003],ridge,dark,0,1);
    // 疏落的侧线发光器，黑暗里可隐约分辨体长。
    for (let i=0;i<17;i++) {
      const x=.78-i*.31, y=-.19+.095*Math.sin(x*1.62), r=.013+rnd()*.019;
      grid(2,8,(t,u)=>point(flank(x+Math.cos(u*6.283)*r*t*1.65,y+Math.sin(u*6.283)*r*t,side,.015),ridge,4));
    }
  }
  // 背鳍前段高耸，后段断续。各条鳍棘之间有下凹的软膜。
  function sail(xs, heights, sign) {
    const rays = xs.map((x,i)=>{
      const s = section(x), h = heights[i];
      const y = sign>0 ? s.top : s.bottom;
      const base = new V(x,y-sign*.08,0), tip = new V(x-.21-h*.56,y+sign*h,0);
      pipe([base,base.clone().lerp(tip,.45).add(new V(.048,0,0)),tip],[.063,.045,.002],hide,ridge);
      return { base, tip };
    });
    grid((rays.length-1)*6,5,(t,u,i)=>{
      const k = Math.min(rays.length-2,Math.floor(i/6)), f=i/6-k;
      const a=rays[k], b=rays[k+1];
      const p = a.base.clone().lerp(b.base,f), tip = a.tip.clone().lerp(b.tip,f);
      p.lerp(tip,u*(.84-.18*Math.sin(f*Math.PI)));
      p.z += Math.sin(i*.52)*.042*u;
      return point(p,hide.clone().lerp(dark,.36*u+.32*Math.sin(f*Math.PI)));
    });
  }
  sail([1.24,.88,.51,.14,-.26,-.64,-1.05,-1.43,-1.84,-2.21,-2.55,-2.94,-3.31],
    [.21,.52,1.12,1.36,1.13,.76,.58,.36,.42,.28,.31,.21,.12],1);
  sail([-1.59,-1.93,-2.35,-2.74,-3.1],[.12,.52,.46,.24,.09],-1);
  sail([-3.49,-3.87,-4.33],[.09,.34,.09],1);
  // 不对称的镰形尾鳍，尾柄在摆动时带动整片尾鳍。
  grid(44,7,(t,u,i)=>{
    const h=t*2-1, f=Math.abs(h);
    const end = -6.22 - f**1.53*(h>0 ? 1.65 : .98) + (i%2)*.039;
    const p = new V(lerp(-5.10,end,u),.053+h*lerp(.165,h>0 ? 2.33 : 1.53,u),.072*Math.sin(u*Math.PI)*h);
    p.x += .31*Math.sin(Math.PI*u)*f;
    return point(p,hide.clone().lerp(dark,.14+.32*u+.22*(i%2)));
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('aTint',new THREE.Float32BufferAttribute(tint,3));
  geo.setAttribute('aPart',new THREE.Float32BufferAttribute(parts,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

class AbyssFish {
  constructor(room, seed) {
    this.room = room;
    this.t = 0;
    this.callIn = 1.8;
    const rnd = mulberry32(seed ^ 0x44f3ab);
    this.fish = [
      [55, 14, 18, 0.085, 0.92], [27, 33, 30, -0.048, 1.16], [3, 44, 32, 0.048, 1.34],
      [-26, 39, 26, -0.049, 1.13], [-39, 24, 19, 0.062, 0.98],
    ].map(([y, rx, rz, speed, size]) => ({ y, rx, rz, speed, size, phase: rnd() * Math.PI * 2, pos: new THREE.Vector3() }));
    const geo = abyssFishGeometry();
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(this.fish.map(f => f.phase)), 1));
    this.mat = waterShader({
      side: THREE.DoubleSide,
      uniforms: { uSwimTime: { value: 0 } },
      vertexShader: `
        attribute float aPhase;
        attribute vec3 aTint;
        attribute vec2 aPart;
        uniform float uSwimTime;
        varying vec3 vWorld, vNormal, vLocal, vSkin;
        varying float vPart;
        void main(){
          vec3 p = position;
          vSkin = aTint;
          vPart = aPart.x;
          float beat = uSwimTime * 1.19 + aPhase;
          // 下颌只随呼吸略微开合。牙齿、唇缘和舌床使用同一铰点。
          float jaw = max(-aPart.y,0.0) * max(p.x - 2.03,0.0);
          p.y -= jaw * (.06 + .041 * sin(beat*1.25));
          p.y += max(0.0,aPart.y) * .12 * sin(beat*.78);
          float w = smoothstep(.0, 7.8, -p.x);
          float a = beat + p.x * .66;
          p.z += sin(a) * (.055 + w*w*1.13);
          vec3 n = normal;
          n.x -= n.z * cos(a) * (.036 + w*w*.746);
          mat4 world = modelMatrix * instanceMatrix;
          vec4 wp = world * vec4(p,1.0);
          vWorld = wp.xyz; vNormal = mat3(world)*n; vLocal = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }`,
      fragmentShader: `
        varying vec3 vWorld, vNormal, vLocal, vSkin;
        varying float vPart;
        void main(){
          vec3 n = normalize(vNormal);
          vec3 ray = vWorld - uLPos;
          float d = max(length(ray), .01);
          vec3 l = -ray / d;
          vec3 v = normalize(cameraPosition - vWorld);
          if (dot(n,v) < 0.0) n = -n;
          float cone = smoothstep(uLCone.x - .015, uLCone.y, dot(-l,uLDir));
          float lam = .13 + .87 * max(0.0,dot(n,l));
          float spec = pow(max(dot(reflect(-l,n),v),0.0),28.0);
          vec3 base = vSkin;
          vec3 glow = vec3(0.0);
          float gloss = .042;
          if (vPart < .5) {
            // 冷色斑驳、皮下纵纹和愈合的旧伤。
            vec2 uv = vec2(vLocal.x, vLocal.y + .54 * abs(vLocal.z));
            uv.y += .049*sin(7.0*vLocal.x + 4.1*vLocal.y);
            float cloud = cdVN(uv * vec2(3.6,4.8));
            float grain = cdVN(uv * vec2(49.,117.));
            float spots = .63*cdVN(uv * vec2(13.,17.) + cloud*3.0)
              + .37*cdVN(vLocal.xz * vec2(11.,13.) + cloud*2.0);
            float marks = smoothstep(.49,.82,spots) * smoothstep(-.8,.23,vLocal.y);
            base *= (.52 + .69*cloud + .48*grain) * (1.0 - .68*marks);
            float scar = vLocal.x - .53*vLocal.y + .028*spots;
            float cuts = min(abs(scar-.18),min(abs(scar-.34),abs(scar-.50)));
            base = mix(base,vec3(.19,.21,.205),.57 * (1.0-smoothstep(.004,.027,cuts))
              * (1.0-smoothstep(.1,.68,abs(vLocal.y-.25+scar*.58))));
            base *= .71 + .48 * max(n.y,0.0);
          } else if (vPart < 1.5) {
            gloss = .092;
          } else if (vPart < 2.5) {
            vec2 eye = vLocal.xy - vec2(3.16,.356);
            eye.y += .36 * eye.x;
            float radius = length(eye/vec2(.195,.085));
            float iris = 1.0-smoothstep(.88,1.0,radius);
            float pupil = smoothstep(.017,.031,abs(eye.x-.018)+.30*abs(eye.y));
            float striae = .84 + .16*sin(atan(eye.y,eye.x)*32.0);
            base = mix(base,vec3(.83,.42,.09),iris*pupil*striae);
            glow = iris * pupil * striae * vec3(.66,.21,.037);
            gloss = .16;
          } else if (vPart < 3.5) {
            base *= .55;
            gloss = .009;
          } else {
            glow = vec3(.012,.083,.106);
          }
          float rim = pow(max(0.0,1.0-dot(n,v)),3.0);
          vec3 lit = (base*lam + spec*gloss) * uLCol * (cone+.009)/(d*d+1.0)
            + (base * 2.2 + vec3(.022,.046,.067)*rim) * cdFloodL(n,vWorld);
          float range = length(vWorld-cameraPosition);
          vec3 organs = glow * exp(-range*.088);
          gl_FragColor = vec4(cdWater(lit + organs, vWorld), 1.0);
        }`,
    });
    ALL_PATCHED.push(this.mat);
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.fish.length);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.pose = new THREE.Object3D();
    this.dir = new THREE.Vector3();
  }
  update(dt, camera, active, view) {
    const r = this.room, p = camera.position;
    this.mesh.visible = p.y < r.mouth.y + 15 && p.y > r.floorY - 5
      && Math.hypot(p.x - r.x, p.z - r.z) < Math.max(r.rx, r.rz) + 15;
    if (!this.mesh.visible) {
      this.callIn = 1.8;
      return;
    }
    if (active) this.t += dt;
    this.mat.uniforms.uSwimTime.value = this.t;
    let nearest = null, distSq = Infinity;
    const phase=this.mesh.geometry.attributes.aPhase;
    this.mesh.count=0;
    this.fish.forEach(f => {
      const a = f.phase + this.t * f.speed;
      f.pos.set(r.x + Math.cos(a) * f.rx, r.y + f.y + Math.sin(2 * a + f.phase) * 2.5, r.z + Math.sin(a) * f.rz);
      this.dir.set(-Math.sin(a) * f.rx, Math.cos(2 * a + f.phase) * 5, Math.cos(a) * f.rz).multiplyScalar(f.speed).normalize();
      this.pose.rotation.set(.075 * Math.sin(2*a), -Math.atan2(this.dir.z, this.dir.x),
        Math.asin(this.dir.y), 'YZX');
      this.pose.position.copy(f.pos);
      this.pose.scale.setScalar(f.size);
      this.pose.updateMatrix();
      // 图鉴和叫声仍按每条鱼的实际姿态判定，只有入镜的鱼才占绘制实例。
      (f.matrix ||= new THREE.Matrix4()).copy(this.pose.matrix);
      if (!view || !view.planes.some(plane=>plane.distanceToPoint(f.pos)<-10*f.size)) {
        phase.setX(this.mesh.count,f.phase);
        this.mesh.setMatrixAt(this.mesh.count++,this.pose.matrix);
      }
      const d = p.distanceToSquared(f.pos);
      if (d < distSq) { distSq = d; nearest = f; }
    });
    if(this.mesh.count) phase.needsUpdate=this.mesh.instanceMatrix.needsUpdate=true;
    if (!active || !inHiddenAbyss(r, p)) return;
    this.callIn -= dt;
    if (this.callIn <= 0) {
      this.callIn = 14 + Math.random() * 16;
      const pan = this.dir.set(1, 0, 0).applyQuaternion(camera.quaternion).dot(nearest.pos.clone().sub(p).normalize());
      audio.abyssCall(pan, Math.sqrt(distSq), nearest.size);
    }
  }
}
