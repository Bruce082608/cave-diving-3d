// =====================================================================
//  岩壁生物。海绵沿着真实的洞壁网格铺开，连同红褐色藻壳、橙色海绵和贝类
//  覆盖整片岩面；羽状水螅一丛一丛地长在群落边缘和附近的岩壁上。
// =====================================================================
const COLONY_TINTS=[[.115,.2,.86],[.1,.42,.9],[.25,.15,.78],[.03,.5,.5]];

function colonyGeometry(mesh) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(mesh.pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(mesh.rgb,3));
  g.setIndex(mesh.index);
  g.computeVertexNormals();
  compactNormals(g);
  return g;
}

// 从一个网格顶点出发，沿相连的三角形收集半径内的岩面。隔着水的对侧岩壁不会混进来。
function wallSkin(rocks, p, normal, radius) {
  const ids=new Map(), pos=[], nor=[], tris=[], owner=[];
  const a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(), face=new THREE.Vector3();
  const weld=(rock,i)=>{
    const o=3*i, x=rock.at[o], y=rock.at[o+1], z=rock.at[o+2];
    const key=Math.round(x*256)+','+Math.round(y*256)+','+Math.round(z*256);
    let id=ids.get(key);
    if(id===undefined) {
      ids.set(key,id=pos.length/3);
      pos.push(x-p.x,y-p.y,z-p.z);
      nor.push(rock.dir[o],rock.dir[o+1],rock.dir[o+2]);
      owner.push([]);
    }
    return id;
  };
  for(const rock of rocks) {
    if(rock.sphere.center.distanceTo(p)>radius+rock.sphere.radius) continue;
    const {at,index}=rock;
    for(let i=0;i<index.length;i+=3) {
      a.fromArray(at,3*index[i]); b.fromArray(at,3*index[i+1]); c.fromArray(at,3*index[i+2]);
      face.copy(a).add(b).add(c).multiplyScalar(1/3);
      if(face.distanceToSquared(p)>radius*radius) continue;
      face.crossVectors(b.sub(a),c.sub(a)).normalize();
      if(face.dot(normal)<-.3) continue;
      const t=tris.length, ids3=[index[i],index[i+1],index[i+2]].map(k=>weld(rock,k));
      tris.push(ids3);
      for(const id of ids3) owner[id].push(t);
    }
  }
  const seed=ids.get(Math.round(p.x*256)+','+Math.round(p.y*256)+','+Math.round(p.z*256));
  if(seed===undefined) return null;
  const seen=new Set(owner[seed]), queue=[...seen];
  for(let n=0;n<queue.length;n++) for(const id of tris[queue[n]]) for(const t of owner[id]) if(!seen.has(t)) { seen.add(t); queue.push(t); }
  if(queue.length<6) return null;
  // 只留下相连部分用到的顶点。
  const remap=new Map(), P=[], N=[], index=[];
  for(const t of queue.sort((x,y)=>x-y)) for(const id of tris[t]) {
    if(!remap.has(id)) {
      remap.set(id,P.length/3);
      P.push(...pos.slice(3*id,3*id+3)); N.push(...nor.slice(3*id,3*id+3));
    }
    index.push(remap.get(id));
  }
  return {pos:Float32Array.from(P),nor:Float32Array.from(N),index:Uint16Array.from(index)};
}

