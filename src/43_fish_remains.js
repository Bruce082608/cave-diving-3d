// 沉到洞底后侧卧的大鱼遗骸。按脊柱里程采样地形，所有零件合成一批。
function buildFishRemains(n, bed, clear, low, seed) {
  const V=THREE.Vector3, rnd=mulberry32(seed ^ Math.imul(n.id+13,0x29e14b));
  const up=new V(0,1,0), extent=Math.min(n.rx,n.rz);
  if (extent<3.1) return null;
  const length=Math.min(8.8,extent*.96)*(.78+.22*rnd());
  const phase=rnd()*Math.PI*2, bend=(rnd()-.5)*.16;
  // 脊柱坐标归一化为 0..1；沿候选曲线排除陡坎、竖井和已有通路。
  for(let trial=0;trial<28;trial++) {
    const a=phase+trial*2.4, radius=.18+.36*rnd(), theta=a+1.1+rnd()*.94;
    const origin=new V(n.x+Math.cos(a)*radius*n.rx,n.y,n.z+Math.sin(a)*radius*n.rz);
    const axis=new V(Math.cos(theta),0,Math.sin(theta)), side=new V(-axis.z,0,axis.x);
    const L=length*(trial<16 ? 1 : .78), floor=[];
    const planar=t=>origin.clone().addScaledVector(axis,(t-.5)*L).addScaledVector(side,L*bend*Math.sin(t*5.2));
    for(let i=0;i<=16;i++) {
      const p=bed(planar(i/16));
      if(!p) break;
      p.y+=L*.025;
      if(i && Math.abs(p.y-floor[i-1].y)>L*.038) break;
      if(!clear(i ? floor[i-1] : p,p,L*.13) || WF.field(p.x,p.y+.22,p.z)<.1) break;
      floor.push(p);
    }
    if(floor.length!==17) continue;
    // x 沿鱼身，z 指腹侧，y 为相对沉积面的高度。
    const point=(x,z=0,y=0)=>{
      const row=clamp(x*16,0,16), i=Math.min(15,Math.floor(row));
      return planar(x).setY(lerp(floor[i].y,floor[i+1].y,row-i)+L*(y-.025)).addScaledVector(side,L*z);
    };
    const mesh=new KarstMesh(), contacts=[];
    const tint=[.74,.615,.413], pale=[.91,.815,.625];
    // 沿骨段输送截面，既能描出肋骨的曲线，也能表现关节两端的膨大。
    function bone(rows,col=tint,flat=1) {
      const path=rows.map(([x,z,y])=>point(x,z,y));
      const dir=new V(), u=new V(), v=new V();
      const wear=.8+.2*rnd();
      mesh.strip(rows.length-1,low?5:8,(i,j,r)=>{
        if(!j) {
          dir.subVectors(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]).normalize();
          if(i===0) u.crossVectors(Math.abs(dir.y)>.91 ? axis : up,dir).normalize();
          v.crossVectors(u,dir).normalize(); u.crossVectors(dir,v).normalize();
        }
        const w=L*rows[i][3], k=.66+.36*smooth(.001,.043,rows[i][2]);
        const p=path[i].clone().addScaledVector(u,Math.cos(r)*w).addScaledVector(v,Math.sin(r)*w*flat);
        return [p,col,wear*k*(.89+.1*Math.sin(3*r+i*.42))];
      });
    }
    // 脑颅、两侧颌骨、鳃盖和眼眶。在眼窝中央留真正的透孔。
    bone([[.022,-.023,.028,.002],[.06,-.033,.041,.034],[.112,-.056,.05,.029],[.17,-.045,.05,.041],[.217,0,.04,.019]],tint,.8);
    for(const h of [.012,.071]) {
      bone([[.01,-.018,h,.002],[.04,-.014,h,.014],[.104,-.046,h,.013],[.16,-.045,h,.019],[.213,0,.04,.014]],pale);
      bone([[.01,.026,h,.003],[.042,.045,h,.012],[.119,.069,h,.009],[.168,.05,h,.016],[.192,.016,h,.01]]);
      const rim=[];
      for(let i=0;i<=16;i++) {
        const r=i*Math.PI/8;
        rim.push([.111+.035*Math.cos(r),-.005+.032*Math.sin(r),h+.004*Math.sin(2*r),.007+.002*Math.cos(3*r)]);
      }
      bone(rim,pale);
      bone([[.053,-.026,h,.011],[.085,.019,h,.009],[.148,.026,h,.014],[.178,.045,h,.012]]);
      bone([[.15,-.045,h,.012],[.184,-.033,h,.02],[.197,.005,h,.016],[.183,.056,h,.01],[.154,.08,h,.001]],tint,.6);
    }
    for(let j=0;j<6;j++) {
      const x=.027+.008*j;
      bone([[x,-.012-j*.003,.068,.0037],[x+.004,.002-j*.003,.066,.0004]],pale);
    }
    const spine=t=>.022+.033*Math.sin(Math.PI*(.18+.8*t));
    const count=23+Math.floor(rnd()*6), step=.65/count;
    for(let i=0;i<count;i++) {
      const t=i/count, x=.195+step*i, y=spine(t), r=.0145-.008*t;
      const width=.096*Math.sin(Math.PI*(.15+.83*t))*(1-.33*t);
      bone([[x,0,y,r*.55],[x+.08*step,0,y,r],[x+.46*step,0,y,r*.64],[x+.88*step,0,spine(t+1/count),r],[x+step,0,spine(t+1/count),r*.5]],pale);
      // 细长背棘与腹侧折断的成对肋骨，尾部只留下短棘。
      if(i%7!==4) bone([[x,0,y,r*.52],[x+.018,-width*.42,y+.009,r*.29],[x+.039,-width*(.74+.39*rnd()),.006,.00065]]);
      if(t<.68) {
        const w=width*(1.12+.21*rnd());
        if(rnd()>.13) bone([[x,0,y,r*.55],[x+.003,.026,y+.026,.005],[x+.012,w*.56,y+.032,.004],[x+.026,w*.87,.04,.0035],[x+.043,w,.002,.001]],pale);
        bone([[x,0,y,r*.43],[x+.009,w*.37,.016,.004],[x+.036,w*(.66+.42*rnd()),.002,.0008]]);
      } else if(i%4!==1) bone([[x,0,y,r*.44],[x+.024,width*.59,y*.7,.003],[x+.044,width*.78,.003,.0006]]);
    }
    // 叉尾鳍条、散落胸鳍与一两根脱开的碎骨。
    for(let j=-7;j<=7;j++) {
      if(rnd()<.12) continue;
      const k=j/7, x=.907+.091*k*k;
      bone([[.835,0,.024,.005],[.875,k*.033,.018,.0036],[x,.095*k,.006+rnd()*.007,.00055]],pale);
    }
    for(let j=0;j<7;j++) bone([[.17,.062,.022,.005],[.226,.094,.018,.003],[.27+j*.012,.18-j*.009,.005,.0007]]);
    for(let j=0;j<3;j++) {
      const x=.32+rnd()*.38, z=.14+rnd()*.05;
      const p=bed(point(x,z)), q=bed(point(x+.049,z+.023));
      if(p && q) bone([[x,z,(p.y-point(x).y)/L+.003,.004],[x+.049,z+.023,(q.y-point(x+.049).y)/L+.003,.001]]);
    }
    // 只给颅骨和脊柱添加低矮碰撞体，细刺和断骨不会把玩家卡住。
    contacts.push([point(.046,0,.04),point(.178,0,.042),.046*L]);
    for(let j=3;j<13;j++) contacts.push([floor[j],floor[j+1],L*(.032-.0014*j)]);
    return {mesh,contacts};
  }
  return null;
}
