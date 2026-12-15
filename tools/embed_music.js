// 把 assets/music/*.mp3 转成 base64，生成 src/15_music.js（内嵌进单 HTML）
// 四段切自 Daniel Pemberton《The Rescue》原声的两首曲子（The Rescue / Practicing the Plan），由 python tools/make_music.py 生成（free = 自由观察模式）：
//   循环曲目 = [前奏 pre 秒] + [循环体 len 秒] + [循环体开头的复制 head 秒]；death 标记 once（只播一次），元数据在 assets/music/loops.json
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'assets', 'music');
const out = path.join(__dirname, '..', 'src', '15_music.js');
const loops = JSON.parse(fs.readFileSync(path.join(dir, 'loops.json'), 'utf8'));
let s = '// 自动生成：node tools/embed_music.js —— 内嵌音乐（MP3 32kHz 96kbps，响度统一到 -17 LUFS；循环曲目小节对齐、无缝循环，死亡段只播一次）\n';
s += 'const MUSIC_LOOPS = ' + JSON.stringify(loops) + ';\n';
s += 'const MUSIC_DATA = {\n';
// hall 是一次性发现音效，走音效总线，无循环元数据。
// Deep Cinematic Impact 5 · zazz.sound.design · CC0 https://freesound.org/people/zazz.sound.design/sounds/754424/
// 提灯鮟鱇与深渊巨鱼分别使用 NOAA Fisheries 的海豹和鲸类水下录音，详见 README。
for (const k of ['calm', 'tense', 'death', 'free', 'hall', 'angler1', 'angler2', 'angler3',
                 'abyss1', 'abyss2', 'abyss3', 'abyss4']) {
  const b = fs.readFileSync(path.join(dir, k + '.mp3'));
  s += `  ${k}: '${b.toString('base64')}',\n`;
}
s += '};\n';
fs.writeFileSync(out, s);
console.log('wrote', out, (s.length / 1024 / 1024).toFixed(2), 'MB');
