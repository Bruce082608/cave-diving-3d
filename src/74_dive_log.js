// 仅记录本次下潜。以游戏内时间为横轴，减压快进也按实际经过的潜水时间绘制。
const DiveLog = (() => {
  let samples, interval, peakRate, peakViolation, peakDeepDesc;
  function reset() {
    samples = [[0, 0]];
    interval = 3;
    peakRate = peakViolation = peakDeepDesc = 0;
    DiveRecords.begin();
  }
  function sample(d) {
    DiveRecords.tick(d);
    peakRate = Math.max(peakRate, d.ascRate);
    peakViolation = Math.max(peakViolation, d.violation);
    if (d.depth > 100) peakDeepDesc = Math.max(peakDeepDesc, -d.ascRate);
    if (d.diveTime - samples.at(-1)[0] < interval) return;
    samples.push([d.diveTime, d.depth]);
    if (samples.length >= 1200) {
      samples = samples.filter((_, i) => i % 2 === 0);
      interval *= 2;
    }
  }

  // 死因由 Diver.update 或出水判定给出，措辞和建议使用当时的装备、暴露与减压数据。
  function explain(cause, d) {
    const own = game.sea?.explain(cause); if (own) return own;
    const tank = d.tanks[d.active], gas = d.gasDef;
    const swap = IS_TOUCH ? '点「换气」' : '按 X ';
    const gauge = wristMode() ? '抬腕查看' : '查看';
    switch (cause) {
      case 'drown': {
        if (tank.loop) return ['回路失去供气',d.loopAlarm || '未能接通有效气源',d.loop.starved && !d.loop.flood?
          '下降时需要稀释气。可在背包接入合适的空气或三混瓶，也可以切换开放式。':'准备适合各深度段的应急瓶，报警后及时换气。'];
        const spare = d.tanks[d.bestTankFor(d.depth, d.active)];
        return ['断气溺亡', spare
          ? `${tank.name}已经吸空。${spare.name} 还剩 ${Math.round(spare.bar)} bar，但你没能及时换气。`
          : `${tank.name}已经吸空，随身没有适合当前深度的备用气源。`,
          spare ? `听到低压报警后，先${gauge}瓶压和气体，再${swap}换到备用瓶。`
            : '瓶压降到返程刻度时就沿绳返回。下次缩短探索距离，给返程留足气量。'];
      }
      case 'dcs':
        return ['减压病', peakViolation > .4
          ? `上浮时一度比减压天花板浅了 ${peakViolation.toFixed(1)} m，减压损伤持续累积。`
          : `本次上浮速度最高达到 ${peakRate.toFixed(1)} m/min，上浮过快导致减压损伤。`,
          `留意升速和减压天花板。${buoyReal() ? '浮力过大时用 ' + K('deflate') + ' 放气。' : ''}在电脑指定的深度完成每一站停留。`];
      case 'dcs_surface':
        return ['出水时减压病发作', d.ceil > .3
          ? `出水时，减压天花板仍在水下 ${d.ceil.toFixed(1)} m。未完成的停留导致了严重减压病。`
          : '上浮途中已经积累了严重的减压损伤，出水时没能恢复。',
          '把减压用气算进返程计划。抵达天坑后先看停留倒计时，等减压天花板归零再出水。'];
      case 'cns':
        return ['氧中毒', `中枢神经氧暴露（CNS）累积到 ${Math.floor(d.cns)}%，仍在吸高氧分压的气体，抽搐让你失去了呼吸能力。`,
          'CNS 到 80% 时，换吸空气歇一段，或把 CCR 目标氧分压调低。长时间减压可以多次这样做。'];
      case 'hypoxia':
        if (d.ccrOn) return ['回路低氧','CCR 供氧中断，回路氧分压持续下降。',d.loop.injectionFault?
          '自动供氧故障，外接纯氧也无法恢复。请及时切换开放式。':'检查氧气余量，在背包供氧栏接入纯氧瓶，或切换合适的开放式气瓶。'];
        return ['缺氧昏迷', gas.range===DILUENT_ONLY?`你直接吸了 ${gas.mix}。它的含氧在任何深度都不够呼吸，只能接到 CCR 稀释口。`:`你在浅水区仍在使用 ${gas.mix}。这里比 ${Math.ceil(lowLimit(gas))} m 更浅，这种气体的含氧不够呼吸。`,
          `上浮前核对当前气体的适用深度。进入下一段水深时，${swap}换到适用的气体。`];
      case 'co2':
        if (d.ccrOn && !d.loop.scrub) return ['吸收剂耗尽','吸收剂耗尽后，回路中的二氧化碳继续积聚。','检查吸收剂余量，并及时手动切换开放式应急瓶。'];
        return ['二氧化碳中毒', `失去意识时，CO₂ 积聚指数达到 ${Math.round(d.co2 * 100)}%，超过了角色能承受的限度。`,
          `深水中减少连续冲刺。呼吸变急时停下，按住 ${K('calm')} 稳住呼吸${d.ccrOn ? '，若吸收剂失效需切换开放式应急瓶' : ''}。`];
      case 'hpns':
        return ['高压神经综合征', peakDeepDesc > 14
          ? `100 m 以下最快以 ${peakDeepDesc.toFixed(0)} m/min 下降，神经系统来不及适应。在 ${Math.round(d.depth)} m 处剧烈震颤、抽搐，咬不住了呼吸器。`
          : `在 ${Math.round(d.depth)} m 处一直没有停下来让身体适应，震颤越来越重，最终抽搐，咬不住了呼吸器。`,
          '100 m 以下慢慢下降，每下降二三十米停一停。手开始发抖就停止下降，症状加重就往上游 10–20 m。'];
      default: return ['潜水遇难', '潜水电脑停止了记录。', '下次出发前检查气源，沿引导绳规划回程。'];
    }
  }

  function profile(d) {
    const y = depth => 4 + 52 * depth / Math.max(1, d.maxDepth, d.depth);
    const points = samples.map(([t, depth]) => (t * 500 / Math.max(.01, d.diveTime)).toFixed(1) + ',' + y(depth).toFixed(1));
    const end = y(d.depth);
    const line = 'M' + points.join(' L') + ' L500,' + end;
    return `<svg class="depthTrace" viewBox="0 0 500 60" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="logFill" x2="0" y2="1"><stop stop-color="#65c6cf" stop-opacity=".26"/><stop offset="1" stop-color="#65c6cf" stop-opacity=".02"/></linearGradient></defs>
      <path d="M0 4H500 M0 30H500 M0 56H500" stroke="#9ed8d5" opacity=".24" stroke-dasharray="3 5"/>
      <path d="${line} V60H0Z" fill="url(#logFill)"/>
      <path d="${line}" fill="none" stroke="#91d9db" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <circle cx="500" cy="${end}" r="8" fill="#ff815d" opacity=".24"/><circle cx="500" cy="${end}" r="3.6" fill="#ff9675"/>
    </svg>`;
  }

  function finish(cause, d) {
    const [title, text, advice] = explain(cause, d);
    DiveRecords.end('death', title);
    const pad = n => String(Math.floor(n)).padStart(2, '0');
    const row = (name, value, unit = '') => `<div><dt>${name}</dt><dd>${value}<small>${unit}</small></dd></div>`;
    return `<header class="lossHeader">
      <svg width="66" height="22" viewBox="0 0 66 22" fill="none" aria-hidden="true"><path d="M0 12h9l3-4 4 5 4-12 4 19 4-10 3 2h35" stroke="currentColor" stroke-width="1.6"/></svg>
      生命信号中断 <span>第 ${game.dives} 次下潜</span></header>
      <h2 id="deathTitle">${title}</h2>
      <p class="lossReason">${text}</p>
      <figure class="lossTrace"><figcaption>深度记录 <span>最深 ${d.maxDepth.toFixed(1)} m</span></figcaption>${profile(d)}</figure>
      <dl class="lossStats">
        ${row('最后深度', d.depth.toFixed(1),'m')}
        ${row('潜水时间', pad(d.diveTime / 60) + ':' + pad(d.diveTime % 60))}
        ${row('最后瓶压', Math.round(d.bar),'bar')}
        ${row('距出口（直线）', Math.round(nearestCenoteDist(d.pos)),'m')}
      </dl>
      <section class="lossAdvice"><h3>下一潜建议</h3><p>${advice}</p></section>`;
  }
  return {reset, sample, finish};
})();
