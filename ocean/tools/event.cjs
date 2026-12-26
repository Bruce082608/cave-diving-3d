// node build.js && node ocean/tools/event.cjs [--test]  把 ocean/out/web 做成要上线的帕劳网页 ocean/out/event，放在网站的 /palau/。
// 去掉注释、压缩并打乱脚本里的命名，关掉调试入口。--test 保留调试入口，写到 ocean/out/event-test，不能上线。
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const esbuild = require('esbuild'), out = path.join(__dirname, '../out'), test = process.argv.includes('--test'), dir = path.join(out, test ? 'event-test' : 'event');
let page = fs.readFileSync(path.join(out, 'web/index.html'), 'utf8');
const once = (a, b) => { if (page.split(a).length !== 2) throw Error('没有恰好找到一处：' + a); page = page.replace(a, () => b); };
if (!test) once("const DEBUG = QS.has('debug');", 'const DEBUG = false;');
const mini = (code, loader) => esbuild.transformSync(code, {loader, minify: true, format: loader === 'js' ? 'esm' : undefined, target: loader === 'js' ? 'es2022' : undefined, legalComments: 'none', charset: 'utf8'}).code.replace(/<\/(script|style)/gi, '<\\/$1');
page = page.replace(/(<script type="module">)([\s\S]*?)(<\/script>)/, (_, a, code, c) => a + mini(code, 'js') + c)
  .replace(/(<style>)([\s\S]*?)(<\/style>)/, (_, a, css, c) => a + mini(css, 'css') + c)
  .replace('<head>', () => '<head><meta name="robots" content="noindex">');
if (!test) for (const word of ['SeaStream', 'SeaFauna', 'seaWorld', 'SEA_NODES', '// ====', '__dbg']) if (page.includes(word)) console.warn('还留有', word, page.split(word).length - 1, '处');
fs.mkdirSync(dir, {recursive: true});
for (const f of fs.readdirSync(path.join(out, 'web/pack'))) fs.mkdirSync(path.join(dir, 'pack'), {recursive: true}), fs.copyFileSync(path.join(out, 'web/pack', f), path.join(dir, 'pack', f));
const keep = new Set(fs.readdirSync(path.join(out, 'web/pack'))); for (const f of fs.readdirSync(path.join(dir, 'pack'))) if (!keep.has(f)) fs.unlinkSync(path.join(dir, 'pack', f));
fs.writeFileSync(path.join(dir, 'index.html'), page); if (!test) fs.writeFileSync(path.join(dir, 'index.html.gz'), zlib.gzipSync(page, {level: 9}));
console.log(dir, (Buffer.byteLength(page) / 1048576).toFixed(1) + ' MB' + (test ? '' : '，压缩后 ' + (fs.statSync(path.join(dir, 'index.html.gz')).size / 1048576).toFixed(1) + ' MB'));
