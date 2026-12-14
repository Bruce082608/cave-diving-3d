// 把 assets/help/*.jpg（游戏内截图缩略图，512×288）转成 data URL，生成 src/16_help_img.js（内嵌进单 HTML，离线可用）
// 截图原图在 docs/images（README 用 1280×720）。更新截图后重新运行：node tools/embed_help_images.js && node build.js
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets', 'help');
const out = path.join(__dirname, '..', 'src', '16_help_img.js');
const files = fs.readdirSync(dir).filter(f => /\.jpe?g$/i.test(f)).sort();
let s = '// 自动生成：node tools/embed_help_images.js —— 「操作与潜水知识」面板里的游戏截图\n';
s += 'const HELP_IMG = {\n';
for (const f of files) {
  const b = fs.readFileSync(path.join(dir, f));
  s += `  ${JSON.stringify(path.basename(f, path.extname(f)))}: 'data:image/jpeg;base64,${b.toString('base64')}',\n`;
}
s += '};\n';
fs.writeFileSync(out, s);
console.log('wrote', out, files.length, 'images', (s.length / 1024).toFixed(1), 'KB');