// 群落在一点上的厚度和种类。所有画质共用，粗细两档的轮廓一致。
function colonyCoat(site) {
  const {p,radius,seed}=site, N=WF.N3, o=(seed%997)*.37, q=(seed%577)*.53;
  const hash=(x,y,z)=>{ const v=Math.sin(x*127.1+y*311.7+z*74.7+q)*43758.5453; return v-Math.floor(v); };
  const out={h:0,blue:0,orange:0,lobe:0,tint:0};
  return (lx,ly,lz)=>{
    const x=lx+p.x, y=ly+p.y, z=lz+p.z;
    const n1=N(x*.62+o,y*.62,z*.62), n2=N(x*1.7,y*1.7+o,z*1.7), n3=N(x*4.3,y*4.3,z*4.3+o);
    const rim=1-Math.sqrt(lx*lx+ly*ly+lz*lz)/radius+.3*n1+.17*n2+.05*n3;
    const crust=smooth(-.02,.1,rim);
    const patch=.24+.86*N(x*.8+q,y*.8,z*.8)+.36*n2+.13*n3;
    const blue=smooth(0,.17,Math.min(patch,(rim-.06)*2.4));
    const orange=smooth(0,.12,N(x*1.15,y*1.15-q,z*1.15)-.4+.12*n3)*(1-blue)*crust;
    // 圆润的肉瓣：到最近胞心越近越厚。
    let near=9;
    if(blue>0) {
      const s=2.5, fx=x*s, fy=y*s, fz=z*s, ix=Math.floor(fx), iy=Math.floor(fy), iz=Math.floor(fz);
      for(let i=-1;i<2;i++) for(let j=-1;j<2;j++) for(let k=-1;k<2;k++) {
        const cx=ix+i, cy=iy+j, cz=iz+k;
        const dx=cx+hash(cx,cy,cz)-fx, dy=cy+hash(cy,cz,cx+7)-fy, dz=cz+hash(cz,cx+3,cy)-fz;
        near=Math.min(near,dx*dx+dy*dy+dz*dz);
      }
    }
    const lobe=Math.sqrt(clamp(1-near*1.7,0,1));
    out.h=.018*crust-.07*(1-crust)+blue*(.03+(.115+.05*n1)*lobe+.018*n3)+orange*(.02+.012*n3)+.006*n3*crust;
    out.blue=blue; out.orange=orange; out.lobe=lobe; out.tint=N(x*.42-o,y*.42,z*.42)*.9+n2*.35;
    return out;
  };
}

// 把岩面三角形细分后沿法线长出厚度。分段执行，每处理一批顶点交还一次控制权，不卡住画面。
function* growColony(site, detail) {
  const {pos,nor,index}=site.skin, coat=colonyCoat(site);
  const steps=detail, near=1/Math.max(1,steps);
  const ids=new Map(), P=[], C=[], K=[], H=[], tri=[];
  const row=[];
  let work=0;
  const vertex=(a,b,c,u,v)=>{
    const w=1-u-v, at=k=>pos[3*a+k]*w+pos[3*b+k]*u+pos[3*c+k]*v, dir=k=>nor[3*a+k]*w+nor[3*b+k]*u+nor[3*c+k]*v;
    const x=at(0), y=at(1), z=at(2);
    const key=(Math.round(x*180)+4096)*67108864+(Math.round(y*180)+4096)*8192+Math.round(z*180)+4096;
    let id=ids.get(key);
    if(id!==undefined) return id;
    ids.set(key,id=P.length/3);
    const {h,blue,orange,lobe,tint}=coat(x,y,z);
    let nx=dir(0), ny=dir(1), nz=dir(2);
    const l=h/(Math.hypot(nx,ny,nz)||1);
    P.push(x+nx*l,y+ny*l,z+nz*l);
    H.push(h); K.push(blue,orange,lobe);
    const [m,n]=site.palette, t=smooth(-.45,.5,tint), g=.5+.62*lobe;
    for(let k=0;k<3;k++) C.push((COLONY_TINTS[m][k]*(1-t)+COLONY_TINTS[n][k]*t)*g);
    work++;
    return id;
  };
  for(let i=0;i<index.length;i+=3) {
    const a=index[i], b=index[i+1], c=index[i+2];
    for(let r=0;r<=steps;r++) {
      row[r]=[];
      for(let s=0;s<=steps-r;s++) row[r].push(vertex(a,b,c,r*near,s*near));
    }
    for(let r=0;r<steps;r++) for(let s=0;s<steps-r;s++) {
      const p0=row[r][s], p1=row[r+1][s], p2=row[r][s+1];
      if(H[p0]>-.03 || H[p1]>-.03 || H[p2]>-.03) tri.push(p0,p1,p2);
      if(s<steps-r-1) {
        const p3=row[r+1][s+1];
        if(H[p1]>-.03 || H[p3]>-.03 || H[p2]>-.03) tri.push(p1,p3,p2);
      }
    }
    if(work>220) { work=0; yield; }
  }
  if(!tri.length) return null;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(P,3));
  g.setAttribute('color',new THREE.BufferAttribute(Uint8Array.from(C,v=>clamp(v,0,1)*255),3,true));
  g.setAttribute('coat',new THREE.BufferAttribute(Uint8Array.from(K,v=>clamp(v,0,1)*255),3,true));
  g.setIndex(P.length/3<65536?new THREE.Uint16BufferAttribute(tri,1):new THREE.Uint32BufferAttribute(tri,1));
  yield;
  g.computeVertexNormals();
  yield;
  compactNormals(g);
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3(),site.radius*1.15+.3);
  g.userData={height:H,kind:K};
  return g;
}

