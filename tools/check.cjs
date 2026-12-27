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
  [/79_school_ow/, ['ow1', 'owx'].map(school)], [/79_school_overhead/, ['cavern1', 'intro1', 'intro2', 'cave1', 'cave2', 'cavex'].map(school)], [/79_school_mix/, ['mix', 'mixx'].map(school)],
  [/79_school_tech/, ['deco1', 'deco2', 'deep1', 'deep2', 'deepx'].map(school)], [/79_school_rebreather/, ['ccr1', 'ccr2', 'ccrx', 'ccrdeep1', 'ccrdeep2'].map(school)],
  [/79_school(_events|_coach|_hose|_kit|_board)?\.js|26_school|school\.css|74_school/, ['gate', 'keys', 'intro2', 'owx'].map(school)],
  [/79_quickbar|79_pack|79_tank_kits|17_gear|kit\.css/, [web('kit'), school('keys')]],
  [/79_coop|79_remote|79_diver_wash|79_nameplates/, [web('web_recovery'), web('common_world'), school('coop'), event('play')]],
  [/79_coop_voice/, [web('web_voice')]], [/server\/(rooms|common-world|event)/, [web('coop_capacity'), web('common_world'), web('web_recovery'), event('play'), event('end')]],
  [/79_rescue|server\/rescue|46_corpse/, [web('rescue')]], [/79_feedback|server\/feedback/, [web('feedback')]], [/server\/pace/, [event('gate'), event('solo')]], [/78_signs/, [web('signs')]], [/79_census/, [web('controls')]],
  [/7[45]_|79_logbook/, [web('career_sync'), web('profile')]], [/79_savefile|74_career_vault/, [web('career_sync')]],
  [/60_player|73_wrist|77_nav|78_(plan|dock)/, [web('plan_rules')]],
  [/60_player|61_attitude|62_deco/, [web('ccr_pack'), web('floor'), web('resume')]], [/43_swim|41_diver|73_wrist/, [web('wrist'), web('surface')]],
  [/78_(dock|expedition|plan)|station\.css/, [web('station'), web('entry_cleanup')]], [/71_help|79_title|menu\.css|front\.css|00_head/, [web('front')]], [/79_region|region\.css/, [web('region')]],
  [/79_touch|79_pack|touch\.css|kit\.css/, [web('pack_phone')]], [/79_touch|touch\.css/, [web('controls'), school('touch')]], [/79_panel_cursor/, [web('panel_cursor')]], [/7[02]_|79_coop_map|77_/, [web('survey')]], [/79_quality|10_boot|40_render/, [web('quality')]], [/49_sound_bank|50_audio|74_photo_lab|75_/, [web('profile'), web('menu')]],
  [/ocean\/src\/7[01]_/, [chart('desk')]], [/ocean\/src\/(2|3|42_|43_ground|47)/, [sea('life'), sea('sites')]], [/ocean\/src\/(43|44|48)_/, [sea('life'), event('wild')]], [/ocean\/src\/(10|75|79)/, [sea('gate'), sea('english')]], [/ocean\/tools\/event|ocean\/server/, [event('gate'), event('play'), event('end')]], [/12_sea_core|07_region/, [event('again')]],
];
const extra = [...['decox', 'cavernx', 'introx', 'mixx', 'ccrdeepx', 'pace'].map(school), web('panel_cursor'), web('coop_capacity'), ...['teaser'].map(sea), ...['sail', 'report', 'cine', 'rope'].map(event), chart('phone')];
const args = process.argv.slice(2), all = args.includes('all'), from = args.find(a => !/^(all|--list)$/.test(a)) || sh('git log -2 --format=%H -- updates').at(-1);
const changed = sh(`git -c core.quotepath=off diff --name-only ${from}`).filter(f => /^(ocean\/)?(src|server)\/|ocean\/tools\/event/.test(f));
const picked = new Map(); for (const j of [...always, ...rules.filter(([re]) => all || changed.some(f => re.test(f))).flatMap(r => r[1]), ...(all ? extra : [])]) if (has || !j[1].startsWith('ocean')) picked.set(j[0], j);
const total = new Set([...always, ...rules.flatMap(r => r[1]), ...extra].map(j => j[0])).size;
console.log(`改了 ${changed.length} 个源码文件，跑 ${picked.size} 项（全套 ${total} 项）：${[...picked.keys()].join('、')}`);
if (args.includes('--list')) process.exit(0);
const logs = path.join(require('node:os').tmpdir(), 'cave-check'); fs.mkdirSync(logs, { recursive: true });
const run = ([name, file, part]) => new Promise(done => {
  const at = Date.now(), log = path.join(logs, name.replace(/\W/g, c => c === ' ' ? '-' : c) + '.txt'), env = { ...process.env, NODE_PATH: process.env.NODE_PATH || 'C:/code/AgentDesk/node_modules' }; if (part) env.PART = part; else delete env.PART;
  const out = fs.openSync(log, 'w'), p = spawn(process.execPath, [path.join(root, file)], { cwd: root, env, stdio: ['ignore', out, out] }), late = setTimeout(() => p.kill(), 300000);
  p.on('close', code => { clearTimeout(late); fs.closeSync(out); done({ name, ok: code === 0, seconds: Math.round((Date.now() - at) / 1000), log }); });
});
(async () => {
  const at = Date.now(), queue = [...picked.values()], bad = [], again = [];
  const worker = async () => { for (let j; (j = queue.shift());) { const r = await run(j); console.log(r.ok ? '通过' : '没过', r.name, r.seconds + ' 秒'); if (!r.ok) bad.push(j); } };
  await Promise.all([1, 2, 3, 4].map(worker));
  const lost = []; for (const j of bad) { const r = await run(j); console.log('单独重跑', r.name, r.ok ? '通过' : '仍然没过，记录在 ' + r.log); (r.ok ? again : lost).push(r.name); }
  console.log(`共 ${picked.size} 项，用时 ${Math.round((Date.now() - at) / 1000)} 秒，失败 ${lost.length} 项${lost.length ? '：' + lost.join('、') : ''}${again.length ? '；重跑才过的：' + again.join('、') : ''}`);
  process.exit(lost.length ? 1 : 0);
})();
