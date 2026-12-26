// 预告页的六张实景：在真实游戏里取景，不带界面、手和面镜边框，存成 assets/menu/region-<名字>.webp。
// node ocean/tools/teaser.cjs [只拍这几张…]。加 preview=目录 时只存 png 到那里，不改素材
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), {execFileSync} = require('child_process'), {pathToFileURL} = require('url');
const args = process.argv.slice(2), dir = args.find(a => a.startsWith('preview='))?.slice(8), only = args.filter(a => !a.includes('='));
// [x, y, z, 水平角度, 俯仰角度, 钟点, 视场, 等多少秒让鱼群就位]
const VIEWS = {
  coast: [1090, 4.5, 1025, 62, 2.5, 16.4, 74, 1],
  reef: [-842, -14.6, -352, 62, -9, 11.4, 76, 9],
  wall: [404, -15, 672, 62, -14, 11.6, 80, 6],
  pot: [-636, -34, -806, 130, 14, 11.9, 80, 4],
  cave: [1062, -2.4, -1000, 6, 10, 11.6, 74, 2],
  deep: [908, -13.5, 262, 38, -6, 11.6, 76, 9],
};
(async () => {
  const b = await puppeteer.launch({channel: 'chrome', args: ['--use-angle=d3d11', '--force_high_performance_gpu', '--allow-file-access-from-files', '--mute-audio']});
  try {
    const p = await b.newPage(); await p.setViewport({width: 1600, height: 900});
    p.on('pageerror', e => console.log('页面错误', e.message.split('\n')[0]));
    await p.evaluateOnNewDocument(q => { localStorage.setItem('wuguang_cave_settings_v1', JSON.stringify({quality: q, qualityAuto: false, qualityV2: true, adaptive: false})); localStorage.setItem('cave.updates.read', '9999'); }, process.env.Q || 'high');
    const u = pathToFileURL(path.join(__dirname, '../../洞穴潜水-本地版.html')); u.search = '?debug&sea=1&seed=2617'; await p.goto(u.href);
    await p.waitForFunction(() => document.querySelector('#loading').classList.contains('hidden'), {timeout: 90000});
    await p.addStyleTag({content: 'body>*:not(canvas):not(#wrap){visibility:hidden!important}#hud,#menu,#toasts,#achievementNotices,#mobileUI,#touchUI{display:none!important}'});
    for (const [name, [x, y, z, yaw, pitch, clock, fov, wait]] of Object.entries(VIEWS)) {
      if (only.length && !only.includes(name)) continue;
      if (y < 0 && await p.evaluate(() => __G.state !== 'diving')) { await p.evaluate(l => { l.forEach(i => __G.achievements.add(i)); __dbg.SeaMain.startObservation(0); }, ['homeWater','firstLight','reelReturn','expedition','crossing','grottoReturn','deepReturn','cartographer']); await new Promise(r => setTimeout(r, 800)); }
      await p.evaluate(async (x, y, z, yaw, pitch, clock, fov, air) => {
        const {SEA, SeaStream, SeaLight, SeaMain, camera, post, handLight, dpvRig, THREE} = __dbg, k = Math.PI / 180, d = __G.diver;
        __dbg.settings.fov = fov; camera.fov = fov; camera.updateProjectionMatrix();
        __G.clockMinutes = Math.floor(__G.clockMinutes / 1440) * 1440 + clock * 60; SEA.daylight();
        if (air) { SEA.eye = [x, y, z, yaw * k, pitch * k]; camera.position.set(x, y, z); }
        else {
          const pose = () => { d.pos.set(x, y, z); d.vel.set(0, 0, 0); d.yaw = d.vy = yaw * k; d.pitch = d.vp = pitch * k; d.roll = 0; d.light.mode = 'off'; __dbg.Attitude.reset(d); }; pose(); camera.position.set(x, y, z);
          clearInterval(window.poseT); window.poseT = setInterval(pose, 8);
          const draw = window.draw0 ||= post.render; post.render = function (...a) { post.mComp.uniforms.uMask.value = 0; post.mComp.uniforms.uGrain.value = .008; handLight.visible = dpvRig.visible = false; return draw.apply(post, a); };
        }
        await SeaStream.ready(new THREE.Vector3(x, y, z), Math.min(SeaStream.reach - 14, air ? 1e4 : 105)); await SeaLight.request(new THREE.Vector3(x, y, z));
      }, x, y, z, yaw, pitch, clock, fov, y > 0);
      await new Promise(r => setTimeout(r, 1500 + wait * 1000));
      const png = path.join(dir || path.join(__dirname, '../out'), `region-${name}.png`); fs.mkdirSync(path.dirname(png), {recursive: true});
      await p.screenshot({path: png}); console.log(name);
      if (!dir) execFileSync('python', ['-c', `from PIL import Image; import sys; im=Image.open(sys.argv[1]).convert('RGB').resize((1440,810),Image.LANCZOS); im.save(sys.argv[2],quality=82,method=6)`, png, path.join(__dirname, '../../assets/menu', `region-${name}.webp`)]);
    }
  } finally { await b.close(); }
})().catch(e => { console.error(e.message); process.exit(1); });
