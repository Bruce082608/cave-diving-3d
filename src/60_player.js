// =====================================================================
//  潜水员：移动/碰撞/浮力，生理系统（气体、减压 ZH-L16C+GF、氮醉、氧中毒、压力/心率），
//  灯具、线轴、荧光棒
// =====================================================================
const TS = 6;                 // 生理时间压缩：现实 1 秒 = 潜水 6 秒
const TANK_L = 24;            // 双瓶 2×12 L
const START_BAR = 230;
const STAGE_L = 11, STAGE_BAR = 207;   // 侧挂瓶（铝 80）
const GLOW_PACK = 10;
const STAGE_MAX = 5;                   // 身上最多挂几个侧挂瓶
// ---------- 气体：余量（bar）和深度适配度（适用深度区间）是两个独立属性 ----------
// 氮醉按“等效氮分压”算（氦的麻醉性约为氮的 0.23）；碳醉按气体密度算（氦很轻，深处呼吸阻力小得多）。
// 比适用深度深：氮醉、碳醉加重；比适用深度浅：低氧气体会让人缺氧。
const GASES = {
  air:  { id: 'air',  name: '普通空气', short: '空气', tag: '空', mix: 'Air',      fO2: 0.21, fHe: 0,    min: 0,   max: 30,  color: '#d6dfe2' },
  tx:   { id: 'tx',   name: '标准三混', short: '三混', tag: '混', mix: 'TX 12/60', fO2: 0.12, fHe: 0.60, min: 30,  max: 100, color: '#ffd54a' },
  deep: { id: 'deep', name: '深潜三混', short: '深混', tag: '深', mix: 'TX 8/80',  fO2: 0.08, fHe: 0.80, min: 100, max: 999, color: '#ff8a4c' },
  ean:  { id:'ean', name:'高氧减压', short:'高氧', tag:'高', mix:'EAN50', fO2:.5, fHe:0, min:0, max:21, color:'#65e9a2', deco:true },
  o2:   { id:'o2', name:'纯氧', short:'纯氧', tag:'氧', mix:'O₂', fO2:1, fHe:0, min:0, max:6, color:'#82d9ff', deco:true },
};
// 游戏统一用 0°C、1 atm 的干气参考值，随绝对压线性近似。深渊不模拟真实气体偏差。
const densityAt=(g,depth)=>ambP(depth)/1.013*(1.429*g.fO2+1.251*g.fN2+.1785*g.fHe);
const densityLabel=(g,depth)=>densityAt(g,depth).toFixed(2)+' g/L';
function breathingLoad(rho,mode) {
  const risk=.16*smooth(3,5.2,rho)+.22*smooth(5.2,6.2,rho)+.62*smooth(6.2,12,rho);
  return risk*(mode==='casual'?.32:mode==='normal'?.8:1);
}
for (const g of Object.values(GASES)) {
  g.fN2 = 1 - g.fO2 - g.fHe;
  g.narcF = (g.fN2 + 0.23 * g.fHe) / 0.79;                  // 相对空气的麻醉性
  g.range = g.max >= 999 ? g.min + ' m 以深' : g.min + '–' + g.max + ' m';
}
// 开放式气体的安全氧分压。推荐深度只影响麻醉和提示，能不能呼吸看这里。
const PO2_LOW = .18, PO2_HIGH = 1.6;
const lowLimit = g => Math.max(0,(PO2_LOW/g.fO2-1.013)*10);   // 比这个深度浅就会缺氧
const TANK_ITEM_GAS = { stage:'air', stageTx:'tx', stageDeep:'deep', stageEAN:'ean', stageO2:'o2' };
const GAS_TANK_ITEM = Object.fromEntries(Object.entries(TANK_ITEM_GAS).map(([key,gas])=>[gas,key]));
const isTankItem = (type) => !!TANK_ITEM_GAS[type];
const gasSuits = (gasId, depth) => { const g = GASES[gasId] || GASES.air; return depth >= g.min - 0.5 && depth <= g.max + 0.5; };
const gasUse = (sac, pressure, dt) => sac / 60 * pressure * TS * dt;

