// =====================================================================
//  音频：Web Audio 合成音效（呼吸器、气泡、心跳、刮擦、洞穴环境声、电脑提示音）
//  音乐：《无光带》五首内置配乐，解码失败时自动切换为程序合成音乐
// =====================================================================
const GEAR_LEVEL = .55;
class AudioEngine {
  constructor() { this.ok = false; }
  init() {
    if (this.ok) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3.5;
    this.master.connect(comp); comp.connect(ctx.destination);
    // 音效总线：水下低通
    this.sfx = ctx.createGain();
    this.uwFilter = ctx.createBiquadFilter(); this.uwFilter.type = 'lowpass'; this.uwFilter.frequency.value = 2600; this.uwFilter.Q.value = 0.4;
    this.sfx.connect(this.uwFilter); this.uwFilter.connect(this.master);
    // 混响
    this.verb = ctx.createConvolver();
    this.verb.buffer = this.impulse(3.6, 2.2);
    this.verbSend = ctx.createGain(); this.verbSend.gain.value = 0.25;
    this.verbSend.connect(this.verb); this.verb.connect(this.uwFilter);
    // 贴身音效（呼吸）不过低通太多
    this.body = ctx.createGain(); this.body.connect(this.master);
    // 装备与界面音效单独一路，暂停菜单里也听得到
    this.ui = ctx.createGain(); this.ui.connect(this.master);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.musicVerb = ctx.createConvolver(); this.musicVerb.buffer = this.impulse(5, 2.6);
    this.musicVerbGain = ctx.createGain(); this.musicVerbGain.gain.value = 0.55;
    this.musicVerb.connect(this.musicVerbGain); this.musicVerbGain.connect(this.music);
    this.noiseBuf = this.makeNoise(4);
    this.pinkBuf = this.makePink(6);
    this.brownBuf = this.makeBrown(6);
    this.applyVolumes();
    this.startAmbient();
    this.startAir();
    this.musicSys = new MusicSystem(this);
    this.ok = true;
    this.gearSounds = new Map();
    for (const [name, bytes] of Object.entries(GEAR_SFX))
      ctx.decodeAudioData(b64ToArrayBuffer(bytes)).then(b=>this.gearSounds.set(name,b)).catch(()=>{});
    this.collectionSounds = new Map();
    for (const [name, bytes] of Object.entries(COLLECTION_SFX)) {
      this.collectionSounds.set(name, ctx.decodeAudioData(b64ToArrayBuffer(bytes)).catch(()=>null));
    }
  }
  // 同一刻点亮多个图鉴或成就只响一次，成就的声音优先。上一声还没收尾时先淡出它，不叠在一起。
  collection(name) {
    if (!this.ok) return;
    if (this.collectionNext) { if (name==='medal') this.collectionNext=name; return; }
    if (performance.now()-(this.collectionAt??-Infinity)<1500 && !(name==='medal' && this.collectionLast!=='medal')) return;
    this.collectionNext=name;
    this.collectionAt=performance.now();
    setTimeout(()=>{ const next=this.collectionLast=this.collectionNext; this.collectionNext=null; this.playCollection(next); },70);
  }
  async playCollection(name) {
    const buffer = await this.collectionSounds.get(name);
    if (!buffer) return;
    const ctx=this.ctx, src=ctx.createBufferSource(), gain=ctx.createGain();
    src.buffer=buffer;
    gain.gain.value=name==='medal' ? .72 : .6;
    src.connect(gain); gain.connect(this.body);
    const t=ctx.currentTime, old=this.collectionVoice;
    if (old) { old.gain.gain.setTargetAtTime(0,t,.06); old.src.stop(t+.4); }
    this.collectionVoice={src,gain};
    src.onended=()=>{ if (this.collectionVoice?.src===src) this.collectionVoice=null; };
    src.start(t);
  }
  // 装备与界面的短音效。开合箱盖较长，换成另一声时先收掉前一声。
  gear(name, vol = 1) {
    if (!this.ok || !SETTINGS.sfx) return false;
    this.gearAt = performance.now();
    const buffer = this.gearSounds.get(name);
    if (!buffer) return false;
    const ctx = this.ctx, src = ctx.createBufferSource(), gain = ctx.createGain(), t = ctx.currentTime;
    if (name==='open' || name==='close') {
      if (this.lidVoice) { this.lidVoice.gain.gain.setTargetAtTime(0,t,.04); this.lidVoice.src.stop(t+.3); }
      this.lidVoice = {src,gain};
      src.onended = () => { if (this.lidVoice?.src===src) this.lidVoice=null; };
    }
    src.buffer = buffer; gain.gain.value = GEAR_LEVEL*vol;
    src.connect(gain); gain.connect(this.ui); src.start(t);
    return true;
  }
  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = SETTINGS.master;
    this.sfx.gain.cancelScheduledValues(0); this.body.gain.cancelScheduledValues(0);
    this.sfx.gain.value = SETTINGS.sfx * (this.paused ? 0.3 : 1);
    this.body.gain.value = this.paused ? 0 : SETTINGS.sfx;
    this.ui.gain.value = SETTINGS.sfx;
    this.music.gain.value = SETTINGS.music;
    if (this.musicSys) this.musicSys.applyVolume();
  }
  impulse(sec, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18;
        d[i] = lp * Math.pow(1 - t, decay) * (i < 300 ? i / 300 : 1);
      }
    }
    return b;
  }
  makeNoise(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  makePink(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    return b;
  }
  makeBrown(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    return b;
  }
  noiseSrc(buf = this.noiseBuf, loop = true) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop;
    s.loopStart = 0; s.start(this.ctx.currentTime, Math.random() * (buf.duration - 0.5));
    return s;
  }
  env(g, t, a, peak, hold, r) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setValueAtTime(peak, t + a + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + r);
  }
  // ---- 环境底噪 ----
  startAmbient() {
    const ctx = this.ctx;
    const src = this.noiseSrc(this.brownBuf);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    this.ambGain = ctx.createGain(); this.ambGain.gain.value = 0.0;
    src.connect(lp); lp.connect(this.ambGain); this.ambGain.connect(this.sfx);
    // 水面方向的高频沙沙声
    const s2 = this.noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1400; bp.Q.value = 0.6;
    this.surfGain = ctx.createGain(); this.surfGain.gain.value = 0;
    s2.connect(bp); bp.connect(this.surfGain); this.surfGain.connect(this.sfx);
    // 刮擦（持续源，按需开音量）
    const s3 = this.noiseSrc();
    this.scrapeF = ctx.createBiquadFilter(); this.scrapeF.type = 'bandpass'; this.scrapeF.frequency.value = 900; this.scrapeF.Q.value = 2;
    this.scrapeG = ctx.createGain(); this.scrapeG.gain.value = 0;
    s3.connect(this.scrapeF); this.scrapeF.connect(this.scrapeG); this.scrapeG.connect(this.sfx); this.scrapeG.connect(this.verbSend);
    // 游动水流声（带左右声道偏移）
    const s4 = this.noiseSrc();
    this.swimF = ctx.createBiquadFilter(); this.swimF.type = 'lowpass'; this.swimF.frequency.value = 400;
    this.swimG = ctx.createGain(); this.swimG.gain.value = 0;
    this.swimPan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    s4.connect(this.swimF); this.swimF.connect(this.swimG); this.swimG.connect(this.swimPan); this.swimPan.connect(this.sfx);
    // 多声道空间水流：3 路不同频段与方位角（随潜水员朝向实时映射左右声道与前后明暗）
    const specs = [
      { buf: this.brownBuf, freq: 210, q: 0.75, fbFreq: 600, base: 0.16, verb: 0.45, offset: 0, drift: 0.029, orbit: 0.011, lfo1: 0.11, lfo2: 0.043, ph: 0.4 },
      { buf: this.pinkBuf, freq: 460, q: 1.15, fbFreq: 1150, base: 0.075, verb: 0.55, offset: 2.05, drift: -0.047, orbit: -0.015, lfo1: 0.17, lfo2: 0.061, ph: 2.1 },
      { buf: this.pinkBuf, freq: 980, q: 1.45, fbFreq: 2000, base: 0.032, verb: 0.70, offset: -2.15, drift: 0.063, orbit: 0.019, lfo1: 0.23, lfo2: 0.089, ph: 4.3 },
    ];
    this.flowCh = specs.map((sp) => {
      const s = this.noiseSrc(sp.buf);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = sp.freq; bp.Q.value = sp.q;
      const fb = ctx.createBiquadFilter(); fb.type = 'lowpass'; fb.frequency.value = sp.fbFreq;
      const gain = ctx.createGain(); gain.gain.value = 0;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      const vg = ctx.createGain(); vg.gain.value = sp.verb;
      s.connect(bp); bp.connect(fb); fb.connect(gain); gain.connect(pan);
      pan.connect(this.sfx); pan.connect(vg); vg.connect(this.verbSend);
      return { ...sp, bp, fb, gain, pan };
    });
    // 瞬态涌流共用一个淡出开关，出水或暂停时连尚在播放的尾音一起收掉。
    this.flowEvents = ctx.createGain(); this.flowEvents.gain.value = 0;
    const flowVerb = ctx.createGain(); flowVerb.gain.value = .42;
    this.flowEvents.connect(this.sfx); this.flowEvents.connect(flowVerb); flowVerb.connect(this.verbSend);
    this.flowT = 0; this.flowAnchor = 0; this.nextFlowEv = .75;
    // 水下推进器工作声：无刷电机谐波 + 四叶桨脉冲调制 + 导流罩喷流与空化气泡声（贴身总线 + 水下总线 + 洞穴混响）
    this.dpvG = ctx.createGain(); this.dpvG.gain.value = 0;
    this.dpvModG = ctx.createGain(); this.dpvModG.gain.value = 0.85;
    this.dpvLfo = ctx.createOscillator(); this.dpvLfo.type = 'sine'; this.dpvLfo.frequency.value = 18;
    const dpvLfoG = ctx.createGain(); dpvLfoG.gain.value = 0.15;
    this.dpvLfo.connect(dpvLfoG); dpvLfoG.connect(this.dpvModG.gain);
    this.dpvLp = ctx.createBiquadFilter(); this.dpvLp.type = 'lowpass'; this.dpvLp.frequency.value = 320; this.dpvLp.Q.value = 1.2;
    this.dpvOsc = ctx.createOscillator(); this.dpvOsc.type = 'sawtooth'; this.dpvOsc.frequency.value = 68;
    const d1g = ctx.createGain(); d1g.gain.value = 0.22;
    this.dpvOsc2 = ctx.createOscillator(); this.dpvOsc2.type = 'triangle'; this.dpvOsc2.frequency.value = 136;
    const d2g = ctx.createGain(); d2g.gain.value = 0.18;
    this.dpvOsc3 = ctx.createOscillator(); this.dpvOsc3.type = 'sine'; this.dpvOsc3.frequency.value = 272;
    const d3g = ctx.createGain(); d3g.gain.value = 0.08;
    const dn = this.noiseSrc(this.pinkBuf);
    this.dpvJetBp = ctx.createBiquadFilter(); this.dpvJetBp.type = 'bandpass'; this.dpvJetBp.frequency.value = 260; this.dpvJetBp.Q.value = 0.9;
    const dng = ctx.createGain(); dng.gain.value = 0.85;
    const dcav = this.noiseSrc(this.noiseBuf);
    this.dpvCavBp = ctx.createBiquadFilter(); this.dpvCavBp.type = 'bandpass'; this.dpvCavBp.frequency.value = 900; this.dpvCavBp.Q.value = 1.6;
    const dcg = ctx.createGain(); dcg.gain.value = 0.26;
    const dpvBodySend = ctx.createGain(); dpvBodySend.gain.value = 0.45;
    const dpvVerbSend = ctx.createGain(); dpvVerbSend.gain.value = 0.24;
    this.dpvOsc.connect(d1g); d1g.connect(this.dpvLp);
    this.dpvOsc2.connect(d2g); d2g.connect(this.dpvLp);
    this.dpvOsc3.connect(d3g); d3g.connect(this.dpvLp);
    this.dpvLp.connect(this.dpvModG);
    dn.connect(this.dpvJetBp); this.dpvJetBp.connect(dng); dng.connect(this.dpvModG);
    this.dpvModG.connect(this.dpvG);
    dcav.connect(this.dpvCavBp); this.dpvCavBp.connect(dcg); dcg.connect(this.dpvG);
    this.dpvG.connect(this.sfx);
    this.dpvG.connect(dpvBodySend); dpvBodySend.connect(this.body);
    this.dpvG.connect(dpvVerbSend); dpvVerbSend.connect(this.verbSend);
    this.dpvOsc.start(); this.dpvOsc2.start(); this.dpvOsc3.start(); this.dpvLfo.start();
    this._dpvActive = false;
    // 耳鸣（深度氮醉/碳醉/极渊压迫感：双频高频耳鸣 + 缓慢起伏调制，接贴身总线）
    this.tinG = ctx.createGain(); this.tinG.gain.value = 0;
    this.tinO1 = ctx.createOscillator(); this.tinO1.type = 'sine'; this.tinO1.frequency.value = 3880;
    this.tinO2 = ctx.createOscillator(); this.tinO2.type = 'sine'; this.tinO2.frequency.value = 4065;
    const tin2G = ctx.createGain(); tin2G.gain.value = 0.34;
    this.tinLfo = ctx.createOscillator(); this.tinLfo.type = 'sine'; this.tinLfo.frequency.value = 0.23;
    const tinLfoG = ctx.createGain(); tinLfoG.gain.value = 32;
    this.tinLfo.connect(tinLfoG); tinLfoG.connect(this.tinO1.frequency);
    const tinLp = ctx.createBiquadFilter(); tinLp.type = 'bandpass'; tinLp.frequency.value = 3950; tinLp.Q.value = 2.4;
    this.tinO1.connect(tinLp);
    this.tinO2.connect(tin2G); tin2G.connect(tinLp);
    tinLp.connect(this.tinG); this.tinG.connect(this.body);
    this.tinO1.start(); this.tinO2.start(); this.tinLfo.start();
  }
  tinnitus(level) {
    if (!this.ok || !this.tinG) return;
    const t = this.ctx.currentTime;
    const v = this.paused ? 0 : clamp(Number.isFinite(level) ? level : 0, 0, 1);
    const gain = v > 0.01 ? (0.004 + v * v * 0.056) : 0;
    this.tinG.gain.setTargetAtTime(gain, t, v > 0.01 ? 0.28 : 0.18);
    this.tinO1.frequency.setTargetAtTime(3650 + v * 680, t, 0.4);
    this.tinO2.frequency.setTargetAtTime(3820 + v * 760, t, 0.4);
  }
  // 快速上升时中耳排气：一侧耳朵里"咯吱、噗"的几声（贴身总线，偏一侧声道）
  earCreak(vol = 1, pan = 0) {
    if (!this.ok || this.paused) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (p.pan) p.pan.value = clamp(pan, -0.9, 0.9);
    p.connect(this.body);
    const n = 2 + (Math.random() * 3 | 0);
    let ti = t;
    for (let i = 0; i < n; i++) {
      const s = this.noiseSrc(this.noiseBuf, false);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 360 + Math.random() * 480; bp.Q.value = 7;
      const g = ctx.createGain(); g.gain.value = 0;
      this.env(g, ti, 0.004, 0.11 * vol, 0.008, 0.05);
      s.connect(bp); bp.connect(g); g.connect(p); s.stop(ti + 0.15);
      ti += 0.03 + Math.random() * 0.035;
    }
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, ti); o.frequency.exponentialRampToValueAtTime(55, ti + 0.13);
    const og = ctx.createGain(); og.gain.value = 0;
    this.env(og, ti, 0.006, 0.16 * vol, 0.02, 0.14);
    o.connect(og); og.connect(p); o.start(ti); o.stop(ti + 0.3);
  }
  updateWaterFlow(dt, opts = {}) {
    if (!this.ok || !this.flowCh) return;
    const t = this.ctx.currentTime;
    const fin = (v, fb = 0) => Number.isFinite(v) ? v : fb;
    // 仅把空间水流和涌流提高约 3 dB，仍由音效滑块和暂停淡出控制。
    const level = fin(opts.level, 0) * Math.SQRT2;
    if (this.paused || level <= 0.001) {
      for (const ch of this.flowCh) ch.gain.gain.setTargetAtTime(0, t, 0.25);
      if (this.flowActive) {
        this.flowEvents.gain.setTargetAtTime(0,t,.075);
        this.flowActive=false; this.nextFlowEv=.75;
      }
      return;
    }
    const yaw = fin(opts.yaw, 0), tight = fin(opts.tight, 0), squeeze = fin(opts.squeeze, 0), halo = fin(opts.halo, 0);
    if (!this.flowActive) { this.flowEvents.gain.setTargetAtTime(1,t,.13); this.flowActive=true; }
    // 连续变色，不在跨过深度线时突然切音。深处削去高频，百米以下再压低涌流中心频率。
    const depth=Math.max(0,fin(opts.depth)), deep=smooth(8,90,depth), abyss=smooth(85,210,depth);
    const pitch=1.13-.49*deep-.22*abyss;
    this.flowT += dt;
    if (opts.flowAng != null && Number.isFinite(opts.flowAng)) {
      const da = Math.atan2(Math.sin(opts.flowAng - this.flowAnchor), Math.cos(opts.flowAng - this.flowAnchor));
      this.flowAnchor += da * (1 - Math.exp(-dt * 0.8));
    }
    if (this.swimPan && this.swimPan.pan) {
      this.swimPan.pan.setTargetAtTime(clamp(fin(opts.swimPan, 0), -0.7, 0.7), t, 0.15);
    }
    this.flowCh.forEach((ch, i) => {
      const ang = this.flowAnchor + ch.offset + Math.sin(this.flowT * ch.drift + ch.ph) * 0.55 + this.flowT * ch.orbit;
      const rightDot = Math.cos(ang + yaw);
      const fwdDot = -Math.sin(ang + yaw);
      const pan = clamp(rightDot * 0.94, -0.96, 0.96);
      const fbScale = 0.58 + 0.42 * (fwdDot * 0.5 + 0.5);
      const swell = .62 + .23*Math.sin(this.flowT*ch.lfo1+ch.ph) + .14*Math.sin(this.flowT*(.84-.31*deep)+ch.ph*2.3)
        + .11*Math.sin(this.flowT*(1.6+.19*i)+ch.ph);
      let envBoost = 1 + tight * 0.35 + squeeze * 0.5;
      if (i > 0) envBoost *= 1 + halo * 0.35;
      envBoost *= i===0 ? 1+.12*deep : 1-.24*deep-.25*abyss;
      const freqBoost = (1 + tight*.18 + squeeze*.28) * pitch;
      if (ch.pan.pan) ch.pan.pan.setTargetAtTime(fin(pan, 0), t, 0.12);
      ch.bp.frequency.setTargetAtTime(fin(ch.freq * freqBoost, ch.freq), t, 0.25);
      ch.fb.frequency.setTargetAtTime(fin(ch.fbFreq*fbScale*pitch,ch.fbFreq),t,.25);
      ch.gain.gain.setTargetAtTime(fin(ch.base * level * Math.max(0.08, swell) * envBoost, 0), t, 0.25);
    });
    this.nextFlowEv -= dt;
    if (this.nextFlowEv <= 0) {
      const speedUp = 1 - Math.min(.27, tight*.18 + squeeze*.12);
      this.nextFlowEv = (1.3 + Math.random()*1.9) * speedUp;
      const r=Math.random(), kind=r<.31 ? 'wash' : r<.56+.18*deep ? 'surge' : r<.86+.09*abyss ? 'eddy' : 'seep';
      const side = Math.random()<.5 ? -1 : 1;
      const pan0 = side*(.56+Math.random()*.37);
      const pan1 = (kind==='seep' ? side : -side)*(.4+Math.random()*.52);
      const vol = (.69+Math.random()*.39)*level*(1+tight*.21+halo*.14);
      this.waterEvent(kind,pan0,pan1,vol,pitch,deep,abyss);
    }
  }
  waterEvent(kind,pan0,pan1,vol=1,pitch=1,deep=0,abyss=0) {
    if(!this.ok || this.paused) return;
    const ctx=this.ctx, start=ctx.currentTime+.015;
    const panNode=(a,b,t,dur)=>{
      const node=ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
      if(node.pan) {
        node.pan.setValueAtTime(a,t);
        node.pan.linearRampToValueAtTime(lerp(a,b,.15),t+dur*.22);
        node.pan.linearRampToValueAtTime(lerp(a,b,.93),t+dur*.78);
        node.pan.linearRampToValueAtTime(b,t+dur);
      }
      node.connect(this.flowEvents);
      return node;
    };
    // 每层按完整包络长度选采样起点，长涌流不再随机播到一半截断。
    const sweep=(buf,offset,dur,from,peak,to,q,amp,reverse=false)=>{
      const t=start+offset, s=ctx.createBufferSource(), f=ctx.createBiquadFilter(), g=ctx.createGain();
      s.buffer=buf; f.type='bandpass'; f.Q.value=q;
      f.frequency.setValueAtTime(from*pitch,t);
      f.frequency.exponentialRampToValueAtTime(peak*pitch,t+dur*.42);
      f.frequency.exponentialRampToValueAtTime(to*pitch,t+dur);
      this.env(g,t,dur*.32,amp*vol,dur*.13,dur*.55);
      const pan=reverse ? panNode(pan1,pan0,t,dur) : panNode(pan0,pan1,t,dur);
      s.connect(f); f.connect(g); g.connect(pan);
      s.start(t,Math.random()*Math.max(0,buf.duration-dur-.08)); s.stop(t+dur+.04);
      return pan;
    };
    const rnd=Math.random();
    if(kind==='wash') {
      // 掠过耳侧的湍流和方向相反、稍晚到达的回卷。
      const dur=1.18+.67*rnd+.34*deep;
      sweep(this.pinkBuf,0,dur,310,1100+320*rnd,240,.87,.105-.023*deep);
      sweep(this.brownBuf,dur*.31,dur*1.15,144,327,115,.84,.123,true);
    } else if(kind==='surge') {
      const dur=2.35+1.14*rnd+deep*.72+abyss*.52;
      sweep(this.brownBuf,0,dur,135,248+96*rnd,119,.83,.145);
      sweep(this.pinkBuf,.12,dur*.84,215,585,206,1.24,.105);
      if(abyss>.1) sweep(this.brownBuf,.65,dur*.84,174,265,149,1.6,.093*abyss,true);
    } else if(kind==='eddy') {
      const dur=1.46+1.14*rnd;
      const pan=sweep(this.pinkBuf,0,dur,375,730+420*rnd,315,1.6,.087);
      // 浅水的短气泡随涡流移动，深处逐渐消失。
      const count=Math.round((3+rnd*4)*(1-deep));
      for(let i=0;i<count;i++) {
        const t=start+.08+Math.random()*dur*.74, o=ctx.createOscillator(), g=ctx.createGain();
        const hz=(208+Math.random()*342)*pitch;
        o.frequency.setValueAtTime(hz,t); o.frequency.exponentialRampToValueAtTime(hz*1.66,t+.053);
        this.env(g,t,.005,.018*vol,.004,.055);
        o.connect(g); g.connect(pan); o.start(t); o.stop(t+.09);
      }
    } else {
      const dur=1.6+1.2*rnd;
      sweep(this.pinkBuf,0,dur,670,1170+250*rnd,800,2.1,.059);
      sweep(this.pinkBuf,.26,dur*.71,930,1590,640,1.7,.033,true);
    }
  }
  setEnv(opts) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    this.ambGain.gain.setTargetAtTime(opts.amb, t, 0.5);
    this.surfGain.gain.setTargetAtTime(opts.surf * 0.05, t, 0.8);
    this.verbSend.gain.setTargetAtTime(opts.verb, t, 0.8);
    this.uwFilter.frequency.setTargetAtTime(opts.lp, t, 0.3);
    this.swimG.gain.setTargetAtTime(opts.swim * 0.06, t, 0.15);
    this.swimF.frequency.setTargetAtTime(250 + opts.swim * 500, t, 0.2);
  }
  scrape(amount) {
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    const g = Math.min(0.3, amount * 0.36);
    if (Math.abs(g - (this.scrapeLv || 0)) > 0.003) { this.scrapeLv = g; this.scrapeG.gain.setTargetAtTime(g, t, 0.09); }
    // 音色慢慢游移（以前每帧随机跳频，听起来像一阵阵急促的抽气声）
    this.scrapeFq = clamp((this.scrapeFq || 900) + (Math.random() - 0.5) * 60, 600, 1400);
    this.scrapeF.frequency.setTargetAtTime(this.scrapeFq, t, 0.3);
  }
  dpvSwitchClick(engage) {
    if (!this.ok || this.paused) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.005;
    // 磁吸扳机清脆咔哒声
    const n = this.noiseSrc(this.noiseBuf, false);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = engage ? 1650 : 1200; bp.Q.value = 3.2;
    const g = ctx.createGain(); this.env(g, t, 0.002, engage ? 0.11 : 0.06, 0.005, 0.025);
    n.connect(bp); bp.connect(g); g.connect(this.body); n.stop(t + 0.06);
    if (engage) {
      // 启动瞬间的低频扭矩脉冲
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(118, t + 0.11);
      const og = ctx.createGain(); this.env(og, t, 0.012, 0.16, 0.03, 0.09);
      o.connect(og); og.connect(this.body); o.start(t); o.stop(t + 0.16);
    }
  }
  dpv(thrust, speed = 0) {
    if (!this.ok || !this.dpvG) return;
    const t = this.ctx.currentTime;
    const v = clamp(Number.isFinite(thrust) ? thrust : 0, 0, 1);
    const sp = clamp(Number.isFinite(speed) ? speed / 2.8 : 0, 0, 1);
    const active = v > 0.1 && !this.paused;
    if (active !== this._dpvActive) {
      this._dpvActive = active;
      this.dpvSwitchClick(active);
    }
    const tc = v > 0.1 ? 0.09 : 0.18;
    this.dpvG.gain.setTargetAtTime(this.paused ? 0 : v * 0.28, t, tc);
    const f = 62 + v * 52 + sp * 14;
    this.dpvOsc.frequency.setTargetAtTime(f, t, tc);
    this.dpvOsc2.frequency.setTargetAtTime(f * 2, t, tc);
    this.dpvOsc3.frequency.setTargetAtTime(f * 4, t, tc);
    this.dpvLp.frequency.setTargetAtTime(280 + v * 560 + sp * 140, t, tc);
    this.dpvLfo.frequency.setTargetAtTime(14 + v * 14 + sp * 4, t, tc);
    this.dpvJetBp.frequency.setTargetAtTime(220 + v * 320 + sp * 90, t, tc);
    this.dpvCavBp.frequency.setTargetAtTime(750 + v * 650 + sp * 180, t, tc);
  }
  // 暂停：呼吸、心跳、摩擦、划水声都停下（已经排好的呼吸声也一起静音），只留一点点环境声
  setPaused(on) {
    this.paused = on;
    if (!this.ok) return;
    const t = this.ctx.currentTime;
    for (const [g, v] of [[this.body.gain, on ? 0 : SETTINGS.sfx], [this.sfx.gain, SETTINGS.sfx * (on ? 0.3 : 1)]]) {
      g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.setTargetAtTime(v, t, on ? 0.04 : 0.2);
    }
    if (on) {
      this.fishVoice?.gain.setTargetAtTime(0,t,.04);
      this.flowEvents.gain.setTargetAtTime(0,t,.04); this.flowActive=false;
      this.verbSend.gain.cancelScheduledValues(t); this.verbSend.gain.setTargetAtTime(0, t, 0.04);
      this.scrapeLv = 0; this.scrapeG.gain.setTargetAtTime(0, t, 0.04);
      this.swimG.gain.setTargetAtTime(0, t, 0.04);
      if (this.dpvG) { this.dpvG.gain.setTargetAtTime(0, t, 0.04); this._dpvActive = false; }
      if (this.tinG) this.tinG.gain.setTargetAtTime(0, t, 0.04);
      if (this.flowCh) for (const ch of this.flowCh) { ch.gain.gain.cancelScheduledValues(t); ch.gain.gain.setTargetAtTime(0, t, 0.05); }
    }
  }
  // ---- 呼吸 ----
  inhale(dur, strain, empty) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    // 供气阀“咔”
    const ck = this.noiseSrc(this.noiseBuf, false);
    const ckF = ctx.createBiquadFilter(); ckF.type = 'highpass'; ckF.frequency.value = 2500;
    const ckG = ctx.createGain(); this.env(ckG, t, 0.002, 0.08, 0.005, 0.03);
    ck.connect(ckF); ckF.connect(ckG); ckG.connect(this.body); ck.stop(t + 0.1);
    if (empty) {   // 吸不到气：短促、干涩
      const s = this.noiseSrc(this.noiseBuf, false);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 3;
      const g = ctx.createGain(); this.env(g, t, 0.05, 0.05, 0.1, 0.15);
      s.connect(f); f.connect(g); g.connect(this.body); s.stop(t + 0.5);
      return;
    }
    const s = this.noiseSrc(this.noiseBuf, false);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900 + strain * 1400; bp.Q.value = 0.8 + strain * 3;
    const g = ctx.createGain();
    const peak = 0.13 * (1 - strain * 0.4);
    this.env(g, t, dur * 0.25, peak, dur * 0.55, dur * 0.2);
    bp.frequency.setValueAtTime(1700 + strain * 1400, t);
    bp.frequency.linearRampToValueAtTime(2300 + strain * 1600, t + dur);
    s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(this.body);
    if (strain > 0.2) {   // 低压时呼吸阻力：颤动
      const lfo = ctx.createOscillator(); lfo.frequency.value = 18 + strain * 12;
      const lg = ctx.createGain(); lg.gain.value = peak * strain * 0.8;
      lfo.connect(lg); lg.connect(g.gain); lfo.start(t); lfo.stop(t + dur + 0.1);
    }
    s.stop(t + dur + 0.2);
  }
  exhale(dur, intensity) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    // 低频咕噜
    const s = this.noiseSrc(this.noiseBuf, false);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520;
    const g = ctx.createGain();
    this.env(g, t, 0.08, 0.32 * intensity, dur * 0.6, dur * 0.35);
    const am = ctx.createOscillator(); am.type = 'square'; am.frequency.value = 14 + Math.random() * 6;
    const amg = ctx.createGain(); amg.gain.value = 0.12 * intensity;
    am.connect(amg); amg.connect(g.gain);
    s.connect(lp); lp.connect(g); g.connect(this.body); g.connect(this.verbSend);
    am.start(t); am.stop(t + dur + 0.1); s.stop(t + dur + 0.2);
    // 气泡“啵”声
    const n = Math.floor(18 + dur * 22);
    for (let i = 0; i < n; i++) {
      const tt = t + Math.random() * dur * 0.95;
      const o = ctx.createOscillator(); o.type = 'sine';
      const f0 = 220 + Math.random() * 700;
      o.frequency.setValueAtTime(f0, tt); o.frequency.exponentialRampToValueAtTime(f0 * (1.6 + Math.random()), tt + 0.04);
      const og = ctx.createGain(); this.env(og, tt, 0.004, 0.05 * intensity * Math.random(), 0.005, 0.05);
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o.connect(og);
      if (pan) { pan.pan.value = (Math.random() < 0.5 ? -1 : 1) * (0.4 + Math.random() * 0.5); og.connect(pan); pan.connect(this.body); }
      else og.connect(this.body);
      o.start(tt); o.stop(tt + 0.12);
    }
  }
  heartbeat(vol, bpm = 90) {
    if (!this.ok || vol < 0.02) return;
    const ctx = this.ctx;
    const v = clamp(vol, 0, 1.15);
    const fast = clamp((bpm - 95) / 65, 0, 1);
    const dubGap = clamp(15 / Math.max(60, bpm), 0.105, 0.18);
    for (const [dt, a, fHi, fLo] of [[0, 1.0, 74, 34], [dubGap, 0.78, 64, 30]]) {
      const t = ctx.currentTime + 0.01 + dt;
      // 1) 深沉低频胸腔搏动（sub-bass）
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(fHi + fast * 10, t); o.frequency.exponentialRampToValueAtTime(fLo, t + 0.11);
      const g = ctx.createGain(); this.env(g, t, 0.006, (0.78 + fast * 0.35) * v * a, 0.018, 0.13);
      o.connect(g); g.connect(this.body); o.start(t); o.stop(t + 0.24);
      // 2) 中低频冲击泛音（在普通耳机/扬声器上也清晰有力，心率越快越明显）
      const o2 = ctx.createOscillator(); o2.type = 'triangle';
      o2.frequency.setValueAtTime(fHi * 2.05 + fast * 26, t); o2.frequency.exponentialRampToValueAtTime(fLo * 1.75, t + 0.08);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 210 + fast * 150;
      const g2 = ctx.createGain(); this.env(g2, t, 0.004, (0.36 + fast * 0.38) * v * a, 0.012, 0.09);
      o2.connect(lp); lp.connect(g2); g2.connect(this.body); o2.start(t); o2.stop(t + 0.18);
    }
    // 3) 心率很快时，增加耳畔动脉血液冲刷感（whoosh thump）
    if (fast > 0.25 && v > 0.35) {
      const t = ctx.currentTime + 0.01;
      const ns = this.noiseSrc(this.brownBuf, false);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 140 + fast * 90; bp.Q.value = 1.4;
      const ng = ctx.createGain(); this.env(ng, t, 0.015, 0.32 * fast * v, 0.03, 0.14);
      ns.connect(bp); bp.connect(ng); ng.connect(this.body); ns.stop(t + 0.25);
    }
  }
  hallDiscovery(large) {
    if (!this.ok || this.paused || !SETTINGS.sfx) return;
    if (!hallBuffer) { this.cave('rumble', 1.4); return; }
    // 素材自带长混响，只经过水下低通。大洞厅保留完整的低频冲击。
    const hit = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    hit.buffer = hallBuffer;
    gain.gain.value = large ? 1 : 0.74;
    hit.connect(gain); gain.connect(this.sfx);
    hit.start();
  }
  beep(freq = 2900, n = 1, vol = 0.06) {
    if (!this.ok) return;
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + 0.02 + i * 0.16;
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = freq;
      const g = ctx.createGain(); this.env(g, t, 0.004, vol, 0.07, 0.02);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3500;
      o.connect(f); f.connect(g); g.connect(this.body); o.start(t); o.stop(t + 0.12);
    }
  }
  click(vol = 0.1) {
    if (!this.ok || this.gear('button', clamp(vol/.1,.35,1.5))) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.005;
    const s = this.noiseSrc(this.noiseBuf, false);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 4;
    const g = ctx.createGain(); this.env(g, t, 0.001, vol, 0.005, 0.03);
    s.connect(f); f.connect(g); g.connect(this.body); s.stop(t + 0.08);
  }
  // 洞穴里随机的声音：岩石咔嗒、远处闷响、低沉吱嘎
  cave(kind, vol = 1) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (pan.pan) pan.pan.value = Math.random() * 2 - 1;
    pan.connect(this.sfx); pan.connect(this.verbSend);
    if (kind === 'tick') {
      for (let i = 0; i < 1 + (Math.random() * 3 | 0); i++) {
        const tt = t + i * (0.05 + Math.random() * 0.2);
        const s = this.noiseSrc(this.noiseBuf, false);
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 2500; f.Q.value = 8;
        const g = ctx.createGain(); this.env(g, tt, 0.001, 0.12 * vol, 0.004, 0.06);
        s.connect(f); f.connect(g); g.connect(pan); s.stop(tt + 0.1);
      }
    } else if (kind === 'rumble') {
      const s = this.noiseSrc(this.brownBuf, false);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 120;
      const g = ctx.createGain(); this.env(g, t, 0.8, 0.5 * vol, 1.2, 2.5);
      s.connect(f); f.connect(g); g.connect(pan); s.stop(t + 5);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(48, t); o.frequency.linearRampToValueAtTime(30, t + 4);
      const og = ctx.createGain(); this.env(og, t, 1, 0.12 * vol, 1, 2);
      o.connect(og); og.connect(pan); o.start(t); o.stop(t + 4.5);
    } else if (kind === 'creak') {
      const s = this.noiseSrc(this.noiseBuf, false);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 25;
      f.frequency.setValueAtTime(180 + Math.random() * 200, t); f.frequency.linearRampToValueAtTime(90 + Math.random() * 120, t + 1.6);
      const g = ctx.createGain(); this.env(g, t, 0.3, 0.5 * vol, 0.8, 0.8);
      s.connect(f); f.connect(g); g.connect(pan); s.stop(t + 2.2);
    }
  }
  lanternCall(direction, distance, size) {
    return this.playFishCall(direction, distance, size, false);
  }
  abyssCall(direction, distance, size) {
    return this.playFishCall(direction, distance, size, true);
  }
  // 两种鱼各自记住上一次的录音。深渊巨鱼发声时，附近的皱腮鲨暂时让出声场。
  playFishCall(direction, distance, size, giant) {
    const buffers = giant ? abyssBuffers : anglerBuffers;
    if (!this.ok || this.paused || !SETTINGS.sfx || !buffers.length) return 0;
    const ctx = this.ctx;
    if (!giant && ctx.currentTime < this.abyssUntil) return 0;
    const last = giant ? this.lastAbyssCall : this.lastCall;
    const choices = buffers.length > 1 ? buffers.filter(b => b !== last) : buffers;
    const source = ctx.createBufferSource();
    source.buffer = choices[Math.floor(Math.random() * choices.length)];
    source.playbackRate.value = clamp(1 - (size - 1) * .22, .92, 1.06);
    const duration = source.buffer.duration / source.playbackRate.value;
    if (giant) {
      this.lastAbyssCall = source.buffer;
      this.abyssUntil = ctx.currentTime + duration;
      this.fishVoice?.gain.setTargetAtTime(0, ctx.currentTime, .08);
    } else this.lastCall = source.buffer;
    // 远处仍保留可辨认的中频和底音量，让玩家先听见、再看见皱腮鲨。
    const far = giant ? smooth(8, 75, distance) : smooth(3, 55, distance);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lerp(2000, giant ? 480 : 850, far);
    const level = this.fishVoice = ctx.createGain();
    level.gain.value = giant ? .76 / (1 + distance * .033) : lerp(.46, .24, far);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (pan.pan) pan.pan.value = direction * .9;
    source.connect(lp); lp.connect(level); level.connect(pan); pan.connect(this.sfx);
    const echo = ctx.createGain();
    echo.gain.value = (giant ? .84 : .48) * SETTINGS.sfx;
    pan.connect(echo); echo.connect(this.verbSend);
    source.start();
    return duration;
  }
  // ---- 水面以上：风声、鸟鸣 ----
  startAir() {
    const ctx = this.ctx;
    const s = this.noiseSrc();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 380; bp.Q.value = 0.45;
    const s2 = this.noiseSrc();
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3500;
    this.leafG = ctx.createGain(); this.leafG.gain.value = 0.25;
    this.airG = ctx.createGain(); this.airG.gain.value = 0;
    s.connect(bp); bp.connect(this.airG); s2.connect(hp); hp.connect(this.leafG); this.leafG.connect(this.airG);
    this.airG.connect(this.body);
    this.birdT = 1.5; this.airLv = 0;
  }
  air(level, dt) {
    if (!this.ok) return;
    if (Math.abs(level - this.airLv) > 0.01) { this.airLv = level; this.airG.gain.setTargetAtTime(level * 0.045, this.ctx.currentTime, 0.35); }
    if (level > 0.5) {
      this.leafG.gain.setTargetAtTime(0.15 + 0.2 * Math.max(0, Math.sin(this.ctx.currentTime * 0.31) * Math.sin(this.ctx.currentTime * 0.17)), this.ctx.currentTime, 0.8);
      this.birdT -= dt;
      if (this.birdT <= 0) { this.bird(); this.birdT = 1.2 + Math.random() * 4.5; }
    }
  }
  bird() {
    const ctx = this.ctx, t0 = ctx.currentTime + 0.02;
    const n = 2 + ((Math.random() * 5) | 0), base = 2300 + Math.random() * 2300, kind = Math.random(), gap = 0.08 + Math.random() * 0.14;
    const out = ctx.createGain(); out.gain.value = 0.01 + Math.random() * 0.018;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; out.connect(p); p.connect(this.body); } else out.connect(this.body);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * gap, f0 = base * (1 + (Math.random() - 0.5) * 0.12);
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f0 * (kind < 0.5 ? 0.78 : 1.3), t);
      o.frequency.exponentialRampToValueAtTime(f0 * (kind < 0.5 ? 1.3 : 0.74), t + 0.06 + kind * 0.04);
      const g = ctx.createGain(); this.env(g, t, 0.006, 1, 0.02 + kind * 0.03, 0.05);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.2);
    }
  }
  // 头部破水而出：水声哗啦 + 喘一口气
  surfaceBreak() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const s = this.noiseSrc(this.noiseBuf, false);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.6;
    f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.35); f.frequency.exponentialRampToValueAtTime(900, t + 1.1);
    const g = ctx.createGain(); this.env(g, t, 0.03, 0.42, 0.12, 0.9);
    s.connect(f); f.connect(g); g.connect(this.body); s.stop(t + 1.5);
  }
  // 划水：小的水花声
  paddle(vol = 1) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const s = this.noiseSrc(this.noiseBuf, false);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.setValueAtTime(1600 + Math.random() * 800, t); f.frequency.exponentialRampToValueAtTime(600, t + 0.4);
    const g = ctx.createGain(); this.env(g, t, 0.04, 0.12 * vol, 0.05, 0.35);
    s.connect(f); f.connect(g); g.connect(this.body); s.stop(t + 0.8);
  }
  // 脚踩不锈钢梯级
  clank(vol = 1) {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    for (const [fr, v] of [[620, 1], [1480, 0.5], [2730, 0.25]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr * (0.97 + Math.random() * 0.06);
      const g = ctx.createGain(); this.env(g, t, 0.002, 0.03 * v * vol, 0.01, 0.35);
      o.connect(g); g.connect(this.body); o.start(t); o.stop(t + 0.5);
    }
    this.paddle(0.4 * vol);
  }
  splash() {
    if (!this.ok) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const s = this.noiseSrc(this.noiseBuf, false);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(5000, t); f.frequency.exponentialRampToValueAtTime(300, t + 1.6);
    const g = ctx.createGain(); this.env(g, t, 0.01, 0.5, 0.2, 1.6);
    s.connect(f); f.connect(g); g.connect(this.body); s.stop(t + 2.2);
    this.exhale(2.2, 1.4);
  }
}

