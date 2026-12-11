// 把 assets/music/*.mp3 转成 base64，生成 src/15_music.js（内嵌进单 HTML）
// 三段都切自 Daniel Pemberton《The Rescue》（75 BPM），由 tools/ 外的音频处理流程生成：
//   每个文件 = [前奏 pre 秒] + [循环体 len 秒] + [循环体开头的复制 head 秒]，元数据在 assets/music/loops.json
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets', 'music');
const out = path.join(__dirname, '..', 'src', '15_music.js');
const loops = JSON.parse(fs.readFileSync(path.join(dir, 'loops.json'), 'utf8'));
let s = '// 自动生成：node tools/embed_music.js —— 内嵌音乐（MP3 32kHz 96kbps，响度统一到 -17 LUFS，小节对齐的无缝循环）\n';
s += 'const MUSIC_LOOPS = ' + JSON.stringify(loops) + ';\n';
s += 'const MUSIC_DATA = {\n';
for (const k of ['calm', 'tense', 'death']) {
  const b = fs.readFileSync(path.join(dir, k + '.mp3'));
  s += `  ${k}: '${b.toString('base64')}',\n`;
}
s += '};\n';
fs.writeFileSync(out, s);
console.log('wrote', out, (s.length / 1024 / 1024).toFixed(2), 'MB');