// 微微张开的双壳贝，铰合部朝下。壳面有一圈圈生长纹。
function shellGeometry() {
  const mesh=new KarstMesh(), V=THREE.Vector3;
  for(const s of [-1,1]) mesh.strip(6,16,(i,j,a)=>{
    const t=i/6, w=.4+.13*Math.sin(a), y=.5+.5*Math.sin(a)*t;
    const dome=.2*Math.pow(Math.max(0,1-t*t),.62)*(1-.25*Math.sin(a));
    const gape=.012+.055*Math.max(0,y);
    return [new V(w*t*Math.cos(a),y,s*(dome+gape)),[1,1,1],(.5+.5*t)*(.72+.28*Math.sin(t*26))];
  });
  return colonyGeometry(mesh);
}

// 一丛水螅：十几枝羽片从同一片根部向四周散开，主茎弯曲下垂，两侧密生带白色触手的侧枝。
function hydroidCluster(seed, fine) {
  const rnd=mulberry32(seed), pos=[], rgb=[], index=[], {cos,sin}=Math, V=THREE.Vector3;
  // 冰蓝、珊瑚粉、琥珀、丁香紫四种，主茎深，触手浅。
  const looks=[[[.16,.2,.3],[.16,.5,.92],[.66,.93,1]],[[.34,.09,.1],[.95,.26,.42],[1,.78,.84]],
    [[.34,.17,.04],[.95,.5,.09],[1,.88,.5]],[[.18,.1,.3],[.5,.27,.95],[.86,.76,1]]];
  const [stemCol,armCol,tipCol]=looks[seed%4];
  const put=(p,c,k)=>{ pos.push(p.x,p.y,p.z); rgb.push(c[0]*k,c[1]*k,c[2]*k); return pos.length/3-1; };
  // 细长的带子，宽度向末端收窄。
  function ribbon(at,steps,width,side,c0,c1) {
    let a,b;
    for(let i=0;i<=steps;i++) {
      const t=i/steps, p=at(t), w=width*(1-.8*t);
      const c=c0.map((v,k)=>lerp(v,c1[k],t));
      const l=put(p.clone().addScaledVector(side,-w),c,.8+.4*t), r=put(p.clone().addScaledVector(side,w),c,.8+.4*t);
      if(i) index.push(a,b,l,b,r,l);
      a=l; b=r;
    }
  }
  const count=fine?22:16;
  for(let f=0;f<count;f++) {
    const a=f*2.4+rnd()*.5, spread=.2*Math.sqrt((f+.4)/count), lean=.16+.62*spread/.2*(.6+.5*rnd());
    const tall=(.3+.34*rnd())*(1-.32*spread/.2), out=new V(cos(a),0,sin(a)), across=new V(-sin(a),0,cos(a));
    const root=new V(cos(a)*spread,-.05,sin(a)*spread*.8), twist=(rnd()-.5)*.5;
    const stem=t=>root.clone().addScaledVector(out,tall*lean*t*t).addScaledVector(across,tall*twist*t*t*.5)
      .add(new V(0,.05+tall*(t-.2*t**3),0));
    ribbon(stem,fine?8:4,fine?.0062:.008,across,stemCol,armCol);
    if(fine) ribbon(stem,8,.0062,out,stemCol,armCol);
    const pairs=fine?15:7;
    for(let j=0;j<pairs*2;j++) {
      const t=.2+.8*(Math.floor(j/2)+.5)/pairs, sign=j%2?1:-1, base=stem(t);
      const span=tall*(.34*sin(Math.PI*Math.min(1,.16+.86*t))+.03)*(.85+.3*rnd());
      const curl=.3+.25*rnd(), dir=across.clone().multiplyScalar(sign).addScaledVector(out,.22).normalize();
      const arm=u=>base.clone().addScaledVector(dir,span*u).add(new V(0,span*(.55*u-curl*u*u),0));
      ribbon(arm,fine?4:1,fine?.0034:.0095,new V(0,1,0),armCol,tipCol);
      if(!fine) continue;
      // 每条侧枝上一列水螅体，触手向外张开成小星。
      for(let k=1;k<=5;k++) {
        const c=arm(k/5), r=.0088+.0035*rnd(), turn=rnd()*6.28;
        for(let q=0;q<3;q++) {
          const b=turn+q*2.094, u=new V(cos(b),.75,sin(b)).multiplyScalar(r), w=new V(-sin(b),0,cos(b)).multiplyScalar(r*.42);
          index.push(put(c.clone().sub(w),armCol,1.1),put(c.clone().add(w),armCol,1.1),put(c.clone().add(u),tipCol,1.75));
        }
      }
    }
  }
  return colonyGeometry({pos,rgb,index});
}