// ---------- 内嵌音乐解码（加载阶段完成；手机上降到 24 kHz 以节省内存） ----------
const MUSIC_BUF = {};
let hallBuffer = null;
let anglerBuffers = [], abyssBuffers = [];
function b64ToArrayBuffer(str) {
  const bin = atob(str), n = bin.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}
let musicDecodeCtx = null;
function musicDecoder() {
  if (musicDecodeCtx) return musicDecodeCtx;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OAC) return null;
  for (const rate of [IS_TOUCH ? 24000 : 32000, 44100]) { try { musicDecodeCtx = new OAC(2, 1, rate); break; } catch (e) { /* 部分 Safari 限制采样率 */ } }
  return musicDecodeCtx;
}
async function decodeMusicTrack(k) {
  const url = typeof MUSIC_URLS !== 'undefined' && MUSIC_URLS[k];
  if (!url && !MUSIC_DATA[k]) return null;
  const ctx = musicDecoder(); if (!ctx) return null;
  try {
    let ab;
    if (url) {
      const res = await fetch(url);
      if (!res.ok) throw Error('HTTP '+res.status);
      ab = await res.arrayBuffer();
    } else ab = b64ToArrayBuffer(MUSIC_DATA[k]);
    return await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
  } catch (e) { console.warn('音乐解码失败：', k, e); return null; }
}
// 两版均预解码短音效。网页在需要播放时才取音乐，网络请求不会阻塞启动。
async function decodeMusic() {
  const decodeCalls = async keys => (await Promise.all(keys.map(decodeMusicTrack))).filter(Boolean);
  [hallBuffer, anglerBuffers, abyssBuffers] = await Promise.all([
    decodeMusicTrack('hall'),
    decodeCalls(['angler1', 'angler2', 'angler3']),
    decodeCalls(['abyss1', 'abyss2', 'abyss3', 'abyss4']),
  ]);
  if (typeof MUSIC_URLS !== 'undefined') return;
  for (const k of PRELOAD_MUSIC) { const b = await decodeMusicTrack(k); if (b) MUSIC_BUF[k] = b; }
  audio.musicSys?.refreshSource();
}
const musicPending = new Map();
function requestMusic(k) {
  if (typeof MUSIC_URLS === 'undefined' || MUSIC_BUF[k] || musicPending.has(k) ||
      SETTINGS.musicSource === 'synth' || !SETTINGS.music || !SETTINGS.master) return;
  musicPending.set(k, decodeMusicTrack(k).then(b=>{
    if (b) { MUSIC_BUF[k]=b; audio.musicSys?.refreshSource(); }
    else setTimeout(()=>musicPending.delete(k),30000);
  }));
}
let freeMusicP = null, freeMusicFailed = false;
function ensureFreeMusic() {
  if (!SETTINGS.music || !SETTINGS.master) return;
  if (MUSIC_BUF.free || freeMusicFailed) return Promise.resolve(MUSIC_BUF.free || null);
  if (!freeMusicP) freeMusicP = decodeMusicTrack('free').then(b => { freeMusicP = null; if (b) MUSIC_BUF.free = b; else freeMusicFailed = true; return b; });
  return freeMusicP;
}

