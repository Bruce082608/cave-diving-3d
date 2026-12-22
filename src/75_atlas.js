// 潜水图鉴。编号固定，旧存档和不同种子的地图共用条目标识。
const ATLAS_ENTRIES = [
  ['silver','银线鱼','天坑浅水','一群快得像碎光的小鱼。转身时，体侧的银线会同时闪亮，又在下一刻消失。'],
  ['bream','金鳍条纹鲷','天坑浅水','高而扁的鱼身上压着几道深色条纹。橙金色的鳍在蓝绿色水里很显眼，常能看到好几尾一起缓慢绕行。'],
  ['pike','斑点梭鱼','天坑浅水','吻尖，背鳍靠后，梭形身体上散着小斑。它比同水层的条纹鲷游得更快，常从鱼群外缘掠过。'],
  ['blind','盲洞脂鲤','暗水洞室','浅粉色的身体在灯下近乎透明，眼部已经退化。它们在远离天光的洞厅中结成小群。'],
  ['bluefin','蓝纹长鳍鱼','暗水洞室','蓝色条纹沿着深色鱼背延伸，长鳍在转弯时拖出一条柔软的弧线。洞厅里缓慢巡游的几尾往往属于同一群。'],
  ['sponge','多孔海绵','洞厅岩壁','蓝紫与青绿色的肉瓣铺满整片岩壁，和红褐藻壳、贝类长在一起。表面密布细小的入水孔，较大的凹口则是水流离开身体的出口。'],
  ['hydroid','羽状水螅','洞厅岩壁','十几枝羽片从同一处根部散开，一丛挨着一丛随水流摇动。侧枝上的每朵小花都是群体中的一个水螅体。'],
  ['shark','皱腮鲨','深层洞厅','六道暗红鳃褶一直延伸到喉下。它沿固定路线巡游，灯光不会引它转身。贴得太近时，它会突然扑咬，随后加速离开。'],
  ['cat','巨型鲶鱼','连通洞道','扁阔的头部两侧伸出长须。灯光扫过就会猛然甩尾，在岔口选一条远离潜水员的路线钻进去。'],
  ['giant','深渊巨鱼','永寂深渊','巨大的下颌在黑暗中缓慢开合。不同深度的巨鱼各自沿宽阔的弧线游动，常常先听见低鸣，才看见轮廓。'],
  ['tite','钟乳石','洞顶裂隙','成排的尖锥从顶板向下垂落。洞穴淹没之前，含矿物质的水沿裂隙滴落，留下层层沉积。'],
  ['mite','石笋','洞厅底部','滴水落在洞底，沉积物从落点向上堆积。圆钝的顶部和环状凸缘，在侧光下尤其清楚。'],
  ['col','方解石柱','洞厅柱群','高大的柱体挤在一起，纵向沟槽从肩部一直垂向根部。绕过柱群，常能看见被遮住的另一层洞室。'],
  ['drape','石幔','悬挑岩棚','薄薄的矿物沉积沿着倾斜顶板展开，形成像布帘一样的褶皱。灯光沿边缘扫过时，厚薄不同的褶片交替明暗。'],
  ['rock','崩落岩块','洞道与坡脚','从洞顶和侧壁脱落的岩块堆积在坡脚。块面上还有旧的断裂纹，细小的粉砂填进了石缝。'],
  ['crystal','水晶簇','晶洞与暗厅','有棱角的晶柱从同一片岩床向外放射。晶尖有几道浅色生长带，转动灯头时，各个晶面会依次反光。'],
  ['fluorite','微光萤石','深水岩面','小块的青绿或紫色晶体沿着岩面成簇分布。微弱的光晕只照亮周围一小片石面。'],
  ['pool','洞珠池','石灰岩阶地','薄薄的石堤围成浅池，里头聚着几颗浅色圆珠。细小的砂粒被一层又一层矿物包裹，逐渐变成洞珠。'],
  ['fossil','菊石化石','支洞尽头','螺旋状的壳半露在岩石里，外圈还留着一道道肋纹。它记录着这片岩层曾经的海洋环境。'],
  ['bones','大鱼遗骸','洞厅沉积面','脊柱沿洞底微微弯曲，两侧肋骨长短不一。尾骨散开，头骨旁还可以辨认出眼眶。'],
  ['whale','鲸落','永寂深渊底部','巨大的肋骨从粉砂里伸出。靠近时，附着在骨面上的发光群落会沿脊柱逐段亮起。'],
  ['pillars','巨人厅','上层大厅','宽阔的岩阶在两侧错开，粗大的柱群把视线切成几段。顺着悬台边缘望下去，可以看到更低一层的水道。'],
  ['arches','大教堂','中层大厅','两道天然岩拱跨过弯曲的断谷。拱顶垂下密集的钟乳石，拱脚之间却留有宽阔的水域。'],
  ['bridge','永夜殿','深层大厅','岩桥沿深盆外围弯曲延伸。上层是伸入水中的石棚，下层则散布着石笋和晶簇，天光无法抵达这里。']
].map(([id,name,habitat,note],i)=>({id,name,habitat,note,index:i}));
const ATLAS_BY_ID = new Map(ATLAS_ENTRIES.map(e=>[e.id,e]));
const ATLAS_HALLS = new Map([['巨人厅','pillars'],['大教堂','arches'],['永夜殿','bridge']]);