// 游戏预设，超深稀释气仅用于虚构的深渊。瓶容以水面升计，时间均为潜水分钟。
const CCR = {
  // sp 为 0 表示默认 1.28，AUTO 表示自动：浅水 0.7，下潜后 1.28，再按 CNS 逐级降低。
  volume:3, pressure:200, lifetime:180, bagL:6.5, defaultSP:1.28, AUTO:-1, setpoints:[-1,.7,1,1.2,0,1.3],
  presets:{
    air:{label:'空气',oxygen:.21,helium:0,max:30},
    tx:{label:'TX 10/60',oxygen:.10,helium:.60,max:100},
    deep:{label:'TX 3/85',oxygen:.03,helium:.85,max:320}
  },
  recommend(depth){ return depth>100?'deep':depth>30?'tx':'air'; },
  create(key,sp=0){
    const dil=Object.hasOwn(this.presets,key)?key:'air';
    return {name:'CCR 氧气',short:'氧',back:true,loop:true,gas:dil,L:this.volume,bar:this.pressure,
      dilBar:this.pressure,scrub:this.lifetime,depth:0,minutes:0,leak:false,flood:false,
      sp:!casualDive() && this.setpoints.includes(sp)?sp:0,starved:false,missing:0,lowTime:0,sensor:false,injectionFault:false,
      offO2:null,offDil:null,vent:0,external:0,flushLeft:0,flushes:0,load:.85,deep:false,cut:0};
  },
  target(l) {
    if (l.sp!==this.AUTO) return l.sp || this.defaultSP;
    return !l.deep || l.cut>1 ? .7 : l.cut ? 1 : this.defaultSP;
  },
  // 自动档分级降低，CNS 回落一段再恢复，避免在边界上来回跳。
  adapt(l,cns,depth) {
    if (depth>15) l.deep=true;
    l.cut=cns>=80 || (l.cut>1 && cns>=70)?2:cns>=60 || (l.cut && cns>=50)?1:0;
  },
  spText(sp) { return sp===this.AUTO?'自动':(sp || this.defaultSP).toFixed(2); },
  // 外接瓶直接引用背包里的同一个瓶。模拟返程时必须连同供气瓶一起复制。
  copy(l) {
    return {...l,offO2:l.offO2 && {...l.offO2},offDil:l.offDil && {...l.offDil}};
  },
  oxygenBar(l) { return l.offO2?.bar ?? l.bar; },
  diluentBar(l) { return l.offDil?.bar ?? l.dilBar; },
  diluent(l,t=l.offDil) {
    if (!t) return this.presets[l.gas];
    // 侧挂三混与机内预设的组分不同。换源后按新稀释气平衡回路。
    const g=GASES[t.gas];
    return {label:g.mix,oxygen:g.fO2,helium:g.fHe,max:Math.min(g.max,(1.6/g.fO2-1.013)*10)};
  },
  compatible(port,t) {
    return !t.back && (port==='offO2' ? t.gas==='o2' : port==='offDil' && Object.hasOwn(this.presets,t.gas));
  },
  feedBlock(l,port,t,depth) {
    if (t ? t.bar<=3 : !(port==='offDil'?l.dilBar:l.bar)) return '余气不足';
    if (port==='offDil' && depth>this.diluent(l,t).max) return '超深';
    return '';
  },
  draw(l,port,liters) {
    const t=l[port] || l, key=port==='offDil' && t===l ? 'dilBar':'bar';
    const available=t[key]*t.L, used=Math.min(available,liters);
    if (t!==l) l.external+=used;
    if (used>0) t[key]=(available-used)/t.L;
    return used;
  },
  mix(loop,depth) {
    const p=ambP(depth), g=this.diluent(loop);
    const target=this.target(loop);
    // 不能凭空去掉稀释气自带的氧，浅处不超过环境压。断氧后回路氧逐渐耗尽。
    const set=clamp(target,g.oxygen*p,p-.0627);
    const po2=(set-(set-g.oxygen*p)*loop.flushLeft)*Math.exp(-loop.lowTime/9);
    const heShare=g.helium/(1-g.oxygen);
    const fO2=po2/p, fHe=(1-fO2)*heShare, fN2=Math.max(0,1-fO2-fHe);
    return {loop,id:loop.offDil?.gas || loop.gas,mix:g.label,short:g.label,range:'≤'+Math.floor(g.max)+' m',min:0,max:g.max,heShare,
      fO2,fN2,fHe,po2,target,color:'#82e1bc',narcF:(fN2+.23*fHe)/.79};
  },
  flushCost(depth) { return this.bagL*ambP(depth); },
  flush(l,depth,assist=false) {
    const cost=this.flushCost(depth), stock=this.diluentBar(l)*(l.offDil?.L || l.L);
    if (l.flushLeft || l.leak || this.failure(l) || stock<cost || (assist && stock<cost*2)) return false;
    this.draw(l,'offDil',cost);
    l.vent+=cost; l.flushes++;
    // 手动冲洗短暂置换回路，控制器随后补氧。休闲辅助同步完成补氧。
    l.flushLeft=1;
    if (assist) this.recover(l,depth,1);
    return true;
  },
  recover(l,depth,portion) {
    if (!l.flushLeft || l.injectionFault) return;
    const p=ambP(depth), floor=p*this.diluent(l).oxygen;
    const perBag=Math.max(0,Math.min(this.target(l),p-.0627)-floor)*this.bagL;
    const amount=Math.min(l.flushLeft,portion);
    if (perBag>0) l.flushLeft=Math.max(0,l.flushLeft-this.draw(l,'offO2',amount*perBag)/perBag);
    else l.flushLeft=0;
    if(l.flushLeft<1e-7) l.flushLeft=0;
  },
  scrubText(l) {
    if (typeof DIFF==='function' && DIFF().id==='real') return '累计 '+Math.floor(l.minutes)+'′';
    // 休闲显示标称余量。打开背包会停止游动，用瞬时负荷反推续航会让读数突然增加。
    if (casualDive()) return '余'+Math.floor(l.scrub)+'′';
    return '余约'+Math.floor(l.scrub/l.load)+'′';
  },
  consume(loop,depth,min,work) {
    // 简化为已预充的呼吸袋。代谢决定耗氧和吸收剂用量，升降只改变补气或泄压量。
    const metabolic=(.15+work)*min, oxygen=loop.injectionFault?0:metabolic;
    if (min>0) {
      if (!casualDive()) loop.load+=(.15+work-loop.load)*(1-Math.exp(-min*3));
      this.recover(loop,depth,min*4);
    }
    const delta=(ambP(depth)-ambP(loop.depth))*this.bagL;
    const diluent=Math.max(0,delta)+(loop.leak?18*min:0);
    loop.vent+=Math.max(0,-delta);
    const need=loop.missing+diluent;
    loop.missing=need-this.draw(loop,'offDil',need);
    loop.starved=loop.missing>1e-8;
    const supplied=this.draw(loop,'offO2',oxygen);
    if (metabolic>0 && supplied<metabolic) loop.lowTime+=min*60*(1-supplied/metabolic);
    else if (this.oxygenBar(loop)>0 && !loop.injectionFault) loop.lowTime=0;
    loop.scrub=Math.max(0,loop.scrub-metabolic);
    loop.minutes+=min; loop.depth=depth;
    return {oxygen,diluent,scrub:metabolic};
  },
  cells(l,po2) {
    return [po2,Math.max(0,po2-.01),po2+(l.sensor ? .32 : .01)];
  },
  failure(l) {
    return l.flood?'回路进水':l.injectionFault?'自动供氧故障':!l.scrub?'吸收剂耗尽':l.starved?'回路无法补气':!this.oxygenBar(l)?'供氧中断':'';
  }
};
// ---------- 高压神经综合征（HPNS）----------
// 深处的静水压直接作用在神经上；氦几乎没有麻醉性，盖不住这些症状。氮的麻醉作用能抵消一部分。
// 下降得越快越严重；在同一深度停一会儿，身体会慢慢适应。
const HPNS_DEPTH0 = 115, HPNS_DEPTH1 = 290;   // 慢性部分从这里开始，到这里最重
const HPNS_SAFE_RATE = 8, HPNS_FAST_RATE = 24; // 深处下降速度（m/min）：低于前者不积累，接近后者积累最快
const HPNS_ADAPT_S = 40;                       // 身体适应新深度的时间常数（现实秒）：停住时“已适应深度”按它追上当前深度
const HPNS_FLOOR = 0.35;                       // 完全适应后仍残留的比例
// 手部高频细颤（约 9 Hz 与 11 Hz 叠加），seed 区分不同的轴
// 高压神经综合征的确定性部分（不含抽动、打盹这些随机事件）。s 需要 hpns / hpnsAcute / hpnsDepth；
// nd 深度，desc 下降速度（m/min），pN2 氮分压，dt 现实秒。潜水员每帧调用，岸上规划也用它推算。
function hpnsTick(s, nd, desc, pN2, dt) {
  // 慢性部分随深度增加；急性部分来自深处下降过快，停下后慢慢消退；氮分压越高，抵消越多（代价是氮醉）
  const hpnsBase = smooth(HPNS_DEPTH0, HPNS_DEPTH1, nd);
  const n2Guard = smooth(0, 10, pN2) * 0.85;
  const deepK = smooth(95, 150, nd);
  const rateK = smooth(HPNS_SAFE_RATE, HPNS_FAST_RATE, desc) * deepK * (0.6 + 0.8 * hpnsBase);
  s.hpnsAcute = clamp(s.hpnsAcute + (rateK * 0.06 - (desc < 3 ? 0.04 : 0.015)) * dt, 0, 1);   // 停下或往上游时消退得快些
  // 身体已适应的深度：往下时慢慢跟上（停一停就追上来），往上游立刻不再“超出”
  if (nd > s.hpnsDepth) s.hpnsDepth += (nd - s.hpnsDepth) * Math.min(1, dt / HPNS_ADAPT_S);
  else s.hpnsDepth = nd;
  const unadapted = Math.max(0, hpnsBase - smooth(HPNS_DEPTH0, HPNS_DEPTH1, s.hpnsDepth));
  const target = clamp((hpnsBase * HPNS_FLOOR + unadapted) * (1 - n2Guard) + s.hpnsAcute * (1 - 0.5 * n2Guard), 0, 1.2);
  s.hpns = damp(s.hpns, target, target > s.hpns ? 0.9 : 0.35, dt);
  return s.hpns;
}
const hpnsTremor = (t, seed) => Math.sin(t * 57.3 + seed) * 0.6 + Math.sin(t * 71.1 + seed * 2.3) * 0.4;
const REEL_UNIT = 50;         // 每卷线轴 50 m
const casualDive = () => typeof DIFF === 'function' && DIFF().id === 'casual';
const torchMinutes = () => casualDive() ? 45 : PRIMARY_MIN;
const PRIMARY_MIN = 15;       // 标准主灯与所有难度的推进器内置照明（现实分钟）
// 速度按游戏分钟，满电全速 12 现实分钟。
const DPV_MOTOR_MIN = 12;
const DPV_GEARS = [
  {name:'低速',speed:12,power:.30,drag:2.6},
  {name:'巡航',speed:24,power:.60,drag:1.8},
  {name:'高速',speed:36,power:1,drag:1.35}
];
// ---------- 背包：侧挂瓶占 1×2 格，循环主机和推进器占 2×2 格 ----------
const PACK_W = 4, PACK_H = 4, PACK_CAP = PACK_W * PACK_H;
const PACK_ITEMS = {
  stage:     { name: '空气瓶',     unit: '个', cost: 2, w: 1, h: 2, max: 4, gas: 'air',  get desc() { return `普通空气 · 适用 ${GASES.air.range} · ${STAGE_L} L · ${STAGE_BAR} bar。拖到呼吸区或按 <kbd>${K('swap')}</kbd> 换气；拖到引导绳或按 <kbd>${K('stage')}</kbd> 存放`; } },
  stageTx:   { name: '标准三混瓶', unit: '个', cost: 2, w: 1, h: 2, max: 4, gas: 'tx',   desc: `${GASES.tx.mix} · 适用 ${GASES.tx.range} · ${STAGE_L} L · ${STAGE_BAR} bar。含氦，深水里氮醉、碳醉轻得多；比 ${Math.ceil(lowLimit(GASES.tx))} m 浅会缺氧` },
  stageDeep: { name: '深潜三混瓶', unit: '个', cost: 2, w: 1, h: 2, max: 4, gas: 'deep', desc: `${GASES.deep.mix} · 适用 ${GASES.deep.range} · ${STAGE_L} L · ${STAGE_BAR} bar。比 ${Math.ceil(lowLimit(GASES.deep))} m 浅会缺氧` },
  stageEAN:  { name:'高氧减压瓶', unit:'个', cost:2, w:1, h:2, max:4, gas:'ean', desc:`${GASES.ean.mix} · ${GASES.ean.range} · 返程减压用，注意氧暴露与剩余气量` },
  stageO2:   { name:'纯氧减压瓶', unit:'个', cost:2, w:1, h:2, max:4, gas:'o2', desc:`${GASES.o2.mix} · 开放式限 ${GASES.o2.range}，超深有严重氧中毒风险。可接 CCR 供氧口` },
  ccr: {name:'CCR 闭式循环呼吸器',unit:'套',cost:4,w:2,h:2,max:1,
    desc:'替换双背瓶。氧气与稀释气各 3 L × 200 bar，吸收剂额定 180 潜水分钟。可在背包外接侧挂瓶，留足开放式撤离用气。'},
  dpv:   { name: '水下推进器', unit: '台', cost: 4, w: 2, h: 2, max: 1, get desc() { return `右手控速，左手照明。按住 <kbd>${K('boost')}</kbd> 推进，<kbd>${K('dpv')}</kbd> 收放。${casualDive() ? '按空间自动调速，可换通用电池' : '<kbd>'+K('dpvGear')+'</kbd> 换挡，独立动力电池仅上岸补满'}。高速转弯更慢，更容易扬沙。低电量自动限速`; } },
  bat:   { name: '通用电池', unit: '块', cost: 1, w: 1, h: 1, max: 4, get desc() { return `主灯约 ${torchMinutes()} 现实分钟，${casualDive()?'也可给推进器换电':'不能给动力电池充电'}。拖到设备槽或按 <kbd>${K('battery')}</kbd> 更换`; } },
  reel:  { name: '线轴', unit: '卷', cost: 1, w: 1, h: 1, max: 6, get desc() { return `每卷 ${REEL_UNIT} m，双击或按 <kbd>${K('reel')}</kbd> 布线`; } },
  glow:  { name: '荧光棒', unit: '包', cost: 1, w: 1, h: 1, max: 4, get desc() { return `每包 ${GLOW_PACK} 支，双击或按 <kbd>${K('glow')}</kbd> 投放。每支逐渐变暗，现实时间 10 分钟后熄灭。`; } },
  sign:  { name: '告示牌', unit: '块', cost: 1, w: 1, h: 1, max: 4, get desc() { return `写上几句话，立在洞底或钉在岩壁上，不会消失。双击或按 <kbd>${K('sign')}</kbd> 放置，松开引导绳后按住 <kbd>${K('retrieve')}</kbd> 收回`; } },
};
const DEFAULT_LOADOUT = { stage: 1, stageTx: 0, stageDeep: 0, stageEAN:0, stageO2:0, bat: 1, reel: 3, glow: 2, sign: 0, dpv: 0, ccr: 0 };
const loadoutTanks = (lo) => Object.keys(TANK_ITEM_GAS).reduce((s, k) => s + (lo[k] || 0), 0);
const packUsed = (lo) => Object.keys(PACK_ITEMS).reduce((s, k) => s + (lo[k] || 0) * PACK_ITEMS[k].cost, 0);
const PackGrid = {
  nextId: 1,
  canPlace(items, x, y, w, h, ignoreId = null) {
    if (x < 0 || y < 0 || x + w > PACK_W || y + h > PACK_H) return false;
    for (const it of items) {
      if (it.id === ignoreId) continue;
      if (x < it.x + it.w && x + w > it.x && y < it.y + it.h && y + h > it.y) return false;
    }
    return true;
  },
  findSlot(items, w, h) {
    for (let y = 0; y <= PACK_H - h; y++) {
      for (let x = 0; x <= PACK_W - w; x++) {
        if (this.canPlace(items, x, y, w, h)) return { x, y };
      }
    }
    return null;
  },
  compact(items) {
    const ordered = items.slice().sort((a, b) => (b.w * b.h) - (a.w * a.h));
    const placed = [];
    for (const it of ordered) {
      const slot = this.findSlot(placed, it.w, it.h);
      if (!slot) return false;
      placed.push({ ...it, x: slot.x, y: slot.y });
    }
    for (const p of placed) {
      const orig = items.find(it => it.id === p.id);
      if (orig) { orig.x = p.x; orig.y = p.y; }
    }
    return true;
  },
  makeItem(type, x, y) {
    const def = PACK_ITEMS[type];
    return { id: this.nextId++, type, x, y, w: def.w, h: def.h };
  },
  fromLoadout(loadout, savedLayout) {
    const lo = Object.assign({}, DEFAULT_LOADOUT, loadout || {});
    if (Array.isArray(savedLayout)) {
      const test = [];
      const counts = {};
      for (const k of Object.keys(PACK_ITEMS)) counts[k] = 0;
      let ok = true;
      for (const s of savedLayout) {
        const def = s && PACK_ITEMS[s.type];
        if (!def || !Number.isInteger(s.x) || !Number.isInteger(s.y) || !this.canPlace(test, s.x, s.y, def.w, def.h)) { ok = false; break; }
        test.push(this.makeItem(s.type, s.x, s.y));
        counts[s.type]++;
      }
      if (ok && loadoutTanks(lo) <= STAGE_MAX && Object.keys(PACK_ITEMS).every(k => counts[k] === (lo[k] || 0))) return test;
    }
    const items = [];
    // 旧布局需要重排时，先摆大件，避免小件把可用的连续空间切碎。
    const ordered = Object.entries(PACK_ITEMS).sort(([, a], [, b]) => b.cost - a.cost);
    for (const [type, def] of ordered) {
      const n = Math.min(lo[type] || 0, def.max);
      for (let i = 0; i < n; i++) {
        if (isTankItem(type) && items.filter(it=>isTankItem(it.type)).length >= STAGE_MAX) break;
        const slot = this.findSlot(items, def.w, def.h);
        if (slot) items.push(this.makeItem(type, slot.x, slot.y));
      }
    }
    return items;
  },
  toLayout(items) {
    return items.map(it => ({ type: it.type, x: it.x, y: it.y }));
  },
  toLoadout(items) {
    const lo = {};
    for (const k of Object.keys(PACK_ITEMS)) lo[k] = 0;
    for (const it of items) if (lo[it.type] != null) lo[it.type]++;
    return lo;
  },
};
const PLAYER_R = 0.42;
const GF_LO = 0.4, GF_HI = 0.85;
const ZHL16C = [[4, 1.2599, 0.505], [8, 1.0, 0.6514], [12.5, 0.8618, 0.7222], [18.5, 0.7562, 0.7825], [27, 0.62, 0.8126], [38.3, 0.5043, 0.8434],
  [54.3, 0.441, 0.8693], [77, 0.4, 0.891], [109, 0.375, 0.9092], [146, 0.35, 0.9222], [187, 0.3295, 0.9319], [239, 0.3065, 0.9403],
  [305, 0.2835, 0.9477], [390, 0.261, 0.9544], [498, 0.248, 0.9602], [635, 0.2327, 0.9653]];
