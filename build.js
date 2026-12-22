// 构建脚本：把 src/NN_*.html|js 按顺序拼接成单个 HTML 文件
// 用法：node build.js
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'src');
const files = fs.readdirSync(dir).filter(f => /^\d\d_.*\.(html|js)$/.test(f)).sort();
let out = '';
for (const f of files) {
  if (f === '50_audio.js') {
    const sounds = Object.fromEntries(['medal','fieldnote'].map(k =>
      [k, fs.readFileSync(path.join(__dirname,'assets/sfx',k+'.mp3')).toString('base64')]));
    out += `const COLLECTION_SFX = ${JSON.stringify(sounds)};\n`;
    // 装备与界面的短音效单独一组，文件名就是调用名。
    const gear = path.join(__dirname,'assets/sfx/gear');
    out += `const GEAR_SFX = ${JSON.stringify(Object.fromEntries(fs.readdirSync(gear).filter(f=>f.endsWith('.mp3')).sort().map(f=>
      [f.slice(0,-4), fs.readFileSync(path.join(gear,f)).toString('base64')])))};\n`;
  }
  if (f === '78_plan_jobs.js') {
    const worker = require('./tools/planner_worker.cjs').plannerWorkerSource(dir);
    out += `const PLANNER_WORKER_SOURCE = ${JSON.stringify(worker).replace(/</g,'\\u003c')};\n`;
  }
  if (f === '79_updates.js') {
    const issues = require('./tools/updates.cjs').archive();
    out += `const UPDATE_ARCHIVE = ${JSON.stringify(issues).replace(/</g, '\\u003c')};\n`;
  }
  out += fs.readFileSync(path.join(dir, f), 'utf8');
  if (!out.endsWith('\n')) out += '\n';
}
// The prop renders are kept as WebP in the source tree. Embed once for file:// play.
const menuCSS = ['menu.css', 'front.css', 'station.css', 'kit.css', 'school.css'].map(file => fs.readFileSync(path.join(dir, file), 'utf8')).join('\n');
const props = path.join(__dirname, 'assets/menu');
const images = fs.readdirSync(props).filter(f => f.endsWith('.webp')).sort().map(f =>
  `--prop-${path.basename(f, '.webp')}:url("data:image/webp;base64,${fs.readFileSync(path.join(props, f)).toString('base64')}");`
);
out = out.replace('</style>', () => `:root{\n${images.join('\n')}\n}\n${menuCSS}\n</style>`);
const target = path.join(__dirname, '洞穴潜水.html');
fs.writeFileSync(target, out);
// 额外导出模块脚本，供 node --check 做语法检查
const m = out.match(/<script type="module">([\s\S]*?)<\/script>/);
if (m) fs.writeFileSync(path.join(__dirname, '.check.mjs'), m[1]);
console.log('built', files.length, 'files ->', target, (out.length / 1024).toFixed(1) + ' KB');

// 网页产物和离线版使用同一份已嵌入音频与循环元数据，只拆出五首大曲目。
const web = path.join(__dirname, 'web');
const musicDir = path.join(web, 'music');
fs.mkdirSync(musicDir, {recursive:true});
const urls = {};
const page = out.replace(/^  (menu|calm|tense|death|free): '([A-Za-z0-9+/=]+)',\r?$/gm, (_, key, encoded) => {
  const bytes = Buffer.from(encoded, 'base64');
  const version = require('node:crypto').createHash('sha256').update(bytes).digest('hex').slice(0,12);
  const name = key + '-' + version + '.mp3';
  fs.writeFileSync(path.join(musicDir,name),bytes);
  urls[key] = 'music/' + name;
  return '';
});
if (Object.keys(urls).length !== 5) throw Error('请检查 src/15_music.js 的曲目格式');
const index = page.replace('const MUSIC_DATA = {', () => `const MUSIC_URLS = ${JSON.stringify(urls)};\nconst MUSIC_DATA = {`);
fs.writeFileSync(path.join(web,'index.html'),index);
console.log('web/index.html',Buffer.byteLength(index),'bytes, offline',Buffer.byteLength(out),'bytes');
