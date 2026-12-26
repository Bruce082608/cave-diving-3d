// =====================================================================
//  帕劳 · 声音：浪、海鸥、礁石上噼啪作响的枪虾、涌浪、鲸歌、海豚、小艇引擎
//  鲸的叫声是真实的水下录音（出处见 ocean/tools/sound/whales.py），其余程序合成。都走原有的音量总线。
// =====================================================================
// 枪虾：几百下长短不一的脆响，预先排成一段循环。和别的底噪一起在载入时由后台线程算好
if (SEA) {
  SOUND_MAKERS.crackle = function (rate, sec) {
    const len = sec * rate | 0;
    return [0, 1].map(() => {
      const d = new Float32Array(len);
      for (let i = 0; i < 620; i++) { const at = Math.random() * len | 0, a = Math.pow(Math.random(), 5) * .8 + .018, life = (18 + Math.random() * 60) * rate / 48000, w = 1.1 + Math.random() * 1.6; for (let k = 0; k < life * 6; k++) { const o = (at + k) % len; d[o] += a * Math.exp(-k / life) * Math.sin(k * w) * (Math.random() * .6 + .4); } }
      return d;
    });
  };
  SoundBank.plan.crackle = ['crackle', 7];
}
const SeaAudio = (() => {
  let on = false, n = {}, gullT = 3, songT = 9, clickT = 5, lap = 0;
  const set = (g, v, k = .5) => g.gain.setTargetAtTime(v, audio.ctx.currentTime, k);
  const pan = v => { const p = audio.ctx.createStereoPanner ? audio.ctx.createStereoPanner() : audio.ctx.createGain(); if (p.pan) p.pan.value = clamp(v, -1, 1); return p; };
  function filter(type, f, q = .7) { const b = audio.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  function gain(v = 0) { const g = audio.ctx.createGain(); g.gain.value = v; return g; }
  function chain(...a) { for (let i = 1; i < a.length; i++) a[i - 1].connect(a[i]); return a[a.length - 1]; }
  function start() {
    on = true;
    const ctx = audio.ctx, out = n.out = gain(1); out.connect(audio.sfx);
    n.air = gain(1); n.air.connect(audio.body);
    // 远处礁脊上的碎浪，近处拍打木桩的水声
    chain(audio.noiseSrc(audio.pinkBuf), filter('lowpass', 620), n.surf = gain(), n.air);
    chain(audio.noiseSrc(), filter('bandpass', 2400, .5), n.hiss = gain(), n.air);
    chain(audio.noiseSrc(audio.pinkBuf), n.lapF = filter('bandpass', 520, 1.1), n.lap = gain(), n.air);
    // 水下
    chain(audio.noiseSrc(audio.brownBuf), filter('lowpass', 240), n.swell = gain(), out);
    const s = ctx.createBufferSource(); s.buffer = SoundBank.take(ctx, 'crackle'); s.loop = true; s.start(); chain(s, filter('highpass', 1500), n.snap = gain(), audio.body);
    // 引擎：两个略微失谐的锯齿波加排气噪声
    n.engO = [0, 1].map(i => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 40 + i; o.start(); return o; });
    n.engF = filter('lowpass', 420, 1.2); n.eng = gain(); n.engO.forEach(o => o.connect(n.engF)); chain(audio.noiseSrc(audio.pinkBuf), filter('bandpass', 260, .8), n.engN = gain(.5), n.engF); chain(n.engF, n.eng, audio.body);
  }
  function gull(vol) {
    const ctx = audio.ctx, t0 = ctx.currentTime + .02, k = 1 + (Math.random() * 4 | 0), p = pan(Math.random() * 2 - 1), g0 = gain(vol); g0.connect(p); p.connect(audio.body);
    for (let i = 0; i < k; i++) {
      const t = t0 + i * (.34 + Math.random() * .1), f = 1150 + Math.random() * 260, d = .26 + Math.random() * .16, o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * .72, t); o.frequency.linearRampToValueAtTime(f, t + .05); o.frequency.exponentialRampToValueAtTime(f * .62, t + d);
      const g = gain(); audio.env(g, t, .03, .5, d * .5, d * .5); chain(o, filter('bandpass', 1900, 1.4), g, g0); o.start(t); o.stop(t + d + .3);
    }
  }
  // 鲸声录音：头一次下水时读进来解码，没读完之前先不叫
  const tape = {}; let asked = false;
  function tapes() {
    if (asked) return; asked = true;
    for (const k of ['song1', 'song2', 'song3', 'song4', 'song5', 'click', 'coda', 'creak']) SeaPack.bytes(`sound/${k}.mp3`).then(a => audio.ctx.decodeAudioData(a.buffer)).then(b => { tape[k] = b; }).catch(e => console.error('鲸声读取失败', k, e));
  }
  // 放一段录音。越远高音越弱、回声越重。cut 是 [从第几秒, 放几秒]
  function play(out, buf, t, rate = 1, cut = null) { const s = audio.ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate; s.connect(out); if (cut) s.start(t, ...cut); else s.start(t); }
  function far(vol, dir, l, dull, echo) { const g0 = gain(vol), f = filter('lowpass', Math.max(700, dull / (1 + l / 220)), .3), p = pan(dir), wet = gain(echo * Math.min(1.6, .5 + l / 260)); chain(g0, f, p, audio.body); p.connect(wet); wet.connect(audio.verb); return g0; }
  // 座头鲸的歌：接连唱两三句，隔着整片海都听得见
  let verse = Math.random() * 5 | 0;
  function whaleSong(l, dir) {
    if (!tape.song5) return 0;
    const out = far(.2 + .75 / (1 + l * .012), dir, l, 9000, .5), rate = .93 + Math.random() * .08; let t = audio.ctx.currentTime + .1;
    for (let i = 0, k = 2 + (Math.random() * 2 | 0); i < k; i++) { const b = tape['song' + (1 + verse++ % 5)]; if (!b) break; play(out, b, t, rate); t += b.duration / rate + .6 + Math.random() * 1.6; }
    return t - audio.ctx.currentTime;
  }
  function dolphin(vol, dir) {
    const ctx = audio.ctx, t0 = ctx.currentTime + .02, p = pan(dir), g0 = gain(vol); g0.connect(p); p.connect(audio.body);
    if (Math.random() < .5) { const o = ctx.createOscillator(), g = gain(); o.frequency.setValueAtTime(5200, t0); o.frequency.linearRampToValueAtTime(9800, t0 + .3); o.frequency.linearRampToValueAtTime(6400, t0 + .62); audio.env(g, t0, .05, .22, .4, .2); chain(o, g, g0); o.start(t0); o.stop(t0 + .9); }
    for (let i = 0, k = 14 + Math.random() * 22; i < k; i++) { const t = t0 + .1 + i * (.05 - i * .0009), s = audio.noiseSrc(audio.noiseBuf, false), g = gain(); audio.env(g, t, .0008, .3, .001, .008); chain(s, filter('bandpass', 5200, 3), g, g0); s.stop(t + .03); }
  }
  // 抹香鲸的嗒声：探路时一下接一下，凑近猎物时连成一串，碰头时敲出短短一组。公鲸更沉更慢
  function sperm(l, dir, bull) {
    if (!tape.click || !tape.coda || !tape.creak) return 0;
    const out = far(Math.min(1.55, 2.2 / (1 + l * .014)), dir, l, 16000, .45), rate = bull ? .72 : .95, u = Math.random(); let t = audio.ctx.currentTime + .05;
    if (u < .2 && l < 160) { play(out, tape.coda, t, rate); return 1.6; }
    const gap = (bull ? .85 : .5) + Math.random() * .3, k = 7 + (Math.random() * 9 | 0);
    for (let i = 0; i < k; i++) { play(out, tape.click, t, rate, [(Math.random() * 6 | 0) * .1, .095]); t += gap * (.96 + Math.random() * .08); }
    if (u > .75) { play(out, tape.creak, t, rate); t += 1; }
    return t - audio.ctx.currentTime;
  }
  // 隆头鹦嘴鱼啃珊瑚：干脆的碎裂声
  function crunch(vol, dir) {
    const ctx = audio.ctx, t0 = ctx.currentTime + .02, p = pan(dir), g0 = gain(vol); g0.connect(p); p.connect(audio.body);
    for (let i = 0, k = 3 + (Math.random() * 4 | 0); i < k; i++) { const t = t0 + i * (.03 + Math.random() * .05), s = audio.noiseSrc(audio.noiseBuf, false), g = gain(); audio.env(g, t, .001, .5, .006, .05); chain(s, filter('bandpass', 900 + Math.random() * 1300, 1.8), g, g0); s.stop(t + .2); }
  }
  let spermT = 6, crunchT = 2;
  function update(dt) {
    if (!audio.ok || audio.paused) return;
    if (!on) start();
    const p = camera.position, wet = p.y < -.05, t = game.t, shore = Math.max(0, 1 - Math.abs(WF.heightFast(p.x, p.z) + 3) / 14), site = game.world.cenotes[game.lastCenote];
    // 浪一阵一阵地来
    const roll = Math.pow(.5 + .5 * Math.sin(t * .62 + 1.7 * Math.sin(t * .11)), 2.2);
    set(n.surf, wet ? 0 : .10 + .15 * roll * (.45 + .55 * shore), .9); set(n.hiss, wet ? 0 : .010 + .026 * roll * roll * shore, .7);
    lap -= dt; if (lap < 0) { lap = .5 + Math.random() * 1.5; n.lapF.frequency.setTargetAtTime(360 + Math.random() * 520, audio.ctx.currentTime, .1); set(n.lap, wet ? 0 : .05 + Math.random() * .11, .12); setTimeout(() => { if (on) set(n.lap, .012, .35); }, 220); }
    const life = wet && !SEA.inside ? WF.masks(p.x, p.z)[1] : 0, deep = Math.exp(Math.min(0, p.y) * .035);
    set(n.snap, wet ? (.05 + .3 * life) * deep * (SEA.inside ? .25 : 1) : 0, .8);
    set(n.swell, wet ? .34 * Math.exp(p.y * .09) * (.4 + .6 * (.5 + .5 * Math.sin(t * .84))) : 0, .5);
    // 引擎
    const d = SeaBoat.p.distanceTo(p), run = SeaBoat.state === 'idle' ? 0 : 1, v = run * (.045 + .02 * SeaBoat.speed / 9) * 14 / (14 + d) * (wet ? 1.5 : 1);
    set(n.eng, v, .25); for (const [i, o] of n.engO.entries()) o.frequency.setTargetAtTime((31 + 5.2 * SeaBoat.speed) * (1 + i * .012), audio.ctx.currentTime, .25); n.engF.frequency.setTargetAtTime((wet ? 260 : 520) + 40 * SeaBoat.speed, audio.ctx.currentTime, .3);
    if (!wet) { gullT -= dt; if (gullT < 0) { gullT = 5 + Math.random() * 12; gull(.02 + Math.random() * .035); } }
    if (game.state === 'diving' && wet) {
      songT -= dt; clickT -= dt; tapes();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const whale = SeaFauna.cruisers.find(c => c.def.m === 'whale' && !c.gone);
      if (songT < 0 && whale) { const l = whale.p.distanceTo(p); const s = SEA.inside ? 0 : whaleSong(l, whale.p.clone().sub(p).normalize().dot(right)); songT = s ? s + (l < 250 ? 8 + Math.random() * 14 : 40 + Math.random() * 50) : 2; }
      spermT -= dt; crunchT -= dt;
      const side = at => at.clone().sub(p).normalize().dot(right);
      if (spermT < 0) { spermT = 2; const near = SeaFauna.cruisers.filter(c => c.def.m === 'sperm' && !c.gone && !c.def.sleep).map(c => [c.p.distanceTo(p), c]).sort((a, b) => a[0] - b[0])[0]; if (near && near[0] < 600 && !SEA.inside) spermT = sperm(near[0], side(near[1].p), near[1].size > .85) + 1.5 + Math.random() * 5; }
      if (crunchT < 0) { crunchT = .5 + Math.random() * 1.6; const s = SeaFauna.schools.find(s => s.on && s.near != null && s.def.m === 'fish_bumphead'); if (s) { const at = new THREE.Vector3(s.p[s.near * 3], s.p[s.near * 3 + 1], s.p[s.near * 3 + 2]), l = at.distanceTo(p); if (l < 30) crunch(.10 * (1 - l / 32), side(at)); } }
      if (clickT < 0) { clickT = 3 + Math.random() * 5; const c = SeaFauna.cruisers.filter(c => c.def.m === 'dolphin' && c.p.distanceTo(p) < 70)[0]; if (c) dolphin(.05 * (1 - c.p.distanceTo(p) / 75), c.p.clone().sub(p).normalize().dot(right)); }
    }
  }
  return { update, gull, whaleSong };
})();
