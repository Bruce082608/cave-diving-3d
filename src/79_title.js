// 标题镜头。洞口来自 tools/render_front.py 的 Cycles 烘焙，动态物件共用游戏 WebGL 上下文。
// 镜头坐标按 16 × 9 构图，潜水员所在平面深 11.43 m，近处的绳结在镜头前约 0.6 m。
const TitleDive = (() => {
  const T=THREE, V=T.Vector3, still=matchMedia('(prefers-reduced-motion:reduce)');
  const image=new Image();
  let view=null, failed=false;
  function preload() {
    if (image.src) return;
    const url=getComputedStyle(document.documentElement).getPropertyValue('--prop-grotto').trim();
    image.src=url.slice(url.indexOf('(')+1,-1).replace(/^["']|["']$/g,'');
  }
  function makeLine(scene) {
    const root=new T.Group();
    // 各股绳在局部 Z 轴上螺旋交织。远处收低细分，避免亚像素闪烁。
    const from=new V(.071,-.124,-.28), to=new V(-1.27,-1.13,-8.9);
    const dir=to.clone().sub(from), length=dir.length();
    root.position.copy(from);
    dir.normalize();
    const across=from.clone().cross(dir).normalize();
    root.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(across,dir.clone().cross(across),dir));
    scene.add(root);
    const braid=new T.MeshStandardMaterial({color:0xf7b361,roughness:.56,metalness:.18});
    const sheath=new T.Mesh(new T.CylinderGeometry(.0067,.0067,length,14),braid);
    sheath.rotation.x=Math.PI/2;
    sheath.position.z=length/2;
    root.add(sheath);
    const verts=[],ix=[],steps=MOBILE_RENDER?560:1120, rings=MOBILE_RENDER?5:8;
    for(let strand=0;strand<4;strand++) {
      for(let i=0;i<=steps;i++) {
        const z=i/steps*(MOBILE_RENDER?1.8:3.1), a=z*130+strand*Math.PI/2;
        const r=.0042+.00053*Math.sin(a*3);
        for(let k=0;k<rings;k++) {
          const b=k*2*Math.PI/rings;
          const j=verts.length/3, next=j+(k===rings-1?1-rings:1);
          verts.push(r*Math.cos(a)+.0036*Math.cos(b),r*Math.sin(a)+.0036*Math.sin(b),z);
          if(i)ix.push(j-rings,next-rings,j,j,next-rings,next);
        }
      }
    }
    const weave=new T.BufferGeometry();
    weave.setAttribute('position',new T.Float32BufferAttribute(verts,3));
    weave.setIndex(ix); weave.computeVertexNormals();
    root.add(new T.Mesh(weave,braid));
    const clip=new T.Group();
    clip.position.z=.287;
    clip.scale.set(.49,.76,1);
    clip.rotation.order='ZXY';
    clip.rotation.x=Math.PI/2;
    root.add(clip);
    const shape=new T.Shape();
    shape.moveTo(0,.076);
    shape.lineTo(-.047,-.058);shape.lineTo(0,-.034);shape.lineTo(.047,-.058);
    shape.closePath();
    const amber=new T.MeshStandardMaterial({color:0xff8e0a,emissive:0x552000,metalness:.18,roughness:.25});
    for(const s of [1,.86]) {
      const marker=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.005,bevelSize:.003,bevelThickness:.002,bevelSegments:4}),
        s===1?amber:new T.MeshStandardMaterial({color:0xe76d03,roughness:.29}));
      marker.scale.set(s,s,1);marker.position.z=s===1?.008:.011;
      clip.add(marker);
    }
    for(const z of [.244,.339]) {
      const loop=new T.Mesh(new T.TorusGeometry(.009,.0033,10,28),new T.MeshStandardMaterial({color:0x151410,roughness:.38}));
      loop.position.z=z;root.add(loop);
    }
    const tie=new T.Mesh(new T.TorusGeometry(.058,.013,8,28),braid);
    tie.position.copy(to);tie.rotation.x=Math.PI/2;scene.add(tie);
    return clip;
  }

  function build() {
    const sc=new T.Scene(),cam=new T.PerspectiveCamera(43,16/9,.04,50);
    const plate=new T.Texture(image);
    plate.needsUpdate=true;
    const time={value:0},lamp={value:new T.Vector2()},hit={value:new T.Vector2()};
    const back=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      depthWrite:false,depthTest:false,uniforms:{t:time,plate:{value:plate},crop:{value:new T.Vector4()},lamp,hit},
      vertexShader:`varying vec2 p; uniform vec4 crop;
      void main(){p=vec2(uv.x,1.-uv.y)*crop.xy+crop.zw;gl_Position=vec4(position.xy,1.,1.);}`,
      fragmentShader:`varying vec2 p;uniform sampler2D plate;uniform float t;uniform vec2 lamp,hit;
      float sq(float a){return a*a;}
      void main(){
        vec2 v=p+vec2(.116*sin(p.x*3.14159),0.);
        float wave=sin(p.x*88.+p.y*67.+t*.91)+.5*sin(p.x*167.-p.y*71.-t*1.4);
        float top=(1.-smoothstep(.21,.34,p.y))*smoothstep(.53,.71,v.x)*(1.-smoothstep(.83,.89,v.x));
        v+=top*.0027*vec2(wave,sin(p.x*91.+p.y*153.-t*.78));
        vec3 rock=texture2D(plate,vec2(v.x,1.-v.y)).rgb;
        float depth=smoothstep(.11,.86,p.y);
        float far=smoothstep(.31,.52,p.x)*(1.-smoothstep(.8,.97,p.x));
        vec3 base=rock*mix(vec3(.57,.89,.96),vec3(.058,.31,.33),depth);
        base+=top*rock.g*vec3(.43,.27,.03);
        float sun=(p.x-.834)/(p.y+.62)+.001*sin(t*.66+p.x*52.);
        float light=.51+.13*sin(sun*109.+t*.39)+.095*sin(sun*298.-t*.61)+.064*sin(sun*589.+t*.33)+.047*sin(sun*1051.-t*.53);
        float shaft=exp(-sq((p.x+.245*p.y-.70)*8.))*exp(-p.y*2.9)*smoothstep(.01,.23,p.y);
        base+=vec3(.54,1.,.93)*shaft*(.19+1.14*light);
        base+=vec3(.0,.185,.184)*far*exp(-sq((p.y-.31)*2.25));
        base+=rock*rock*vec3(.05,.18,.16)*light*far;
        vec2 d=hit-lamp;
        vec2 q=p-lamp;
        float h=clamp(dot(q,d)/dot(d,d),0.,1.);
        float beam=length((q-d*h)*vec2(1.78,1.))/(.003+.038*h);
        vec3 warm=vec3(1.,.97,.78);
        base+=warm*(.58-.47*h)*exp(-beam*beam);
        base+=warm*(.82*exp(-length(q*vec2(1.78,1.))*186.));
        vec2 poolUV=(p-hit)*vec2(16.,22.);
        base+=warm*exp(-dot(poolUV,poolUV))*(.095+rock*.91);
        base=base/(1.+max(base.y-.77,0.)*.64);
        base*=.17+.83*smoothstep(.16,.55,p.x);
        gl_FragColor=vec4(base,1.);
      }`
    }));
    back.frustumCulled=false;back.renderOrder=-20;sc.add(back);
    const clip=makeLine(sc);
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.12});
    const model=buildDiverModel(mat,0xe2ad54,buildDiverPattern(0xe2ad54,true));
    model.wet=1;model.pitch=0;model.slot=0;
    sc.add(model.mesh);
    const key=new T.DirectionalLight(0x92faff,4.4);
    key.position.set(1,5,-2);
    const rim=new T.DirectionalLight(0xffeac9,1.4);
    rim.position.set(-4,3,2);
    sc.add(key,rim,new T.HemisphereLight(0xbcefff,0x12343a,.61));
    // 在同一个点精灵批次内绘制尘粒与有弧形高光的气泡。
    const count=MOBILE_RENDER?245:690, pos=new T.BufferAttribute(new Float32Array(count*3),3);
    const particles=new T.BufferGeometry();
    particles.setAttribute('position',pos);
    const random=new Float32Array(count*4);
    for(let i=0;i<random.length;i++) random[i]=Math.random();
    particles.setAttribute('seed',new T.BufferAttribute(random,4));
    const foam=new T.Points(particles,new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{t:time,scale:{value:1},head:{value:new V()}},
      vertexShader:`attribute vec4 seed;uniform float t,scale;uniform vec3 head;varying float bubble,alpha;
      void main(){
        bubble=step(.81,seed.w);
        float u=fract(seed.y+t*(.006+.012*seed.z));
        vec3 p=vec3((seed.x-.5)*12.+.22*sin(t*.22+u*54.),(u-.5)*7.,-3.-seed.z*11.);
        alpha=.09+.27*seed.y;
        float r=.7+seed.w*1.9;
        if(bubble>.5){
          float f=fract(t*.255+seed.x*.43+floor(seed.y*2.)*.55);
          p=head+vec3(.13+f*.56+(.08+.46*f)*(seed.z-.5)+.04*sin(16.*f+seed.x*8.),f*2.14,.25*seed.x);
          r=1.6+6.*pow(seed.z,3.);alpha=.8*(1.-smoothstep(.66,1.,f))*smoothstep(.0,.09,f);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=max(1.,r*scale);
      }`,
      fragmentShader:`varying float bubble,alpha;void main(){
        vec2 q=gl_PointCoord*2.-1.;float d=length(q);
        float shine=1.-smoothstep(.05,.98,d);
        if(bubble>.5)shine=exp(-18.*abs(d-.74))*.48+.85*(1.-smoothstep(0.,.64,length(q+vec2(.2,.41))));
        gl_FragColor=vec4(.69,.99,1.,shine*alpha);
      }`
    }));
    foam.frustumCulled=false;sc.add(foam);
    const origin=new V(),ll=handLight.userData.lensLocal;
    let last=0;
    function draw(clock) {
      const t=still.matches?2:clock;
      time.value=t;
      const aspect=innerWidth/innerHeight, width=Math.min(9*aspect,16);
      if(last!==aspect) {
        // 保持人物比例，超宽屏裁去部分水面和近景，较窄屏优先保留光束。
        const height=width/aspect;
        const left=(16-width)*.54, top=(9-height)*.46;
        cam.setViewOffset(16,9,left,top,width,height);
        back.material.uniforms.crop.value.set(width/16,height/9,left/16,top/9);
        last=aspect;
      }
      foam.material.uniforms.scale.value=canvas.height/960;
      const tilt=.11+.08*Math.sin(.52*t);
      model.mesh.position.set(-.23-(16-width)*.105+.18*Math.sin(t*.34),.49+.092*Math.sin(t*.74),-11.43);
      model.mesh.rotation.set(0,1.31,tilt,'ZXY');
      RemoteDivers.pose(model,{state:'diving',slot:0,cycle:t*2.18,speed:.51,kick:true,torch:true,stroke:t*.27%1},1);
      model.torch.localToWorld(ll?origin.set(ll.x,ll.z,-ll.y):origin.set(0,-.153,-.067));
      lamp.value.set(.5-.714*origin.x/origin.z,.5+1.27*origin.y/origin.z);
      hit.value.set(.302+.026*Math.sin(t*.56),.616+.042*Math.cos(t*.65));
      foam.material.uniforms.head.value.copy(model.mesh.position);
      clip.rotation.z=-.12+.085*Math.sin(t*.84);
      renderer.setRenderTarget(null);
      renderer.outputColorSpace=T.SRGBColorSpace;
      try { renderer.render(sc,cam); }
      finally { renderer.outputColorSpace=T.LinearSRGBColorSpace; }
    }
    return {draw,sc};
  }
  function draw(clock) {
    if(failed || !image.naturalWidth) return false;
    try {
      if(!view) view=build();
      view.draw(clock);
      return true;
    } catch(e) {
      console.warn('主菜单水下镜头未能启动，使用岸站镜头',e);
      failed=true;return false;
    }
  }
  function release() {
    if(!view) return;
    view.sc.traverse(o=>{
      o.skeleton?.dispose(); o.geometry?.dispose();
      o.material?.uniforms?.plate?.value.dispose();o.material?.dispose();
    });
    view=null;
  }
  return {draw,preload,release};
})();