// 近看时压低灯斑峰值，保留颜色和孔洞的明暗。
const softenBeam=code=>code.replace('#include <lights_fragment_end>',`
  #include <lights_fragment_end>
  vec3 beam=reflectedLight.directDiffuse;
  float peak=max(beam.r,max(beam.g,beam.b));
  float reduction=1./(1.+1.7*peak);
  reflectedLight.directDiffuse*=reduction;
  reflectedLight.directSpecular*=reduction;`);

function hydroidMaterial(time) {
  const mat=patchMaterial(new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true,roughness:.6}));
  ALL_PATCHED.push(mat);
  mat.defines.CD_HYDROID='';
  const water=mat.onBeforeCompile;
  mat.onBeforeCompile=shader=>{
    water(shader);
    shader.fragmentShader=softenBeam(shader.fragmentShader);
    // 与 Silt.update 的缓流同相，二次权重使根部固定，末梢有额外的相位延迟。
    shader.uniforms.uCurrentTime=time;
    shader.vertexShader='uniform float uCurrentTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 q=instanceMatrix[3].xyz*vec3(.33,.41,.29);
      float h=max(0.,position.y), t=uCurrentTime*.21;
      vec3 flow=vec3(sin(q.z+t)+cos(q.y*1.3-t*.7),
        .55*(sin(q.x*1.1+t*.8)+cos(q.z*.9-t*.6)),sin(q.y+t*.9)+cos(q.x-t*.5));
      vec3 localFlow=flow*mat3(instanceMatrix);
      transformed.xz+=h*h*(.11*localFlow.xz+.05*vec2(sin(6.*t+q.z-4.*h+9.*position.x),cos(5.*t+q.x-6.*position.z)));`);
  };
  return mat;
}

// 64³ 的无缝体纹理：R 到最近胞心的距离，G 胞的编号，B 疏噪声，A 密噪声。
function lifeTexture() {
  const N=64, data=new Uint8Array(N*N*N*4), rnd=mulberry32(4117);
  const grid=n=>Float32Array.from({length:n*n*n},()=>rnd());
  const cx=grid(8), cy=grid(8), cz=grid(8), id=grid(8), wide=grid(8), dense=grid(32);
  const noise=(g,n,x,y,z)=>{
    const ix=Math.floor(x), iy=Math.floor(y), iz=Math.floor(z), f=v=>v*v*(3-2*v), u=f(x-ix), v=f(y-iy), w=f(z-iz), m=n-1;
    const at=(i,j,k)=>g[((ix+i)&m)+n*(((iy+j)&m)+n*((iz+k)&m))];
    return lerp(lerp(lerp(at(0,0,0),at(1,0,0),u),lerp(at(0,1,0),at(1,1,0),u),v),lerp(lerp(at(0,0,1),at(1,0,1),u),lerp(at(0,1,1),at(1,1,1),u),v),w);
  };
  for(let z=0,o=0;z<N;z++) for(let y=0;y<N;y++) for(let x=0;x<N;x++,o+=4) {
    const px=x/8, py=y/8, pz=z/8, ix=Math.floor(px), iy=Math.floor(py), iz=Math.floor(pz);
    let best=9, who=0;
    for(let k=-1;k<2;k++) for(let j=-1;j<2;j++) for(let i=-1;i<2;i++) {
      const c=((ix+i)&7)+8*(((iy+j)&7)+8*((iz+k)&7));
      const dx=ix+i+.5+.7*(cx[c]-.5)-px, dy=iy+j+.5+.7*(cy[c]-.5)-py, dz=iz+k+.5+.7*(cz[c]-.5)-pz, d=dx*dx+dy*dy+dz*dz;
      if(d<best) { best=d; who=id[c]; }
    }
    data[o]=Math.min(255,Math.sqrt(best)*255); data[o+1]=who*255;
    data[o+2]=noise(wide,8,px,py,pz)*255; data[o+3]=noise(dense,32,x/2,y/2,z/2)*255;
  }
  const t=new THREE.Data3DTexture(data,N,N,N);
  t.format=THREE.RGBAFormat; t.type=THREE.UnsignedByteType;
  t.wrapS=t.wrapT=t.wrapR=THREE.RepeatWrapping;
  t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter;
  t.generateMipmaps=true; t.needsUpdate=true;
  return t;
}
function colonyMaterial() {
  const life={value:lifeTexture()};
  const mat=patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.62}));
  ALL_PATCHED.push(mat);
  mat.defines.CD_SPONGE='';
  const water=mat.onBeforeCompile;
  mat.onBeforeCompile=shader=>{
    water(shader);
    shader.uniforms.uLife=life;
    shader.vertexShader='attribute vec3 coat; varying vec3 vCoat;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\n vCoat=coat;');
    shader.fragmentShader=softenBeam(shader.fragmentShader).replace('void main() {',`
      varying vec3 vCoat;
      uniform mediump sampler3D uLife;
      float spRelief=0.;
      void main() {`)
    .replace('#include <color_fragment>',`
      {
        vec3 P=vCdW;
        float foot=length(fwidth(P));
        float fineFade=1.-smoothstep(.0075,.02,foot), midFade=1.-smoothstep(.02,.09,foot);
        // 一次取样同时得到胞心距离、胞编号和两种疏密的噪声，远处由多级纹理自然淡掉。
        vec4 a=texture(uLife,P*1.44), b=texture(uLife,P*2.1+.37), c=texture(uLife,P*.53+.11), e=texture(uLife,P*.7);
        float grain=a.a, mottle=e.b, big=texture(uLife,P*.26+.61).b, tuft=b.b, speck=b.a;
        vec2 bud=texture(uLife,P*3.1).rg, vent=e.rg;
        float ragged=.42*(mottle-.5)+.5*(a.b-.5)+.2*(grain-.5);
        float blue=smoothstep(.42,.6,vCoat.x+ragged);
        float orange=smoothstep(.5,.72,vCoat.y+ragged*1.3);
        float tip=fineFade*(1.-smoothstep(.12,.36,bud.x)), gap=fineFade*smoothstep(.42,.72,bud.x);
        float size=.1+.13*fract(vent.y*13.7);
        float hole=midFade*step(.4,vent.y)*(1.-smoothstep(size*.62,size,vent.x));
        float lip=midFade*step(.4,vent.y)*smoothstep(size*.8,size*1.15,vent.x)*(1.-smoothstep(size*1.2,size*1.9,vent.x));
        vec3 flesh=vColor*(.42+.62*mottle)*(.7+.6*vCoat.z);
        flesh=mix(flesh,flesh*.3,gap*.85);
        flesh=mix(flesh,vec3(.42,.66,.86),tip*.68)+lip*vec3(.05,.1,.14);
        flesh=mix(flesh,vColor*.05,hole);
        // 红褐藻壳、玫红的珊瑚藻、橄榄黄的丝状藻，细看都是颗粒。
        vec3 crust=mix(vec3(.2,.032,.028),vec3(.22,.1,.035),smoothstep(.34,.66,.6*big+.4*tuft));
        crust=mix(crust,vec3(.46,.018,.13),smoothstep(.62,.7,c.b+.5*ragged));
        crust=mix(crust,vec3(.27,.23,.035),.8*smoothstep(.56,.7,texture(uLife,P*.33+.83).b+.7*ragged));
        crust*=.18+1.7*mix(tuft,grain,.55)*(.35+1.1*speck);
        crust=mix(crust,vec3(.62,.1,.015)*(.35+.9*grain)*(.6+.7*tuft),orange);
        vec3 life=mix(crust,flesh,blue);
        float fuzz=smoothstep(.64,.8,.6*speck+.5*c.a)*(1.-hole);
        life=mix(life,vec3(.7,.58,.15),fuzz*mix(.8,.45,blue));
        diffuseColor.rgb*=life;
        spRelief=blue*(tip*.0042-gap*.002-hole*.02+lip*.004)+(1.-blue)*(grain*.009+tuft*.012+speck*.003)+fuzz*.004;
      }`)
    .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      {
        vec3 dx=dFdx(vViewPosition), dy=dFdy(vViewPosition), r1=cross(dy,normal), r2=cross(normal,dx);
        float det=dot(dx,r1);
        vec3 slope=sign(det)*(dFdx(spRelief)*r1+dFdy(spRelief)*r2);
        normal=normalize(abs(det)*normal+slope);
      }`);
  };
  return mat;
}

