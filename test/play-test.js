/* Полный автотест «Школьного дня» в headless Chrome:
   прохождение всех трёх ролей, мини-игры, финал, сохранение, мобильный вид. */
const path = require('path');
const { startServer } = require('./serve');
const { launchChrome, sleep } = require('./cdp');

const root = path.resolve(__dirname, '..');
const shots = path.join(root, 'screenshots');

function solverCode(type, mode) {
  return `(() => {
    if (window.__solver) { clearInterval(window.__solver); window.__solver = null; }
    const mode = ${JSON.stringify(mode)};
    const type = ${JSON.stringify(type)};
    window.__solver = setInterval(() => {
      const res = document.querySelector('#mg-result');
      if (res && !res.hidden) { clearInterval(window.__solver); window.__solver = null; return; }
      if (type === 'quiz') {
        const answers = Array.from(document.querySelectorAll('#quiz-answers .answer'));
        if (!answers.length) return;
        const qEl = document.querySelector('#quiz-question');
        if (!qEl) return;
        let correct = null;
        for (const bank of Object.values(GAME_QUESTIONS)) {
          const item = bank.find(x => x.q === qEl.textContent);
          if (item) { correct = item.correct; break; }
        }
        let target = null;
        if (mode === 'perfect') target = answers.find(b => b.querySelector('.answer-text').textContent === correct);
        else if (mode === 'wrong') target = answers.find(b => b.querySelector('.answer-text').textContent !== correct);
        if (target && !target.disabled) target.click();
      } else if (type === 'timing') {
        const btn = document.querySelector('#throw-btn');
        const ball = document.querySelector('#timing-ball');
        const zone = document.querySelector('#timing-zone');
        if (!btn || btn.disabled || !ball || !zone) return;
        const bx = ball.getBoundingClientRect();
        const zx = zone.getBoundingClientRect();
        const center = bx.left + bx.width / 2;
        if (mode === 'perfect') {
          if (center >= zx.left + 6 && center <= zx.right - 6) btn.click();
        } else if (mode === 'wrong') {
          if (center < zx.left - 70 || center > zx.right + 70) btn.click();
        }
      } else if (type === 'attention') {
        if (mode !== 'perfect') return;
        document.querySelectorAll('.desk.active').forEach(d => d.click());
      }
    }, ${type === 'timing' ? 8 : 50});
  })()`;
}

async function pressKey(cdp, key, code, vk) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: key });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}

async function testKeyboardQuiz(cdp) {
  await cdp.setViewport(1280, 900, false);
  await cdp.send('Page.reload');
  await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
  await sleep(400);
  await cdp.eval("document.querySelector('.btn-role[data-role=\"student\"]').click()");
  await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')", 5000);
  await sleep(150);
  await cdp.eval("document.querySelector('#btn-setup-start').click()");
  await cdp.waitFor("!!document.querySelector('#screen-game.is-active')");
  await sleep(250);
  await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
  await cdp.waitFor("!!document.querySelector('#btn-next')", 4000);
  await sleep(150);
  await cdp.eval("document.querySelector('#btn-next').click()");
  await cdp.waitFor("!!document.querySelector('#event-card .option')", 4000);
  await sleep(250);
  await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
  await cdp.waitFor("!!document.querySelector('#quiz-answers .answer')", 4000);
  // В вопросе может быть 2 или 3 вопроса (зависит от случайного варианта события),
  // поэтому отвечаем, пока не появится экран результата.
  let answered = 0;
  for (let guard = 0; guard < 6; guard++) {
    // ждём либо экран результата, либо новый вопрос с активными кнопками
    await cdp.waitFor("(() => { const r = document.querySelector('#mg-result'); if (r && !r.hidden) return true; const a = document.querySelector('#quiz-answers .answer'); return !!(a && !a.disabled); })()", 6000);
    const done = await cdp.eval("(() => { const r = document.querySelector('#mg-result'); return !!(r && !r.hidden); })()");
    if (done) break;
    await sleep(200);
    const idx = await cdp.eval(`(() => {
      const qEl = document.querySelector('#quiz-question');
      let correct = null;
      for (const bank of Object.values(GAME_QUESTIONS)) {
        const item = bank.find(x => x.q === qEl.textContent);
        if (item) { correct = item.correct; break; }
      }
      const answers = Array.from(document.querySelectorAll('#quiz-answers .answer'));
      return answers.findIndex(b => b.querySelector('.answer-text').textContent === correct);
    })()`);
    const key = String(idx + 1);
    await pressKey(cdp, key, 'Digit' + key, 48 + Number(key));
    answered++;
    await sleep(450);
  }
  await cdp.waitFor("(() => { const r = document.querySelector('#mg-result'); return !!(r && !r.hidden); })()", 6000);
  const summary = await cdp.eval("document.querySelector('.mg-res-sum').textContent");
  const m = /^Верно: (\d+) из (\d+)$/.exec(summary);
  if (!m || m[1] !== m[2] || Number(m[2]) !== answered) {
    throw new Error('Keyboard test: answered ' + answered + ' questions, result: ' + summary);
  }
  // закрыть мини-игру и выйти в меню
  await cdp.eval("document.querySelector('#mg-continue').click()");
  await cdp.waitFor("!!document.querySelector('#btn-next')", 4000);
  await cdp.eval("document.querySelector('#btn-exit').click()");
  await cdp.waitFor("!document.querySelector('#modal').hidden");
  await cdp.eval("document.querySelectorAll('#modal-actions button')[1].click()");
  await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
  return summary;
}

