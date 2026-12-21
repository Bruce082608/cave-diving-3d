// node tools/test_deep.mjs — 使用实际地图和 Three.js 几何体，不启动浏览器。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');
const library = readFileSync(new URL('../assets/lib/three.module.min.js', import.meta.url));
const THREE = await import('data:text/javascript;base64,' + library.toString('base64'));
const game = {};
const calls = [];
let saves = 0;
const audio = { heartbeat() {}, lanternCall(...args) { calls.push(args); return 2.5; } };
const U = {
  uLPos:{value:new THREE.Vector3()}, uLDir:{value:new THREE.Vector3()},
  uLCol:{value:new THREE.Vector3()}, uLCone:{value:new THREE.Vector2(.985,.995)}, uBeamLoss:{value:.072},
  uFluorite: {value: Array.from({length:3}, () => new THREE.Vector4())} };
const { generateWorld, WORLD_CODE, WF, dayAt, DeepLife, restoreAchievements, ACHIEVEMENTS, achievementsHTML, mainAchievementCount, hasAllAchievements, Colliders } = vm.runInNewContext([
  read('10_boot.js').match(/const clamp = [\s\S]+?(?=const nextFrame)/)[0],
  read('20_worldcode.js'), read('25_worldgen.js'),
  read('40_render.js').match(/const DAY_FADE_Y = .*/)[0],
  read('80_main.js').match(/function dayAt\(p\) \{[\s\S]*?\n\}/)[0],
  read('45_decor.js').split('function jitterGeo')[0],
  read('49_catfish.js'), read('49_deep_fish.js'), read('49_deep_life.js'), read('75_achievements.js'),
  '({generateWorld, WORLD_CODE, WF, dayAt, DeepLife, restoreAchievements, ACHIEVEMENTS, achievementsHTML, mainAchievementCount, hasAllAchievements, Colliders})'
].join('\n'), { THREE, game, audio, U, writeSave(){ saves++; }, wristMode:()=>true, ALL_PATCHED: [], waterShader: p => new THREE.ShaderMaterial(p) });

