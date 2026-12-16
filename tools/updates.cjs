// 一期一文件；只在发布时写入时间和期号，普通构建只读。
const fs = require('node:fs');
const path = require('node:path');
const folder = path.resolve(__dirname, '../updates');
const filename = n => String(n).padStart(4, '0') + '.json';
const beijing = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 19) + '+08:00';
const text = s => typeof s === 'string' && s.trim().length > 0;

function validate(entry, file, previous) {
  const ms = Date.parse(entry?.at);
  if (!Number.isFinite(ms) || beijing(ms) !== entry.at || (previous && ms < Date.parse(previous.at))) {
    throw Error(`${file}：请按发布顺序填写北京时间，例如 2026-12-16T17:43:00+08:00`);
  }
  if (!text(entry.title) || !Array.isArray(entry.items) || !entry.items.length ||
      !entry.items.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(text))) {
    throw Error(`${file}：需要标题和至少一组非空的 [小标题, 正文]`);
  }
}
function archive(dir = folder) {
  const issues = [];
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  for (let n = 1; n <= files.length; n++) {
    const file = filename(n);
    const entry = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    validate(entry, file, issues.at(-1));
    issues.push({ id: String(n).padStart(2, '0'), at: entry.at, title: entry.title, items: entry.items });
  }
  if (!issues.length) throw Error('更新档案为空，请检查 updates 目录');
  return issues.reverse();
}
function append(args, dir = folder, now = Date.now()) {
  const [title, ...parts] = args;
  if (!parts.length || parts.length % 2) throw Error('用法：node tools/updates.cjs "本期标题" "小标题" "正文" ["小标题" "正文" ...]');
  const history = archive(dir), file = filename(history.length + 1);
  const entry = { at: beijing(now), title, items: [] };
  for (let i = 0; i < parts.length; i += 2) entry.items.push(parts.slice(i, i + 2));
  validate(entry, file, history[0]);
  fs.writeFileSync(path.join(dir, file), JSON.stringify(entry, null, 2) + '\n', { flag: 'wx' });
  return file;
}
if (require.main === module) {
  try { console.log(`已新增 updates/${append(process.argv.slice(2))}，请核对后执行 node build.js`); }
  catch (e) { console.error(e.message); process.exitCode = 1; }
}
module.exports = { archive, append };
