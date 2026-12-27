// 构建脚本：把 src/NN_*.html|js 按顺序拼接成单个 HTML 文件
// 用法：node build.js [--local-only]
// 首页和下载版：web/index.html（网站）和 洞穴潜水.html（仓库里供下载），两者内容一致，不带第二水域「帕劳」。
// 本地版：洞穴潜水-本地版.html，多带 ocean/ 里的帕劳和它的全部素材，一百多兆，不进仓库。没有这个目录时不生成。
// ocean/out/web 是本地版拆成的网页，素材单独存放。再经 ocean/tools/event.cjs 压缩，就是网站的 /palau/。
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'src'), sea = path.join(__dirname, 'ocean');
// 首页也能核对导入文件里的帕劳进度。只带编号范围和区域键，不把地形、模型或地图脚本带进来。
function regionLayout() {
  if (!fs.existsSync(path.join(sea, 'src'))) return null;
  const {seed, places, squeezes} = require('./ocean/server/palau.json');
  const map = fs.readFileSync(path.join(sea, 'src/27_sea_map.js'), 'utf8');
  const {sites, nodes, named, zones} = require('node:vm').runInNewContext(map + `
    ({sites: SEA_SITES.length, nodes: SEA_NODES.length, zones: SEA_ZONES.map(z => z.id),
      named: SEA_SITES.filter(s => s.name).length + SEA_NODES.filter(n => n[8]).length})`);
  if (sites + nodes !== places) throw Error('帕劳地点编号有变化，请重跑 node ocean/tools/event_map.cjs');
  return {seed, places, named, sites, squeezes, zones};
}
const regionSave = regionLayout();
const list = d => fs.readdirSync(d).filter(f => /^\d\d_.*\.(html|js)$/.test(f)).map(f => [f, path.join(d, f)]);
function bundle(local) {
const files = [...list(dir), ...(local ? list(path.join(sea, 'src')) : [])].sort((a, b) => a[0] < b[0] ? -1 : 1);
let out = '';
for (const [f, file] of files) {
  if (f === '07_region.js') out += `const SEA_EDITION = ${local};\n`;
  if (f === '74_region_record.js') out += `const REGION_LAYOUT = ${JSON.stringify(regionSave)};\n`;
  if (f === '50_audio.js') {
    const sounds = Object.fromEntries(['medal','fieldnote'].map(k =>
      [k, fs.readFileSync(path.join(__dirname,'assets/sfx',k+'.mp3')).toString('base64')]));
    out += `const COLLECTION_SFX = ${JSON.stringify(sounds)};\n`;
    // 装备与界面的短音效单独一组，文件名就是调用名。
    const gear = path.join(__dirname,'assets/sfx/gear');
    out += `const GEAR_SFX = ${JSON.stringify(Object.fromEntries(fs.readdirSync(gear).filter(f=>f.endsWith('.mp3')).sort().map(f=>
      [f.slice(0,-4), fs.readFileSync(path.join(gear,f)).toString('base64')])))};\n`;
  }
  if (f === '47_rainforest.js') {
    const shore = path.join(__dirname,'assets/shore');
    out += `const SHORE_IMG = ${JSON.stringify(Object.fromEntries(['leaves_c','leaves_n'].map(k=>[k, fs.readFileSync(path.join(shore,k+'.webp')).toString('base64')])))};\n`;
  }
  if (f === '78_plan_jobs.js') {
    const worker = require('./tools/planner_worker.cjs').plannerWorkerSource(dir);
    out += `const PLANNER_WORKER_SOURCE = ${JSON.stringify(worker).replace(/</g,'\\u003c')};\n`;
  }
  if (f === '79_updates.js') {
    const issues = require('./tools/updates.cjs').archive();
    out += `const UPDATE_ARCHIVE = ${JSON.stringify(issues).replace(/</g, '\\u003c')};\n`;
  }
  out += fs.readFileSync(file, 'utf8');
  if (!out.endsWith('\n')) out += '\n';
}
// The prop renders are kept as WebP in the source tree. Embed once for file:// play.
const menuCSS = [...['menu.css', 'front.css', 'station.css', 'kit.css', 'school.css', 'region.css', 'touch.css'].map(file => path.join(dir, file)), ...(local ? [path.join(sea, 'src/sea.css')] : [])]
  .filter(file => fs.existsSync(file)).map(file => fs.readFileSync(file, 'utf8')).join('\n');
const props = path.join(__dirname, 'assets/menu');
const images = fs.readdirSync(props).filter(f => f.endsWith('.webp')).sort().map(f =>
  `--prop-${path.basename(f, '.webp')}:url("data:image/webp;base64,${fs.readFileSync(path.join(props, f)).toString('base64')}");`
);
out = out.replace('</style>', () => `:root{\n${images.join('\n')}\n}\n${menuCSS}\n</style>`);
return out;
}
// 网页产物和离线版使用同一份已嵌入音频与循环元数据，只拆出五首大曲目。
const web = path.join(__dirname, 'web'), musicDir = path.join(web, 'music');
function splitMusic(html, base) {
  const urls = {};
  fs.mkdirSync(musicDir, {recursive:true});
  const page = html.replace(/^  (menu|calm|tense|death|free): '([A-Za-z0-9+/=]+)',\r?$/gm, (_, key, encoded) => {
    const bytes = Buffer.from(encoded, 'base64');
    const version = require('node:crypto').createHash('sha256').update(bytes).digest('hex').slice(0,12);
    const name = key + '-' + version + '.mp3';
    fs.writeFileSync(path.join(musicDir,name),bytes);
    urls[key] = base + 'music/' + name;
    return '';
  });
  if (Object.keys(urls).length !== 5) throw Error('请检查 src/15_music.js 的曲目格式');
  return page.replace('const MUSIC_DATA = {', () => `const MUSIC_URLS = ${JSON.stringify(urls)};\nconst MUSIC_DATA = {`);
}
// 额外导出模块脚本，供 node --check 做语法检查
const script = html => html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1] || '';
if (fs.existsSync(path.join(sea, 'src'))) {
  // 模型、地形和贴图放在脚本之外的文本块里，用到时才解码。
  const {blocks} = require('./ocean/tools/pack.cjs'), code = bundle(true);
  const join = assets => code.replace('<script type="module">', () => assets + '\n<script type="module">');
  const full = join(blocks());
  const target = path.join(__dirname, '洞穴潜水-本地版.html');
  fs.writeFileSync(target, full);
  fs.writeFileSync(path.join(__dirname, 'ocean/.check.mjs'), script(full));
  console.log('本地版 ->', target, (Buffer.byteLength(full) / 1048576).toFixed(1) + ' MB');
  if (!process.argv.includes('--local-only')) {
    const site = path.join(sea, 'out/web'), page = splitMusic(join(blocks(path.join(site, 'pack'))), '/');
    fs.writeFileSync(path.join(site, 'index.html'), page.replace('const SEA_EDITION = true;', "const SEA_EDITION = 'web';"));
    console.log('网站上的帕劳 ->', site, (Buffer.byteLength(page) / 1048576).toFixed(1) + ' MB，不含素材');
  }
}
if (process.argv.includes('--local-only')) process.exit();
const out = bundle(false), target = path.join(__dirname, '洞穴潜水.html');
// 首页和下载版里不带第二水域的代码，免得白白变大。文件名和全局名都以 sea / Sea 打头，漏进来就停下。
if (fs.existsSync(path.join(sea, 'src'))) for (const [f, file] of list(path.join(sea, 'src'))) {
  const name = fs.readFileSync(file, 'utf8').match(/^(?:const|function|class|let) (\w+)/m)?.[1];
  if (name && new RegExp('^(?:const|function|class|let) ' + name + '\\b', 'm').test(out)) throw Error('首页混入了 ' + f);
}
fs.writeFileSync(target, out);
fs.writeFileSync(path.join(__dirname, '.check.mjs'), script(out));
console.log('下载版 ->', target, (out.length / 1024).toFixed(1) + ' KB');

const index = splitMusic(out, '');
fs.writeFileSync(path.join(web,'index.html'),index);
console.log('web/index.html',Buffer.byteLength(index),'bytes, offline',Buffer.byteLength(out),'bytes');
