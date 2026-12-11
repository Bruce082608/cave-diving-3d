// 把 assets/lib/three.module.min.js（three.js r160，MIT）写成 src/05_three.js，
// 以 JS 字符串内嵌进单 HTML；运行时用 Blob URL 动态 import，完全离线可用。
// 用法：node tools/embed_three.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'assets', 'lib', 'three.module.min.js'), 'utf8');
if (!/WebGLRenderer/.test(src) || /^\s*import\s/m.test(src)) throw new Error('不是自包含的 three.module.min.js');
// JSON 字符串即合法 JS 字符串；再转义会打断 HTML <script> 解析的序列
const lit = JSON.stringify(src)
  .replace(/<\/script/gi, '<\\/script')
  .replace(/<script/gi, '\\u003Cscript')
  .replace(/<!--/g, '\\u003C!--');
const out = path.join(root, 'src', '05_three.js');
const s = '// 自动生成：node tools/embed_three.js —— 内嵌 three.js r160（MIT License, Copyright 2010-2023 Three.js Authors）\n'
  + 'const THREE_SRC = ' + lit + ';\n';
fs.writeFileSync(out, s);
console.log('wrote', out, (s.length / 1024).toFixed(1), 'KB');