class DiveAtlas {
  constructor(records) {
    this.found=new Map();
    this.merge(records);
    this.attempted=new Set();
    this.progress=new Map();
    this.hits=new Map();
    this.nearby=new Set();
    this.ray=new THREE.Ray();
    this.a=new THREE.Vector3();
    this.b=new THREE.Vector3();
    this.q=new THREE.Vector3();
    this.axis=new THREE.Vector3();
    this.test=new THREE.Vector3();
    this.matrix=new THREE.Matrix4();
  }
  merge(records) {
    for(const r of Array.isArray(records)?records:[]){
      if(!ATLAS_BY_ID.has(r?.id) || !Number.isFinite(r.depth)) continue;
      const photo=typeof r.photo==='string' && r.photo.length<=9000 &&
        /^data:image\/(webp|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(r.photo)?r.photo:null;
      const old=this.found.get(r.id);
      const date=Number.isFinite(r.date)&&r.date>0&&r.date<8640000000000000?r.date:null;
      const difficulty=['casual','normal','real'].includes(r.difficulty)?r.difficulty:null;
      const coop=typeof r.coop==='boolean'?r.coop:null;
      if(!old || (old.date && date && date<old.date))
        this.found.set(r.id,{id:r.id,depth:r.depth,photo:photo||old?.photo||null,date,difficulty,coop});
      else if(!old.photo && photo) old.photo=photo;
    }
  }
  wanted(id){
    const r=this.found.get(id);
    return !r || (!r.photo&&!this.attempted.has(id)) || CareerDive.revisit(id);
  }
  reset() {
    CareerDive.observe([],0);
    this.progress.clear();
    this.hits.clear();
  }
  // 对同一物体连续计时，扫过多个同种个体不会把时间相加。
  advance(dt) {
    for(const [key] of this.progress) if(!this.hits.has(key)) this.progress.delete(key);
    const added=[];
    for(const [key,id] of this.hits){
      if(!this.wanted(id)) continue;
      const time=(this.progress.get(key)||0)+dt;
      if(time+.000001<.5) this.progress.set(key,time);
      else if(!added.includes(id)) added.push(id);
    }
    this.hits.clear();
    return added;
  }
  // 以灯头为起点，取主光锥与目标轴线最接近的部位，检查到表面的遮挡。
  sample(id,key,r) {
    if(!this.wanted(id)) return;
    const {origin:o,direction:dir}=this.ray;
    const p=this.q;
    if(this.a.equals(this.b)) p.copy(this.a);
    else this.ray.distanceSqToSegment(this.a,this.b,undefined,p);
    const v=this.test.subVectors(p,o), d=v.length(), along=v.dot(dir);
    if(along<=0 || d-r>this.range || d*d-along*along>(along*this.slope+r)**2) return;
    const stop=Math.max(0,d-r-.04);
    if(U.uLCol.value.x*Math.exp(-U.uBeamLoss.value*Math.max(0,stop-2))<.15*stop*stop) return;
    v.normalize();
    // 终点在胶囊的近侧，不能让石柱把自己挡住。
    for(let t=.06;t<stop;t+=.22){
      this.axis.copy(o).addScaledVector(v,t);
      if(WF.field(this.axis.x,this.axis.y,this.axis.z)<.015 || Colliders.resolve(this.axis,.012)) return;
    }
    this.hits.set(key,id);
  }
  body(id,key,matrix,tail,head,radius) {
    this.a.set(tail,0,0).applyMatrix4(matrix);
    this.b.set(head,0,0).applyMatrix4(matrix);
    this.sample(id,key,radius*matrix.getMaxScaleOnAxis());
  }
  scan() {
    const o=U.uLPos.value, dir=U.uLDir.value, cone=U.uLCone.value.x;
    this.ray.set(o,dir);
    this.slope=Math.sqrt(Math.max(0,1-cone*cone))/cone;
    this.range=16;
    // 复用岩石碰撞的空间索引，只访问光束穿过的格子和相邻格。
    const cs=Colliders.cell, ids=this.nearby;
    ids.clear();
    for(let t=0;t<=this.range;t+=cs*.5){
      this.q.copy(o).addScaledVector(dir,t);
      const x=Math.floor(this.q.x/cs),y=Math.floor(this.q.y/cs),z=Math.floor(this.q.z/cs);
      for(let i=x-1;i<=x+1;i++) for(let j=y-1;j<=y+1;j++) for(let k=z-1;k<=z+1;k++){
        const list=Colliders.map.get(Colliders.key(i,j,k));
        if(list) for(const index of list) ids.add(index);
      }
    }
    for(const i of ids){
      const c=Colliders.list[i];
      if(!c.atlas || !this.wanted(c.atlas)) continue;
      this.a.set(c.ax,c.ay,c.az);
      this.b.set(c.bx,c.by,c.bz);
      this.sample(c.atlas,c,c.r);
    }
    for(const s of wallLife.sites){
      if(s.p.distanceToSquared(o)>17**2) continue;
      if(s.sponge){
        this.a.copy(s.p).addScaledVector(s.normal,.13);
        this.b.copy(this.a);
        this.sample('sponge',s.sponge,.28*s.sponge.getMaxScaleOnAxis());
      }
      if(s.hydroid){
        this.a.set(0,.09,0).applyMatrix4(s.hydroid);
        this.b.set(0,.49,-.34).applyMatrix4(s.hydroid);
        this.sample('hydroid',s.hydroid,.21*s.hydroid.getMaxScaleOnAxis());
      }
    }
    for(const f of fish.f){
      if(!f.on || f.fade<.2 || f.p.distanceToSquared(o)>16**2) continue;
      this.a.copy(f.p); this.b.copy(f.p);
      this.sample(ATLAS_ENTRIES[f.species].id,f,f.size*.23);
    }
    if(deepLife.group.visible){
      for(const f of deepLife.routes) if(f.matrix && f.center.distanceToSquared(o)<30**2)
        this.body('shark',f,f.matrix,-.96,.89,.18);
      for(const f of deepLife.catfish.fish) if(f.pos.distanceToSquared(o)<19**2){
        this.matrix.compose(f.pos,f.heading,this.axis.setScalar(f.size));
        this.body('cat',f,this.matrix,-.83,.85,.18);
      }
      for(const c of deepLife.clusters) if(c.p.distanceToSquared(o)<17**2){
        this.a.copy(c.p); this.b.copy(c.halo);
        this.sample('fluorite',c,.47*c.scale);
      }
    }
    if(abyssFish?.mesh.visible) for(const f of abyssFish.fish)
      this.body('giant',f,f.matrix,-3.6,3.86,1.04);
    // 洞厅必须照到本厅岩面，游进大厅本身不算发现。
    for(const n of game.world.nodes){
      const id=ATLAS_HALLS.get(n.name);
      if(!id || !this.wanted(id) || o.distanceToSquared(n)>42**2) continue;
      const d=traceField(o,dir,this.range);
      if(d>=this.range) continue;
      const p=this.a.copy(o).addScaledVector(dir,d);
      if(((p.x-n.x)/n.rx)**2+((p.y-n.y)/n.ry)**2+((p.z-n.z)/n.rz)**2>1.22) continue;
      this.b.copy(p);
      this.sample(id,n,.09);
    }
  }
  update(dt,active) {
    if(!active || !U.uLCol.value.x || game.observer){
      this.reset();
      return;
    }
    if(this.found.size===ATLAS_ENTRIES.length && !ATLAS_ENTRIES.some(e=>this.wanted(e.id))) return;
    this.scan();
    CareerDive.observe(this.hits,dt);
    const ids=this.advance(dt);
    if(!ids.length) return;
    for(const id of ids) CareerDive.scan(id);
    const fresh=ids.filter(id=>!this.found.has(id));
    const needs=ids.filter(id=>!this.found.get(id)?.photo&&!this.attempted.has(id));
    if(!needs.length) return;
    const photo=this.photo(),date=Date.now();
    const depth=Math.round(Math.max(0,-camera.position.y)*10)/10;
    for(const id of needs){
      this.attempted.add(id);
      const old=this.found.get(id);
      if(old) old.photo=photo;
      else this.found.set(id,{id,depth,photo,date,difficulty:game.difficulty,coop:!!game.coop});
    }
    if(fresh.length){
      const names=fresh.slice(0,2).map(id=>ATLAS_BY_ID.get(id).name).join('、');
      achievementNotice(names+(fresh.length>2?' +'+(fresh.length-2):''),'atlas',fresh);
    }
    if(fresh.length||photo) DiveProfile.collected();
  }
  photo() {
    // 后处理完成后只截取一次灯斑附近的画面。小图限制大小，避免多个存档挤占空间。
    try{
      const c=document.createElement('canvas'), src=renderer.domElement;
      c.width=336; c.height=189;
      const width=Math.min(src.width,src.height*16/9)*.72, height=width*9/16;
      const ctx=c.getContext('2d');
      ctx.drawImage(src,(src.width-width)/2,(src.height-height)/2,width,height,0,0,c.width,c.height);
      for(const quality of [.76,.52,.3]){
        const photo=c.toDataURL('image/webp',quality);
        if(photo.length<=9000 && photo.startsWith('data:image/webp')) return photo;
      }
    }catch(e){ console.warn('图鉴照片未能保存',e); }
    return null;
  }
}

// 夹在手册里的首见照片。没有照片时用洞室剖面速写作为占位。
function atlasSketch(){
  return `<svg viewBox="0 0 360 178" aria-hidden="true" class="atlasSketch" stroke="#264f50" stroke-linejoin="round">
    <defs><pattern id="atlasHatch" width="5" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(31)"><path d="M1 0V6" opacity=".54"/></pattern></defs>
    <path fill="url(#atlasHatch)" d="M5 25Q44 12 76 20L125 9 156 16 201 8 265 15 311 11 350 25V64L321 49 309 70 300 53 284 65 269 42 251 47 222 30 177 28 148 45 133 42 124 64 117 45 91 58 76 57 61 115 56 73 42 81 31 63 5 76Z
      M5 151L31 136 56 144 79 129 85 90 93 124 111 131 137 118 158 134 194 141 210 134 250 135 267 119 274 70 283 116 292 115 300 90 308 111 330 106 352 92V142L315 157 291 149 263 159 214 154 171 164 119 152 57 164Z"/>
    <g fill="none" stroke-width="1.3"><path d="M8 68L31 58 43 72 59 61 75 51 93 53 126 35 146 38 176 23 217 25M190 31L218 34 248 52 263 49 279 65M11 149L30 140 57 149 97 134 119 139 138 125 185 145 227 141 257 136 270 126 309 116 340 110"/>
    <path d="M6 111Q112 87 194 100T353 79" stroke-dasharray="4 5" stroke-width=".9"/>
    <path d="M224 84L261 63M224 85L267 86" stroke-width=".65"/>
    <g fill="#264f50" transform="translate(189 78) rotate(-7)">
      <circle cx="21" cy="7" r="5"/><rect x="-5" y="-2" width="21" height="5" rx="2"/>
      <path d="M-35 2L-19 6 -9 4 15 5 20 10 30 11 30 13 8 13 -9 8 -18 10 -33 17 -27 10 -16 7 -31 7Z"/>
    </g><circle cx="208" cy="72" r="2"/><circle cx="204" cy="65" r="3"/><circle cx="209" cy="57" r="1.6"/></g>
  </svg>`;
}

function openAtlas(paused=false) {
  const {found}=game.atlas;
  const latest=[...found.keys()].at(-1);
  let current=ATLAS_BY_ID.get(latest) || ATLAS_ENTRIES[0];
  const html=`<section class="atlasIndex">
    <header><h2>洞潜图鉴</h2><button type="button" id="setClose">返回</button></header>
    <div class="atlasStats"><span>已点亮　${found.size} / ${ATLAS_ENTRIES.length}</span><progress value="${found.size}" max="${ATLAS_ENTRIES.length}"></progress></div>
    <nav id="atlasTabs" aria-label="图鉴分类"></nav>
    <div id="atlasList"></div>
    <footer><button id="atlasPrev" aria-label="上一页">‹</button><span id="atlasPage"></span><button id="atlasNext" aria-label="下一页">›</button></footer>
  </section><article class="atlasLeaf" id="atlasLeaf" aria-live="polite"></article>`;
  if(paused) openFromPause(html,'journal');
  else openPanel(html,null,'journal');
  const sections=[ATLAS_ENTRIES.slice(0,10),ATLAS_ENTRIES.slice(10)], pageSize=5;
  function render(){
    const group=current.index<10?0:1, entries=sections[group];
    const page=Math.floor(entries.indexOf(current)/pageSize), pages=Math.ceil(entries.length/pageSize);
    const number=e=>String(e.index+1).padStart(2,'0');
    $('atlasTabs').innerHTML=sections.map((items,i)=>`<button aria-pressed="${group===i}">${i?'景观':'生物'} <small>${items.filter(e=>found.has(e.id)).length}/${items.length}</small></button>`).join('');
    [...$('atlasTabs').children].forEach((el,i)=>el.onclick=()=>select(sections[i][0]));
    $('atlasList').innerHTML=entries.slice(page*pageSize,(page+1)*pageSize).map(e=>`
      <button aria-pressed="${e===current}" class="${found.has(e.id)?'lit':''}">
        ${found.has(e.id)?atlasSeal(e.id):`<i class="seal blank"><u>${number(e)}</u></i>`}<b>${found.has(e.id)?e.name:'？？？'}</b><small>${e.habitat}</small>
      </button>`).join('');
    [...$('atlasList').children].forEach((el,i)=>el.onclick=()=>select(entries[page*pageSize+i]));
    $('atlasPage').textContent=`${page+1}　/　${pages}`;
    $('atlasPrev').disabled=page===0;
    $('atlasNext').disabled=page+1===pages;
    $('atlasPrev').onclick=()=>select(entries[(page-1)*pageSize]);
    $('atlasNext').onclick=()=>select(entries[(page+1)*pageSize]);
    const r=found.get(current.id);
    $('atlasLeaf').innerHTML=`
      <div class="atlasCode">FIELD NOTES　 /　 ${number(current)} <span>${r?'已点亮':'待发现'}</span></div>
      <h2>${r?atlasSeal(current.id):''}${r?current.name:group?'未知景观':'未知生物'}</h2>
      <figure>${r?.photo?`<img src="${r.photo}" alt="${current.name}首次发现时的画面">`:atlasSketch()}
      <figcaption>${r?`初见　${r.depth.toFixed(1)} m`:'寻找线索'}　·　${current.habitat}</figcaption></figure>
      <p>${r?current.note:'用主灯或备用手电持续照亮同一个目标 <b>0.5 秒</b>，即可点亮条目，留下首次发现时的照片和深度。'}</p>
      ${r?'<small>'+[r.date?new Date(r.date).toLocaleDateString():null,DIFFICULTIES[r.difficulty]?.name,
        r.coop===null?null:r.coop?'联机远征':'单人潜水'].filter(Boolean).join('　·　')+'</small>':''}`;
    $('atlasLeaf').scrollTop=0;
  }
  function select(e){current=e;render();}
  render();
}