// 与上面的 4 分钟氮首舱配对，列为半饱和时间（分钟）、a、b。
const ZHL16C_HE = [[1.51, 1.7424, 0.4245], [3.02, 1.383, 0.5747], [4.72, 1.1919, 0.6527], [6.99, 1.0458, 0.7223],
  [10.21, 0.922, 0.7582], [14.48, 0.8205, 0.7957], [20.53, 0.7305, 0.8279], [29.11, 0.6502, 0.8553],
  [41.2, 0.595, 0.8757], [55.19, 0.5545, 0.8903], [70.69, 0.5333, 0.8997], [90.34, 0.5189, 0.9073],
  [115.29, 0.5181, 0.9122], [147.42, 0.5176, 0.9171], [188.24, 0.5172, 0.9217], [240.03, 0.5119, 0.9267]];
const LN2 = Math.log(2);
const ambP = (depth) => 1.013 + Math.max(0, depth) / 10;
const palv = (P, fI = 0.79) => (P - 0.0627) * fI;

const Deco = {
  // 前 16 项为 N₂，后 16 项为 He。旧档只包含前半段。
  tissues(saved) {
    const T = new Float64Array(32).fill(palv(1.013), 0, 16);
    if (Array.isArray(saved) && [16, 32].includes(saved.length) && saved.every(p => Number.isFinite(p) && p >= 0)) T.set(saved);
    return T;
  },
  // CCR 每一段用当时的干气压扣除回路 PO₂，再按稀释气的氮氦比拆分。
  inspired(depth,mix) {
    const dry = ambP(depth) - 0.0627;
    if (!mix.loop) return {pn:dry*mix.fN2,ph:dry*mix.fHe};
    const {po2,heShare}=CCR.mix(mix.loop,depth);
    const inert=Math.max(0,dry-po2);
    return {pn:inert*(1-heShare),ph:inert*heShare};
  },
  step(T, depth, dtMin, mix = GASES.air) {
    const {pn,ph}=this.inspired(depth,mix);
    for (let i = 0; i < 16; i++) {
      T[i] += (pn - T[i]) * (1 - Math.exp(-LN2 * dtMin / ZHL16C[i][0]));
      T[i + 16] += (ph - T[i + 16]) * (1 - Math.exp(-LN2 * dtMin / ZHL16C_HE[i][0]));
    }
  },
  // 按组织中实际分压加权，换气后仍计入上一个气源的负荷。
  limit(i, n, he, gf) {
    const total = n + he;
    if (total <= 0) return 0;
    const a = (n * ZHL16C[i][1] + he * ZHL16C_HE[i][1]) / total;
    const b = (n * ZHL16C[i][2] + he * ZHL16C_HE[i][2]) / total;
    return (total - a * gf) / (gf / b + 1 - gf);
  },
  ceilGF(T, gf) {
    let mx = 0;
    for (let i = 0; i < 16; i++) mx = Math.max(mx, this.limit(i, T[i], T[i + 16], gf));
    return Math.max(0, (mx - 1.013) * 10);
  },
  ceiling(T, anchor) {
    const c0 = this.ceilGF(T, GF_LO);
    if (c0 <= 0.01) return { c: 0, anchor };
    anchor = Math.max(anchor, Math.ceil(c0 / 3) * 3);
    const gfAt = (d) => GF_HI + (GF_LO - GF_HI) * clamp(d / anchor, 0, 1);
    let c = this.ceilGF(T, GF_HI);
    for (let k = 0; k < 4; k++) c = this.ceilGF(T, gfAt(c));
    return { c, anchor };
  },
  ndl(T, depth, mix = GASES.air) {
    const {pn,ph}=this.inspired(depth,mix);
    let best = 999;
    for (let i = 0; i < 16; i++) {
      const n = T[i], he = T[i + 16], [h, a, b] = ZHL16C[i];
      if (this.limit(i, n, he, GF_HI) >= 1.013) return 0;
      if (!ph && !he) {
        const M = 1.013 * (GF_HI / b + 1 - GF_HI) + a * GF_HI;
        if (pn > M) best = Math.min(best, -h / LN2 * Math.log((M - pn) / (n - pn)));
        continue;
      }
      // 换气时一气吸收、一气排出，负荷未必单调。分段查找首次越界，再二分求时间。
      const over = t => this.limit(i, pn + (n - pn) * Math.exp(-LN2 * t / h),
        ph + (he - ph) * Math.exp(-LN2 * t / ZHL16C_HE[i][0]), GF_HI) >= 1.013;
      for (let lo = 0; lo < best;) {
        let hi = Math.min(best, lo + (h + lo) / 32);
        if (!over(hi)) { lo = hi; continue; }
        while (hi - lo > 0.001) {
          const mid = (lo + hi) / 2;
          if (over(mid)) hi = mid; else lo = mid;
        }
        best = hi;
        break;
      }
    }
    return best;
  },
  // 模拟上升：返回 首站深度、首站时间、总上升时间
  plan(T0, depth, anchor, mix = GASES.air) {
    const T = Float64Array.from(T0);
    if (mix.loop?.flushLeft) mix={loop:CCR.copy(mix.loop)};
    let d = depth, time = 0, firstStop = 0, firstTime = 0, a = anchor;
    for (let guard = 0; guard < 400; guard++) {
      const r = this.ceiling(T, a); a = r.anchor;
      const stop = Math.ceil(r.c / 3) * 3;
      if (d <= 0.01) break;
      if (stop >= d - 0.01 && stop > 0) {
        if (!firstStop) firstStop = stop;
        if (stop === firstStop) firstTime += 1;
        this.step(T, d, 1, mix); time += 1;
        if (mix.loop?.flushLeft) this.finishFlush(mix,d,1);
        continue;
      }
      const target = Math.max(stop, 0);
      const nd = Math.max(target, d - 9);
      this.step(T, (d + nd) / 2, (d - nd) / 9, mix);
      if (mix.loop?.flushLeft) this.finishFlush(mix,nd,(d-nd)/9);
      time += (d - nd) / 9; d = nd;
      if (d > 0 && d <= 3.01 && r.c <= 0.01) { d = 0; time += 0.4; }
    }
    return { firstStop, firstTime, tts: time, truncated: d > .01 };
  },
  finishFlush(mix,depth,min) { CCR.recover(mix.loop,depth,min*4); },
};
const cnsLimit = (po2) => {
  if (po2 <= 0.6) return Infinity;
  const tab = [[0.6, 720], [0.7, 570], [0.8, 450], [0.9, 360], [1.0, 300], [1.1, 240], [1.2, 210], [1.3, 180], [1.4, 150], [1.5, 120], [1.6, 45]];
  if (po2 >= 1.6) return 45 * Math.exp(-(po2 - 1.6) * 1.45);   // 1.6 以上按指数外推（兼顾百米+极深区可玩性与致命紧迫感）：100m 约 16 分钟，130m 约 6.4 分钟
  for (let i = 0; i < tab.length - 1; i++) if (po2 < tab[i + 1][0]) return lerp(tab[i][1], tab[i + 1][1], (po2 - tab[i][0]) / 0.1);
  return 45;
};

