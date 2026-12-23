// =====================================================================
//  手动切换画质
//  换档要重新编译大半着色器，第一次可能要好几秒。先把提示画上屏，再让显卡在后台编译，
//  编译好了才换分辨率、画新的一帧。提示的动画只用 transform 和 opacity，主线程忙的时候照样转。
// =====================================================================
const QualitySwitch = (() => {
  const box = document.createElement('dialog'), LIMIT = 90000;
  let busy = false, applied = null;
  box.id = 'qualitySwitch';
  box.setAttribute('closedby', 'none');
  box.setAttribute('aria-labelledby', 'qsTitle');
  box.innerHTML = '<div class="qsDial" aria-hidden="true"><i></i></div><div class="qsText"><h2 id="qsTitle" role="status"></h2>'
    + '<p>首次切换到这一档需要几秒，请稍候。</p><div class="qsBar" aria-hidden="true"><i></i></div></div>';
  box.oncancel = e => e.preventDefault();
  document.body.append(box);
  const fill = box.querySelector('.qsBar i');
  // 切换期间不让按键落到设置页和游戏里；松开按键照常放行
  addEventListener('keydown', e => { if (busy) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  const wait = ms => new Promise(r => setTimeout(r, ms));
  // 等浏览器真的把提示画出来。标签页在后台时没有动画帧，靠计时器继续
  const painted = () => Promise.race([new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))), wait(300)]);
  const progress = k => { fill.style.transform = `scaleX(${clamp(k, 0, 1).toFixed(3)})`; };

  // 同一材质按着色器变体各取一个物体就够，不用把几千个物体都过一遍
  function samples(root, skip) {
    const seen = new Set(), out = [];
    const visit = o => {
      if (o === skip) return;
      for (const m of o.material ? [].concat(o.material) : []) {
        const a = o.geometry?.attributes || {}, morph = o.geometry?.morphAttributes || {};
        const key = [m.uuid, o.isInstancedMesh ? 1 : 0, o.instanceColor ? 1 : 0, o.isSkinnedMesh ? 1 : 0, a.tangent ? 1 : 0, a.color?.itemSize || 0,
          a.uv1 ? 1 : 0, o.isPoints ? 1 : 0, Object.keys(morph).join('+')].join();
        if (!seen.has(key)) { seen.add(key); out.push(o); }
      }
      o.children.forEach(visit);
    };
    visit(root);
    return out;
  }
  // 分小批提交，每批之间让出主线程
  async function submit(list, cam, lights, layer, done) {
    for (let i = 0; i < list.length;) {
      const t = performance.now(), mask = cam.layers.mask;
      cam.layers.set(layer);
      try {
        while (i < list.length && performance.now() - t < 10) {
          const o = list[i++];
          renderer.compile({ traverse: f => f(o), traverseVisible() {} }, cam, lights);
        }
      } finally { cam.layers.mask = mask; }
      done(i / list.length);
      await wait(0);
    }
  }
  async function prepare() {
    const until = performance.now() + LIMIT, lost = () => renderer.getContext().isContextLost() || performance.now() > until;
    refreshQualityDefines();
    flashlight.castShadow = renderer.shadowMap.enabled = Q().shadow > 0;
    OpenSky.retune();
    await submit(samples(scene, camera), camera, scene, 0, k => progress(k * .12));
    await submit(samples(camera), camera, post.gearScene, 1, k => progress(.12 + k * .03));
    const fx = new THREE.Scene();
    fx.add(new THREE.Mesh(post.quad.geometry, post.mScat));
    await submit(fx.children, post.cam, fx, 0, () => {});
    let left = renderer.info.programs.filter(p => !p.isReady());
    const total = left.length;
    while (left.length && !lost()) {
      await wait(30);
      left = left.filter(p => !p.isReady());
      progress(.15 + .75 * (1 - left.length / total));
    }
    // 第一次用到某个程序时浏览器要逐个查询它的参数，也分批做完
    for (const p of [...renderer.info.programs]) {
      if (lost()) break;
      const t = performance.now(); p.getUniforms();
      if (performance.now() - t > 4) await wait(0);
    }
  }
  function draw() {
    adaptive.apply(0);
    if (game.paused || game.state === 'dead') post.render(scene, camera);
    else {
      // 主菜单的画面是现成的，不会用到洞里的着色器；趁提示还在，把水下的一帧也先画掉
      if (game.state === 'menu') warmDiveFrame();
      frame(1 / 60);
    }
  }
  async function run() {
    if (busy || applied === SETTINGS.quality) return;
    busy = true;
    box.querySelector('h2').textContent = `正在切换到「${Q().label}」画质`;
    progress(0);
    box.showModal();
    syncIdleMusic();
    const t = performance.now();
    try {
      await painted();
      while (applied !== SETTINGS.quality) {
        applied = SETTINGS.quality;
        await prepare();
        draw();
      }
      progress(1);
      await painted();
      await wait(Math.max(0, 450 - (performance.now() - t)));      // 换得快时也看得清提示，不会一闪而过
    } catch (e) {
      console.error('切换画质', e);
      adaptive.apply(0);
    } finally {
      busy = false;
      box.close();
      syncIdleMusic();
      resetFrameTiming();
      requestGameFrame();
    }
  }
  applied = SETTINGS.quality;
  return { run, get busy() { return busy; } };
})();