async function waitForMinigame(cdp, timeout) {
  await cdp.waitFor("!document.querySelector('#mg-overlay').hidden || !!document.querySelector('#btn-next') || document.querySelector('#screen-end.is-active') !== null", timeout || 5000);
}

async function playRole(cdp, roleId, opts) {
  opts = opts || {};
  const strategy = opts.strategy || (() => 0);
  const mgMode = opts.mgMode || 'perfect';
  const modeName = opts.name || roleId;

  // перейти в меню, если мы на финальном экране или посреди дня
  if (await cdp.eval("!!document.querySelector('#screen-end.is-active')")) {
    await cdp.eval("document.querySelector('#btn-to-menu').click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
    await sleep(250);
  } else if (await cdp.eval("!!document.querySelector('#screen-game.is-active')")) {
    await cdp.eval("document.querySelector('#btn-exit').click()");
    await cdp.waitFor("!document.querySelector('#modal').hidden");
    await cdp.eval("document.querySelectorAll('#modal-actions button')[1].click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
    await sleep(250);
  } else if (await cdp.eval("!!document.querySelector('#screen-setup.is-active')")) {
    await cdp.eval("document.querySelector('#btn-setup-back').click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
    await sleep(250);
  }
  await cdp.eval(`document.querySelector('.btn-role[data-role="${roleId}"]').click()`);
  await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')");
  await sleep(200);

  // выбор класса и типажа
  const grade = opts.grade || '7';
  const archetype = opts.archetype || null;
  await cdp.eval(`(() => {
    const gb = document.querySelector('.grade-btn[data-grade="${grade}"]');
    if (gb) gb.click();
    const cards = Array.from(document.querySelectorAll('.arch-card'));
    if (${JSON.stringify(archetype)} === null) { if (cards[0]) cards[0].click(); }
    else { const c = document.querySelector('.arch-card[data-arch="${archetype}"]'); if (c) c.click(); }
  })()`);
  await sleep(180);
  if (opts.onSetup) await opts.onSetup(grade, archetype);
  await cdp.eval("document.querySelector('#btn-setup-start').click()");
  await cdp.waitFor("!!document.querySelector('#screen-game.is-active')");
  await sleep(250);

  let stage = 0;
  let guard = 0;
  let mgSeen = 0;
  const mgTypes = [];
  while (guard++ < 100) {
    if (await cdp.eval("!!document.querySelector('#screen-end.is-active')")) break;
    if (await cdp.eval("!document.querySelector('#mg-overlay').hidden")) { await sleep(80); continue; }

    const hasNext = await cdp.eval("!!document.querySelector('#btn-next')");
    if (hasNext) {
      if (opts.onReply) await opts.onReply(stage);
      await cdp.eval("document.querySelector('#btn-next').click()");
      await sleep(260);
      continue;
    }
    const optCount = await cdp.eval("document.querySelectorAll('#event-card .option').length");
    if (!optCount) { await sleep(80); continue; }

    stage++;
    const title = await cdp.eval("document.querySelector('#event-card .event-title').textContent");
    const idx = strategy(stage, title, optCount);
    if (opts.onStage) await opts.onStage(stage, title, idx);
    await cdp.eval(`document.querySelectorAll('#event-card .option')[${idx}].click()`);
    await waitForMinigame(cdp, 5000);

    const hasMg = await cdp.eval("!document.querySelector('#mg-overlay').hidden");
    if (hasMg) {
      const mgType = await cdp.eval("document.querySelector('#quiz-answers') ? 'quiz' : (document.querySelector('#throw-btn') ? 'timing' : 'attention')");
      mgSeen++;
      mgTypes.push(mgType);
      const mgTitle = await cdp.eval("document.querySelector('#mg-title').textContent");
      if (opts.onMinigame) await opts.onMinigame(stage, mgType, mgTitle);
      await cdp.eval(solverCode(mgType, mgMode));
      await cdp.waitFor("(() => { const r = document.querySelector('#mg-result'); return !!(r && !r.hidden); })()", 60000);
      await sleep(150);
      if (opts.onMgResult) await opts.onMgResult(stage, mgType);
      await cdp.eval("document.querySelector('#mg-continue').click()");
      await cdp.waitFor("!!document.querySelector('#btn-next') || !!document.querySelector('#screen-end.is-active')", 5000);
      await sleep(120);
    }
  }
  await cdp.waitFor("!!document.querySelector('#screen-end.is-active')", 6000);
  await sleep(1300); // дать анимации звёзд и конфетти отыграть
  const result = await cdp.eval(`(() => {
    const title = document.querySelector('#end-title').textContent;
    const stars = document.querySelectorAll('.star.on').length;
    const stats = Array.from(document.querySelectorAll('.end-stat')).map(el => {
      const name = el.querySelector('.end-stat-head span').textContent.trim();
      const val = el.querySelector('.end-stat-head b').textContent;
      return name + ': ' + val;
    });
    const ach = Array.from(document.querySelectorAll('.ach.unlocked .ach-main b')).map(el => el.textContent);
    const best = document.querySelector('.end-best').textContent;
    const verdict = document.querySelector('.end-verdict').textContent;
    const tags = Array.from(document.querySelectorAll('.end-tag')).map(el => el.textContent.trim());
    const kicker = document.querySelector('.end-kicker').textContent;
    const chip = document.querySelector('#role-chip').textContent.replace(/\\s+/g, ' ').trim();
    return { title, stars, stats, ach, best, verdict, tags, kicker, chip };
  })()`);
  result.role = roleId;
  result.stages = stage;
  result.minigames = mgSeen;
  result.mgTypes = mgTypes;
  result.grade = grade;
  result.archetype = archetype || 'first';
  if (opts.onEnd) await opts.onEnd(result);
  console.log(`[${modeName}] class=${grade} arch=${result.archetype} stages=${stage} minigames=${mgSeen} (${mgTypes.join(', ')}) stars=${result.stars} title="${result.title}"`);
  console.log('   chip:', result.chip, '| tags:', result.tags.join(' / '));
  console.log('   stats:', result.stats.join(' | '));
  console.log('   achievements:', result.ach.length ? result.ach.join(', ') : '—');
  console.log('   best:', result.best);
  return result;
}

async function toMenu(cdp) {
  const where = await cdp.eval(`(() => {
    for (const id of ['screen-menu', 'screen-setup', 'screen-game', 'screen-end']) {
      const el = document.getElementById(id);
      if (el && el.classList.contains('is-active')) return id;
    }
    return 'none';
  })()`);
  if (where === 'screen-end') {
    await cdp.eval("document.querySelector('#btn-to-menu').click()");
  } else if (where === 'screen-game') {
    await cdp.eval("document.querySelector('#btn-exit').click()");
    await cdp.waitFor("!document.querySelector('#modal').hidden", 3000);
    await cdp.eval("document.querySelectorAll('#modal-actions button')[1].click()");
  } else if (where === 'screen-setup') {
    await cdp.eval("document.querySelector('#btn-setup-back').click()");
  }
  await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')", 4000);
  await sleep(200);
}

async function startFromSetup(cdp, roleId, grade, archetype) {
  await toMenu(cdp);
  await cdp.eval(`document.querySelector('.btn-role[data-role="${roleId}"]').click()`);
  await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')", 4000);
  await sleep(150);
  await cdp.eval(`document.querySelector('.grade-btn[data-grade="${grade}"]').click()`);
  if (archetype) await cdp.eval(`document.querySelector('.arch-card[data-arch="${archetype}"]').click()`);
  await sleep(150);
}

async function readSetup(cdp) {
  return await cdp.eval(`(() => {
    const g = document.querySelector('.grade-btn.selected');
    const a = document.querySelector('.arch-card.selected');
    return {
      grade: g ? g.dataset.grade : null,
      arch: a ? a.dataset.arch : null,
      summary: document.querySelector('#setup-summary').textContent.replace(/\\s+/g, ' ').trim(),
      note: document.querySelector('#grade-note').textContent
    };
  })()`);
}

async function readQuizInfo(cdp) {
  return await cdp.eval(`(() => {
    const qEl = document.querySelector('#quiz-question');
    let lvl = null, subject = null;
    for (const [name, bank] of Object.entries(GAME_QUESTIONS)) {
      const item = bank.find(x => x.q === qEl.textContent);
      if (item) { lvl = item.lvl; subject = name; break; }
    }
    return {
      pill: document.querySelector('.quiz-pill').textContent.replace(/\\s+/g, ' ').trim(),
      lvl: lvl, subject: subject,
      timer: parseInt(document.querySelector('#mg-timer-num').textContent, 10),
      title: document.querySelector('#mg-title').textContent
    };
  })()`);
}

async function solveQuizPerfect(cdp) {
  await cdp.eval(solverCode('quiz', 'perfect'));
  await cdp.waitFor("(() => { const r = document.querySelector('#mg-result'); return !!(r && !r.hidden); })()", 60000);
  await sleep(120);
  return await cdp.eval(`(() => ({
    summary: document.querySelector('.mg-res-sum').textContent,
    deltas: document.querySelector('#mg-result .delta-list').textContent.replace(/\\s+/g, ' ').trim()
  }))()`);
}

async function exitFromGame(cdp) {
  await cdp.eval("document.querySelector('#btn-exit').click()");
  await cdp.waitFor("!document.querySelector('#modal').hidden", 3000);
  await cdp.eval("document.querySelectorAll('#modal-actions button')[1].click()");
  await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')", 4000);
  await sleep(150);
}

async function exitToMenuAfterQuiz(cdp) {
  await cdp.waitFor("!!document.querySelector('#btn-next')", 5000);
  await sleep(120);
  await exitFromGame(cdp);
}

async function runSetupChecks(cdp) {
  const out = { ok: {} };

  // --- A. Ученик: 5 класс + Отличник ---
  await startFromSetup(cdp, 'student', '5', 'otlichnik');
  await sleep(250);
  await cdp.screenshot(path.join(shots, 'setup.png'), { fullPage: true, maxWidth: 1280 });
  const setupA = await readSetup(cdp);
  await cdp.eval("document.querySelector('#btn-setup-start').click()");
  await cdp.waitFor("!!document.querySelector('#screen-game.is-active')", 4000);
  await sleep(220);
  const startA = await cdp.eval(`(() => ({
    chip: document.querySelector('#role-chip').textContent.replace(/\\s+/g, ' ').trim(),
    stats: Array.from(document.querySelectorAll('.stat-card')).map(c => c.dataset.stat + '=' + c.querySelector('.stat-val').textContent)
  }))()`);
  await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
  await cdp.waitFor("!!document.querySelector('#btn-next')", 4000);
  await sleep(120);
  await cdp.eval("document.querySelector('#btn-next').click()");
  await cdp.waitFor("document.querySelectorAll('#event-card .option').length > 0", 4000);
  await sleep(200);
  await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
  await cdp.waitFor("!!document.querySelector('#quiz-answers .answer')", 5000);
  await sleep(120);
  const quizA = await readQuizInfo(cdp);
  const quizResultA = await solveQuizPerfect(cdp);
  const mResA = /Верно: (\d+) из (\d+)/.exec(quizResultA.summary);
  const correctA = mResA ? Number(mResA[1]) : 0;
  const perCorrectA = quizA.title === 'Самостоятельная по математике' ? 6 : 7; // 5 или 6 + 1 от Отличника
  await cdp.eval("document.querySelector('#mg-continue').click()");
  await exitToMenuAfterQuiz(cdp);
  out.a = {
    setup: setupA, start: startA, quiz: quizA, result: quizResultA, correct: correctA, perCorrect: perCorrectA,
    pass: setupA.grade === '5' && setupA.arch === 'otlichnik'
      && /Настроение: 68/.test(setupA.summary) && /Успеваемость: 72/.test(setupA.summary) && /Популярность: 50/.test(setupA.summary) && /Блиц: 24 сек/.test(setupA.summary)
      && /5 класс/.test(startA.chip) && startA.stats.includes('mood=68') && startA.stats.includes('grades=72') && startA.stats.includes('rep=50')
      && /5 класс/.test(quizA.pill) && quizA.lvl === 1 && quizA.subject === 'math' && quizA.timer >= 22
      && correctA > 0 && quizResultA.deltas.includes('Успеваемость +' + (correctA * perCorrectA))
  };
  console.log('[setup A] 5 класс + Отличник:', JSON.stringify(setupA.summary));
  console.log('   старт:', startA.chip, '|', startA.stats.join(', '), '| блиц:', quizA.pill, 'lvl', quizA.lvl, 'таймер', quizA.timer, '| итог:', quizResultA.summary, '|', quizResultA.deltas, '|', out.a.pass ? 'PASS' : 'FAIL');

  // --- B. Ученик: 7 класс + Хулиган (бонус к популярности) ---
  await startFromSetup(cdp, 'student', '7', 'huligan');
  const setupB = await readSetup(cdp);
  await cdp.eval("document.querySelector('#btn-setup-start').click()");
  await cdp.waitFor("!!document.querySelector('#screen-game.is-active')", 4000);
  await sleep(220);
  await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
  await cdp.waitFor("!!document.querySelector('#btn-next')", 4000);
  await sleep(150);
  const replyB = await cdp.eval("document.querySelector('#event-card .delta-list').textContent.replace(/\\s+/g, ' ').trim()");
  await exitFromGame(cdp);
  out.b = {
    setup: setupB, reply: replyB,
    pass: /Настроение: 74/.test(setupB.summary) && /Успеваемость: 52/.test(setupB.summary) && /Популярность: 67/.test(setupB.summary) && /Блиц: 20 сек/.test(setupB.summary) && replyB.includes('Популярность +8')
  };
  console.log('[setup B] 7 класс + Хулиган:', JSON.stringify(setupB.summary), '| ответ:', replyB, '|', out.b.pass ? 'PASS' : 'FAIL');

  // --- C. Учитель: 11 класс + Добрый учитель (ищем вариант с блицем на 2-м уроке) ---
  let cState = null;
  for (let attempt = 1; attempt <= 12; attempt++) {
    await startFromSetup(cdp, 'teacher', '11', 'kind');
    if (attempt === 1) {
      await sleep(250);
      await cdp.screenshot(path.join(shots, 'setup-teacher.png'), { fullPage: true, maxWidth: 1280 });
    }
    const setupC = await readSetup(cdp);
    await cdp.eval("document.querySelector('#btn-setup-start').click()");
    await cdp.waitFor("!!document.querySelector('#screen-game.is-active')", 4000);
    await sleep(220);
    const startC = await cdp.eval(`(() => ({
      chip: document.querySelector('#role-chip').textContent.replace(/\\s+/g, ' ').trim(),
      stats: Array.from(document.querySelectorAll('.stat-card')).map(c => c.dataset.stat + '=' + c.querySelector('.stat-val').textContent)
    }))()`);
    await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
    await cdp.waitFor("!!document.querySelector('#btn-next')", 4000);
    await sleep(100);
    await cdp.eval("document.querySelector('#btn-next').click()");
    await cdp.waitFor("document.querySelectorAll('#event-card .option').length > 0", 4000);
    await sleep(180);
    const stage2Title = await cdp.eval("document.querySelector('#event-card .event-title').textContent");
    if (stage2Title !== 'Первый урок. Дроби') {
      await exitFromGame(cdp);
      continue;
    }
    await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
    await cdp.waitFor("!!document.querySelector('#quiz-answers .answer')", 5000);
    await sleep(120);
    const quizC = await readQuizInfo(cdp);
    const quizResultC = await solveQuizPerfect(cdp);
    await cdp.eval("document.querySelector('#mg-continue').click()");
    await exitToMenuAfterQuiz(cdp);
    cState = { setup: setupC, start: startC, quiz: quizC, result: quizResultC, attempts: attempt };
    break;
  }
  out.c = Object.assign({}, cState || {}, {
    pass: !!cState && /Порядок: 54/.test(cState.setup.summary) && /Знания класса: 63/.test(cState.setup.summary) && /Энергия: 74/.test(cState.setup.summary) && /Блиц: 18 сек/.test(cState.setup.summary)
      && /11 класс/.test(cState.start.chip) && cState.start.stats.includes('order=54') && cState.start.stats.includes('knowledge=63') && cState.start.stats.includes('energy=74')
      && /11 класс/.test(cState.quiz.pill) && cState.quiz.lvl === 3 && cState.quiz.timer <= 18 && cState.quiz.timer >= 15
      && cState.result.deltas.includes('Знания класса +21') && cState.result.deltas.includes('Порядок +6')
  });
  if (cState) {
    console.log('[setup C] 11 класс + Добрый учитель (попыток: ' + cState.attempts + '):', JSON.stringify(cState.setup.summary));
    console.log('   старт:', cState.start.chip, '|', cState.start.stats.join(', '), '| блиц:', cState.quiz.pill, 'lvl', cState.quiz.lvl, 'таймер', cState.quiz.timer, '| итог:', cState.result.deltas, '|', out.c.pass ? 'PASS' : 'FAIL');
  } else {
    console.log('[setup C] не удалось получить вариант с блицем — FAIL');
  }

  // --- D. Молодой специалист: +5 секунд; затем проверка сохранения выбора ---
  await startFromSetup(cdp, 'teacher', '7', 'young');
  const setupD = await readSetup(cdp);
  out.d = { setup: setupD, pass: /Блиц: 25 сек/.test(setupD.summary) && setupD.grade === '7' && setupD.arch === 'young' };
  console.log('[setup D] 7 класс + Молодой специалист:', JSON.stringify(setupD.summary), '|', out.d.pass ? 'PASS' : 'FAIL');
  await cdp.eval("document.querySelector('#btn-setup-cancel').click()");
  await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')", 4000);
  await sleep(200);
  await cdp.send('Page.reload');
  await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
  await sleep(400);
  await cdp.eval("document.querySelector('.btn-role[data-role=\"teacher\"]').click()");
  await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')", 4000);
  await sleep(150);
  const persisted = await readSetup(cdp);
  await cdp.eval("document.querySelector('#btn-setup-back').click()");
  await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')", 4000);
  out.e = { persisted: persisted, pass: persisted.grade === '7' && persisted.arch === 'young' };
  console.log('[setup E] сохранение после перезагрузки:', persisted.grade, persisted.arch, '|', out.e.pass ? 'PASS' : 'FAIL');

  return out;
}

(async () => {
  const { server, port } = await startServer(root, 0);
  const url = 'http://127.0.0.1:' + port + '/';
  const { cdp, cleanup, errors } = await launchChrome(url);
  let failed = false;
  try {
    await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
    console.log('GAME_QUESTIONS visible in page:', await cdp.eval("typeof GAME_QUESTIONS"));

    // --- Ученик: хорошая игра, первые варианты ---
    let shotQuiz = false, shotTiming = false, shotReply = false;
    const student = await playRole(cdp, 'student', {
      name: 'student-good',
      strategy: () => 0,
      onStage: async (stage, title) => {
        if (stage === 1) await cdp.screenshot(path.join(shots, 'game-student.png'));
      },
      onMinigame: async (stage, mgType) => {
        if (mgType === 'quiz' && !shotQuiz) {
          shotQuiz = true;
          await sleep(250);
          await cdp.screenshot(path.join(shots, 'minigame-quiz.png'));
        }
        if (mgType === 'timing' && !shotTiming) {
          shotTiming = true;
          await sleep(350);
          await cdp.screenshot(path.join(shots, 'minigame-timing.png'));
        }
      },
      onReply: async (stage) => {
        if (stage === 2 && !shotReply) {
          shotReply = true;
          await sleep(350);
          await cdp.screenshot(path.join(shots, 'reply.png'));
        }
      },
      onEnd: async () => {
        await cdp.waitFor("!document.querySelector('#confetti')", 6000);
        await cdp.screenshot(path.join(shots, 'end-student.png'));
      }
    });

    // после финала — в меню, проверить рекорд
    await cdp.eval("document.querySelector('#btn-to-menu').click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
    await sleep(400);
    console.log('menu best for student:', await cdp.eval("document.querySelector('.role-card .role-best').textContent.trim()"));

    // --- Учитель: хорошая игра ---
    let shotAttTeacher = false;
    const teacher = await playRole(cdp, 'teacher', {
      name: 'teacher-good',
      strategy: () => 0,
      onStage: async (stage) => {
        if (stage === 1) { await sleep(150); await cdp.screenshot(path.join(shots, 'game-teacher.png')); }
      },
      onMinigame: async (stage, mgType) => {
        if (mgType === 'attention' && !shotAttTeacher) {
          shotAttTeacher = true;
          // дать появиться паре проблем
          await sleep(3200);
          await cdp.screenshot(path.join(shots, 'minigame-attention-class.png'));
        }
      },
      onEnd: async () => {
        await cdp.waitFor("!document.querySelector('#confetti')", 6000);
        await cdp.screenshot(path.join(shots, 'end-teacher.png'));
      }
    });

    // --- Директор: хорошая игра ---
    let shotAttSchool = false;
    let shotAttClass = false;
    const principal = await playRole(cdp, 'principal', {
      name: 'principal-good',
      strategy: () => 0,
      onStage: async (stage) => {
        if (stage === 1) { await sleep(150); await cdp.screenshot(path.join(shots, 'game-principal.png')); }
      },
      onMinigame: async (stage, mgType, mgTitle) => {
        if (mgType === 'attention' && mgTitle === 'Обход школы' && !shotAttSchool) {
          shotAttSchool = true;
          await sleep(3200);
          await cdp.screenshot(path.join(shots, 'minigame-attention-school.png'));
        } else if (mgType === 'attention' && mgTitle !== 'Обход школы' && !shotAttClass) {
          shotAttClass = true;
          await sleep(3200);
          await cdp.screenshot(path.join(shots, 'minigame-attention-principal-class.png'));
        }
      },
      onEnd: async () => {
        await cdp.waitFor("!document.querySelector('#confetti')", 6000);
        await cdp.screenshot(path.join(shots, 'end-principal.png'));
      }
    });
    if (!shotAttSchool) console.log('NOTE: «Обход школы» не выпал в этом прогоне — перейду к отдельному прогону для скриншота.');

    // --- Учитель: плохая игра (проверка провалов мини-игр) ---
    const teacherBad = await playRole(cdp, 'teacher', {
      name: 'teacher-poor',
      strategy: () => 0,
      mgMode: 'wrong'
    });

    // --- Выход из игры через подтверждение ---
    await cdp.eval("document.querySelector('#btn-to-menu').click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
    await sleep(300);
    await cdp.eval("document.querySelector('.btn-role[data-role=\"student\"]').click()");
    await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')");
    await sleep(150);
    await cdp.eval("document.querySelector('#btn-setup-start').click()");
    await cdp.waitFor("!!document.querySelector('#screen-game.is-active')");
    await sleep(200);
    await cdp.eval("document.querySelector('#btn-exit').click()");
    await cdp.waitFor("!document.querySelector('#modal').hidden");
    const modalTitle = await cdp.eval("document.querySelector('#modal-title').textContent");
    await cdp.eval("document.querySelectorAll('#modal-actions button')[0].click()");
    await sleep(150);
    const stillGame = await cdp.eval("!!document.querySelector('#screen-game.is-active') && document.querySelector('#modal').hidden");
    await cdp.eval("document.querySelector('#btn-exit').click()");
    await cdp.waitFor("!document.querySelector('#modal').hidden");
    await cdp.eval("document.querySelectorAll('#modal-actions button')[1].click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')");
    console.log('exit modal:', modalTitle, '| stay works:', stillGame, '| exit works: true');

    // --- Перезагрузка: рекорды должны сохраниться ---
    await cdp.send('Page.reload');
    await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
    await sleep(500);
    const bests = await cdp.eval("Array.from(document.querySelectorAll('.role-card')).map(c => c.querySelector('.role-name').textContent + ': ' + c.querySelector('.role-best').textContent.trim())");
    console.log('after reload bests:');
    bests.forEach((b) => console.log('   ', b));

    // --- Класс и типаж: проверка механики ---
    const setupRes = await runSetupChecks(cdp);

    // --- Мобильный вид ---
    await cdp.setViewport(390, 844, true);
    await cdp.send('Page.reload');
    await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
    await sleep(700);
    await cdp.screenshot(path.join(shots, 'mobile-menu.png'));
    await cdp.eval("document.querySelector('.btn-role[data-role=\"student\"]').click()");
    await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')");
    await sleep(300);
    await cdp.screenshot(path.join(shots, 'mobile-setup.png'));
    const mobileSetupWidth = await cdp.eval('document.documentElement.scrollWidth');
    await cdp.eval("document.querySelector('#btn-setup-start').click()");
    await cdp.waitFor("!!document.querySelector('#screen-game.is-active')");
    await sleep(500);
    await cdp.screenshot(path.join(shots, 'mobile-game.png'));
    console.log('mobile scroll width:', await cdp.eval('document.documentElement.scrollWidth'), 'viewport:', await cdp.eval('window.innerWidth'), '| setup width:', mobileSetupWidth);

    // мини-игра на мобильном
    let mobileQuizShot = false;
    const mobileRun = await playRole(cdp, 'student', {
      name: 'student-mobile',
      strategy: () => 0,
      onMinigame: async (stage, mgType) => {
        if (mgType === 'quiz' && !mobileQuizShot) {
          mobileQuizShot = true;
          await sleep(300);
          await cdp.screenshot(path.join(shots, 'mobile-quiz.png'));
        }
      }
    });
    if (!mobileQuizShot) console.log('WARNING: quiz did not appear in mobile run');

    // --- Клавиатура: ответы в блице цифрами 1–4 ---
    await cdp.waitFor("!!document.querySelector('#screen-end.is-active')", 5000);
    const keyboardSummary = await testKeyboardQuiz(cdp);
    console.log('keyboard quiz summary:', keyboardSummary);

    // --- Отдельный прогон директора ради скриншота «Обход школы» (если не выпал) ---
    if (!shotAttSchool) {
      for (let attempt = 0; attempt < 3 && !shotAttSchool; attempt++) {
        await cdp.setViewport(1280, 900, false);
        const res = await playRole(cdp, 'principal', {
          name: 'principal-extra-' + (attempt + 1),
          strategy: (stage) => 0,
          onMinigame: async (stage, mgType, mgTitle) => {
            if (mgType === 'attention' && mgTitle === 'Обход школы' && !shotAttSchool) {
              shotAttSchool = true;
              await sleep(3200);
              await cdp.screenshot(path.join(shots, 'minigame-attention-school.png'));
            }
          }
        });
        if (!shotAttSchool) {
          await cdp.eval("document.querySelector('#btn-to-menu').click()");
          await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')", 5000);
          await sleep(200);
        }
      }
    }

    // --- Узкий экран 360px: проверка горизонтальной прокрутки ---
    await cdp.setViewport(360, 740, true);
    await cdp.send('Page.reload');
    await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
    await sleep(500);
    const narrowMenuWidth = await cdp.eval('document.documentElement.scrollWidth');
    await cdp.screenshot(path.join(shots, 'mobile-360-menu.png'));
    await cdp.eval("document.querySelector('.btn-role[data-role=\"student\"]').click()");
    await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')");
    await sleep(200);
    const narrowSetupWidth = await cdp.eval('document.documentElement.scrollWidth');
    await cdp.screenshot(path.join(shots, 'mobile-360-setup.png'));
    await cdp.eval("document.querySelector('#btn-setup-start').click()");
    await cdp.waitFor("!!document.querySelector('#screen-game.is-active')");
    await sleep(300);
    const narrowGameWidth = await cdp.eval('document.documentElement.scrollWidth');
    await cdp.screenshot(path.join(shots, 'mobile-360-game.png'));

    // простые утверждения
    const checks = [
      ['student 9 stages', student.stages === 9],
      ['teacher 9 stages', teacher.stages === 9],
      ['principal 9 stages', principal.stages === 9],
      ['student has minigames', student.minigames > 0],
      ['student stars 1..5', student.stars >= 1 && student.stars <= 5],
      ['teacher recorded on menu', bests.some((b) => b.startsWith('Учитель') && b.includes('ср. балл'))],
      ['principal recorded on menu', bests.some((b) => b.startsWith('Директор') && b.includes('ср. балл'))],
      ['student recorded on menu', bests.some((b) => b.startsWith('Ученик') && b.includes('ср. балл'))],
      ['exit stayed', stillGame === true],
      ['roles show class and archetype', [student, teacher, principal].every((r) => r.tags.length === 2 && /класс/.test(r.tags[0]) && /класс/.test(r.chip))],
      ['setup A: 5 класс + Отличник (старт, блиц lvl 1, 24 с, бонус)', setupRes.a.pass],
      ['setup B: 7 класс + Хулиган (+2 к популярности)', setupRes.b.pass],
      ['setup C: 11 класс + Добрый учитель (старт, lvl 3, 18 с, +21 знания)', setupRes.c.pass],
      ['setup D: Молодой специалист (+5 секунд)', setupRes.d.pass],
      ['setup E: выбор сохраняется после перезагрузки', setupRes.e.pass],
      ['keyboard quiz perfect', /^Верно: ([23]) из \1$/.test(keyboardSummary)],
      ['mobile setup no overflow', mobileSetupWidth <= 390],
      ['narrow 360 menu no overflow', narrowMenuWidth <= 360],
      ['narrow 360 setup no overflow', narrowSetupWidth <= 360],
      ['narrow 360 game no overflow', narrowGameWidth <= 360],
      ['no page errors', errors.length === 0]
    ];
    console.log('\nCHECKS:');
    checks.forEach(([name, ok]) => console.log(' ', ok ? 'PASS' : 'FAIL', '-', name));
    if (checks.some(([, ok]) => !ok)) failed = true;
    if (errors.length) console.log('\nPAGE ERRORS:\n' + errors.join('\n'));
  } catch (err) {
    failed = true;
    console.error('TEST CRASHED:', err.message);
    console.error('page errors:', errors);
    try { await cdp.screenshot(path.join(shots, 'crash.png')); } catch (e) { /* ignore */ }
  } finally {
    cleanup();
    server.close();
    process.exitCode = failed ? 1 : 0;
  }
})();
