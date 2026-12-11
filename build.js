// 构建脚本：把 src/NN_*.html|js 按顺序拼接成单个 HTML 文件
// 用法：node build.js
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'src');
const files = fs.readdirSync(dir).filter(f => /^\d\d_.*\.(html|js)$/.test(f)).sort();
let out = '';
for (const f of files) {
  out += fs.readFileSync(path.join(dir, f), 'utf8');
  if (!out.endsWith('\n')) out += '\n';
}
const target = path.join(__dirname, '洞穴潜水.html');
fs.writeFileSync(target, out);
// 额外导出模块脚本，供 node --check 做语法检查
const m = out.match(/<script type="module">([\s\S]*?)<\/script>/);
if (m) fs.writeFileSync(path.join(__dirname, '.check.mjs'), m[1]);
console.log('built', files.length, 'files ->', target, (out.length / 1024).toFixed(1) + ' KB');