for (const seed of [2617, 2601]) {
  const world = game.world = generateWorld(seed, WORLD_CODE());
  WF.setup(world.prims, seed, world.bounds);
  const hall = world.nodes.find(n => n.name === '永夜殿');
  const shaft = world.cenotes[0];
  // 2617 的百米洞厅与井口几乎垂直重叠。连井口正下方也不能有天光。
  assert.equal(dayAt({...hall,y:-101.8}), 0);
  assert.equal(dayAt({...shaft,y:-100}), 0);
  assert.equal(dayAt({...shaft,y:-12}), Math.exp(-12*.028));
  let prev = 1;
  for (let y=0;y>=-100;y--) {
    const day = dayAt({...shaft,y});
    assert.ok(day <= prev && day >= 0);
    prev = day;
  }
  const life = new DeepLife(world);
  assert.ok(life.clusters.length && life.routes.length);
  for (const [i, a] of life.routes.entries()) for (const b of life.routes.slice(i+1)) {
    assert.ok(a.center.distanceTo(b.center) >= a.radius + b.radius + 6);
  }
  for (const {p} of life.clusters) {
    assert.ok(p.y <= -85 && Math.abs(WF.field(p.x,p.y,p.z)) < .12);
  }
  for (const fish of life.routes) for (let i=0;i<96;i++) {
    const p = life.position(fish, i*Math.PI/48);
    assert.ok(p.y < -85 && WF.field(p.x,p.y,p.z) > .55*fish.size);
  }
  life.update(.1, new THREE.Vector3().copy(hall));
  assert.ok(life.stones.count && life.fish.count);
  life.update(.1,life.clusters[0].halo);
  assert.notEqual(U.uFluorite.value[0].w,0);
  const fish = life.routes[0], listener = new THREE.Object3D();
  const near = life.position(fish,fish.phase+life.time*fish.speed).clone();
  near.x -= .5;
  calls.length = 0;
  life.callIn = 0;
  life.update(0,near,listener);
  assert.equal(calls.length,0);
  life.update(.01,near,listener);
  life.update(.01,near,listener);
  assert.equal(calls.length,1);
  assert.ok(calls[0][0] > .95 && calls[0][1] < 1 && calls[0][2] === fish.size);
  assert.ok(life.callIn >= 5.5 && life.callIn <= 9.5);
  life.update(1.8,near,listener);
  assert.equal(life.fish.instanceColor.getY(0),1);
  life.update(.8,near,listener);
  assert.equal(life.fish.instanceColor.getY(0),0);
  assert.equal(calls.length,1);
  // 玩家静止，所有鱼都在绘制范围以外，仍能连续听见不同轮次的叫声。
  const far = new THREE.Vector3(Math.max(...life.routes.map(f=>f.center.x))+80,-90,hall.z);
  life.update(0,far,listener);
  assert.equal(calls.length,1);
  for(let i=0;i<200;i++) life.update(.1,far,listener);
  assert.equal(life.fish.count,0);
  assert.ok(calls.length>=3 && calls.slice(1).every(([pan,d])=>Math.abs(pan)<=1 && d>48));
  const count=calls.length;
  life.update(30,new THREE.Vector3(shaft.x,-12,shaft.z),listener);
  assert.equal(calls.length,count);
  assert.ok(!life.stones.count && !life.fish.count && U.uFluorite.value.every(v=>v.w===0));
  assert.ok(restoreAchievements({achievements:['abyssEmissary']},world).has('abyssEmissary'));
  assert.equal(Object.values(ACHIEVEMENTS).at(-1).name,'黑暗中的制图师');
  // 隐藏成就不占八枚主徽章，也不能提前解锁自由观察模式。
  game.achievements=new Set();
  game.dives=1;
  game.dmg=0;
  const hidden='catfishHunter', hunter='巨型鲶鱼猎手';
  assert.ok(!achievementsHTML(game.achievements).includes(hunter));
  assert.match(achievementsHTML(game.achievements),/？？？/);
  const all=new Set(Object.keys(ACHIEVEMENTS));
  assert.ok(hasAllAchievements(all));
  all.delete('reelReturn');
  all.add(hidden);
  assert.equal(mainAchievementCount(all),7);
  assert.ok(!hasAllAchievements(all));

  const diver={tanks:[{L:10}],active:0,gas:1500,stress:.08,heart:80};
  const sharkPos=()=>life.position(fish,fish.phase+life.time*fish.speed+fish.offset).clone();
  const pointLight=(a,b)=>{
    U.uLPos.value.copy(a);
    U.uLDir.value.subVectors(b,a).normalize();
    U.uLCol.value.setScalar(54);
  };
  const look=sharkPos().clone();
  look.y+=3;
  const prevOffset=fish.offset;
  pointLight(look,sharkPos());
  life.update(.15,look,null,diver);
  assert.equal(fish.offset,prevOffset);
  assert.ok(!fish.bitten);
  const angle=fish.phase+life.time*fish.speed+fish.offset;
  const tangent=new THREE.Vector3(-Math.sin(angle)*fish.rx,.76*Math.cos(2*angle+fish.phase),Math.cos(angle)*fish.rz).multiplyScalar(fish.speed).normalize();
  const pose=new THREE.Matrix4();
  life.fish.getMatrixAt(0,pose);
  assert.ok(new THREE.Vector3(1,0,0).transformDirection(pose).dot(tangent)>.999);
  assert.ok(life.routes.some(f=>f.size>=1.43));
  const body=life.fish.geometry.attributes.position;
  let shoulder=0;
  for(let i=0;i<body.count;i++) if(Math.abs(body.getX(i))<.04) shoulder=Math.max(shoulder,body.getY(i));
  assert.ok(shoulder>.2);
  const contact=sharkPos();
  life.update(0,contact,null,diver);
  life.update(.01,contact,null,null);
  assert.equal(diver.gas,1500);
  life.update(.01,contact,null,diver);
  assert.equal(diver.gas,1380);
  assert.ok(game.dmg>1 && diver.heart>110 && diver.stress>.4 && fish.escape>0);
  for(let i=0;i<100;i++) life.update(.05,contact,null,diver);
  assert.ok(contact.distanceTo(sharkPos())>1);
  life.update(.05,sharkPos(),null,diver);
  assert.equal(diver.gas,1380);
  game.dives++;
  diver.gas=50;
  life.update(.05,sharkPos(),null,diver);
  assert.equal(diver.gas,0);

  const school=life.catfish;
  const cat=school.fish.find(f=>f.lane.length>65);
  assert.ok(cat);
  const player=school.point(cat.lane,cat.s-4);
  const tick=()=>school.update(.05,player,diver,life.cats,life.pose,life.color);
  pointLight(player,cat.pos);
  U.uLCol.value.setScalar(0);
  tick();
  assert.equal(cat.flee,0);
  pointLight(player,cat.pos);
  U.uLDir.value.negate();
  tick();
  assert.equal(cat.flee,0);
  pointLight(player,cat.pos);
  // 添加遮光石块，验证灯不能穿过碰撞体。
  const rock=player.clone().lerp(cat.pos,.5);
  Colliders.add(...rock.toArray(),...rock.toArray(),.55);
  tick();
  assert.equal(cat.flee,0);
  Colliders.map.clear();
  Colliders.list.length=0;
  const before=saves;
  for(let i=0;i<12;i++) tick();
  assert.ok(cat.flee && cat.speed>3 && cat.dir===1);
  assert.ok(!game.achievements.has(hidden));
  // 以推进器巡航速度沿弯道追赶，验证换洞和追上都不会在路径接缝处瞬移。
  for(let i=0;i<550 && !game.achievements.has(hidden);i++){
    const last=cat.pos.clone();
    player.addScaledVector(cat.pos.clone().sub(player).normalize(),2.75*.05);
    tick();
    assert.ok(cat.pos.distanceTo(last)<.19);
    assert.ok(WF.field(cat.pos.x,cat.pos.y,cat.pos.z)>.8);
  }
  assert.ok(game.achievements.has(hidden));
  assert.equal(saves,before+1);
  const restored=restoreAchievements({achievements:[hidden]},world);
  assert.ok(achievementsHTML(restored).includes(hunter));
  assert.equal(mainAchievementCount(restored),0);
  const [id,lanes]=[...school.junctions].find(([,list])=>list.length>1);
  const junction={lane:lanes[0],dir:lanes[0].ends[1]===id?1:-1};
  school.choose(junction,player,true);
  assert.notEqual(junction.lane,lanes[0]);
  assert.equal(junction.lane.ends[junction.dir>0?0:1],id);
  console.log(seed,life.clusters.length,'clusters,',life.routes.length,'fish. Deep water checks passed.');
}