// ---------- 音乐系统 ----------
// 循环曲目的文件 = [前奏 pre] + [循环体 len] + [循环体开头的复制 head]（MUSIC_LOOPS）；死亡段标记 once，只从头播一遍到原曲的自然收尾。
// 下一遍在本遍播到 pre+len 时以 offset=pre 起播：此刻两遍播放的是同一段音频，所以短交叉淡化就是无缝的，
// 而且与 MP3 解码是否裁掉编码前置延迟无关（两遍的偏移相同）。循环体已将末尾的延音和混响叠回起点。
// 内嵌曲目走 Web Audio（iOS 上 <audio> 的音量不可调）
const LOOP_XF = 0.3, LOOP_XF_DELAY = 0.08, LOOP_AHEAD = 1.2;
const MUSIC_GAIN = { menu: 0.76, calm: 0.9, tense: 0.9, death: 0.9, free: 0.9 };
const MUSIC_KEYS = Object.keys(MUSIC_GAIN);
const PRELOAD_MUSIC = MUSIC_KEYS.filter(k => k !== 'free');
function holdGain(param, t) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(t);
  else { const v = param.value; param.cancelScheduledValues(t); param.setValueAtTime(v, t); }
}
class MusicSystem {
  constructor(au) {
    this.au = au;
    this.ctx = au.ctx;
    this.tension = 0; this.dangerHold = 0; this.mode = 'calm'; this.dead = false; this.started = false; this.free = false;
    this.useFile = { menu: false, calm: false, tense: false, death: false, free: false };
    this.fileGain = {}; this.srcs = { menu: [], calm: [], tense: [], death: [], free: [] };
    this.nextLoop = { menu: 0, calm: 0, tense: 0, death: 0, free: 0 }; this.idleT = { calm: 0, tense: 0 };
    this.cur = { menu: null, calm: null, tense: null, death: null, free: null };   // 最近排下的一遍 { t0, off }，用来推算播放位置
    this.resume = { calm: 0, tense: 0, free: 0 }; this.stopAt = { calm: -1e9, tense: -1e9, free: -1e9 };
    for (const k of MUSIC_KEYS) { const g = this.ctx.createGain(); g.gain.value = 0; g.connect(au.music); this.fileGain[k] = g; }
    this.synthCalm = this.ctx.createGain(); this.synthCalm.gain.value = 0;
    this.synthTense = this.ctx.createGain(); this.synthTense.gain.value = 0;
    this.synthDeath = this.ctx.createGain(); this.synthDeath.gain.value = 0;
    for (const g of [this.synthCalm, this.synthTense, this.synthDeath]) { g.connect(au.music); g.connect(au.musicVerb); }
    this.nextCalm = 0; this.nextTense = 0; this.nextDeath = 0; this.chord = 0;
    this.refreshSource();
  }
  refreshSource() {
    const on = SETTINGS.musicSource !== 'synth';
    for (const k of PRELOAD_MUSIC) this.useFile[k] = on && !!MUSIC_BUF[k];
    const n = PRELOAD_MUSIC.filter(k => this.useFile[k]).length;
    this.status = on && typeof MUSIC_URLS !== 'undefined' ? '内置曲目（按需加载）' : n === PRELOAD_MUSIC.length ? '内置曲目' : n > 0 ? `内置曲目 ${n}/${PRELOAD_MUSIC.length}（其余为合成）` : '程序合成';
  }
  get files() { return MUSIC_BUF; }
  applyVolume() { /* 音量由 au.music 总线控制 */ }
  loopInfo(k) {
    if (typeof MUSIC_LOOPS !== 'undefined' && MUSIC_LOOPS[k]) return MUSIC_LOOPS[k];
    const b = MUSIC_BUF[k];
    return { pre: 0, len: Math.max(1, (b ? b.duration : 10) - LOOP_XF - LOOP_XF_DELAY - 0.2), head: LOOP_XF + LOOP_XF_DELAY + 0.2 };
  }
  // 播放一遍：从文件 off 秒处开始，播到循环体末尾（pre+len）时由 tick() 接力排下一遍（offset=pre）。
  // fade 为数字：淡入秒数；fade === 'xf'：作为接力的下一遍，与上一遍做互补的线性交叉淡化（两遍内容相同，总量恒定）
  playLoop(k, t, off, fade) {
    const buf = MUSIC_BUF[k]; if (!buf) return;
    const lp = this.loopInfo(k);
    const now = this.ctx.currentTime;
    const t0 = Math.max(t, now + 0.02);
    if (!(off >= 0) || off > lp.pre + lp.len - 2) off = Math.min(lp.pre, Math.max(0, off || 0));
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain();
    const end = t0 + lp.pre + lp.len - off;            // 下一遍的起播时刻
    const xs = end + LOOP_XF_DELAY, xe = xs + LOOP_XF;
    if (fade === 'xf') {
      g.gain.setValueAtTime(0, t0); g.gain.setValueAtTime(0, t0 + LOOP_XF_DELAY);
      g.gain.linearRampToValueAtTime(1, t0 + LOOP_XF_DELAY + LOOP_XF);
    } else if (fade > 0) {
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(1, t0 + fade);
    } else g.gain.setValueAtTime(1, t0);
    g.gain.setValueAtTime(1, xs); g.gain.linearRampToValueAtTime(0, xe);
    src.connect(g); g.connect(this.fileGain[k]);
    src.start(t0, off); src.stop(xe + 0.05);
    const list = this.srcs[k]; list.push(src);
    src.onended = () => { const i = list.indexOf(src); if (i >= 0) list.splice(i, 1); };
    this.cur[k] = { t0, off, chain: fade === 'xf' };
    this.nextLoop[k] = end;
  }
  // 只播一遍（死亡）：从头放到文件结尾（原曲自然淡出），不排接力
  playOnce(k, t, fade) {
    const buf = MUSIC_BUF[k]; if (!buf) return;
    const t0 = Math.max(t, this.ctx.currentTime + 0.02);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const g = this.ctx.createGain();
    if (fade > 0) { g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(1, t0 + fade); }
    else g.gain.setValueAtTime(1, t0);
    src.connect(g); g.connect(this.fileGain[k]);
    src.start(t0, 0);
    const list = this.srcs[k]; list.push(src);
    src.onended = () => { const i = list.indexOf(src); if (i >= 0) list.splice(i, 1); };
    this.cur[k] = { t0, off: 0, chain: false };
    this.nextLoop[k] = 0;
  }
  // 当前播放位置（文件内秒数，已折回循环体内）
  pos(k) {
    const c = this.cur[k]; if (!c) return 0;
    const lp = this.loopInfo(k);
    let p = c.off + (this.ctx.currentTime - c.t0);
    if (p < c.off) p = c.chain ? lp.pre + lp.len - (c.t0 - this.ctx.currentTime) : c.off;   // 接力的下一遍还没开始：仍在上一遍的结尾
    if (p >= lp.pre + lp.len) p = lp.pre + ((p - lp.pre) % lp.len);
    return Math.max(0, p);
  }
  // 游戏帧或暂停计时器调用：给正在播放的曲目接力排下一遍
  tick() {
    const now = this.ctx.currentTime;
    for (const k of MUSIC_KEYS) {
      const nl = this.nextLoop[k];
      if (!nl || now + LOOP_AHEAD < nl) continue;
      if (now + 0.03 <= nl) this.playLoop(k, nl, this.loopInfo(k).pre, 'xf');
      else this.playLoop(k, now + 0.03, this.loopInfo(k).pre, 0.6);   // 错过了接力点（主线程卡顿过久）：从循环体开头淡入
    }
    if (this.dead && !this.useFile.death) {
      this.synthDeath.gain.setTargetAtTime(0.9, now, 0.4);
      if (this.nextDeath > 0 && now + 0.3 > this.nextDeath) this.scheduleDeath(Math.max(now, this.nextDeath));
    }
  }
  // 平静曲目：同一次下潜里从上次停下的位置接着放；紧张曲目：25 秒内再次触发也接着放，否则从前奏（鼓点进入前）开始
  startTrack(k, now) {
    const lp = this.loopInfo(k);
    let off = 0, fade = 0.4;
    if (k === 'calm' && this.resume.calm > 0) { off = this.resume.calm; fade = 2.0; }
    else if (k === 'tense' && now - this.stopAt.tense < 25 && this.resume.tense > lp.pre) { off = this.resume.tense; fade = 1.0; }
    holdGain(this.fileGain[k].gain, now);
    this.playLoop(k, now + 0.03, off, fade);
  }
  stopFile(k, fade = 0.8) {
    const now = this.ctx.currentTime;
    if (this.cur[k] && k in this.resume) { this.resume[k] = this.pos(k); this.stopAt[k] = now; }
    this.cur[k] = null;
    holdGain(this.fileGain[k].gain, now);
    this.fileGain[k].gain.setTargetAtTime(0, now, fade / 4);
    for (const s of this.srcs[k]) { try { s.stop(now + fade); } catch (e) {} }
    this.srcs[k] = [];
    this.nextLoop[k] = 0;
    if (k in this.idleT) this.idleT[k] = 0;
  }
  // 主菜单有独立曲目，离开时淡出，不影响水下曲目的续播位置。
  startMenu() {
    if (this.menu) return;
    this.menu = true; this.started = false; this.free = false; this.dead = false; this.tension = 0; this.mode = 'menu';
    for (const k of ['tense', 'death', 'free']) if (this.nextLoop[k] || this.srcs[k].length) this.stopFile(k, 1.2);
    if (this.nextLoop.calm) this.stopFile('calm', 0.6);
    const now = this.ctx.currentTime;
    this.synthTense.gain.setTargetAtTime(0, now, 0.4); this.synthDeath.gain.setTargetAtTime(0, now, 0.4);
  }
  updateMenu() {
    if (!this.menu) return;
    requestMusic('menu');
    const now = this.ctx.currentTime;
    const file = SETTINGS.musicSource !== 'synth' && !!MUSIC_BUF.menu;
    if (file) {
      if (!this.nextLoop.menu) { holdGain(this.fileGain.menu.gain, now); this.playLoop('menu', now + 0.03, 0, 1.2); }
      this.fileGain.menu.gain.setTargetAtTime(MUSIC_GAIN.menu, now, 0.4);
    } else if (this.nextLoop.menu) this.stopFile('menu');
    this.synthCalm.gain.setTargetAtTime(file ? 0 : 0.8, now, 0.5);
    if (!file && now + 0.3 > this.nextCalm) this.scheduleCalm(Math.max(now, this.nextCalm));
  }
  stopMenu(fade = 1.5) {
    if (!this.menu) return;
    this.menu = false;
    if (this.nextLoop.menu) this.stopFile('menu', fade);
    this.synthCalm.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3);
  }
  start() {
    this.stopMenu();
    if (this.free || this.nextLoop.free) { this.free = false; this.stopFile('free', 1.0); }
    this.started = true; this.tension = 0; this.dangerHold = 0; this.mode = 'calm'; this.refreshSource();
    // 入水过场就开始取曲，突发险情时不用等第一声鼓下载。
    requestMusic('calm');
    requestMusic('tense');
    this.resume.calm = 0; this.resume.tense = 0; this.stopAt.calm = this.stopAt.tense = -1e9;   // 每次下潜都从平静段的开头放起
  }
  stopAll() {
    this.started = false; this.free = false; this.menu = false;
    for (const k of MUSIC_KEYS) this.stopFile(k);
    for (const g of [this.synthCalm, this.synthTense]) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    delete MUSIC_BUF.free;   // 离开自由观察模式后释放解码好的大缓冲（正在淡出的音源仍持有引用，放完后回收）
  }
  // 自由观察模式：单独一段配乐，无限循环，不受紧张度影响；曲目在进入时才解码
  startFree() {
    this.stopMenu();
    this.started = true; this.free = true; this.dead = false; this.tension = 0; this.mode = 'free';
    this.resume.free = 0; this.stopAt.free = -1e9;
    for (const k of ['calm', 'tense', 'death']) if (this.nextLoop[k]) this.stopFile(k, 1.2);
    this.synthDeath.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5);
    if (SETTINGS.musicSource !== 'synth') ensureFreeMusic();
  }
  updateFree() {
    const now = this.ctx.currentTime;
    const want = SETTINGS.musicSource !== 'synth';
    if (want && !MUSIC_BUF.free) ensureFreeMusic();          // 还在解码（通常不到半秒）：解码完成后的那一帧开始播放
    this.useFile.free = want && !!MUSIC_BUF.free;
    if (this.useFile.free) {
      if (!this.nextLoop.free) {
        holdGain(this.fileGain.free.gain, now);
        this.playLoop('free', now + 0.03, this.resume.free || 0, this.resume.free ? 1.5 : 2.5);
      }
      this.fileGain.free.gain.setTargetAtTime(MUSIC_GAIN.free, now, 0.35);
    } else if (this.nextLoop.free) this.stopFile('free');
    // 设置成「程序合成」或解码失败：改放合成的平静音乐
    const synth = !want || freeMusicFailed;
    this.synthCalm.gain.setTargetAtTime(synth ? 0.9 : 0, now, 0.5);
    this.synthTense.gain.setTargetAtTime(0, now, 0.5);
    if (synth && now + 0.3 > this.nextCalm) this.scheduleCalm(Math.max(now, this.nextCalm));
  }
  // 死亡：紧张/平静淡出，死亡段只播一遍，放完就是原曲的自然收尾，不循环
  death() {
    this.dead = true; this.mode = 'death';
    this.stopFile('calm', 2.5); this.stopFile('tense', 1.5);
    if (this.useFile.death) {
      const now = this.ctx.currentTime;
      if (this.srcs.death.length) this.stopFile('death', 0.1);
      holdGain(this.fileGain.death.gain, now);
      this.fileGain.death.gain.setValueAtTime(MUSIC_GAIN.death, now + 0.02);
      if (this.loopInfo('death').once) this.playOnce('death', now + 0.05, 0.35);
      else this.playLoop('death', now + 0.05, 0, 0.35);
    } else this.nextDeath = this.ctx.currentTime + 0.5;
  }
  revive() {
    this.dead = false; this.tension = 0; this.mode = 'calm';
    this.stopFile('death', 1.5);
    this.synthDeath.gain.setTargetAtTime(0, this.ctx.currentTime, 1);
  }
  update(dt, danger, active) {
    if (!this.started) return;
    if (this.free) { this.updateFree(); return; }
    // 明确的险情即使很短也能听完开头的鼓句。解除后留四秒，再慢慢交还给平静曲。
    if (danger) this.dangerHold = 4;
    else this.dangerHold = Math.max(0, this.dangerHold - dt);
    this.tension = clamp(this.tension + (this.dangerHold > 0 ? dt / 1.2 : -dt / 4), 0, 1);
    if (!this.dead) {
      requestMusic('calm');
      requestMusic('tense');  // 入水时静音或加载失败后，仍可补取
      // 死亡音乐只有一次起播机会，入水时预取，避免结算时等待网络。
      requestMusic('death');
    }
    // 两首曲子只在交接时等功率混合，避免险情持续时一直叠放。
    const mix = smooth(0, 1, this.tension);
    const calmW = this.dead ? 0 : Math.cos(mix * Math.PI / 2) * (active ? 1 : 0.6);
    const tenseW = this.dead ? 0 : Math.sin(mix * Math.PI / 2) * (active ? 1 : 0);
    this.mode = this.dead ? 'death' : (mix >= 0.5 ? 'tense' : 'calm');
    const now = this.ctx.currentTime;
    // 内嵌曲目：按需启动；静默一段时间后释放（记住位置，下次接着放）
    for (const [k, w] of [['calm', calmW], ['tense', tenseW]]) {
      if (this.useFile[k] && !this.dead) {
        if (w > 0.015) {
          this.idleT[k] = 0;
          if (!this.nextLoop[k]) this.startTrack(k, now);
          this.fileGain[k].gain.setTargetAtTime(w * MUSIC_GAIN[k], now, 0.35);
        } else {
          this.fileGain[k].gain.setTargetAtTime(0, now, 0.35);
          if (this.nextLoop[k]) {
            this.idleT[k] += dt;
            if (this.idleT[k] > (k === 'calm' ? 6.0 : 3.0)) this.stopFile(k, 0.4);
          }
        }
      } else if (this.nextLoop[k]) this.stopFile(k);
    }
    this.synthCalm.gain.setTargetAtTime(this.useFile.calm ? 0 : calmW * 0.9, now, 0.5);
    this.synthTense.gain.setTargetAtTime(this.useFile.tense ? 0 : tenseW * 0.9, now, 0.5);
    // 合成音乐调度（提前 0.3 秒排程；死亡段在 tick() 里）
    if (!this.useFile.calm && calmW > 0.01 && now + 0.3 > this.nextCalm) this.scheduleCalm(Math.max(now, this.nextCalm));
    if (!this.useFile.tense && tenseW > 0.01 && now + 0.3 > this.nextTense) this.scheduleTense(Math.max(now, this.nextTense));
  }
  voice(dest, freq, t, dur, type = 'sawtooth', vol = 0.05, cutoff = 900, detune = 7) {
    const ctx = this.ctx;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff * 0.6, t); f.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.5); f.frequency.linearRampToValueAtTime(cutoff * 0.5, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.35); g.gain.linearRampToValueAtTime(vol * 0.8, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const d of [-detune, detune]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = d;
      o.connect(f); o.start(t); o.stop(t + dur + 0.05);
    }
    f.connect(g); g.connect(dest);
  }
  bell(dest, freq, t, vol = 0.05) {
    const ctx = this.ctx;
    for (const [m, a, d] of [[1, 1, 3.5], [2.76, 0.4, 1.8], [5.4, 0.15, 0.9]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq * m;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.1);
    }
  }
  scheduleCalm(t) {
    const prog = [[50, 57, 64, 69], [46, 53, 62, 65], [41, 53, 60, 64], [48, 55, 62, 67], [45, 52, 60, 64], [43, 50, 58, 65]];
    const ch = prog[this.chord++ % prog.length];
    const dur = 9;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    for (const m of ch) this.voice(this.synthCalm, mtof(m), t, dur + 2, m < 48 ? 'triangle' : 'sawtooth', m < 48 ? 0.05 : 0.018, 750);
    const scale = [62, 64, 65, 69, 72, 74, 76, 81];
    const nb = 1 + (Math.random() * 3 | 0);
    for (let i = 0; i < nb; i++) this.bell(this.synthCalm, mtof(scale[Math.random() * scale.length | 0]), t + 1 + Math.random() * (dur - 2), 0.025);
    this.nextCalm = t + dur;
  }
  scheduleTense(t) {
    const ctx = this.ctx, dur = 6;
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    this.voice(this.synthTense, mtof(26), t, dur + 1.5, 'sawtooth', 0.06, 160, 4);
    this.voice(this.synthTense, mtof(38), t, dur + 1.5, 'sine', 0.06, 400, 2);
    const cl = [[62, 63], [61, 67], [63, 68], [60, 66]][Math.random() * 4 | 0];
    for (const m of cl) this.voice(this.synthTense, mtof(m), t + 0.5, dur, 'sawtooth', 0.012, 1100, 14);
    // 低沉打击
    for (let k = 0; k < 2; k++) {
      if (Math.random() < 0.6) {
        const tt = t + 0.4 + k * 3 + Math.random() * 0.4;
        const o = ctx.createOscillator(); o.frequency.setValueAtTime(70, tt); o.frequency.exponentialRampToValueAtTime(32, tt + 0.6);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.22, tt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, tt + 1.4);
        o.connect(g); g.connect(this.synthTense); o.start(tt); o.stop(tt + 1.5);
      }
    }
    // 金属摩擦高音
    if (Math.random() < 0.5) {
      const tt = t + Math.random() * 3;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1300 + Math.random() * 900;
      const m = ctx.createOscillator(); m.frequency.value = 5 + Math.random() * 4;
      const mg = ctx.createGain(); mg.gain.value = 30; m.connect(mg); mg.connect(o.frequency);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(0.012, tt + 1.5); g.gain.linearRampToValueAtTime(0.0001, tt + 3.5);
      o.connect(g); g.connect(this.synthTense); o.start(tt); m.start(tt); o.stop(tt + 3.6); m.stop(tt + 3.6);
    }
    this.nextTense = t + dur;
  }
  scheduleDeath(t) {
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const prog = [[45, 57, 60, 64], [41, 53, 57, 60], [38, 50, 53, 57], [40, 52, 56, 59], [33, 45, 52, 57]];
    let tt = t;
    prog.forEach((ch, i) => {
      for (const m of ch) this.voice(this.synthDeath, mtof(m), tt, 4.6, 'sawtooth', m < 48 ? 0.04 : 0.016, 650, 9);
      this.bell(this.synthDeath, mtof(ch[3] + 12), tt + 0.2, 0.03);
      tt += 4;
    });
    this.nextDeath = 0;
  }
}
const audio = new AudioEngine();
