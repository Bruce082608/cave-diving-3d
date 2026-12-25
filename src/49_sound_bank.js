// =====================================================================
//  提前合成的音效素材
//  混响、底噪这些素材要逐个采样算出来，合计一两百毫秒。以前在玩家头一次点击（往往就是起跳）时才算，画面会顿一下。
//  现在载入时就在后台线程里算好，用到时直接拷进声卡缓冲。没赶上或采样率不符时，照旧当场算。
// =====================================================================
const SOUND_MAKERS = {
  impulse(rate, sec, decay) {
    const len = Math.floor(rate * sec);
    return [0, 1].map(() => {
      const d = new Float32Array(len);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18;
        d[i] = lp * Math.pow(1 - i / len, decay) * (i < 300 ? i / 300 : 1);
      }
      return d;
    });
  },
  noise(rate, sec) {
    const d = new Float32Array(rate * sec);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return [d];
  },
  pink(rate, sec) {
    const d = new Float32Array(rate * sec);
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
    return [d];
  },
  brown(rate, sec) {
    const d = new Float32Array(rate * sec);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    return [d];
  },
};
const SoundBank = (() => {
  const plan = {
    verb: ['impulse', 3.6, 2.2], musicVerb: ['impulse', 5, 2.6], noise: ['noise', 4], pink: ['pink', 6], brown: ['brown', 6],
  }, ready = new Map();
  let rate = 0;
  function start() {
    // 素材要按声卡的采样率算。开一个不出声的问一下就关掉
    try { const probe = new (window.AudioContext || window.webkitAudioContext)(); rate = probe.sampleRate; probe.close(); } catch (e) { rate = 48000; }
    try {
      const makers = Object.entries(SOUND_MAKERS).map(([k, f]) => JSON.stringify(k) + ':' + f.toString().replace(/^(?!function)\w+/, 'function')).join(',');
      const url = URL.createObjectURL(new Blob([`const M={${makers}};onmessage=e=>{const {rate,plan}=e.data;for(const [k,[f,...a]] of Object.entries(plan)){const c=M[f](rate,...a);postMessage([k,c],c.map(x=>x.buffer))}close()}`], { type: 'text/javascript' }));
      const worker = new Worker(url);
      worker.onmessage = e => ready.set(e.data[0], e.data[1]);
      worker.onerror = e => console.warn('音效没能在后台合成，将在用到时合成', e.message);
      worker.postMessage({ rate, plan });
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) { console.warn('音效没能在后台合成，将在用到时合成', e); }
  }
  // 取一份素材，拷进声卡缓冲
  function take(ctx, key) {
    const real = ctx.sampleRate, [maker, ...args] = plan[key];
    const channels = real === rate && ready.get(key) || SOUND_MAKERS[maker](real, ...args);
    ready.delete(key);
    const buffer = ctx.createBuffer(channels.length, channels[0].length, real);
    channels.forEach((d, i) => buffer.copyToChannel(d, i));
    return buffer;
  }
  return { plan, start, take, get size() { return ready.size; } };
})();