class WallLife {
  constructor(world, chunks, group, low) {
    this.time={value:0};
    this.sites=[];
    this.low=low;
    this.group=group;
    // 网格来自并发 worker，先按位置排序，避免完成顺序改变生长点。
    const rocks=chunks.map(m=>({mesh:m,sphere:m.worldSphere||m.geometry.boundingSphere})).sort((a,b)=>{
      const p=a.sphere.center,q=b.sphere.center;
      return p.x-q.x||p.z-q.z||p.y-q.y;
    });
    // 岩壁顶点上传显存后会释放，这里先取出要用到的几块。
    const open=rock=>{
      if(rock.at) return rock;
      const {position:pos,normal:nor}=rock.mesh.geometry.attributes, v=new THREE.Vector3(), m=rock.mesh.matrixWorld;
      rock.at=new Float32Array(pos.count*3); rock.dir=new Float32Array(pos.count*3);
      for(let i=0;i<pos.count;i++) {
        v.fromBufferAttribute(pos,i); if(m) v.applyMatrix4(m); v.toArray(rock.at,3*i);
        v.fromBufferAttribute(nor,i).normalize().toArray(rock.dir,3*i);
      }
      rock.index=rock.mesh.geometry.index.array;
      return rock;
    };
    for(const n of world.nodes){
      if(!n.formation) continue;
      const rnd=mulberry32(world.seed^Math.imul(n.id+1,0x862ad));
      const reach=1.17*Math.max(n.rx,n.ry,n.rz);
      const near=rocks.filter(g=>g.sphere.center.distanceTo(n)<reach+g.sphere.radius).map(open);
      if(!near.length) continue;
      const [want,small,large,tufts]=n.type==='hall'?[20,2.5,4.3,34]:n.type==='grotto'?[2,1.1,1.7,2]:[5,1.7,2.9,6];
      const p=new THREE.Vector3(), normal=p.clone(), sites=[];
      const frameAt=(p,normal)=>{
        const x=new THREE.Vector3(normal.z,0,-normal.x);
        if(x.lengthSq()<1e-6) x.set(1,0,0);
        x.normalize();
        return new THREE.Matrix4().makeBasis(x,normal,x.clone().cross(normal)).setPosition(p);
      };
      const pick=(steep,room)=>{
        const rock=near[Math.floor(rnd()*near.length)], i=Math.floor(rnd()*rock.at.length/3);
        p.fromArray(rock.at,3*i); normal.fromArray(rock.dir,3*i);
        const r2=((p.x-n.x)/n.rx)**2+((p.y-n.y)/n.ry)**2+((p.z-n.z)/n.rz)**2;
        if(r2>1.29 || p.y>-.8 || Math.abs(normal.y)>steep) return false;
        const q=p.clone().addScaledVector(normal,room);
        return WF.field(q.x,q.y,q.z)>=room*.56 && !Colliders.resolve(q,.3);
      };
      for(let j=0;j<want*70 && sites.length<want;j++){
        if(!pick(.8,.39)) continue;
        const radius=lerp(small,large,rnd()), seed=Math.floor(rnd()*1e6), variant=Math.floor(4*rnd());
        if(sites.some(s=>s.p.distanceTo(p)<(s.radius+radius)*.68)) continue;
        const skin=wallSkin(near,p,normal,radius*1.12);
        if(!skin || skin.index.length<60) continue;
        const site={p:p.clone(),normal:normal.clone(),room:n.id,variant,radius,seed,skin,palette:[variant,(variant+1+seed%2)%4],
          sponge:frameAt(p,normal).scale(new THREE.Vector3(radius,radius,radius)),hydroid:null,tufts:[]};
        // 水螅丛散布在群落里和边缘，三五成群。
        const many=Math.round(radius*(n.type==='hall'?4:3.4)), {pos,nor,index}=skin;
        let hub=null;
        for(let k=0,tries=0;k<many && tries<many*14;tries++) {
          const t=3*Math.floor(rnd()*index.length/3), v=index[t], at=new THREE.Vector3().fromArray(pos,3*v), dir=new THREE.Vector3().fromArray(nor,3*v);
          const d=at.length()/radius;
          if(d>.95 || dir.y<-.75) continue;
          if(hub && at.distanceTo(hub)>.85) continue;
          if(site.tufts.some(m=>at.clone().add(p).distanceTo(new THREE.Vector3().setFromMatrixPosition(m))<.2)) continue;
          const out=at.clone().add(p).addScaledVector(dir,.45);
          if(WF.field(out.x,out.y,out.z)<.25) continue;
          const size=.75+.75*rnd();
          site.tufts.push(frameAt(at.add(p),dir).multiply(new THREE.Matrix4().makeRotationY(rnd()*6.28)).scale(new THREE.Vector3(size,size,size)));
          k++;
          hub=k%4===0?null:hub||site.tufts.at(-1)&&new THREE.Vector3().setFromMatrixPosition(site.tufts.at(-1)).sub(p);
        }
        site.hydroid=site.tufts[0]||null;
        sites.push(site);
      }
      // 群落之间的岩壁上还有单独成片的水螅。
      for(let j=0,made=0;j<tufts*40 && made<tufts;j++){
        if(!pick(.86,.45)) continue;
        if(sites.some(s=>s.p.distanceTo(p)<(s.sponge?s.radius*.8:1.7))) continue;
        const skin=wallSkin(near,p,normal,.95);
        if(!skin) continue;
        const site={p:p.clone(),normal:normal.clone(),room:n.id,variant:Math.floor(4*rnd()),radius:.95,sponge:null,hydroid:null,tufts:[]};
        const count=4+Math.floor(rnd()*5);
        for(let k=0;k<count*6 && site.tufts.length<count;k++) {
          const v=k?Math.floor(rnd()*skin.pos.length/3):0, at=k?new THREE.Vector3().fromArray(skin.pos,3*v).add(p):p.clone();
          const dir=k?new THREE.Vector3().fromArray(skin.nor,3*v):normal.clone();
          if(site.tufts.some(m=>at.distanceTo(new THREE.Vector3().setFromMatrixPosition(m))<.17)) continue;
          const size=.7+.8*rnd();
          site.tufts.push(frameAt(at,dir).multiply(new THREE.Matrix4().makeRotationY(rnd()*6.28)).scale(new THREE.Vector3(size,size,size)));
        }
        site.hydroid=site.tufts[0];
        sites.push(site); made++;
      }
      this.sites.push(...sites);
    }
    this.coat=colonyMaterial();
    this.shellMat=patchMaterial(new THREE.MeshStandardMaterial({vertexColors:true,roughness:.5,side:THREE.DoubleSide}));
    ALL_PATCHED.push(this.shellMat);
    this.shell=shellGeometry();
    this.live=new Map();
    this.job=null;
    // 三角形数随画质走：近处约 5、8 厘米一格，远处约 20 厘米。
    this.levels=low?[2,4]:[2,8];
    const mat=hydroidMaterial(this.time), total=[0,0,0,0];
    for(const s of this.sites) s.tufts.forEach((_,i)=>total[(s.variant+i)%4]++);
    this.batches=[false,true].flatMap(fine=>total.map((capacity,i)=>{
      const m=new THREE.InstancedMesh(hydroidCluster(72+i,fine),mat,Math.max(1,capacity));
      m.name='羽状水螅';
      m.frustumCulled=false;
      m.receiveShadow=true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.count=0; m.visible=false;
      group.add(m);
      return m;
    }));
    // 先放一小片，载入时就把着色器编译好。
    const g=new THREE.BufferGeometry();
    for(const [name,size] of [['position',3],['normal',3],['color',3],['coat',3]]) g.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array(9),size));
    this.sample=new THREE.Mesh(g,this.coat);
    this.sample.name='多孔海绵'; this.sample.visible=false;
    group.add(this.sample);
    const shell=new THREE.InstancedMesh(this.shell,this.shellMat,1);
    shell.setColorAt(0,new THREE.Color()); shell.count=0; shell.visible=false;
    group.add(shell);
  }
  // 群落按需生成。steps 越大越细。返回是否已经全部完成。
  *grow(site,level) {
    const geo=yield* growColony(site,this.levels[level]);
    let live=this.live.get(site);
    if(!live) this.live.set(site,live={mesh:[null,null],shells:null});
    if(!geo) { live.empty=true; return; }
    const mesh=new THREE.Mesh(geo,this.coat);
    mesh.name='多孔海绵';
    mesh.position.copy(site.p); mesh.updateMatrix(); mesh.matrixAutoUpdate=false;
    mesh.receiveShadow=true; mesh.visible=false;
    this.group.add(mesh);
    live.mesh[level]=mesh;
    yield;
    if(level===1) live.shells=this.shells(site,geo);
    geo.userData={};
  }
  // 贝壳成堆嵌在肉瓣之间的藻壳上。
  shells(site,geo) {
    const {height,kind}=geo.userData, pos=geo.attributes.position, nor=geo.attributes.normal;
    const rnd=mulberry32(site.seed+5), max=this.low?18:Math.round(site.radius*13);
    const mesh=new THREE.InstancedMesh(this.shell,this.shellMat,max), m=new THREE.Matrix4(), q=new THREE.Quaternion(), turn=new THREE.Quaternion();
    const p=new THREE.Vector3(), n=new THREE.Vector3(), hub=new THREE.Vector3(), up=new THREE.Vector3(0,1,0), color=new THREE.Color();
    const looks=[0x3d2a24,0x54302a,0x2a2422,0xb50f4a,0x7d1f2c];
    let made=0, left=0;
    for(let t=0;t<6000 && made<max;t++) {
      const i=Math.floor(rnd()*pos.count);
      if(height[i]<.008 || kind[3*i]>.55) continue;
      p.fromBufferAttribute(pos,i);
      if(left>0 && p.distanceTo(hub)>.42) { if(t%60===0) left=0; continue; }
      if(left<=0) { hub.copy(p); left=4+Math.floor(rnd()*7); }
      n.fromBufferAttribute(nor,i).normalize();
      n.x+=(rnd()-.5)*1.1; n.y+=(rnd()-.5)*1.1; n.z+=(rnd()-.5)*1.1; n.normalize();
      q.setFromUnitVectors(up,n).multiply(turn.setFromAxisAngle(up,rnd()*6.28));
      const size=.09+.13*rnd()*rnd();
      p.addScaledVector(n,-size*.16);
      mesh.setMatrixAt(made,m.compose(p,q,new THREE.Vector3(size,size,size)));
      mesh.setColorAt(made++,color.setHex(looks[Math.floor(rnd()*looks.length)]));
      left--;
    }
    mesh.count=made; mesh.name='贝类'; mesh.visible=false;
    mesh.position.copy(site.p); mesh.updateMatrix(); mesh.matrixAutoUpdate=false;
    mesh.receiveShadow=true;
    mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(),site.radius*1.2+.3);
    this.group.add(mesh);
    return mesh;
  }
  finish(site) { for(const level of [0,1]) if(!this.live.get(site)?.mesh[level]) for(const _ of this.grow(site,level)); }
  drop(site,live) {
    for(const mesh of live.mesh) if(mesh) { this.group.remove(mesh); mesh.geometry.dispose(); }
    if(live.shells) { this.group.remove(live.shells); live.shells.dispose(); }
    this.live.delete(site);
  }
  update(camera,time,view) {
    this.time.value=time;
    const close=this.low?9:15, wide=this.low?30:42;
    let next=null, score=Infinity;
    for(const site of this.sites) {
      if(!site.sponge) continue;
      const d=Math.max(0,site.p.distanceTo(camera)-site.radius), live=this.live.get(site);
      if(live && d>wide+14) { this.drop(site,live); continue; }
      if(live) {
        const fine=live.mesh[1] && d<close+(live.mesh[1].visible?1.5:0);
        if(live.mesh[0]) live.mesh[0].visible=!fine && d<wide;
        if(live.mesh[1]) live.mesh[1].visible=!!fine;
        if(live.shells) live.shells.visible=!!fine;
      }
      if(d>wide+4 || live?.empty) continue;
      // 先把看得到的都铺上粗的一档，再细化近处。
      const level=!live?.mesh[0]?0:d<close+5 && !live.mesh[1]?1:-1;
      if(level<0) continue;
      const rank=d+(level?25:0);
      if(rank<score) { score=rank; next={site,level}; }
    }
    if(!this.job && next) this.job=this.grow(next.site,next.level);
    if(this.job) {
      const until=performance.now()+(this.low?1.2:2);
      do { if(this.job.next().done) { this.job=null; break; } } while(performance.now()<until);
    }
    for(const m of this.batches) m.count=0;
    const fine2=this.low?9:60, at=this.at||=new THREE.Vector3();
    for(const site of this.sites){
      const d2=site.p.distanceToSquared(camera);
      if(d2>(26+site.radius)**2 || (view && view.planes.some(plane=>plane.distanceToPoint(site.p)<-site.radius-1))) continue;
      site.tufts.forEach((matrix,i)=>{
        const t2=at.setFromMatrixPosition(matrix).distanceToSquared(camera);
        if(t2>26*26) return;
        const m=this.batches[(site.variant+i)%4+(t2<fine2?4:0)];
        m.setMatrixAt(m.count++,matrix);
      });
    }
    for(const m of this.batches){
      m.visible=m.count>0;
      if(m.visible) m.instanceMatrix.needsUpdate=true;
    }
  }
}
