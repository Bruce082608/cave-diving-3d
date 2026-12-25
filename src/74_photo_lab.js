// =====================================================================
//  图鉴照片
//  以前拍照时把整张画面抄到二维画布再压缩，每发现一种生物，画面就顿三四十毫秒。
//  现在分三步，都不等：显卡上把画面缩小，过几帧读回来，交给后台线程压成 webp。
// =====================================================================
const PhotoLab = (() => {
  const W = 336, H = 189, LIMIT = 9000, STEPS = [4, 2, 1], jobs = new Map();
  let gl = null, steps = null, worker = null, serial = 0;
  const work = `onmessage=async e=>{const {id,data,w,h,limit}=e.data;let url=null;try{
    const px=new Uint8ClampedArray(data),flip=new Uint8ClampedArray(px.length),row=w*4;for(let y=0;y<h;y++)flip.set(px.subarray((h-1-y)*row,(h-y)*row),y*row);for(let i=3;i<flip.length;i+=4)flip[i]=255;
    const c=new OffscreenCanvas(w,h);c.getContext('2d').putImageData(new ImageData(flip,w,h),0,0);
    for(const q of [.76,.52,.3]){const b=await c.convertToBlob({type:'image/webp',quality:q});if(b.type!=='image/webp')break;const s=new FileReaderSync().readAsDataURL(b);if(s.length<=limit){url=s;break}}
  }catch(err){}postMessage([id,url])}`;
  function prepare() {
    gl = renderer.getContext();
    worker = new Worker(URL.createObjectURL(new Blob([work], { type: 'text/javascript' })));
    worker.onmessage = e => { const done = jobs.get(e.data[0]); jobs.delete(e.data[0]); if (e.data[1]) done?.(e.data[1]); };
    // 逐级减半缩小，比一步缩到底细腻
    steps = STEPS.map(k => {
      const fbo = gl.createFramebuffer(), rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, W * k, H * k); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      return { fbo, w: W * k, h: H * k };
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // 须在一帧画完、还没交给浏览器之前调用。照片压好后交给 done，拍不成就不调用
  function take(done) {
    try {
      renderer.setRenderTarget(null);      // 下面直接操作帧缓冲，用完还原成此刻的状态
      if (!worker) prepare();
      const sw = renderer.domElement.width, sh = renderer.domElement.height;
      const cw = Math.min(sw, sh * 16 / 9) * .72, ch = cw * 9 / 16, x = Math.round((sw - cw) / 2), y = Math.round((sh - ch) / 2);
      let from = null, box = [x, y, Math.round(x + cw), Math.round(y + ch)];
      for (const s of steps) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, s.fbo);
        gl.blitFramebuffer(...box, 0, 0, s.w, s.h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
        from = s.fbo; box = [0, 0, s.w, s.h];
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
      const size = W * H * 4, pbo = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
      let tries = 0;
      const poll = () => {
        if (gl.isContextLost()) return;
        if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED && ++tries < 200) return void setTimeout(poll, 16);
        const data = new Uint8Array(size);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteBuffer(pbo); gl.deleteSync(sync);
        const id = ++serial; jobs.set(id, done);
        worker.postMessage({ id, data: data.buffer, w: W, h: H, limit: LIMIT }, [data.buffer]);
      };
      setTimeout(poll, 30);
    } catch (e) { console.warn('图鉴照片未能保存', e); }
  }
  return { take };
})();
