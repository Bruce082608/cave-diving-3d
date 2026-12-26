// 把 ocean/assets 里的地形、模型、贴图、声音做成 HTML 文本块。二进制先压缩，图片和音频原样。
// 由 build.js 调用。游戏里用 SeaPack.bytes(name) 取出，取过的块从页面里移除，省下内存。
// blocks(目录) 给网站用：二进制按内容摘要命名写进目录，文本块里只留网址。
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const root = path.join(__dirname, '../assets'), cache = path.join(__dirname, '../out/pack');
function walk(dir, base = '') {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, {withFileTypes: true}).sort((a, b) => a.name < b.name ? -1 : 1).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name), base + e.name + '/') : [base + e.name]);
}
function blocks(dir) {
  fs.mkdirSync(cache, {recursive: true});
  if (dir) { fs.rmSync(dir, {recursive: true, force: true}); fs.mkdirSync(dir, {recursive: true}); }
  let total = 0;
  const out = walk(root).filter(f => /\.(bin|json|webp|jpg|mp3)$/.test(f)).map(name => {
    let data = fs.readFileSync(path.join(root, name)), z = '';
    if (/\.webp$/.test(name) && data.readUInt32LE(4) + 8 !== data.length) throw Error('贴图不完整，可能正在写入：' + name);
    if (/\.bin$/.test(name) && name !== 'terrain.bin') {     // 地形在烘焙时已经压过
      const key = path.join(cache, crypto.createHash('sha1').update(data).digest('hex'));
      if (!fs.existsSync(key)) fs.writeFileSync(key, zlib.deflateSync(data, {level: 9}));
      data = fs.readFileSync(key); z = ' data-z';
    }
    if (name === 'terrain.bin') z = ' data-z';
    total += data.length;
    if (dir && !/\.json$/.test(name)) {
      const file = crypto.createHash('sha256').update(data).digest('hex').slice(0, 16) + '.bin';
      fs.writeFileSync(path.join(dir, file), data);
      return `<script type="text/plain" data-sea="${name}"${z} data-n="${data.length}" data-src="${path.basename(dir)}/${file}"></script>`;
    }
    const body = /\.json$/.test(name) ? data.toString('utf8').replace(/</g, '\\u003c') : data.toString('base64');
    return `<script type="text/plain" data-sea="${name}"${z}>${body}</script>`;
  });
  console.log('海域素材', out.length, '件，', (total / 1048576).toFixed(1), 'MB');
  return out.join('\n');
}
module.exports = {blocks};
