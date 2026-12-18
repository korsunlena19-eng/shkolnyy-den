/* Оценка баланса: как класс и типаж влияют на средний балл за день.
   Запуск: node test/balance.js  (0 внешних зависимостей) */
const Q = require('../js/questions.js');
const S = require('../js/classes.js');
require('../js/role-student.js');
require('../js/role-teacher.js');
require('../js/role-principal.js');
const R = globalThis.GAME_ROLES;

const clamp = (v) => Math.max(0, Math.min(100, v));
const merge = (a, b) => { const o = Object.assign({}, a || {}); Object.entries(b || {}).forEach(([k, v]) => { o[k] = (o[k] || 0) + v; }); return o; };
const scale = (e, m) => { const o = {}; Object.entries(e || {}).forEach(([k, v]) => { o[k] = v * m; }); return o; };
const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

function playOnce(role, arch, band, strategy, mgMode) {
  const keys = role.stats.map((s) => s.key);
  const stats = {};
  keys.forEach((k) => { stats[k] = clamp(role.start[k] + ((arch.start || {})[k] || 0)); });
  role.stages.forEach((stage) => {
    const v = pickRandom(stage.variants);
    const opt = strategy(v.options);
    // эффект варианта + бонус типажа "optionGain"
    const optEff = merge(opt.effects, {});
    Object.entries((arch.mods || {}).optionGain || {}).forEach(([k, bonus]) => { if ((optEff[k] || 0) > 0) optEff[k] += bonus; });
    Object.entries(optEff).forEach(([k, d]) => { if (k in stats) stats[k] = clamp(stats[k] + d); });
    if (!opt.minigame) return;
    const m = opt.minigame;
    let eff = {};
    if (m.type === 'quiz') {
      const done = mgMode === 'good' ? m.n : (mgMode === 'bad' ? 0 : Math.round(m.n / 2));
      const perCorrect = merge(merge(m.perCorrect, (arch.mods || {}).quizPerCorrect), band.quizBonus ? { [role.focus]: band.quizBonus } : {});
      eff = merge(scale(perCorrect, done), scale(m.perWrong, m.n - done));
    } else if (m.type === 'timing') {
      const hits = mgMode === 'good' ? m.attempts : (mgMode === 'bad' ? 0 : Math.round(m.attempts / 2));
      eff = merge(scale(m.perHit, hits), scale(m.perMiss, m.attempts - hits));
    } else if (m.type === 'attention') {
      const catches = mgMode === 'good' ? m.goal + 2 : (mgMode === 'bad' ? 2 : Math.round(m.goal / 2));
      const missed = Math.max(0, Math.round(m.duration / 1.05) - catches);
      eff = merge(scale(m.perCatch, catches), scale(m.perMiss, missed));
      if (catches >= m.goal) eff = merge(eff, m.bonus || {});
    }
    Object.entries(eff).forEach(([k, d]) => { if (k in stats) stats[k] = clamp(stats[k] + d); });
  });
  return keys.reduce((sum, k) => sum + stats[k], 0) / keys.length;
}

function statsFor(role, arch, band, strategy, mgMode, runs) {
  const avgs = [];
  for (let i = 0; i < runs; i++) avgs.push(playOnce(role, arch, band, strategy, mgMode));
  avgs.sort((a, b) => a - b);
  const pct = (v) => ((avgs.filter((x) => x >= v).length / runs) * 100).toFixed(0) + '%';
  return {
    min: avgs[0].toFixed(1), p25: avgs[Math.floor(runs * 0.25)].toFixed(1), med: avgs[Math.floor(runs * 0.5)].toFixed(1),
    p75: avgs[Math.floor(runs * 0.75)].toFixed(1), max: avgs[runs - 1].toFixed(1),
    '5★': pct(role.rating[5]), '4★+': pct(role.rating[4])
  };
}

const RUNS = 400;
for (const rid of ['student', 'teacher', 'principal']) {
  const role = R[rid];
  console.log('\n=== ' + rid + ' ===  stars: ' + JSON.stringify(role.rating));
  for (const arch of S.archetypes[rid]) {
    for (const gid of ['5', '7', '11']) {
      const grade = S.grades.find((g) => g.id === gid);
      const band = S.bands[grade.band];
      const firstGood = statsFor(role, arch, band, (opts) => opts[0], 'good', RUNS);
      const firstMid = statsFor(role, arch, band, (opts) => opts[0], 'mid', RUNS);
      const firstBad = statsFor(role, arch, band, (opts) => opts[0], 'bad', RUNS);
      const randMid = statsFor(role, arch, band, (opts) => pickRandom(opts), 'mid', RUNS);
      console.log(`${arch.id.padEnd(10)} ${gid.padStart(2)}кл | first+good med ${firstGood.med} (5★ ${firstGood['5★']}) | first+mid med ${firstMid.med} | first+bad med ${firstBad.med} | random+mid med ${randMid.med}`);
    }
  }
}
console.log('\nВопросов по предметам:', Object.fromEntries(Object.entries(Q).map(([k, v]) => [k, v.length])));
