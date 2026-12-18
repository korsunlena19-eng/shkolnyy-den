const Q = require('../js/questions.js');
const S = require('../js/classes.js');
require('../js/role-student.js'); require('../js/role-teacher.js'); require('../js/role-principal.js');
const R = globalThis.GAME_ROLES;
let errs = [];
for (const [subj, bank] of Object.entries(Q)) {
  const counts = {1:0,2:0,3:0};
  bank.forEach((q, i) => {
    if (!q.lvl || ![1,2,3].includes(q.lvl)) errs.push(subj + ' #' + i + ' bad lvl');
    else counts[q.lvl]++;
    if (!q.q || !q.correct || !Array.isArray(q.wrong) || q.wrong.length !== 3) errs.push(subj + ' #' + i + ' bad shape');
    if ([q.correct, ...q.wrong].filter(x => x === q.correct).length !== 1) errs.push(subj + ' #' + i + ' duplicate correct');
    if (new Set([q.correct, ...q.wrong]).size !== 4) errs.push(subj + ' #' + i + ' duplicate options');
  });
  console.log(subj, 'total', bank.length, 'levels', JSON.stringify(counts));
  for (const l of [1,2,3]) if (counts[l] < 4) errs.push(subj + ' lvl ' + l + ' too few: ' + counts[l]);
}
for (const [rid, role] of Object.entries(R)) {
  const keys = role.stats.map(s => s.key);
  if (!keys.includes(role.focus)) errs.push(rid + ' bad focus');
  const list = S.archetypes[rid];
  if (!list || list.length < 3) errs.push(rid + ' few archetypes');
  list.forEach(a => {
    for (const k of Object.keys(a.start || {})) if (!keys.includes(k)) errs.push(rid + '/' + a.id + ' bad start key ' + k);
    const mods = a.mods || {};
    for (const k of Object.keys(mods.optionGain || {})) if (!keys.includes(k)) errs.push(rid + '/' + a.id + ' bad optionGain ' + k);
    for (const k of Object.keys(mods.quizPerCorrect || {})) if (!keys.includes(k)) errs.push(rid + '/' + a.id + ' bad quizPerCorrect ' + k);
    if (!a.perk || !a.desc || !a.name || !a.emoji) errs.push(rid + '/' + a.id + ' missing fields');
    const start = {...role.start};
    for (const [k,v] of Object.entries(a.start || {})) start[k] = Math.max(0, Math.min(100, start[k] + v));
    console.log(`  ${rid} ${a.id}: start ${keys.map(k => k + '=' + start[k]).join(', ')}`);
  });
  for (const [si, st] of role.stages.entries()) {
    st.variants.forEach((v, vi) => {
      if (/\{classGen\}/.test(v.text)) console.log('  token in', rid, si, vi, '->', v.text.replace('{classGen}', '7 класса'));
    });
  }
}
console.log('GRADES', S.grades.map(g => g.id + ':' + g.band).join(' '));
console.log('ERRORS', errs.length); errs.forEach(e => console.log(' -', e));