// 氧分压高于 0.6 时按单次限值累计；换回低氧气体后按 90 分钟半衰期恢复，水下和岸上一致。
const CNS_HALF = 90;
function cnsStep(cns,po2,min) {
  const lim=cnsLimit(po2);
  return isFinite(lim)?cns+100/lim*min:cns*Math.pow(.5,min/CNS_HALF);
}
// 过了 100% 不会立刻抽搐，而是累积风险，积满才失去意识。氧分压越高积得越快：
// 1.28 时约一小时，1.6 时约十二分钟，2.0 以上不到两分钟；0.8 以下或 CNS 回到 100% 以内时消退。
function oxRiskStep(risk,cns,po2,min) {
  if (cns<100 || po2<=.8) return Math.max(0,risk-min/20);
  return Math.min(1,risk+Math.exp((po2-1.28)*5)/60*(1+(cns-100)/60)*min);
}
// 规划器、时钟预览、实际休息统一使用这段模型；预览不改变当前潜水员。
function restedBody(T,cns,minutes) {
  const next = Float64Array.from(T);
  Deco.step(next,0,minutes);
  return {T:next,cns:cns*Math.pow(.5,minutes/CNS_HALF)};
}

class Diver {
  constructor(loadout, savedGrid) {
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.vy = 0; this.vp = 0; this.roll = 0;
    this.cns = 0; this.oxRisk = 0;
    this.resetDive(true, loadout, savedGrid);
  }
  resetDive(full, loadout, savedGrid) {
    this.tanks = [{ name: '主背瓶', short: '背', L: TANK_L, bar: START_BAR, back: true, gas: 'air' }];
    this.inv = PackGrid.fromLoadout(loadout, savedGrid);
    const lo = PackGrid.toLoadout(this.inv);
    this.loadout = lo;
    for (const it of this.inv) {
      if (isTankItem(it.type)) { const t = { name: '', short: '', L: STAGE_L, bar: STAGE_BAR, gas: TANK_ITEM_GAS[it.type] }; this.tanks.push(t); it.tankRef = t; }
      else if (it.type === 'glow') it.sticks = GLOW_PACK;
    }
    this.renumber();
    this.overflowStages = [];
    this.hasCCR = this.inv.some(it => it.type === 'ccr');
    this.ccrOn = this.hasCCR;
    this.loop=this.hasCCR ? CCR.create(loadout?.diluent,loadout?.setpoint) : null;
    if (this.loop) this.tanks[0]=this.loop;
    this.loopWarning=''; this.leakTimer=0;
    this.hasDpv = (lo.dpv || 0) > 0;
    this.dpvOn = this.hasDpv;
    this.dpvHeld = false;
    this.dpvAutoStowed = false;
    this.dpvAutoStowNotified = false;
    this.dpvThrust = 0;
    this.dpvBat = 100;
    this.dpvGear = 1;
    this.dpvFault = '';
    this.dpvStrikes = this.dpvHitAt = this.dpvSnag = 0;
    this.tow = null;
    this.haul = false;   // 正在拖带遗体
    this.dpvBatWarned = false;
    this.active = 0;
    this.spareBat = lo.bat;
    this.bcd = 0.6;
    this.lift = 0;  // 首次水下物理更新前，仪表也有有效读数
    this.stress = 0.05; this.exert = 0; this.heart = 70;
    this.breathT = 0; this.breathPhase = 'in'; this.breathDur = 4.5;
    this.hold = 0; this.outOfGas = false;
    this.diveTime = 0; this.realTime = 0; this.maxDepth = 0; this.dist = 0;
    this.dcs = 0; this.anchor = 0; this.ceil = 0; this.ndl = 999; this.plan = { firstStop: 0, firstTime: 0, tts: 0 };
    this.violation = 0; this.ascRate = 0; this.lastDepth = 0;
    this.light = { mode: 'primary', bat: [100, 100, 100], backupIdx: 1,
      flickerSource: null, nextDip: 0, dipTime: 0, dipLevel: 1 };
    this.reel = { left: lo.reel * REEL_UNIT, laying: false, line: null };
    this.glows = lo.glow * GLOW_PACK;
    this.batWarned = false;
    this.onLine = false; this.lineInfo = null;
    this.swimmingForward = false;
    this.touching = 0; this.narc = 0; this.co2 = 0; this.co2Hold = 0; this.halluc = 0; this.po2 = 0.21; this.hypoxia = 0;
    if (this.ccrOn) this.po2=this.gasDef.po2;
    this.lean = 0; this.leanHold = 0; this.gasOver = 0; this.gasUnder = 0;   // 气体与深度不匹配：缺氧程度 / 超深 / 过浅
    this.hpns = 0; this.hpnsAcute = 0; this.hpnsDepth = 0; this.hpnsHold = 0;   // 高压神经综合征：总程度 / 下降过快积下的急性部分 / 身体已适应的深度 / 重度持续时间
    this.oxRisk = 0;   // CNS 超过 100% 后累积的抽搐风险
    this.tremor = 0; this.jerk = 0; this.jerkX = 0; this.jerkY = 0; this.sleepT = 0; this.sleep = 0; this.fumble = 0;
    this.ear = 0; this.vertigo = 0; this.spinDir = 1;   // 持续快速上升：中耳/鼻窦压力失衡（耳鸣、耳闷）→ 压力性眩晕；本身不致命
    this.calm = false;
    this.lostTimer = 0;
    this.siltKick = 0;
    this.dead = null;
    this.planTimer = 0;
    this.ffStatus = ''; this.squeezeFit = null;
    if (full) { this.T = Deco.tissues(); this.cns = 0; }
  }
  get depth() { return Math.max(0, -this.pos.y); }
  // gas / bar 指当前正在吸的那个气瓶
  get supply() { return (this.ccrOn && this.loop.offO2) || this.tanks[this.active]; }
  feeding(t) { return t===this.supply || (this.ccrOn && t===this.loop.offDil); }
  get gas() { return this.supply.L * this.supply.bar; }
  set gas(v) { this.supply.bar = v / this.supply.L; }
  get bar() { return Math.max(0, this.supply.bar); }
  get bestBar() { return this.ccrOn?this.bar:Math.max(0,...this.tanks.map(t => t.loop?0:t.bar)); }
  get stages() { return this.tanks.length - 1; }
  get bailoutL() {
    return this.tanks.reduce((sum,t)=>sum+(!t.loop && gasSuits(t.gas,this.depth)?Math.max(0,t.bar-3)*t.L:0),0);
  }
  get gasDef() { return this.ccrOn ? CCR.mix(this.loop,this.depth) : GASES[this.tanks[this.active].gas] || GASES.air; }
  get loopAlarm() {
    if (!this.ccrOn) return '';
    const l=this.loop;
    return CCR.failure(l) || (l.leak?'回路漏气':this.depth>CCR.diluent(l).max?'稀释气超深':
      l.scrub<9?'吸收剂临界':CCR.diluentBar(l)<15?'稀释气不足':this.bar<15?'氧气不足':l.sensor?'氧传感器偏差':'');
  }
  // 只接管供气口，不切换咬嘴。开放式期间保留接法，但不消耗回路气体。
  connectLoop(port,idx) {
    const l=this.loop, t=this.tanks[idx];
    if (!l || !['offO2','offDil'].includes(port) || !t) return false;
    if (idx && !CCR.compatible(port,t)) return false;
    if (CCR.feedBlock(l,port,idx?t:null,this.depth)) return false;
    const change=port==='offDil' && (idx?t:null)!==l.offDil;
    l[port]=idx?t:null;
    if (this.ccrOn && !l.flood) {
      CCR.consume(l,this.depth,0,0);
      if (change && casualDive()) CCR.flush(l,this.depth,true);
      this.po2=this.gasDef.po2;
      if (!l.starved) { this.outOfGas=false; this.hold=0; }
    }
    this.planTimer=0;
    return true;
  }
  get ccrCo2Rate() {
    if (!this.ccrOn || this.outOfGas) return 0;
    return .21*(1-smooth(0,9,this.loop.scrub)) + .008*this.exert*this.exert;
  }
  // 侧挂瓶按气体分别编号：空气瓶1、三混瓶1、深混瓶1……
  renumber() {
    const cnt = {};
    for (const t of this.tanks) {
      if (t.back) continue;
      const g = GASES[t.gas] || GASES.air;
      cnt[g.id] = (cnt[g.id] || 0) + 1;
      t.name = g.short + '瓶' + cnt[g.id]; t.short = g.tag + cnt[g.id];
    }
  }
  // 适合当前深度、还有气的气瓶里余量最多的那个；没有返回 -1
  bestTankFor(depth, exclude = -1) {
    let bi = -1;
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (t.loop || i === exclude || t.bar <= 3 || !gasSuits(t.gas, depth)) continue;
      if (bi < 0 || t.bar * t.L > this.tanks[bi].bar * this.tanks[bi].L) bi = i;
    }
    return bi;
  }
  get driveGear() {
    return DPV_GEARS[Math.min(this.dpvGear,this.dpvBat<=12?0:this.dpvBat<=25?1:2)];
  }
  get motorMinutes() {
    return this.dpvFault ? 0 : this.dpvBat * .01 * TS * DPV_MOTOR_MIN / (this.driveGear.power * this.towLoad);
  }
  get towLoad() { return this.tow?.active && this.tow.lead ? 1.4 : this.haul ? 1.3 : 1; }
  untangle() {
    if (this.dpvFault!=='缠线' || this.speed>.25 || this.dpvThrust) return false;
    this.dpvSnag=0; this.dpvFault=''; this.dpvGear=0;
    return true;
  }
  checkMotor(dt,env,impact,driving) {
    if (casualDive() || !this.hasDpv || this.dpvFault) return;
    const real=DIFF().id==='real';
    if (driving && impact>(real?2.1:2.45) && this.realTime>=this.dpvHitAt) {
      this.dpvHitAt=this.realTime+3;
      if (++this.dpvStrikes>=2) {
        this.dpvFault='撞损';
        return '推进器撞损，收起踢蹼或请求队友拖带';
      }
      return '推进器受到重击，再次重撞会失去动力';
    }
    const risk=real && driving && this.driveGear.speed===36 && (env.lineDistance<.65 || this.reel.laying);
    const prev=this.dpvSnag;
    this.dpvSnag=risk?prev+dt:Math.max(0,prev-2*dt);
    if (this.dpvSnag>=2.5) {
      this.dpvFault='缠线';
      return '推进器缠线，停稳后打开背包解缠';
    }
    if (prev<.45 && this.dpvSnag>=.45) return '高速贴绳有缠线风险，松开推进或降挡';
  }
  get driveStatus() {
    return this.dpvFault || (this.dpvBat<=0 ? '没电' : this.driveGear.name+' '+Math.floor(this.motorMinutes)+'′');
  }
  get activeLightKind() {
    return this.light.mode;
  }
  // 按秒调度短暂断触，避免帧率改变闪烁频率。拔换电池或切灯时清掉上一个灯的断触。
  lampOutput(kind, dt) {
    const L = this.light, source = kind === 'backup' ? L.backupIdx : kind;
    const bat = kind === 'dpv' ? this.dpvBat : kind === 'backup' ? L.bat[source] : L.bat[0];
    if (kind === 'off' || bat <= 0) {
      L.flickerSource = null;
      return 0;
    }
    if (bat >= 20) { L.flickerSource = null; return 1; }
    if (source !== L.flickerSource) {
      L.flickerSource = source;
      L.nextDip = L.dipTime = 0;
    }
    const low = 1 - bat / 20;
    // 主灯最低常亮强度 170 × 0.48，推进器更亮，均高于满电备用灯的 60。
    const steady = lerp(1, kind === 'backup' ? .32 : .48, low);
    L.dipTime -= dt;
    L.nextDip -= dt;
    if (L.nextDip <= 0) {
      L.dipTime = L.nextDip + (.08 + .28 * low * low) * (.8 + .4 * Math.random());
      L.nextDip = L.dipTime + lerp(4.2, .55, low) * (.7 + .6 * Math.random());
      const cut = Math.random() < smooth(.25, .9, low);
      L.dipLevel = cut ? 0 : Math.max(kind === 'backup' ? 0 : .39, steady * lerp(.73, .16, low));
    }
    return L.dipTime > 0 ? L.dipLevel : steady;
  }
  // 换到下一个还有气的气瓶；返回新气瓶，没有可换的返回 null
  switchTank() {
    if (this.ccrOn) return this.switchToTank(this.bestTankFor(this.depth));
    const n = this.tanks.length;
    for (let k = 1; k < n; k++) {
      const i = (this.active + k) % n;
      const tank = this.tanks[i];
      if (!tank.loop && tank.bar > 3 && (!GASES[tank.gas]?.deco || gasSuits(tank.gas, this.depth))) return this.switchToTank(i);
    }
    return null;
  }
  switchToTank(idx) {
    if (!this.tanks[idx]) return null;
    const on=this.hasCCR && idx===0;
    if (!on && this.tanks[idx].bar<=3) return null;
    if (on && !this.ccrOn) {
      const l=this.loop;
      if (l.flood || l.leak || l.injectionFault || !l.scrub || !CCR.oxygenBar(l)) return null;
      // 重新接回时仍须补偿离开回路后增加的水压。
      CCR.consume(l,this.depth,0,0);
      if (l.starved) return null;
    }
    if (on && CCR.failure(this.loop)) return null;
    this.ccrOn=on;
    this.active = idx;
    this.po2=this.gasDef.fO2*ambP(this.depth);
    this.planTimer = 0;
    if (this.outOfGas) { this.outOfGas = false; this.hold = 0; }
    return this.tanks[idx];
  }
  // 挂瓶和丢弃共用摘瓶逻辑。保留当前供气瓶，摘下在用瓶时自动选用剩余气源。
  detachTank(idx) {
    if (idx<=0 || !this.tanks[idx]) return false;
    // 交接或系瓶时，即使机内已空也必须断开外接，不能再从离身的瓶里取气。
    for (const port of ['offO2','offDil']) {
      if (this.loop?.[port]===this.tanks[idx]) this.loop[port]=null;
    }
    const [tank] = this.tanks.splice(idx, 1);
    for (const list of [this.inv, this.overflowStages]) {
      const i = list.findIndex(it => it.tankRef === tank);
      if (i >= 0) { list.splice(i, 1); break; }
    }
    const switched = this.active === idx;
    if (switched) {
      const best = this.bestTankFor(this.depth);
      this.active = best>=0 ? best : this.hasCCR ? 0 : this.tanks.reduce((bi,x,i)=>x.bar>this.tanks[bi].bar?i:bi,0);
      if (!this.switchToTank(this.active)) {
        this.outOfGas=true; this.hold=0;
        // 没有可用气源时不能从故障主机继续吸开放式气体。
        if (this.hasCCR) this.active=0;
      }
    } else if (this.active > idx) this.active--;
    this.renumber();
    this.planTimer = 0;
    return switched;
  }
  reelMeters(item) {
    const last = this.inv.findLast(it => it.type === 'reel');
    return this.reel.left <= 0 ? 0 : last === item ? (this.reel.left % REEL_UNIT || REEL_UNIT) : REEL_UNIT;
  }
  syncReelInv() {
    const need = this.reel.left <= 0.05 ? 0 : Math.ceil(this.reel.left / REEL_UNIT);
    const reels = this.inv.filter(it => it.type === 'reel');
    while (reels.length > need) {
      const rm = reels.pop();
      const idx = this.inv.indexOf(rm);
      if (idx >= 0) this.inv.splice(idx, 1);
    }
  }
  forward(out) { return Attitude.forward(this,out); }

  // 水面休息时呼吸空气，两种惰性气体各自趋向水面平衡值。
  surfaceInterval(minutes) {
    const next = restedBody(this.T,this.cns,minutes);
    this.T.set(next.T); this.cns = next.cns;
  }

  update(dt, inp, env) {
    const depth = this.depth, P = ambP(depth);
    const t = this.realTime;
    this.realTime += dt; this.diveTime += dt * TS;

    // ---- 当前气体与深度是否匹配 ----
    const gas = this.gasDef;
    this.gasOver = Math.max(0, depth - gas.max);     // 比适用深度深多少
    this.gasUnder = this.ccrOn ? 0 : Math.max(0, lowLimit(gas) - depth);    // 比能安全呼吸的深度浅多少
    const overK = smooth(0, 20, this.gasOver);
    // ---- 视角（氮醉与碳醉协同引起延迟、漂移与方向感迷失，越深越明显；三混气体里的氦大大减轻氮醉） ----
    const pN2 = P * 0.79 * gas.narcF;
    const baseNarc = smooth(2.9, 7.2, pN2) * 0.85 + smooth(6.5, 12.2, pN2) * 0.80;
    this.narc = clamp(baseNarc * (1 + 0.48 * this.co2) * (1 + 0.35 * overK) + 0.1 * overK, 0, 1.85);
    if (!Attitude.update(this,inp,env,dt)) {
      const lag = Math.max(2.3,22-this.narc*11.5);
      this.vy=damp(this.vy,this.yaw,lag,dt); this.vp=damp(this.vp,this.pitch,lag,dt);
      const drift=smooth(.78,1.65,this.narc), v=this.vertigo;
      this.yaw += dt*(Math.sin(t*.47+Math.cos(t*.19)*2.1)*drift*.095 + this.spinDir*v*(.26+.12*Math.sin(t*.9)));
      this.pitch=clamp(this.pitch+dt*(Math.cos(t*.39+Math.sin(t*.23)*1.7)*drift*.065+Math.sin(t*.61+1.3)*v*.07),-1.5,1.5);
    }
    this.squeezeFit=Attitude.squeeze(this,env.passage,env.squeeze);

    // ---- 推进 ----
    const fwd = this.forward(new THREE.Vector3());
    const right = Attitude.right(this,new THREE.Vector3());
    const thrust = new THREE.Vector3();
    thrust.addScaledVector(fwd, inp.f).addScaledVector(right, inp.s);
    thrust.addScaledVector(Attitude.up(this,new THREE.Vector3()),inp.u*.85);
    // 眩晕时分不清方向：想往前游，身体却往一边偏
    if (this.vertigo > 0.05) {
      const a = (Math.sin(t * 0.83) * 0.45 + this.spinDir * 0.2) * this.vertigo;
      const ca = Math.cos(a), sa = Math.sin(a), tx = thrust.x;
      thrust.x = tx * ca - thrust.z * sa; thrust.z = tx * sa + thrust.z * ca;
    }
    if (this.sleepT > 0) thrust.set(0, 0, 0);   // HPNS 打盹：一瞬间失去意识，手脚停下
    let tl = thrust.length();
    if (tl > 1) thrust.multiplyScalar(1 / tl);
    // 仅在真正的狭窄洞道/岩缝（两侧受限，而非开阔洞厅贴底/贴单侧壁）中迟滞自动收起推进器，避免反复切换或高速顶进卡死
    const sqAmt = inp.squeeze || 0;
    const openNow = env.openness != null ? env.openness : WF.field(this.pos.x, this.pos.y, this.pos.z);
    let corridorClear = openNow;
    if (openNow < 1.15) {
      const cg = [0, 0, 0];
      WF.grad(this.pos.x, this.pos.y, this.pos.z, cg, 0.2);
      const d1 = WF.field(this.pos.x + cg[0] * 0.55, this.pos.y + cg[1] * 0.55, this.pos.z + cg[2] * 0.55);
      const d2 = WF.field(this.pos.x + cg[0] * 1.1, this.pos.y + cg[1] * 1.1, this.pos.z + cg[2] * 1.1);
      corridorClear = Math.max(openNow, d1, d2);
    }
    let dpvJustAutoStowed = false;
    if (this.hasDpv && this.dpvOn && !this.onLine) {
      if (!this.dpvAutoStowed && (sqAmt > 0.22 || corridorClear < 0.72)) {
        this.dpvAutoStowed = true;
        if (!this.dpvAutoStowNotified) { this.dpvAutoStowNotified = true; dpvJustAutoStowed = true; }
      } else if (this.dpvAutoStowed && sqAmt < 0.10 && corridorClear > 0.98) {
        this.dpvAutoStowed = false;
      }
    } else {
      this.dpvAutoStowed = false;
    }
    const dpvHeld = !(this.tow?.active && !this.tow.lead) && this.hasDpv && this.dpvOn && !this.onLine && !this.dpvAutoStowed;
    this.dpvHeld = dpvHeld;
    if (casualDive() && dpvHeld) {
      // 迟滞区避免在洞径边界反复换挡。
      this.dpvGear = corridorClear < (this.dpvGear===0 ? 1.6 : 1.35) ? 0
        : corridorClear > (this.dpvGear===2 ? 3 : 3.5) ? 2 : 1;
    }
    const dpvPropelling = dpvHeld && inp.boost && !this.dpvFault && this.dpvBat > 0 && !this.outOfGas && this.sleepT <= 0;
    if (dpvPropelling && tl <= 0.1) { thrust.copy(fwd); tl = 1; }
    const boost = !dpvHeld && inp.boost && tl > 0.1 && !this.outOfGas;
    const dpvTightMul = dpvPropelling ? lerp(0.45, 1.0, smooth(0.7, 1.35, corridorClear)) : 1;
    let acc = (dpvPropelling ? this.driveGear.speed * TS / 60 * this.driveGear.drag * dpvTightMul : (boost ? 4.3 : 2.4)) * (this.dcs > 40 ? (dpvPropelling ? 0.75 : 0.6) : 1) * (this.outOfGas ? 0.7 : 1) * (1 - 0.24 * smooth(0.55, 1.0, this.co2));
    if (dpvPropelling && this.towLoad>1) acc*=.7;
    else if (this.haul) acc*=.74;
    if (this.hasDpv && !casualDive() && (this.dpvFault || this.dpvBat<=0)) acc *= .8;
    acc *= (1 - (dpvPropelling ? 0.04 : 0.06) * this.stages) * (1 - 0.45 * sqAmt);   // 侧挂瓶增加阻力；窄洞里只能一点点往前挪
    acc *= 1 - 0.3 * this.lean;   // 缺氧时手脚发软
    acc *= 1 - 0.25 * this.vertigo;   // 眩晕恶心，使不上劲
    // 握绳：只能沿绳移动，并被拉向绳子
    let lineTan = null, lineAlong = 0;
    if (this.onLine && this.lineInfo) {
      const s = this.lineInfo.seg;
      const tan = new THREE.Vector3().subVectors(s.b, s.a).normalize();
      const fd = fwd.dot(tan);
      const along = Math.abs(fd) > 0.2 ? Math.sign(fd) * inp.f : thrust.dot(tan);
      thrust.copy(tan).multiplyScalar(along);
      // 手握在绳上，身体在绳子上方约 0.42 m。这个偏移只能垂直于绳子：
      // 以前直接往上抬 0.42 m，绳子一倾斜（竖井里的绳最明显）这段偏移就有沿绳的分量，会推着人顺绳一直往上走
      const off = Attitude.up(this,new THREE.Vector3()).multiplyScalar(.42);
      off.addScaledVector(tan, -off.dot(tan));
      if (off.lengthSq() < 0.15 * 0.15) {   // 近乎竖直的绳：保持在绳子旁边当前这一侧
        off.subVectors(this.pos, this.lineInfo.point); off.addScaledVector(tan, -off.dot(tan));
        if (off.lengthSq() < 1e-4) off.copy(right);
      }
      off.setLength(0.42);
      const pull = this.lineInfo.point.clone().add(off).sub(this.pos);
      pull.addScaledVector(tan, -pull.dot(tan));   // 只往绳子拉，不沿绳推
      this.vel.addScaledVector(pull, Math.min(1, dt * 5));
      const perp = this.vel.clone().sub(tan.clone().multiplyScalar(this.vel.dot(tan)));
      this.vel.addScaledVector(perp, -Math.min(1, dt * 3));
      acc *= 0.85;
      lineTan = tan; lineAlong = along;
    }
    this.vel.addScaledVector(thrust, acc * dt);
    // ---- 浮力（随水压变化） ----
    let lift = 0;
    if (buoyReal()) {
      if (inp.inflate) {
        const add=1.6*dt*P;
        if (this.ccrOn) this.bcd+=CCR.draw(this.loop,'offDil',add);
        else if (!this.outOfGas && !this.tanks[this.active].loop) {
          this.bcd+=Math.min(this.gas,add); this.gas=Math.max(0,this.gas-add);
        }
      }
      if (inp.deflate) this.bcd = Math.max(0, this.bcd - 2.2 * dt * P);
      lift = (this.bcd + 4.2) / P - 4.6;
      this.vel.y += clamp(lift, -9, 9) * 0.05 * dt;
    }
    this.lift = lift;
    // 握着绳不推不拉时，手攥住绳子：沿绳方向不会自己滑动（浮力不平衡也不会顺着竖井里的绳上浮或下沉）
    if (lineTan && Math.abs(lineAlong) < 0.05) {
      this.vel.addScaledVector(lineTan, -this.vel.dot(lineTan) * Math.min(1, dt * 8));
    }
    // 阻力
    this.vel.multiplyScalar(Math.exp(-((dpvPropelling ? this.driveGear.drag : 1.8) + 1.6 * (inp.squeeze || 0)) * dt));
    // 贴着窄洞岩棱沿轴游动时向中间收肩。只修正横向速度，保留原本的姿态门槛和倒退方向。
    const fit=this.squeezeFit;
    if (fit && sqAmt>.32 && openNow<.5 && !lineTan && !this.tow?.active && Math.abs(thrust.dot(fit.axis))>.25) {
      const pull=fit.center.clone().sub(this.pos);
      pull.addScaledVector(fit.axis,-pull.dot(fit.axis));
      const gap=pull.length();
      if (gap>.08 && gap<.85) {
        const weight=smooth(.32,.65,sqAmt)*smooth(.5,.28,openNow);
        this.vel.addScaledVector(pull,dt*weight*Math.min(6,1.65/gap));
      }
    }
    Attitude.limit(this,this.squeezeFit);
    const prevPos = this.pos.clone();
    this.pos.addScaledVector(this.vel, dt);
    // ---- 碰撞（窄洞自适应收紧半径 + 单调回溯松弛，彻底杜绝两壁之间来回弹跳卡死与画面抖动） ----
    let impact = 0, touch = false;
    const g = [0, 0, 0];
    const tightFactor = Math.max(smooth(0.1, 0.65, sqAmt), smooth(0.75, 0.42, corridorClear));
    const effR = lerp(PLAYER_R, 0.28, tightFactor);
    for (let k = 0; k < 5; k++) {
      const d = WF.field(this.pos.x, this.pos.y, this.pos.z);
      if (d >= effR) break;
      WF.grad(this.pos.x, this.pos.y, this.pos.z, g, d < 0.55 ? 0.10 : 0.22);
      let step = (effR - d) * 0.72;
      let moved = false;
      for (let b = 0; b < 4; b++) {
        const nx = this.pos.x + g[0] * step, ny = this.pos.y + g[1] * step, nz = this.pos.z + g[2] * step;
        if (WF.field(nx, ny, nz) > d + 1e-4) {
          this.pos.set(nx, ny, nz);
          moved = true;
          break;
        }
        step *= 0.5;
      }
      const vn = this.vel.x * g[0] + this.vel.y * g[1] + this.vel.z * g[2];
      if (vn < 0) { this.vel.x -= g[0] * vn; this.vel.y -= g[1] * vn; this.vel.z -= g[2] * vn; impact = Math.max(impact, -vn); }
      touch = true;
      this.touchN = new THREE.Vector3(g[0], g[1], g[2]);
      if (!moved) break;
    }
    const beforeC = this.pos.clone();
    const dBeforeC = WF.field(beforeC.x, beforeC.y, beforeC.z);
    const ch = Colliders.resolve(this.pos, effR * 0.75);
    if (ch) {
      const dAfterC = WF.field(this.pos.x, this.pos.y, this.pos.z);
      if (dAfterC < Math.min(effR * 0.75, dBeforeC - 0.015)) {
        this.pos.lerpVectors(beforeC, this.pos, 0.35);
      }
      const vn = this.vel.dot(ch);
      if (vn < 0) { this.vel.addScaledVector(ch, -vn); impact = Math.max(impact, -vn); }
      touch = true; this.touchN = ch;
    }
    if (this.pos.y > -0.3) { this.pos.y = -0.3; if (this.vel.y > 0) this.vel.y = 0; }
    // 对最终位移做扫掠，避免岩壁/装饰物的回推把人送过队友。滑动没有安全余量就停在原处。
    if (game.coop && CoopCollision.sweep(prevPos, this.pos, fwd, this.vel)) {
      const p = this.pos;
      if (p.y > -.3 || WF.field(p.x, p.y, p.z) < Math.min(effR, openNow) - 1e-4 || Colliders.resolve(p.clone(), effR * .75)) {
        p.copy(prevPos);
        this.vel.set(0, 0, 0);
      }
    }
    this.touching = touch ? Math.min(1, this.vel.length()) : 0;
    this.impact = impact;
    this.dist += this.pos.distanceTo(prevPos);

    // ---- 用力程度 ----
    const sp = this.vel.length();
    const targetExert = dpvPropelling
      ? clamp((inp.inflate ? 0.05 : 0) + 0.04, 0, 0.08)
      : clamp(tl * (boost ? 1 : 0.45) * (this.haul ? 1.3 : 1) + sp * 0.12 + (inp.inflate ? 0.05 : 0), 0, 1);
    this.exert = damp(this.exert, targetExert, 1.2, dt);
    this.speed = sp;
    this.kicking = tl > 0.1 && !dpvPropelling;
    this.swimmingForward = this.kicking && inp.f > .1;
    this.boosting = boost;
    this.dpvThrust = dpvPropelling ? this.driveGear.power : 0;

    // ---- 深度与上升速度 ----
    const nd = this.depth;
    this.ascRate = damp(this.ascRate, (this.lastDepth - nd) / dt * 60 / TS, 2.5, dt);
    this.lastDepth = nd;
    this.maxDepth = Math.max(this.maxDepth, nd);

    const events = this.tickBody(dt,inp,env,P,gas,overK,sp,sqAmt,impact,dpvHeld,dpvPropelling,boost);
    events.motor=this.checkMotor(dt,env,impact,dpvPropelling);
    if(this.dpvFault) this.dpvThrust=0;
    events.dpvAutoStow=dpvJustAutoStowed;
    if (this.reel.laying) {
      const line=this.reel.line, hand=this.reelPos(new THREE.Vector3());
      const used=line.pts.at(-1).distanceTo(hand);
      if (used > (sqAmt>.12 ? .8 : 3)) {
        if (this.reel.left<=used) events.reelEmpty=true;
        else { this.reel.left-=used; line.pts.push(hand); events.lineGrew=true; }
      }
    }
    return events;
  }
  // 在同一深度压缩等待时间时，用相同的身体和装备模型，避免二次移动或布线。
  tickBody(dt,inp,env,P,gas,overK,sp,sqAmt,impact,dpvHeld,dpvPropelling,boost,fast=false) {
    const nd=this.depth, dtMin=dt*TS/60, casual=casualDive();
    if (this.ccrOn) {
      const l=this.loop;
      // 普通蹭碰不会损坏设备。拟真下猛烈撞击会先损坏一枚探头，重复撞击才中断供氧。
      if (!fast && impact>1.55 && this.realTime>(l.hitAt||0)) {
        const difficulty=typeof DIFF==='function'?DIFF().id:'normal';
        if (difficulty==='real' && (impact>2.2 || l.sensor)) {
          l.injectionFault=l.sensor;
          l.sensor=true;
        } else if (difficulty==='normal' && impact>2.2 && sqAmt<=.1) {
          l.sensor=true;
        } else if (sqAmt>.1 && difficulty!=='casual') {
          if (l.leak) l.flood=true;
          l.leak=true;
        }
        l.hitAt=this.realTime+4;
      }
      const work=clamp(.7+.6*this.exert+.4*this.stress+(boost ? .55 : 0)+(env.stuck && sp>.02 ? .65 : 0),.7,2.2);
      CCR.consume(l,nd,dtMin,work);
      P=ambP(nd); gas=this.gasDef;
    }
    let hpnsJerk=false, hpnsSleep=false;
    // ---- 快速上升：耳压失衡 → 眩晕 ----
    // 超过约 11 m/分 开始累积（偶尔冲一下没事，持续快速上升才会出问题）；越浅相对压力变化越大，越难受
    const ascEx = casual ? 0 : clamp(this.ascRate - 11, 0, 30);
    if (ascEx > 0) this.ear = Math.min(1, this.ear + ascEx * 0.0075 * (0.5 + smooth(40, 5, nd)) * dt);
    else {
      // 停下来、往下沉一两米或按住 V 稳呼吸，耳压慢慢平衡
      const rec = (this.ascRate < -2 ? 0.1 : this.ascRate < 4 ? 0.065 : 0.03) + (inp.calm ? 0.05 : 0);
      this.ear = Math.max(0, this.ear - rec * dt);
    }
    const vT = smooth(0.4, 0.9, this.ear);
    if (vT > 0.05 && this.vertigo < 0.02) this.spinDir = Math.random() < 0.5 ? -1 : 1;   // 哪只耳朵先出问题，就往哪边转
    this.vertigo = damp(this.vertigo, vT, vT > this.vertigo ? 1.6 : 0.45, dt);

    // ---- 高压神经综合征（HPNS）----
    const hp = hpnsTick(this, nd, Math.max(0, -this.ascRate), P * gas.fN2, dt);
    this.tremor = smooth(0.08, 0.9, hp);
    this.fumble = smooth(0.3, 1.0, hp) * 0.7;       // 抓绳、挂瓶、系线时手抖没抓住的几率
    // 肌肉突然抽一下：身体被猛推一下
    this.jerk = Math.max(0, this.jerk - dt * 4);
    const twitch = (k) => {
      const a = Math.random() * Math.PI * 2;
      this.jerk = 1; this.jerkX = Math.cos(a); this.jerkY = Math.sin(a);
      this.vel.add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).setLength(0.55 + 0.4 * k));
      hpnsJerk = true;
    };
    if (hp > 0.45 && this.sleepT <= 0 && Math.random() < smooth(0.45, 1.0, hp) * 0.25 * dt) twitch(hp);
    // 氧中毒前兆：先是偶尔抽动，越接近抽搐越频繁
    const ox = casual ? 0 : smooth(0.15, 0.95, this.oxRisk);
    if (ox > 0 && Math.random() < (0.05 + 0.4 * ox) * dt) twitch(ox);
    this.tremor = Math.max(this.tremor, ox * 0.55);
    // 打盹：短暂失去意识，画面变黑、声音发闷
    if (this.sleepT > 0) this.sleepT = Math.max(0, this.sleepT - dt);
    else if (hp > 0.65 && Math.random() < smooth(0.65, 1.05, hp) * 0.12 * dt) { this.sleepT = 0.3 + Math.random() * 0.5; hpnsSleep = true; }
    this.sleep = damp(this.sleep, this.sleepT > 0 ? 1 : 0, this.sleepT > 0 ? 14 : 5, dt);
    if (hp > 0.95) this.hpnsHold += dt; else this.hpnsHold = Math.max(0, this.hpnsHold - dt * 2);

    // ---- 减压 ----
    Deco.step(this.T, nd, dtMin, gas);
    // 休闲仍记录组织负荷，但不生成强制停留、违规或减压病。
    if (casual) {
      this.anchor=this.ceil=this.violation=this.dcs=0;
      this.ndl=999;
      this.plan.firstStop=this.plan.firstTime=this.plan.tts=0;
    } else {
      const cr = Deco.ceiling(this.T, this.anchor);
      this.anchor = cr.anchor; this.ceil = cr.c;
      this.planTimer -= dt;
      if (!fast && this.planTimer <= 0) {
        this.planTimer = 0.5;
        this.ndl = Deco.ndl(this.T, nd, gas);
        this.plan = Deco.plan(this.T, nd, this.anchor, gas);
      }
      this.violation = Math.max(0, this.ceil - nd);
      if (this.violation > 0.4) this.dcs += this.violation * 0.9 * dt;
      if (this.ascRate > 12 && (this.ceil > 0 || nd > 6)) this.dcs += (this.ascRate - 12) * 0.035 * dt;
      if (this.violation <= 0 && this.ascRate < 12) this.dcs = Math.max(0, this.dcs - (nd > this.ceil + 3 ? 0.35 : 0.1) * dt);
    }

    // ---- 氧中毒 / 碳醉（高碳酸血症） / 幻觉强度 ----
    this.po2 = gas.fO2 * P;
    this.cns = cnsStep(this.cns, this.po2, dtMin);
    this.oxRisk = casual ? 0 : oxRiskStep(this.oxRisk, this.cns, this.po2, dtMin);
    if (this.loop) CCR.adapt(this.loop, this.cns, nd);

    // 深水气体密度急剧增大 → 呼吸阻力与 CO2 滞留（碳醉），用力游动/恐慌会迅速加重；停下来按住 V 稳呼吸或上浮可缓解
    // 三混气体密度低，呼吸阻力小；用空气潜到超出适用深度时 CO2 滞留明显加快
    const density=densityAt(gas,nd);
    const gasDens = breathingLoad(density,typeof DIFF==='function'?DIFF().id:'normal');
    const abyssCo2 = smooth(92, 145, nd) * .020 * gasDens;
    const co2In = (gasDens * (0.011 + 0.072 * this.exert + 0.045 * this.stress + (boost ? 0.048 : 0) + sqAmt * 0.032) + abyssCo2) * (1 + 0.7 * overK);
    const co2Out = (0.030 + (this.calm ? 0.082 : 0) + (this.exert < 0.14 ? 0.022 : 0)) * (1 - 0.56 * gasDens);
    this.co2 = clamp(this.co2 + (co2In + this.ccrCo2Rate - co2Out) * dt, 0, 1);
    if (this.co2 > 0.92) this.co2Hold += dt;
    else this.co2Hold = Math.max(0, this.co2Hold - dt * 2.5);
    const targetHalluc = clamp(smooth(0.42, 1.48, this.narc) * 0.90 + smooth(0.35, 0.95, this.co2) * 0.42, 0, 1);
    this.halluc = damp(this.halluc, targetHalluc, 0.85, dt);

    // ---- 压力（心理） ----
    let ds = -0.028;
    // 握住绳、看得见荧光棒都能稳住人。两样都有时，关灯省电也不会越来越慌。
    if (env.dark) ds += 0.12 * (this.onLine && env.glow ? 0 : this.onLine || env.glow ? 0.3 : 1);
    ds += 0.035 * smooth(0.3, 1.2, env.silt);   // 泥云让人心慌，但不是一瞬间就慌到顶
    if (env.lost) ds += 0.012;
    if (this.hasCCR ? this.loopAlarm : this.tanks[0].bar < START_BAR * 2 / 3 * 0.75) ds += 0.006;
    if (this.bestBar < 60) ds += 0.03;
    if (env.squeeze > 0.1) ds += 0.045 * env.squeeze;
    else if (env.tight) ds += 0.035;
    if (env.stuck) ds += 0.16;
    if (this.violation > 0.4) ds += 0.04;
    ds += 0.012 * this.ear + 0.05 * this.vertigo;   // 耳痛、天旋地转让人发慌（心率、耗气随之上升）
    if (this.po2 > 1.4) ds += 0.02;
    if (this.co2 > 0.35) ds += smooth(0.35, 1.0, this.co2) * 0.055;   // 碳醉带来强烈窒息焦虑（气饿感）
    const ak = this.activeLightKind;
    if (ak !== 'primary' && ak !== 'dpv' && env.inCave) ds += 0.01;
    if (impact > 0.4) ds += impact * 0.6;
    if (this.outOfGas) ds += 0.2;
    this.calm = inp.calm && sp < 0.35 && !this.outOfGas;
    if (this.calm) ds -= 0.11;
    this.stress = clamp(this.stress + (casual && ds>0 ? ds*.4 : ds) * dt, 0, 1);
    this.heart = damp(this.heart, 62 + 95 * this.stress + 30 * this.exert + 36 * this.co2, 0.8, dt);

    // ---- 呼吸与耗气 ----
    const SAC = 12 + 22 * this.exert + 16 * this.stress + 4 * this.narc + 14 * this.co2 - (this.calm ? 3 : 0);
    const events = { inhale:false, exhale:false, hpnsJerk, hpnsSleep };
    if (this.ccrOn) {
      if (this.loop.starved || this.loop.flood) { this.outOfGas=true; this.hold+=dt; }
    } else if (!this.outOfGas) {
      this.gas -= gasUse(SAC, P, dt);
      if (this.gas <= 0) { this.gas = 0; this.outOfGas = true; this.hold = 0; events.tankEmpty = true; }
    } else {
      this.hold += dt;
      if (env.atSurface && (this.active!==0 || !this.hasCCR)) { this.outOfGas = false; this.hold = 0; }
    }
    this.sac = SAC;
    const bpm = 11 + 10 * this.exert + 17 * this.stress + 11 * this.co2 - (this.calm ? 3 : 0);
    this.breathT += dt;
    if (this.breathPhase === 'in' && this.breathT > this.breathDur * 0.42) { this.breathPhase = 'out'; this.breathT = 0; events.exhale = !this.outOfGas || this.hold < 3; }
    else if (this.breathPhase === 'out' && this.breathT > this.breathDur * 0.58) {
      this.breathPhase = 'in'; this.breathT = 0; this.breathDur = 60 / bpm; events.inhale = true;
    }
    // 在太浅的地方吸低氧的三混气体：按实际氧分压缺氧（没有气饿感），换回合适的气体后较快恢复
    const leanT = this.ccrOn ? 1-smooth(.07,.18,this.po2) : 1-smooth(.1,.17,this.po2);
    this.lean = damp(this.lean, this.outOfGas ? 0 : leanT, leanT > this.lean ? 0.3 : 0.8, dt);
    if (this.lean > 0.9) this.leanHold += dt; else this.leanHold = Math.max(0, this.leanHold - dt * 2);
    this.hypoxia = Math.max(this.outOfGas ? clamp(this.hold / 32, 0, 1) : 0, this.lean);

    // 手灯和马达分开耗电，滑行时不扣动力。
    const L = this.light;
    if (dpvHeld && inp.boost && this.dpvBat <= 0 && !this.outOfGas) events.dpvNeedBat = true;
    if (dpvPropelling && this.dpvBat > 0) {
      this.dpvBat = Math.max(0, this.dpvBat - dt * this.driveGear.power * this.towLoad * 100 / (DPV_MOTOR_MIN * 60));
      if (this.dpvBat <= 25 && !this.dpvBatWarned) { this.dpvBatWarned = true; events.dpvBatLow = true; }
      if (this.dpvBat <= 0) events.dpvBatDead = true;
    }
    if (L.mode === 'primary') {
      L.bat[0] = Math.max(0, L.bat[0] - dt * 100 / (torchMinutes() * 60));
      if (L.bat[0] < 12 && !this.batWarned) { this.batWarned = true; events.batLow = true; }
      if (L.bat[0] <= 0) { L.mode = 'off'; events.lightDead = true; }
    } else if (L.mode === 'backup') {
      const i = L.backupIdx;
      L.bat[i] = Math.max(0, L.bat[i] - dt * 100 / (16 * 60));
      if (L.bat[i] <= 0) { L.mode = 'off'; events.lightDead = true; }
    }

    // ---- 死亡判定 ----
    if (this.hold > 32 && !this.dead) this.dead = 'drown';
    // 气源耗尽仍按原时间判定。休闲免除生理致死，不豁免 CCR 的耗材耗尽。
    const lossOfOxygen = this.ccrOn && !this.bar;
    const spentScrubber = this.ccrOn && !this.loop.scrub;
    if (!casual && this.dcs > 100 && !this.dead) this.dead = 'dcs';
    if (!casual && this.oxRisk >= 1 && !this.dead) this.dead = 'cns';
    if ((!casual || spentScrubber) && this.co2Hold > 16 && !this.dead) this.dead = 'co2';
    if ((!casual || lossOfOxygen) && this.leanHold > 15 && !this.dead) this.dead = 'hypoxia';
    if (!casual && this.hpnsHold > 15 && !this.dead) this.dead = 'hpns';

    events.sway = this.narc*.042 + this.co2*.025;
    return events;
  }
  handPos(out) {
    const f = this.forward(new THREE.Vector3());
    const r = Attitude.right(this,new THREE.Vector3());
    return out.copy(this.pos).addScaledVector(r,-.22).addScaledVector(f,.35).addScaledVector(Attitude.up(this,new THREE.Vector3()),-.22);
  }
  reelPos(out) {
    const f = this.forward(new THREE.Vector3());
    const r = Attitude.right(this,new THREE.Vector3());
    out.copy(this.pos).addScaledVector(r,.22).addScaledVector(f,.35).addScaledVector(Attitude.up(this,new THREE.Vector3()),-.22);
    if (WF.field(out.x, out.y, out.z) < 0.16) out.copy(this.pos);
    return out;
  }
}
