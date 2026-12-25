// node tools/test_mix.cjs：自配气的编号、适用深度、存取和联机校验。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const src=n=>fs.readFileSync(path.join(__dirname,'../src',n),'utf8');
const math=src('10_boot.js').match(/^const (?:clamp|lerp|smooth|damp) = .*$/gm).join('\n');
const G=vm.runInNewContext(math+'\nlet game={difficulty:"normal"};const DIFF=()=>({id:game.difficulty});const K=()=>"";\n'+src('60_player.js')+
  '\n;({GASES,GAS_PRESETS,mixId,isGas,tankItemOf,PackGrid,CCR,Deco,MIX_CHOICES,densityAt,gasSuits,mixAt,coopMix,DEFAULT_LOADOUT})');
const {GASES,mixId,isGas,tankItemOf,PackGrid,CCR,Deco}=G;
// 标准气不变，配比相同时归到标准气。
assert.deepEqual(Object.keys(GASES),['air','tx','deep','ean','o2']);
assert.deepEqual([[21,0],[12,60],[8,80],[50,0],[100,0]].map(([a,b])=>mixId(a,b)),['air','tx','deep','ean','o2']);
// 越界输入会收进范围；伪造或不规范的编号一律不认。
assert.equal(mixId(60,80),'m60-40'); assert.equal(mixId(1,0),'m1-0'); assert.equal(mixId(NaN,NaN),'m0-0'); assert.equal(mixId(-3,99),'m0-99'); assert.equal(mixId(0,120),'m0-100');
for (const bad of ['m032-0','m32-00','m21-0','m60-50','m32','x','__proto__','constructor','toString',null,3,{}]) assert(!isGas(bad),String(bad));
for (let o=0;o<=100;o++) for (let h=0;h<=100-o;h++) {
  const id=mixId(o,h),g=GASES[id];
  assert(isGas(id)&&g&&Math.abs(g.fO2+g.fHe+g.fN2-1)<1e-9&&g.fN2>=0);
  const none=g.range==='无 · 只作稀释气';
  assert(Number.isFinite(g.narcF)&&Number.isFinite(g.min)&&Number.isFinite(g.max)&&(none||g.max>=g.min),id+' '+g.range);
  assert(o || none,id); assert(o<5 || !none,id);
  if (none) for (let d=0;d<=160;d+=5) assert(!G.gasSuits(id,d),id+' '+d);
  if (g.custom && g.max<999) assert(g.fO2*(1.013+g.max/10)<=1.6001,id);
}
assert(GASES['m36-0'].max===34 && GASES['m32-0'].max>GASES['m36-0'].max && GASES['m21-35'].max>GASES['m32-0'].max && GASES['m10-70'].min>0);
// 装备：每瓶各自保存配比，旧存档没有这些字段也能读。
const lo={...G.DEFAULT_LOADOUT,stage:0,stageMix:2,mixes:['m32-0','m18-45']};
const items=PackGrid.fromLoadout(lo),layout=JSON.parse(JSON.stringify(PackGrid.toLayout(items)));
const plain=x=>JSON.parse(JSON.stringify(x));
assert.deepEqual(plain(PackGrid.toLoadout(items).mixes),['m32-0','m18-45']);
assert.deepEqual(plain(PackGrid.toLoadout(PackGrid.fromLoadout(lo,layout)).mixes),['m32-0','m18-45']);
layout.find(x=>x.type==='stageMix').gas='m999-1';
assert.deepEqual(plain(PackGrid.toLoadout(PackGrid.fromLoadout(lo,layout)).mixes),['m32-0','m18-45']);
const old=PackGrid.toLoadout(PackGrid.fromLoadout({stage:1,bat:1,reel:3,glow:2},[]));
assert.equal(old.stage,1); assert.equal(old.stageMix,0); assert.deepEqual(plain(old.mixes),[]);
assert.equal(tankItemOf('m18-45'),'stageMix'); assert.equal(tankItemOf('air'),'stage'); assert.equal(tankItemOf('tx'),'stageTx');
// 减压：富氧气吸入的惰性气体更少；含氦气进入氦组织。
const load=id=>{const T=Deco.tissues();Deco.step(T,27,30,GASES[id]);return T;};
assert(load('m32-0')[4]<load('air')[4]); assert(load('m21-35')[20]>0);
// CCR 稀释口接受低氧自配气，并按瓶上配比注入。
const tank=gas=>({gas,L:11,bar:207});
assert(CCR.compatible('offDil',tank('m10-70')) && !CCR.compatible('offDil',tank('m45-0')) && !CCR.compatible('offO2',tank('m45-0')));
const l=CCR.create('air',0,40); l.offDil=tank('m10-70'); assert(CCR.flush(l,40)); assert(CCR.mix(l,40).fHe>.3);
// 服务器的规则必须与客户端一致。
const rule=fs.readFileSync(path.join(__dirname,'../server/common-world.cjs'),'utf8').match(/const gas=id=>\{[\s\S]*?\n\}/)[0];
const server=vm.runInNewContext(rule+';gas');
for (let o=0;o<=101;o++) for (let h=0;h<=99;h++) { const id='m'+o+'-'+h, std=Object.values(G.GAS_PRESETS).some(g=>Math.round(g.fO2*100)===o&&Math.round(g.fHe*100)===h);
  if (!std) assert.equal(server(id),isGas(id),id); }
for (const bad of ['m032-0','m1-100','m0-101','x',null,3]) assert(!server(bad));
// 联机时氦按 95% 封顶，服务器和旧页面才认
assert.deepEqual(['m0-100','m3-97','m0-95','m32-0','air','deep'].map(G.coopMix),['m0-95','m3-95','m0-95','m32-0','air','deep']);
// 纯氦只能接稀释口；按目标深度算氧分压和氮醉
assert(isGas('m0-100')&&server('m0-100')&&GASES['m0-100'].mix==='He'&&GASES['m0-100'].range==='无 · 只作稀释气');
assert.deepEqual([G.mixAt(GASES['m32-0'],40),G.mixAt(GASES['m10-70'],0),G.mixAt(GASES['m21-35'],40)].map(r=>[r.text,r.bad]),[
  ['40 m 处 · 氧分压 1.60 bar（过高） · 氮醉相当于空气 33 m',true],['0 m 处 · 氧分压 0.10 bar（不够吸） · 没有氮醉',true],['40 m 处 · 氧分压 1.05 bar · 氮醉相当于空气 23 m',false]]);
console.log('PASS: custom mixes, saved layouts, deco, CCR diluent and server validation');
