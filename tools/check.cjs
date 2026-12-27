// 按改动挑浏览器测试，不用每次都把七十多项全跑一遍。
//   node tools/check.cjs                 和最近一期手记的提交比，挑出要跑的，四项一起跑
//   node tools/check.cjs <提交>          和指定的提交比
//   node tools/check.cjs --list          只列出来不跑      node tools/check.cjs all   全跑（换大版本、改了世界生成时）
// 没过的会单独重跑一次：几个浏览器抢显卡时偶尔会超时，重跑还不过才算失败。结果里会写明哪几项是重跑才过的。
const { execSync, spawn } = require('node:child_process'), path = require('node:path'), fs = require('node:fs'), root = path.join(__dirname, '..');
const has = fs.existsSync(path.join(root, 'ocean')), sh = c => execSync(c, { cwd: root, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean);
const school = p => ['school ' + p, 'tools/test_school.cjs', p], web = n => [n, `tools/test_${n}.cjs`], sea = p => ['帕劳 ' + p, 'ocean/tools/test_sea.cjs', p], event = p => ['共探 ' + p, 'ocean/tools/test_event.cjs', p], chart = p => ['海图 ' + p, 'ocean/tools/test_chart.cjs', p];
// 每次都跑：主菜单、存档、一节有突发的课、两人联机、真正要上线的帕劳网页
const always = [web('menu'), web('saves'), school('ow2'), web('web_coop'), event('live'), event('solo'), event('both')];
// 改了哪些文件，就加哪些
const rules = [
  [/76_dive_guide|78_dock|11_keys|80_main|79_touch_layout/, [web('first_dive')]],
  [/11_keys|80_main/, [web('signs')]],
  [/74_route_review|79_logbook|80_main/, [web('survey')]],
  [/25_worldgen|30_mesher|45_decor|27_sea_map/, [['guidelines','tools/test_guidelines.mjs'],web('floor')]],
  [/10_boot|11_keys|74_region_record|79_(logbook|savefile|sea_main|coop_map|school\.js)|80_main/, [web('storage')]],
  [/07_region|79_region|79_coop_(ui|session|browser)|server\/(rooms|pace)/, [event('cancel')]],
  [/79_coop_(collision|trade|rules|session)|60_player|78_dock/, [['coop_collision','tools/test_coop_collision.mjs']]],
  [/40_render|79_quality|30_mesher|50_audio/, [web('perf')]],
  [/server\/(rooms|common-world|event|pace|rescue)/, [['rooms','server/rooms.test.cjs']]],
  [/desktop\/|08_desktop_bridge/, [['desktop','desktop/net.test.cjs']]],
  [/79_school_ow/, ['ow1', 'owx'].map(school)], [/79_school_overhead/, ['cavern1', 'intro1', 'intro2', 'cave1', 'cave2', 'cavex'].map(school)], [/79_school_mix/, ['mix', 'mixx'].map(school)],
  [/79_school_tech/, ['deco1', 'deco2', 'deep1', 'deep2', 'deepx'].map(school)], [/79_school_rebreather/, ['ccr1', 'ccr2', 'ccrx', 'ccrdeep1', 'ccrdeep2'].map(school)],
  [/79_school(_events|_coach|_hose|_kit|_board)?\.js|26_school|school\.css|74_school/, ['gate', 'keys', 'intro2', 'owx'].map(school)],
  [/79_quickbar|79_pack|79_tank_kits|17_gear|kit\.css/, [web('kit'), school('keys')]],
  [/79_coop|79_remote|79_diver_wash|79_nameplates/, [web('web_recovery'), web('common_world'), school('coop'), event('play')]],
  [/79_coop_voice/, [web('web_voice')]], [/server\/(rooms|common-world|event)/, [web('coop_capacity'), web('common_world'), web('web_recovery'), event('play'), event('end')]],
  [/79_rescue|server\/rescue|46_corpse|78_signs|79_coop_session|server\/common-world/, [web('rescue')]], [/79_feedback|server\/feedback/, [web('feedback')]], [/server\/pace/, [event('gate'), event('solo')]], [/78_signs/, [web('signs')]], [/79_census/, [web('controls')]],
  [/78_retrieve|78_signs/, [web('common_world'),web('controls'),web('web_coop')]],
  [/72_holomap/, [web('front'),web('common_world'),web('station')]],
  [/09_i18n|89_steam_ui/, [web('front'),school('touch')]],
  [/front\.css|00_head/, [web('feedback')]],
  [/7[45]_|79_logbook/, [web('career_sync'), web('profile')]], [/79_savefile|74_career_vault/, [web('career_sync')]],
  [/60_player|73_wrist|77_nav|78_(plan|dock)/, [web('plan_rules')]],
  [/60_player|61_attitude|62_deco/, [web('ccr_pack'), web('floor'), web('resume')]], [/43_swim|41_diver|73_wrist/, [web('wrist'), web('surface')]],
  [/78_(dock|expedition|plan)|station\.css/, [web('station'), web('entry_cleanup')]], [/71_help|79_title|menu\.css|front\.css|00_head/, [web('front')]], [/79_region|region\.css/, [web('region')]],
  [/79_touch|79_pack|touch\.css|kit\.css/, [web('pack_phone')]], [/79_touch|touch\.css/, [web('controls'), school('touch')]], [/79_panel_cursor/, [web('panel_cursor')]], [/7[02]_|79_coop_map|77_/, [web('survey')]], [/79_quality|10_boot|40_render/, [web('quality')]], [/49_sound_bank|50_audio|74_photo_lab|75_/, [web('profile'), web('menu')]],
  [/ocean\/src\/7[01]_/, [chart('desk')]], [/ocean\/src\/(2|3|42_|43_ground|47)/, [sea('life'), sea('sites')]], [/ocean\/src\/(43|44|48)_/, [sea('life'), event('wild')]], [/ocean\/src\/(10|75|79)/, [sea('gate'), sea('english')]], [/ocean\/tools\/event|ocean\/server/, [event('gate'), event('play'), event('end')]], [/12_sea_core|07_region/, [event('again')]],
];
const extra = [...['decox', 'cavernx', 'introx', 'mixx', 'ccrdeepx', 'pace'].map(school), web('panel_cursor'), web('coop_capacity'), ...['teaser'].map(sea), ...['sail', 'report', 'cine', 'rope'].map(event), chart('phone')];
const args = process.argv.slice(2), all = args.includes('all'), from = args.find(a => !/^(all|--list)$/.test(a)) || sh('git log -2 --format=%H -- updates').at(-1);
const changed = sh(`git -c core.quotepath=off diff --name-only ${from}`).filter(f => /^(ocean\/)?(src|server|desktop)\/|ocean\/tools\/event/.test(f));
const picked = new Map(); for (const j of [...always, ...rules.filter(([re]) => all || changed.some(f => re.test(f))).flatMap(r => r[1]), ...(all ? extra : [])]) if (has || !j[1].startsWith('ocean')) picked.set(j[0], j);
const total = new Set([...always, ...rules.flatMap(r => r[1]), ...extra].map(j => j[0])).size;
console.log(`改了 ${changed.length} 个源码文件，跑 ${picked.size} 项（全套 ${total} 项）：${[...picked.keys()].join('、')}`);
if (args.includes('--list')) process.exit(0);
// build.js 只生成未压缩页面。新检出或改了前端后，不能拿上一次压缩的帕劳页面测这一版。
if (has && [...picked.values()].some(j => j[1] === 'ocean/tools/test_event.cjs')) {
  const mtime = p => fs.statSync(path.join(root,'ocean',p),{throwIfNoEntry:false})?.mtimeMs || 0;
  const built = mtime('out/web/index.html');
  if (!built) throw Error('请先运行 node build.js');
  for (const test of [false,true]) {
    const target = test ? 'out/event-test/index.html' : 'out/event/index.html';
    if (mtime(target) < Math.max(built,mtime('tools/event.cjs'))) {
      require('node:child_process').execFileSync(process.execPath,['ocean/tools/event.cjs',...(test ? ['--test'] : [])],
        {cwd:root,stdio:'inherit',env:{...process.env,NODE_PATH:process.env.NODE_PATH || 'C:/code/AgentDesk/node_modules'}});
    }
  }
}
const logs = path.join(require('node:os').tmpdir(), 'cave-check'); fs.mkdirSync(logs, { recursive: true });
const run = ([name, file, part]) => new Promise(done => {
  const at = Date.now(), log = path.join(logs, name.replace(/\W/g, c => c === ' ' ? '-' : c) + '.txt'), env = { ...process.env, NODE_PATH: process.env.NODE_PATH || 'C:/code/AgentDesk/node_modules' }; if (part) env.PART = part; else delete env.PART;
  const out = fs.openSync(log, 'w'), p = spawn(process.execPath, [path.join(root, file)], { cwd: root, env, stdio: ['ignore', out, out] }), late = setTimeout(() => p.kill(), 300000);
  p.on('close', code => { clearTimeout(late); fs.closeSync(out); done({ name, ok: code === 0, seconds: Math.round((Date.now() - at) / 1000), log }); });
});
(async () => {
  const at = Date.now(), queue = [...picked.values()], bad = [], again = [];
  const worker = async () => { for (let j; (j = queue.shift());) { const r = await run(j); console.log(r.ok ? '通过' : '没过', r.name, r.seconds + ' 秒'); if (!r.ok) bad.push(j); } };
  // 默认四个浏览器。内存紧张时可用 CAVE_JOBS=2，测试范围、超时和重跑规则不变。
  const jobs = Math.max(1, Math.min(4, parseInt(process.env.CAVE_JOBS, 10) || 4));
  await Promise.all(Array.from({length: jobs}, worker));
  const lost = []; for (const j of bad) { const r = await run(j); console.log('单独重跑', r.name, r.ok ? '通过' : '仍然没过，记录在 ' + r.log); (r.ok ? again : lost).push(r.name); }
  console.log(`共 ${picked.size} 项，用时 ${Math.round((Date.now() - at) / 1000)} 秒，失败 ${lost.length} 项${lost.length ? '：' + lost.join('、') : ''}${again.length ? '；重跑才过的：' + again.join('、') : ''}`);
  process.exit(lost.length ? 1 : 0);
})();
