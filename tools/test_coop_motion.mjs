// node tools/test_coop_motion.mjs — 固定 10 秒四人游动样本。包长为 WebSocket 压缩前 JSON。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const motion=vm.runInNewContext(readFileSync(new URL('../src/79_coop_motion.js',import.meta.url),'utf8')+'\nCoopMotion');
const make=t=>({
  state:'diving',n:1+Math.floor(t/40),at:t,p:[12.4321+t*.001,-15.25,-134.4135],f:[Math.sin(t*.001),0,-Math.cos(t*.001)],
  roll:.3,speed:1,towTo:null,towLead:false,towActive:false,lampKind:'primary',light:.95,
  dpv:false,stages:1,kit:[{key:'e10c0fa903eb:1',gas:'air',L:11,bar:182.65}],
  ccr:false,loopOn:false,leak:false,wet:1,jump:0,cycle:t*.003,stride:0,along:0,across:0,
  stroke:Math.abs(Math.sin(t*.002)),strokeL:1,strokeR:1,watch:0,torch:false,kick:true,jet:false,still:false,climb:false,
  ack:{a00000000001:[t-451,7],a00000000002:[t-251,13],a00000000003:[t-123,30]},
  seen:0,space:{free:6,dpv:false,ccr:false,reel:0},breathing:'e10c0fa903eb:0',busy:false,stop:0,est:0,flow:[1,0,0,1,0,0]
});
const bytes=p=>Buffer.byteLength(JSON.stringify({type:'packet',to:'*',data:{type:'pose',p,v:1,run:'0'.repeat(32)}}));
let oldSize=0,newSize=0;
for(let t=0;t<10000;t+=65) oldSize+=bytes(make(t));
for(let t=0;t<10000;t+=40){
  const p=make(t), a=motion.pack(p), q=motion.unpack(JSON.parse(JSON.stringify(a)));
  newSize+=bytes(a);
  for(const key of Object.keys(p)){
    if(['stop','est'].includes(key)) continue;
    if(key==='p'||key==='f') p[key].forEach((n,i)=>assert(Math.abs(q[key][i]-n)<.000051));
    else if(typeof p[key]==='number') assert(Math.abs(q[key]-p[key])<.000051,key);
    else assert.equal(JSON.stringify(q[key]),JSON.stringify(p[key]),key);
  }
}
assert(newSize<oldSize);
console.log('10s JSON bytes, 65ms legacy:',oldSize,'40ms compact:',newSize,'saved',Math.round(100*(1-newSize/oldSize))+'%');
const p=make(40), prev={...make(0),sentAt:0};
assert.equal(motion.unpack(p),p);
assert.equal(motion.unpack([0]),null);
assert.equal(motion.velocity(prev,{...p,still:true}),null);
assert.equal(motion.velocity(prev,{...p,towActive:true}),null);
assert.equal(motion.velocity(prev,{...p,p:[40,50,70]}),null);
assert.equal(motion.velocity(prev,make(500)),null);
const v=motion.velocity(prev,p);
assert(Math.abs(v[0]-1)<1e-8);
assert.equal(motion.lead(v,500,40),.14);
assert.equal(motion.lead(v,500,301),0);
assert(motion.lead([5,0,0],700,50)*5<=.28);
console.log('PASS: pose precision, legacy fallback, bounded display prediction, pauses, tow and packet loss');
