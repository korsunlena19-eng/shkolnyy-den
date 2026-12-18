/* Школьный день — игровая логика */
(function () {
  'use strict';

  const ROLES = window.GAME_ROLES || {};
  const ROLE_ORDER = ['student', 'teacher', 'principal'];
  const QUESTIONS = (typeof GAME_QUESTIONS !== 'undefined') ? GAME_QUESTIONS : {};
  const SETUP = (typeof GAME_SETUP !== 'undefined') ? GAME_SETUP : { grades: [], bands: {}, archetypes: {} };
  const FOCUS_STAT = { student: 'grades', teacher: 'knowledge', principal: 'order' };
  const SETUP_COPY = {
    student: { heading: 'Ты — ученик', gradeSub: 'В каком классе ты учишься?', archSub: 'Кто ты в классе?' },
    teacher: { heading: 'Ты — учитель', gradeSub: 'Класс, в котором ты ведёшь уроки и классное руководство', archSub: 'Какой ты учитель?' },
    principal: { heading: 'Ты — директор', gradeSub: 'Параллель, за которой ты присматриваешь', archSub: 'Какой ты руководитель?' }
  };
  const STORAGE_KEY = 'shkolnyy-den-v1';
  const STAT_COLORS = {
    mood: '#F28A3C', grades: '#3E7BFA', rep: '#9B6CF6',
    order: '#E8743B', knowledge: '#3E7BFA', energy: '#E0AA1A',
    budget: '#2FA36B'
  };
  const SUBJECT_NAMES = {
    math: 'Математика', rus: 'Русский язык', lit: 'Литература',
    eng: 'Английский язык', school: 'Школьные правила'
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const app = document.getElementById('app');

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const prefersReduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- Сохранение ---------- */
  let save = { best: {}, muted: false, setup: {} };

  function loadSave() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        save.best = (parsed.best && typeof parsed.best === 'object') ? parsed.best : {};
        save.muted = !!parsed.muted;
        save.setup = (parsed.setup && typeof parsed.setup === 'object') ? parsed.setup : {};
      }
    } catch (err) { /* localStorage может быть недоступен */ }
  }

  function persist() {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (err) { /* игнорируем */ }
  }

  /* ---------- Звук ---------- */
  const Sound = {
    ctx: null,
    muted: false,
    ensure() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        if (!this.ctx) this.ctx = new AC();
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return this.ctx;
      } catch (err) { return null; }
    },
    tone(freq, delay, dur, type, gain) {
      if (this.muted) return;
      const ctx = this.ensure();
      if (!ctx) return;
      try {
        const t0 = ctx.currentTime + (delay || 0);
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain || 0.04, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + dur + 0.03);
      } catch (err) { /* звук не критичен */ }
    },
    click() { this.tone(620, 0, 0.06, 'triangle', 0.035); },
    pop() { this.tone(520 + Math.random() * 160, 0, 0.05, 'square', 0.02); },
    good() { this.tone(660, 0, 0.12, 'triangle', 0.045); this.tone(880, 0.1, 0.16, 'triangle', 0.045); },
    bad() { this.tone(230, 0, 0.18, 'sawtooth', 0.028); this.tone(175, 0.12, 0.22, 'sawtooth', 0.024); },
    soft() { this.tone(440, 0, 0.2, 'sine', 0.04); this.tone(330, 0.16, 0.28, 'sine', 0.035); },
    bell() { this.tone(880, 0, 0.45, 'sine', 0.045); this.tone(1320, 0.1, 0.55, 'sine', 0.03); },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, i * 0.12, 0.3, 'triangle', 0.05));
    }
  };

  function updateSoundButtons() {
    $$('.js-sound').forEach((btn) => {
      btn.textContent = Sound.muted ? '🔇' : '🔊';
      btn.setAttribute('aria-label', Sound.muted ? 'Включить звук' : 'Выключить звук');
      btn.title = Sound.muted ? 'Включить звук' : 'Выключить звук';
    });
  }

  function toggleSound() {
    Sound.muted = !Sound.muted;
    save.muted = Sound.muted;
    persist();
    if (!Sound.muted) { Sound.ensure(); Sound.click(); }
    updateSoundButtons();
  }

  /* ---------- Экраны ---------- */
  function showScreen(id) {
    $$('.screen').forEach((s) => s.classList.toggle('is-active', s.id === id));
    if (id !== 'screen-end') {
      const confetti = $('#confetti');
      if (confetti) confetti.remove();
    }
  }

  /* ---------- Модальные окна ---------- */
  let modalReturnFocus = null;

  function openModal(opts) {
    const modal = $('#modal');
    modalReturnFocus = document.activeElement;
    $('#modal-title').textContent = opts.title;
    $('#modal-body').innerHTML = opts.bodyHtml || '';
    const actions = opts.actions || [];
    const wrap = $('#modal-actions');
    wrap.innerHTML = '';
    actions.forEach((action) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (action.className || '');
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        Sound.click();
        if (typeof action.onClick === 'function') action.onClick();
      });
      wrap.appendChild(btn);
    });
    modal.hidden = false;
    document.body.classList.add('no-scroll');
    if (app) app.inert = true;
    const first = wrap.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }

  function closeModal() {
    const modal = $('#modal');
    if (modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('no-scroll');
    if (app) app.inert = false;
    if (modalReturnFocus && document.body.contains(modalReturnFocus) && typeof modalReturnFocus.focus === 'function') {
      modalReturnFocus.focus({ preventScroll: true });
    }
    modalReturnFocus = null;
  }

  function openHowTo() {
    openModal({
      title: 'Как играть',
      bodyHtml: `
        <ol class="how-list">
          <li><b>Выбери роль, класс и типаж.</b> Класс (5–11) меняет сложность вопросов в блице, а типаж задаёт стартовые показатели и особый бонус.</li>
          <li><b>Проживи девять событий.</b> В каждом выбирай один из вариантов. Все решения меняют показатели.</li>
          <li><b>Проходи мини-игры.</b> Блиц, броски и наведение порядка приносят дополнительные баллы.</li>
          <li><b>Получи оценку дня.</b> В конце тебя ждут звёзды, достижения и сохранение лучшего результата.</li>
        </ol>
        <p class="how-note">💡 В блице можно отвечать клавишами 1–4, бросок делается пробелом или кнопкой, а шумных учеников можно ловить клавишами 1–6. Звук выключается кнопкой 🔊.</p>`,
      actions: [{ label: 'Понятно!', className: 'btn-primary', onClick: closeModal }]
    });
  }

  function openExitConfirm() {
    openModal({
      title: 'Выйти в меню?',
      bodyHtml: '<p>Текущий день не сохранится. Точно выйти?</p>',
      actions: [
        { label: 'Остаться', className: 'btn-ghost', onClick: closeModal },
        {
          label: 'Выйти в меню', className: 'btn-primary',
          onClick: () => { closeModal(); state = null; showScreen('screen-menu'); renderMenu(); window.scrollTo(0, 0); }
        }
      ]
    });
  }

  /* ---------- Меню ---------- */
  function renderMenu() {
    const wrap = $('#role-cards');
    if (!wrap) return;
    wrap.innerHTML = ROLE_ORDER.filter((id) => ROLES[id]).map((id) => {
      const r = ROLES[id];
      const best = save.best[id];
      const bestHtml = best
        ? `<span class="best-stars" aria-hidden="true">${'★'.repeat(best.stars)}${'☆'.repeat(5 - best.stars)}</span> лучший результат: ${Math.round(best.avg)} ср. балл`
        : 'Этот день ещё не прожит';
      return `
        <article class="role-card" style="--accent:${r.accent};--accent-dark:${r.accentDark};--accent-soft:${r.accentSoft}">
          <div class="role-art"><span class="role-emoji" aria-hidden="true">${r.emoji}</span></div>
          <div class="role-body">
            <h3 class="role-name">${esc(r.name)}</h3>
            <p class="role-line">${esc(r.cardLine)}</p>
            <div class="role-stats">${r.stats.map((s) => `<span class="role-stat"><span aria-hidden="true">${s.icon}</span> ${esc(s.name)}</span>`).join('')}</div>
            <p class="role-best ${best ? 'has-best' : ''}">${bestHtml}</p>
            <button class="btn btn-role" type="button" data-role="${id}">Настроить день <span aria-hidden="true">→</span></button>
          </div>
        </article>`;
    }).join('');
    $$('.btn-role', wrap).forEach((btn) => {
      btn.addEventListener('click', () => openSetup(btn.dataset.role));
    });
  }

  /* ---------- Состояние дня ---------- */
  let state = null;
  let mg = null;
  let setupChoice = null;

  function currentVariant() {
    const stage = state.role.stages[state.stageIndex];
    return stage.variants[state.variants[state.stageIndex]];
  }

  /* ---------- Класс и типаж ---------- */
  function getGrade(gradeId) {
    const grades = SETUP.grades || [];
    return grades.find((g) => g.id === String(gradeId)) || grades[0] || { id: '7', band: 'middle' };
  }

  function getBandByGrade(gradeId) {
    const grade = getGrade(gradeId);
    return (SETUP.bands && SETUP.bands[grade.band]) || { short: '', title: '', lvl: 2, timeBonus: 0, quizBonus: 0, desc: '' };
  }

  function getArchetypes(roleId) {
    return (SETUP.archetypes && SETUP.archetypes[roleId]) || [];
  }

  function getArchetype(roleId, archId) {
    const list = getArchetypes(roleId);
    return list.find((a) => a.id === archId) || list[0] || { id: 'base', emoji: '🙂', name: 'Обычный', desc: '', start: {}, perk: '', mods: {} };
  }

  function setupStartStats(role, arch) {
    const stats = {};
    role.stats.forEach((s) => {
      stats[s.key] = clamp((role.start[s.key] || 0) + (((arch.start || {})[s.key]) || 0), 0, 100);
    });
    return stats;
  }

  function openSetup(roleId) {
    const role = ROLES[roleId];
    if (!role) return;
    const grades = SETUP.grades || [];
    const saved = (save.setup && save.setup[roleId]) || {};
    const defaultGrade = grades.find((g) => g.id === '7') || grades[0] || { id: '7' };
    const gradeId = grades.some((g) => g.id === saved.grade) ? saved.grade : defaultGrade.id;
    const archList = getArchetypes(roleId);
    const archId = archList.some((a) => a.id === saved.archetype) ? saved.archetype : ((archList[0] && archList[0].id) || 'base');
    setupChoice = { roleId: roleId, grade: gradeId, archetypeId: archId };
    setRoleTheme(role);
    $('#setup-role-chip').innerHTML = `<span class="chip-emoji" aria-hidden="true">${role.emoji}</span><span>${esc(role.name)}</span>`;
    renderSetup();
    showScreen('screen-setup');
    window.scrollTo(0, 0);
  }

  function rememberSetup() {
    if (!setupChoice) return;
    if (!save.setup || typeof save.setup !== 'object') save.setup = {};
    save.setup[setupChoice.roleId] = { grade: setupChoice.grade, archetype: setupChoice.archetypeId };
    persist();
  }

  function renderSetup() {
    if (!setupChoice) return;
    const roleId = setupChoice.roleId;
    const role = ROLES[roleId];
    const copy = SETUP_COPY[roleId] || { heading: 'Настрой день', gradeSub: '', archSub: '' };
    const archList = getArchetypes(roleId);
    const grades = SETUP.grades || [];
    const content = $('#setup-content');
    content.innerHTML = `
      <section class="setup-card">
        <div class="setup-head">
          <span class="setup-emoji" aria-hidden="true">${role.emoji}</span>
          <div>
            <span class="setup-kicker">Настройка дня</span>
            <h1 id="setup-title">${esc(copy.heading)}</h1>
            <p class="setup-lead">Сначала выбери класс, потом типаж героя. Класс меняет сложность блица, а типаж — стартовые показатели и особый бонус.</p>
          </div>
        </div>

        <section class="setup-block" aria-labelledby="setup-grade-title">
          <div class="setup-block-head">
            <h2 id="setup-grade-title">🏫 Школьный класс</h2>
            <p>${esc(copy.gradeSub)}</p>
          </div>
          <div class="grade-grid" id="grade-grid" role="group" aria-label="Выбор класса">
            ${grades.map((g) => {
              const band = SETUP.bands[g.band] || {};
              return `<button class="grade-btn" type="button" data-grade="${g.id}" aria-pressed="false">${g.id} класс<span>${esc(band.short || '')}</span></button>`;
            }).join('')}
          </div>
          <p class="setup-note" id="grade-note"></p>
        </section>

        <section class="setup-block" aria-labelledby="setup-arch-title">
          <div class="setup-block-head">
            <h2 id="setup-arch-title">🎭 Класс персонажа</h2>
            <p>${esc(copy.archSub)}</p>
          </div>
          <div class="arch-grid" id="arch-grid" role="group" aria-label="Выбор типажа">
            ${archList.map((a) => {
              const deltas = Object.keys(a.start || {}).map((k) => {
                const stat = role.stats.find((s) => s.key === k);
                const v = a.start[k];
                return `<span class="arch-delta ${v > 0 ? 'up' : 'down'}">${stat ? stat.icon + ' ' : ''}${v > 0 ? '+' : ''}${v}</span>`;
              }).join('');
              return `<button class="arch-card" type="button" data-arch="${esc(a.id)}" aria-pressed="false">
                <span class="arch-top"><span class="arch-emoji" aria-hidden="true">${a.emoji}</span><span class="arch-name">${esc(a.name)}</span></span>
                <span class="arch-desc">${esc(a.desc)}</span>
                <span class="arch-start">${deltas || '<span class="arch-delta">без изменений</span>'}</span>
                <span class="arch-perk"><span aria-hidden="true">✨</span><span>${esc(a.perk)}</span></span>
              </button>`;
            }).join('')}
          </div>
        </section>

        <div class="setup-summary" id="setup-summary" aria-live="polite"></div>

        <div class="setup-actions">
          <button class="btn btn-primary btn-big" id="btn-setup-start" type="button">Начать день <span aria-hidden="true">→</span></button>
          <button class="btn btn-big" id="btn-setup-cancel" type="button">← Назад в меню</button>
        </div>
      </section>`;

    $$('.grade-btn', content).forEach((btn) => btn.addEventListener('click', () => {
      Sound.click();
      setupChoice.grade = btn.dataset.grade;
      rememberSetup();
      updateSetupUI();
    }));
    $$('.arch-card', content).forEach((btn) => btn.addEventListener('click', () => {
      Sound.click();
      setupChoice.archetypeId = btn.dataset.arch;
      rememberSetup();
      updateSetupUI();
    }));
    $('#btn-setup-start').addEventListener('click', () => {
      rememberSetup();
      Sound.click();
      startDay(roleId, { grade: setupChoice.grade, archetypeId: setupChoice.archetypeId });
    });
    $('#btn-setup-cancel').addEventListener('click', () => {
      Sound.click();
      setupChoice = null;
      showScreen('screen-menu');
      window.scrollTo(0, 0);
    });
    updateSetupUI();
  }

  function updateSetupUI() {
    if (!setupChoice) return;
    const roleId = setupChoice.roleId;
    const role = ROLES[roleId];
    const grade = getGrade(setupChoice.grade);
    const band = getBandByGrade(grade.id);
    const arch = getArchetype(roleId, setupChoice.archetypeId);
    const focusKey = role.focus || FOCUS_STAT[roleId] || role.stats[0].key;
    const focusStat = role.stats.find((s) => s.key === focusKey) || role.stats[0];

    $$('#grade-grid .grade-btn').forEach((btn) => {
      const on = btn.dataset.grade === grade.id;
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('#arch-grid .arch-card').forEach((btn) => {
      const on = btn.dataset.arch === arch.id;
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const note = $('#grade-note');
    if (note) {
      let text = `${band.title || grade.id + ' класс'}: ${band.desc || ''}`;
      if (band.quizBonus && focusStat) text = text.replace('главному показателю', `показателю «${focusStat.name}»`);
      note.textContent = text;
    }

    const summary = $('#setup-summary');
    if (summary) {
      const mods = arch.mods || {};
      const time = Math.max(8, 20 + (band.timeBonus || 0) + (mods.quizTimeBonus || 0));
      const startStats = setupStartStats(role, arch);
      const statChips = role.stats.map((s) => `<span class="sum-chip">${s.icon} ${esc(s.name)}: ${startStats[s.key]}</span>`).join('');
      summary.innerHTML = `<span class="sum-label">Старт дня:</span>${statChips}<span class="sum-chip">⏱ Блиц: ${time} сек на вопрос</span><span class="sum-chip">🎯 Вопросы: ${esc(band.short || 'средние')}</span>`;
    }
  }

  function fillTokens(text) {
    if (typeof text !== 'string') return text;
    const grade = state ? state.grade : '7';
    return text.replace(/\{classGen\}/g, `${grade} класса`);
  }

  function setRoleTheme(role) {
    ['#screen-setup', '#screen-game', '#screen-end'].forEach((sel) => {
      const node = $(sel);
      if (!node) return;
      node.style.setProperty('--accent', role.accent);
      node.style.setProperty('--accent-dark', role.accentDark);
      node.style.setProperty('--accent-soft', role.accentSoft);
    });
  }

  function startDay(roleId, choice) {
    const role = ROLES[roleId];
    if (!role) return;
    const grades = SETUP.grades || [];
    const defaultGrade = grades.find((g) => g.id === '7') || grades[0] || { id: '7' };
    const grade = getGrade((choice && choice.grade) || defaultGrade.id);
    const band = getBandByGrade(grade.id);
    const arch = getArchetype(roleId, choice && choice.archetypeId);
    const startStats = setupStartStats(role, arch);
    const oldConfetti = $('#confetti');
    if (oldConfetti) oldConfetti.remove();
    state = {
      roleId: roleId,
      role: role,
      grade: grade.id,
      band: band,
      archetype: arch,
      focus: role.focus || FOCUS_STAT[roleId] || role.stats[0].key,
      stageIndex: 0,
      stats: Object.assign({}, startStats),
      startStats: Object.assign({}, startStats),
      flags: {},
      variants: role.stages.map((st) => Math.floor(Math.random() * st.variants.length)),
      quizUsed: {},
      history: [],
      minigames: [],
      locked: false,
      finished: false
    };
    setRoleTheme(role);
    $('#role-chip').innerHTML = `<span class="chip-emoji" aria-hidden="true">${role.emoji}</span><span>${esc(role.name)}</span><span class="chip-dot" aria-hidden="true">·</span><span>${esc(grade.id)} класс</span>`;
    showScreen('screen-game');
    window.scrollTo(0, 0);
    renderStage();
  }

  function mgLabel(spec) {
    if (spec.type === 'quiz') return 'блиц';
    if (spec.type === 'timing') return 'испытание';
    return 'внимание';
  }

  function renderTimeline() {
    const role = state.role;
    const wrap = $('#timeline');
    wrap.innerHTML = role.stages.map((st, i) => {
      const cls = i < state.stageIndex ? 'done' : (i === state.stageIndex ? 'current' : '');
      const cur = i === state.stageIndex ? ' aria-current="step"' : '';
      return `<span class="tl-chip ${cls}"${cur}><span class="tl-time">${st.time}</span><span class="tl-label">${esc(st.label)}</span></span>`;
    }).join('');
    const active = $('.tl-chip.current', wrap);
    if (active && active.scrollIntoView) {
      try { active.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (err) { /* старые браузеры */ }
    }
  }

  function renderStats() {
    const role = state.role;
    $('#stats').innerHTML = role.stats.map((s) => {
      const v = Math.round(state.stats[s.key]);
      return `<div class="stat-card" data-stat="${s.key}" style="--sc:${STAT_COLORS[s.key] || role.accent}">
        <div class="stat-head"><span class="stat-icon" aria-hidden="true">${s.icon}</span><span class="stat-name">${esc(s.name)}</span></div>
        <div class="stat-row"><b class="stat-val">${v}</b><div class="stat-bar" role="img" aria-label="${esc(s.name)}: ${v} из 100"><div class="stat-fill" style="width:${v}%"></div></div></div>
      </div>`;
    }).join('');
  }

  function renderScene(place, art) {
    $('#scene-place').textContent = '📍 ' + place;
    $('#scene-art').innerHTML = `<span class="scene-emoji side">${art[1]}</span><span class="scene-emoji main">${art[0]}</span><span class="scene-emoji side">${art[2]}</span>`;
    const scene = $('#scene');
    scene.classList.remove('pop-in');
    void scene.offsetWidth;
    scene.classList.add('pop-in');
  }

  function renderStage() {
    const role = state.role;
    const stage = role.stages[state.stageIndex];
    const variant = currentVariant();
    renderTimeline();
    renderStats();
    $('#scene-time').textContent = `${stage.time} · ${stage.label}`;
    renderScene(variant.place || stage.place, variant.art || stage.art);

    const card = $('#event-card');
    card.innerHTML = `
      <h2 class="event-title" id="stage-title">${esc(fillTokens(variant.title))}</h2>
      <p class="event-text">${esc(fillTokens(variant.text))}</p>
      <div class="options" role="group" aria-label="Варианты действий">
        ${variant.options.map((opt, i) => `
          <button class="option" type="button" data-opt="${i}">
            <span class="option-icon" aria-hidden="true">${opt.icon}</span>
            <span class="option-main">
              <span class="option-text">${esc(fillTokens(opt.text))}</span>
              ${opt.minigame ? `<span class="option-tag">🎮 ${mgLabel(opt.minigame)}</span>` : ''}
            </span>
            <span class="option-arrow" aria-hidden="true">→</span>
          </button>`).join('')}
      </div>`;
    $$('.option', card).forEach((btn) => {
      btn.addEventListener('click', () => chooseOption(Number(btn.dataset.opt)));
    });
    card.classList.remove('pop-in');
    void card.offsetWidth;
    card.classList.add('pop-in');
  }

  /* ---------- Эффекты ---------- */
  function mergeEffects(a, b) {
    const out = {};
    [a, b].forEach((src) => {
      if (!src) return;
      Object.keys(src).forEach((k) => { out[k] = (out[k] || 0) + src[k]; });
    });
    return out;
  }

  function scaleEffects(effects, mult) {
    const out = {};
    if (!effects) return out;
    Object.keys(effects).forEach((k) => { out[k] = effects[k] * mult; });
    return out;
  }

  function applyEffects(effects) {
    const applied = {};
    Object.keys(effects || {}).forEach((k) => {
      if (!(k in state.stats)) return;
      const before = state.stats[k];
      const after = clamp(before + effects[k], 0, 100);
      state.stats[k] = after;
      if (Math.abs(after - before) > 0.0001) applied[k] = (applied[k] || 0) + (after - before);
    });
    return applied;
  }

  function applyFlags(flags, mgFlags, mgMax) {
    [flags, mgFlags].forEach((src) => {
      if (!src) return;
      Object.keys(src).forEach((k) => { state.flags[k] = (state.flags[k] || 0) + src[k]; });
    });
    if (mgMax) {
      Object.keys(mgMax).forEach((k) => { state.flags[k] = Math.max(state.flags[k] || 0, mgMax[k]); });
    }
  }

  function deltaChips(effects) {
    const role = state.role;
    const parts = [];
    role.stats.forEach((s) => {
      const raw = effects && effects[s.key] ? effects[s.key] : 0;
      const v = Math.round(raw);
      if (!v) return;
      parts.push(`<span class="delta ${v > 0 ? 'up' : 'down'}">${s.icon} ${esc(s.name)} ${v > 0 ? '+' : ''}${v}</span>`);
    });
    return parts.join('');
  }

  function flashStats(applied) {
    const role = state.role;
    role.stats.forEach((s) => {
      const card = $(`.stat-card[data-stat="${s.key}"]`);
      if (!card) return;
      const raw = state.stats[s.key];
      const v = Math.round(raw);
      const val = $('.stat-val', card);
      const fill = $('.stat-fill', card);
      const bar = $('.stat-bar', card);
      if (val) val.textContent = v;
      if (fill) fill.style.width = clamp(raw, 0, 100) + '%';
      if (bar) bar.setAttribute('aria-label', `${s.name}: ${v} из 100`);
      const d = Math.round((applied && applied[s.key]) || 0);
      if (!d) return;
      card.classList.remove('bump-up', 'bump-down');
      void card.offsetWidth;
      card.classList.add(d > 0 ? 'bump-up' : 'bump-down');
      const fl = document.createElement('span');
      fl.className = 'stat-float ' + (d > 0 ? 'up' : 'down');
      fl.textContent = (d > 0 ? '+' : '') + d;
      card.appendChild(fl);
      window.setTimeout(() => {
        if (fl.parentNode) fl.parentNode.removeChild(fl);
        card.classList.remove('bump-up', 'bump-down');
      }, 1100);
    });
  }

  /* ---------- Выбор и ответ ---------- */
  function chooseOption(index) {
    if (!state || state.locked || state.finished) return;
    const opt = currentVariant().options[index];
    if (!opt) return;
    state.locked = true;
    Sound.click();
    if (opt.minigame) {
      launchMinigame(opt.minigame, (result) => finishOption(opt, result));
    } else {
      finishOption(opt, null);
    }
  }

  function finishOption(opt, result) {
    const variant = currentVariant();
    const optionEffects = Object.assign({}, opt.effects);
    const gain = (state.archetype.mods || {}).optionGain;
    if (gain) {
      Object.keys(gain).forEach((k) => {
        if ((optionEffects[k] || 0) > 0) optionEffects[k] += gain[k];
      });
    }
    const combined = mergeEffects(optionEffects, result ? result.effects : null);
    applyFlags(opt.flags, result ? result.flags : null, result ? result.flagMax : null);
    const applied = applyEffects(combined);
    flashStats(applied);
    state.history.push({ stage: state.stageIndex, option: opt.text, effects: combined, summary: result ? result.summary : '' });
    if (result) state.minigames.push(result);

    const isLast = state.stageIndex === state.role.stages.length - 1;
    const card = $('#event-card');
    card.innerHTML = `
      <div class="result-top">
        <span class="choice-chip"><span aria-hidden="true">${opt.icon}</span> ${esc(fillTokens(opt.text))}</span>
        ${result ? `<span class="mg-badge">🎮 ${esc(result.summary)}</span>` : ''}
      </div>
      <h2 class="event-title">${esc(fillTokens(variant.title))}</h2>
      <p class="reply-text">${esc(fillTokens(opt.reply))}</p>
      <div class="delta-list" aria-label="Изменение показателей">${deltaChips(combined) || '<span class="delta neutral">Показатели не изменились</span>'}</div>
      <button class="btn btn-primary btn-next" id="btn-next" type="button">${isLast ? 'Итоги дня 🏁' : 'Дальше →'}</button>`;
    const nextBtn = $('#btn-next', card);
    if (nextBtn) {
      nextBtn.addEventListener('click', nextStage);
      nextBtn.focus({ preventScroll: true });
    }
  }

  function nextStage() {
    if (!state) return;
    if (state.stageIndex >= state.role.stages.length - 1) {
      endDay();
      return;
    }
    state.stageIndex++;
    state.locked = false;
    Sound.bell();
    renderStage();
    window.scrollTo({ top: 0, behavior: prefersReduced() ? 'auto' : 'smooth' });
  }

  /* ---------- Мини-игра: общее ---------- */
  function later(fn, ms) {
    const id = window.setTimeout(fn, ms);
    if (mg) mg.timers.push(id);
    return id;
  }

  function setMiniTimer(value, label) {
    const num = $('#mg-timer-num');
    const lab = $('#mg-timer-label');
    if (num) num.textContent = value;
    if (lab) lab.textContent = label;
  }

  function launchMinigame(spec, onDone) {
    mg = { spec: spec, onDone: onDone, timers: [], raf: 0, loopRunning: false, keyHandler: null, finished: false, result: null };
    const overlay = $('#mg-overlay');
    $('#mg-title').textContent = spec.title;
    $('#mg-objective').textContent = spec.objective;
    $('#mg-kicker').textContent = spec.type === 'quiz' ? '🧠 Блиц' : (spec.type === 'timing' ? '🎯 Испытание' : '👀 Внимание');
    const body = $('#mg-body');
    body.hidden = false;
    body.innerHTML = '';
    const res = $('#mg-result');
    res.hidden = true;
    res.innerHTML = '';
    $('#mg-progress').hidden = false;
    $('#mg-progress-fill').style.width = '100%';
    $('#mg-progress-fill').classList.remove('low');
    $('#mg-timer').hidden = false;
    setMiniTimer('–', 'сек');
    overlay.hidden = false;
    document.body.classList.add('no-scroll');
    if (app) app.inert = true;

    mg.keyHandler = onMiniKey;
    document.addEventListener('keydown', mg.keyHandler);

    if (spec.type === 'quiz') setupQuiz();
    else if (spec.type === 'timing') setupTiming();
    else setupAttention();

    mg.loopRunning = true;
    mg.raf = window.requestAnimationFrame(miniTick);
  }

  function miniCleanup() {
    if (!mg) return;
    mg.timers.forEach((id) => window.clearTimeout(id));
    mg.timers = [];
    if (mg.attInterval) { window.clearInterval(mg.attInterval); mg.attInterval = 0; }
    if (mg.attention && mg.attention.active) {
      mg.attention.active.forEach((cell) => { if (cell && cell.timer) window.clearTimeout(cell.timer); });
    }
    if (mg.raf) { window.cancelAnimationFrame(mg.raf); mg.raf = 0; }
    mg.loopRunning = false;
    if (mg.keyHandler) { document.removeEventListener('keydown', mg.keyHandler); mg.keyHandler = null; }
  }

  function miniTick(now) {
    if (!mg || mg.finished) return;
    mg.raf = window.requestAnimationFrame(miniTick);
    if (mg.spec.type === 'quiz') quizFrame(now);
    else if (mg.spec.type === 'attention') attentionFrame(now);
    else if (mg.spec.type === 'timing') timingFrame(now);
  }

  function onMiniKey(e) {
    if (!mg || mg.finished) return;
    if (mg.spec.type === 'quiz') {
      if (e.key >= '1' && e.key <= '4' && e.key.length === 1) {
        e.preventDefault();
        answerQuiz(Number(e.key) - 1);
      }
    } else if (mg.spec.type === 'timing') {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        timingThrow();
      }
    } else if (mg.spec.type === 'attention') {
      if (e.key >= '1' && e.key <= '6' && e.key.length === 1) {
        e.preventDefault();
        attentionTap(Number(e.key) - 1);
      }
    }
  }

  function showMiniResult(result) {
    if (!mg) return;
    mg.result = result;
    mg.finished = true;
    miniCleanup();
    const body = $('#mg-body');
    body.hidden = true;
    $('#mg-progress').hidden = true;
    $('#mg-timer').hidden = true;
    const res = $('#mg-result');
    res.hidden = false;
    const icon = result.perfect ? '🏆' : (result.success ? '🎉' : '💪');
    const chips = deltaChips(result.effects);
    res.innerHTML = `
      <div class="mg-res-icon" aria-hidden="true">${icon}</div>
      <h3 class="mg-res-head">${esc(result.headline)}</h3>
      <p class="mg-res-sum">${esc(result.summary)}</p>
      <div class="delta-list">${chips || '<span class="delta neutral">Показатели не изменились</span>'}</div>
      <button class="btn btn-primary btn-continue" id="mg-continue" type="button">Продолжить →</button>`;
    const cont = $('#mg-continue');
    cont.addEventListener('click', () => {
      const cb = mg.onDone;
      const resObj = mg.result;
      closeMini();
      if (cb) cb(resObj);
    });
    cont.focus({ preventScroll: true });
  }

  function closeMini() {
    miniCleanup();
    $('#mg-overlay').hidden = true;
    document.body.classList.remove('no-scroll');
    if (app) app.inert = false;
    mg = null;
  }

  /* ---------- Мини-игра: блиц ---------- */
  function pickQuizQuestions(subject, n, level) {
    const bank = QUESTIONS[subject] || [];
    if (!bank.length) return [];
    let used = state.quizUsed[subject];
    if (!used) used = state.quizUsed[subject] = {};
    let available = bank.map((q, i) => ({ q: q, i: i })).filter((x) => !used[x.i]);
    if (available.length < n) {
      used = state.quizUsed[subject] = {};
      available = bank.map((q, i) => ({ q: q, i: i }));
    }
    const wantLevel = level || 2;
    // Сначала берём вопросы нужного уровня, если не хватает — ближайшие по сложности.
    const onLevel = shuffle(available.filter((x) => (x.q.lvl || 2) === wantLevel));
    const offLevel = shuffle(available.filter((x) => (x.q.lvl || 2) !== wantLevel))
      .sort((a, b) => Math.abs((a.q.lvl || 2) - wantLevel) - Math.abs((b.q.lvl || 2) - wantLevel));
    const picked = onLevel.concat(offLevel).slice(0, n);
    picked.forEach((x) => { used[x.i] = true; });
    return picked.map((x) => {
      const q = x.q;
      const options = shuffle([q.correct].concat(q.wrong));
      return { text: q.q, options: options, correct: options.indexOf(q.correct), lvl: q.lvl || 2 };
    });
  }

  function setupQuiz() {
    const spec = mg.spec;
    const mods = (state.archetype && state.archetype.mods) || {};
    const band = state.band || { lvl: 2, timeBonus: 0, quizBonus: 0 };
    const time = Math.max(8, (spec.time || 20) + (band.timeBonus || 0) + (mods.quizTimeBonus || 0));
    let perCorrect = Object.assign({}, spec.perCorrect || {});
    if (mods.quizPerCorrect) perCorrect = mergeEffects(perCorrect, mods.quizPerCorrect);
    if (band.quizBonus && state.focus) perCorrect = mergeEffects(perCorrect, { [state.focus]: band.quizBonus });
    mg.quiz = {
      questions: pickQuizQuestions(spec.subject, spec.n, band.lvl || 2),
      index: 0, correct: 0, answering: false, deadline: 0,
      time: time, perCorrect: perCorrect
    };
    $('#mg-body').innerHTML = `
      <div class="quiz-top">
        <span class="quiz-pill">${esc(SUBJECT_NAMES[spec.subject] || 'Блиц')} · ${esc(state.grade || '')} класс</span>
        <span class="quiz-count" id="quiz-count"></span>
      </div>
      <h3 class="quiz-question" id="quiz-question"></h3>
      <div class="answers" id="quiz-answers"></div>`;
    renderQuizQuestion();
  }

  function renderQuizQuestion() {
    const qz = mg.quiz;
    const q = qz.questions[qz.index];
    qz.answering = false;
    qz.deadline = performance.now() + qz.time * 1000;
    $('#quiz-count').textContent = `Вопрос ${qz.index + 1} из ${qz.questions.length}`;
    $('#quiz-question').textContent = q.text;
    const wrap = $('#quiz-answers');
    wrap.innerHTML = q.options.map((opt, i) => `
      <button class="answer" type="button" data-answer="${i}">
        <span class="answer-key" aria-hidden="true">${i + 1}</span>
        <span class="answer-text">${esc(opt)}</span>
      </button>`).join('');
    $$('.answer', wrap).forEach((btn) => {
      btn.addEventListener('click', () => answerQuiz(Number(btn.dataset.answer)));
    });
    setMiniTimer(Math.ceil(qz.time), 'сек');
    const fill = $('#mg-progress-fill');
    fill.style.width = '100%';
    fill.classList.remove('low');
    const first = $('.answer', wrap);
    if (first) first.focus({ preventScroll: true });
  }

  function quizFrame(now) {
    const qz = mg.quiz;
    if (!qz || qz.answering) return;
    const left = Math.max(0, (qz.deadline - now) / 1000);
    setMiniTimer(Math.ceil(left), 'сек');
    const fill = $('#mg-progress-fill');
    fill.style.width = (left / qz.time * 100) + '%';
    fill.classList.toggle('low', left <= 5);
    if (left <= 0) answerQuiz(-1);
  }

  function answerQuiz(choice) {
    if (!mg || !mg.quiz || mg.quiz.answering || mg.finished) return;
    const qz = mg.quiz;
    qz.answering = true;
    const q = qz.questions[qz.index];
    const isCorrect = choice === q.correct;
    if (isCorrect) qz.correct++;
    $$('#quiz-answers .answer').forEach((btn, i) => {
      btn.disabled = true;
      if (i === q.correct) btn.classList.add('correct');
      if (i === choice && !isCorrect) btn.classList.add('wrong');
      if (i !== q.correct && i !== choice) btn.classList.add('dim');
    });
    if (isCorrect) Sound.good(); else Sound.bad();
    const count = $('#quiz-count');
    if (count) count.textContent = isCorrect ? 'Верно! ✅' : (choice === -1 ? 'Время вышло! ⏰' : 'Неверно ❌');
    const fill = $('#mg-progress-fill');
    if (fill) { fill.style.width = '0%'; fill.classList.remove('low'); }
    later(() => {
      qz.index++;
      if (qz.index >= qz.questions.length) finishQuiz();
      else renderQuizQuestion();
    }, 950);
  }

  function finishQuiz() {
    const spec = mg.spec;
    const qz = mg.quiz;
    const total = qz.questions.length;
    const correct = qz.correct;
    const wrong = total - correct;
    const effects = mergeEffects(scaleEffects(qz.perCorrect, correct), scaleEffects(spec.perWrong, wrong));
    const perfect = correct === total;
    const success = correct >= Math.ceil(total / 2);
    showMiniResult({
      score: correct, max: total, perfect: perfect, success: success,
      summary: `Верно: ${correct} из ${total}`,
      headline: perfect ? 'Блестяще! Все ответы верные!' : (success ? 'Неплохо! Больше половины верно' : 'Есть над чем поработать'),
      effects: effects,
      flags: { quizPlayed: 1, quizPerfect: perfect ? 1 : 0 }
    });
  }

  /* ---------- Мини-игра: броски ---------- */
  function setupTiming() {
    const spec = mg.spec;
    const attempts = spec.attempts || 3;
    const zoneBonus = (state.archetype && state.archetype.mods && state.archetype.mods.timingZoneBonus) || 0;
    mg.timing = { attempts: attempts, attempt: 0, hits: 0, results: [], phase: 'idle', zoneStart: 0.4, zoneWidth: 0.22 + zoneBonus, sweep: 900, startedAt: 0, p: 0 };
    $('#mg-progress').hidden = true;
    $('#mg-timer').hidden = true;
    $('#mg-body').innerHTML = `
      <div class="timing-wrap">
        <div class="timing-attempts" id="timing-attempts" aria-hidden="true"></div>
        <div class="timing-track" aria-hidden="true">
          <div class="timing-zone" id="timing-zone"></div>
          <div class="timing-ball" id="timing-ball">🏀</div>
        </div>
        <div class="timing-labels" aria-hidden="true"><span>Слишком слабо</span><span>Слишком сильно</span></div>
        <p class="timing-hint" id="timing-hint"></p>
        <button class="btn btn-primary throw-btn" id="throw-btn" type="button">Бросок!</button>
      </div>`;
    $('#throw-btn').addEventListener('click', timingThrow);
    updateTimingDots();
    startTimingAttempt();
  }

  function updateTimingDots() {
    const t = mg.timing;
    const dots = $('#timing-attempts');
    if (!dots) return;
    dots.innerHTML = '';
    for (let i = 0; i < t.attempts; i++) {
      const dot = document.createElement('span');
      if (i < t.results.length) {
        dot.className = 'att-dot ' + (t.results[i] ? 'hit' : 'miss');
        dot.textContent = t.results[i] ? '✓' : '✕';
      } else {
        dot.className = 'att-dot' + (i === t.results.length ? ' current' : '');
        dot.textContent = String(i + 1);
      }
      dots.appendChild(dot);
    }
  }

  function startTimingAttempt() {
    const t = mg.timing;
    t.zoneStart = 0.22 + Math.random() * 0.42;
    t.phase = 'moving';
    t.startedAt = performance.now();
    t.p = 0;
    const zone = $('#timing-zone');
    const ball = $('#timing-ball');
    if (zone) { zone.style.left = (t.zoneStart * 100) + '%'; zone.style.width = (t.zoneWidth * 100) + '%'; }
    if (ball) { ball.style.left = '0%'; ball.classList.remove('hit', 'miss'); }
    const hint = $('#timing-hint');
    if (hint) {
      hint.textContent = `Попытка ${t.results.length + 1} из ${t.attempts}. Лови момент и жми «Бросок!»`;
      hint.className = 'timing-hint';
    }
    const btn = $('#throw-btn');
    if (btn) { btn.disabled = false; btn.focus({ preventScroll: true }); }
    updateTimingDots();
  }

  function timingFrame(now) {
    const t = mg.timing;
    if (!t || t.phase !== 'moving') return;
    const elapsed = Math.max(0, now - t.startedAt);
    const cycle = (elapsed / t.sweep) % 2;
    const p = cycle <= 1 ? cycle : 2 - cycle;
    t.p = p;
    const ball = $('#timing-ball');
    if (ball) ball.style.left = (p * 100) + '%';
  }

  function timingThrow() {
    if (!mg || !mg.timing || mg.finished) return;
    const t = mg.timing;
    if (t.phase !== 'moving') return;
    const hit = t.p >= t.zoneStart && t.p <= t.zoneStart + t.zoneWidth;
    t.phase = 'resolved';
    t.results.push(hit);
    if (hit) t.hits++;
    const ball = $('#timing-ball');
    if (ball) ball.classList.add(hit ? 'hit' : 'miss');
    const hint = $('#timing-hint');
    if (hint) {
      hint.textContent = hit ? 'Точно в цель! 🎯' : 'Мимо! В следующий раз получится.';
      hint.className = 'timing-hint ' + (hit ? 'good' : 'bad');
    }
    const btn = $('#throw-btn');
    if (btn) btn.disabled = true;
    updateTimingDots();
    if (hit) Sound.good(); else Sound.bad();
    later(() => {
      t.attempt++;
      if (t.attempt >= t.attempts) finishTiming();
      else startTimingAttempt();
    }, 1000);
  }

  function finishTiming() {
    const spec = mg.spec;
    const t = mg.timing;
    const hits = t.hits;
    const misses = t.attempts - hits;
    const effects = mergeEffects(scaleEffects(spec.perHit, hits), scaleEffects(spec.perMiss, misses));
    const perfect = hits === t.attempts;
    const success = hits > 0;
    showMiniResult({
      score: hits, max: t.attempts, perfect: perfect, success: success,
      summary: `Точных бросков: ${hits} из ${t.attempts}`,
      headline: perfect ? 'Снайпер! Все броски точные!' : (success ? 'Отличный бросок!' : 'В следующий раз получится!'),
      effects: effects,
      flags: { timingPlayed: 1, timingPerfect: perfect ? 1 : 0 }
    });
  }

  /* ---------- Мини-игра: внимание ---------- */
  const ATT_CELLS = {
    class: [
      { emoji: '👦', name: 'Петя' }, { emoji: '👧', name: 'Маша' }, { emoji: '🧒', name: 'Вова' },
      { emoji: '👩‍🎓', name: 'Соня' }, { emoji: '🧑‍🎓', name: 'Дима' }, { emoji: '👱‍♀️', name: 'Лена' }
    ],
    school: [
      { emoji: '🚪', name: 'Коридор' }, { emoji: '🍽️', name: 'Столовая' }, { emoji: '🏀', name: 'Спортзал' },
      { emoji: '📚', name: 'Библиотека' }, { emoji: '🪜', name: 'Лестница' }, { emoji: '🌳', name: 'Двор' }
    ]
  };
  const ATT_PROBLEMS = {
    class: ['📱', '💬', '😜', '🎯', '📢', '🤳'],
    school: ['🏃', '📱', '💥', '🗑️', '🔊', '💧']
  };

  function setupAttention() {
    const spec = mg.spec;
    const kind = spec.kind === 'school' ? 'school' : 'class';
    const cells = ATT_CELLS[kind];
    const problems = ATT_PROBLEMS[kind];
    const duration = spec.duration || 16;
    const goal = spec.goal || 9;
    mg.attention = {
      kind: kind, cells: cells, problems: problems, goal: goal, duration: duration,
      catches: 0, missed: 0, spawned: 0, active: new Array(cells.length).fill(null),
      endAt: performance.now() + duration * 1000
    };
    $('#mg-body').innerHTML = `
      <div class="att-head">
        <span class="att-score">Поймано: <b id="att-score">0</b></span>
        <span class="att-goal">Цель: ${goal}</span>
      </div>
      <div class="desk-grid">
        ${cells.map((c, i) => `
          <button class="desk" type="button" data-desk="${i}" aria-label="${esc(c.name)}">
            <span class="desk-avatar" aria-hidden="true">${c.emoji}</span>
            <span class="desk-name">${esc(c.name)}</span>
          </button>`).join('')}
      </div>
      <p class="att-hint">${kind === 'class'
        ? 'Жми на шумных учеников, пока они не сорвали урок! Можно мышкой, пальцем или клавишами 1–6.'
        : 'Успей разобраться с проблемами в школе! Можно мышкой, пальцем или клавишами 1–6.'}</p>`;
    $$('.desk', $('#mg-body')).forEach((btn) => {
      btn.addEventListener('click', () => attentionTap(Number(btn.dataset.desk)));
    });
    setMiniTimer(Math.ceil(duration), 'сек');
    mg.attInterval = window.setInterval(attentionSpawn, 1000);
  }

  function attentionSpawn() {
    if (!mg || !mg.attention || mg.finished) return;
    const a = mg.attention;
    const now = performance.now();
    if (now > a.endAt - 1400) return;
    const free = [];
    a.active.forEach((cell, i) => { if (!cell) free.push(i); });
    if (!free.length) return;
    const i = free[Math.floor(Math.random() * free.length)];
    const emoji = a.problems[Math.floor(Math.random() * a.problems.length)];
    const desk = $(`.desk[data-desk="${i}"]`);
    if (!desk) return;
    a.spawned++;
    const bubble = document.createElement('span');
    bubble.className = 'desk-bubble';
    bubble.textContent = emoji;
    bubble.setAttribute('aria-hidden', 'true');
    desk.appendChild(bubble);
    desk.classList.add('active');
    const timer = window.setTimeout(() => attentionMiss(i), 1300);
    a.active[i] = { emoji: emoji, bubble: bubble, desk: desk, timer: timer };
  }

  function clearAttentionCell(i) {
    const a = mg.attention;
    const cell = a.active[i];
    if (!cell) return null;
    if (cell.timer) window.clearTimeout(cell.timer);
    if (cell.bubble && cell.bubble.parentNode) cell.bubble.parentNode.removeChild(cell.bubble);
    if (cell.desk) cell.desk.classList.remove('active');
    a.active[i] = null;
    return cell;
  }

  function attentionMiss(i) {
    if (!mg || !mg.attention) return;
    const cell = clearAttentionCell(i);
    if (!cell) return;
    mg.attention.missed++;
  }

  function attentionTap(i) {
    if (!mg || !mg.attention || mg.finished) return;
    const a = mg.attention;
    const cell = a.active[i];
    if (!cell) return;
    clearAttentionCell(i);
    a.catches++;
    Sound.pop();
    const score = $('#att-score');
    if (score) score.textContent = String(a.catches);
    const desk = cell.desk;
    if (desk) {
      const plus = document.createElement('span');
      plus.className = 'desk-plus';
      plus.textContent = '+1';
      plus.setAttribute('aria-hidden', 'true');
      desk.appendChild(plus);
      window.setTimeout(() => { if (plus.parentNode) plus.parentNode.removeChild(plus); }, 720);
    }
  }

  function attentionFrame(now) {
    const a = mg.attention;
    if (!a) return;
    const left = Math.max(0, (a.endAt - now) / 1000);
    setMiniTimer(Math.ceil(left), 'сек');
    const fill = $('#mg-progress-fill');
    if (fill) {
      fill.style.width = (left / a.duration * 100) + '%';
      fill.classList.toggle('low', left <= 5);
    }
    if (left <= 0) finishAttention();
  }

  function finishAttention() {
    const spec = mg.spec;
    const a = mg.attention;
    const stillActive = a.active.filter(Boolean).length;
    const missed = a.missed + stillActive;
    const catches = a.catches;
    let effects = mergeEffects(scaleEffects(spec.perCatch, catches), scaleEffects(spec.perMiss, missed));
    const success = catches >= a.goal;
    if (success && spec.bonus) effects = mergeEffects(effects, spec.bonus);
    showMiniResult({
      score: catches, max: a.goal, perfect: false, success: success,
      summary: `Поймано: ${catches} · цель: ${a.goal}`,
      headline: success ? 'Порядок восстановлен!' : 'Почти получилось!',
      effects: effects,
      flags: { attentionPlayed: 1 },
      flagMax: { attentionBest: catches }
    });
  }

  /* ---------- Итоги дня ---------- */
  function endDay() {
    if (!state || state.finished) return;
    const role = state.role;
    state.finished = true;
    const keys = role.stats.map((s) => s.key);
    const avg = keys.reduce((sum, k) => sum + state.stats[k], 0) / keys.length;
    const t = role.rating;
    const stars = avg >= t[5] ? 5 : (avg >= t[4] ? 4 : (avg >= t[3] ? 3 : (avg >= t[2] ? 2 : 1)));
    const title = role.titles[stars];
    const verdict = role.verdicts[stars];
    const achievements = role.achievements.map((a) => ({ icon: a.icon, name: a.name, desc: a.desc, unlocked: !!a.check(state) }));
    const prev = save.best[role.id];
    const isRecord = !prev || avg > prev.avg + 0.001;
    if (isRecord) {
      save.best[role.id] = { stars: stars, avg: Math.round(avg * 10) / 10, title: title };
      persist();
    }
    const best = save.best[role.id] || { stars: stars, avg: avg };
    renderEnd({ role: role, avg: avg, stars: stars, title: title, verdict: verdict, achievements: achievements, isRecord: isRecord, first: !prev, best: best });
    showScreen('screen-end');
    window.scrollTo(0, 0);
    if (stars >= 4) { Sound.win(); launchConfetti(); }
    else if (stars === 3) Sound.bell();
    else Sound.soft();
  }

  function renderEnd(info) {
    const role = info.role;
    const root = $('#screen-end');
    root.style.setProperty('--accent', role.accent);
    root.style.setProperty('--accent-dark', role.accentDark);
    root.style.setProperty('--accent-soft', role.accentSoft);
    const unlockedCount = info.achievements.filter((a) => a.unlocked).length;
    let bestLine;
    if (info.first) bestLine = '✨ Первый результат сохранён! Сыграй ещё раз, чтобы побить свой рекорд.';
    else if (info.isRecord) bestLine = '🏆 Новый лучший результат!';
    else bestLine = `Лучший результат: ${Math.round(info.best.avg)} ср. балл · ${'★'.repeat(info.best.stars)}${'☆'.repeat(5 - info.best.stars)}`;

    root.innerHTML = `
      <section class="end-card pop-in">
        <div class="end-top">
          <span class="end-role-emoji" aria-hidden="true">${role.emoji}</span>
          <div class="end-kicker">День прожит · ${esc(role.name)} · ${esc(state.grade)} класс</div>
          <h1 id="end-title" tabindex="-1">${esc(info.title)}</h1>
          <div class="stars" role="img" aria-label="Оценка дня: ${info.stars} из 5">
            ${[0, 1, 2, 3, 4].map((i) => `<span class="star ${i < info.stars ? 'on' : ''}" style="--i:${i}">★</span>`).join('')}
          </div>
          <p class="end-verdict">${esc(info.verdict)}</p>
          <div class="end-tags">
            <span class="end-tag">🏫 ${esc(state.grade)} класс</span>
            <span class="end-tag">${state.archetype.emoji} ${esc(state.archetype.name)}</span>
          </div>
        </div>
        <div class="end-stats">
          ${role.stats.map((s, idx) => {
            const raw = state.stats[s.key];
            const v = Math.round(raw);
            const delta = Math.round(raw - (state.startStats ? state.startStats[s.key] : role.start[s.key]));
            const cls = delta > 0 ? 'up' : (delta < 0 ? 'down' : '');
            const deltaText = delta > 0 ? '+' + delta + ' за день' : (delta < 0 ? delta + ' за день' : 'без изменений за день');
            return `<div class="end-stat" style="--sc:${STAT_COLORS[s.key] || role.accent};--i:${idx}">
              <div class="end-stat-head"><span>${s.icon} ${esc(s.name)}</span><b>${v}</b></div>
              <div class="end-stat-bar"><div style="width:${clamp(raw, 0, 100)}%"></div></div>
              <div class="end-stat-delta ${cls}">${deltaText}</div>
            </div>`;
          }).join('')}
        </div>
        <div class="end-section">
          <h2>Достижения <span class="end-count">${unlockedCount} из ${info.achievements.length}</span></h2>
          <div class="ach-grid">
            ${info.achievements.map((a) => `
              <div class="ach ${a.unlocked ? 'unlocked' : 'locked'}">
                <span class="ach-icon" aria-hidden="true">${a.unlocked ? a.icon : '🔒'}</span>
                <span class="ach-main"><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></span>
              </div>`).join('')}
          </div>
        </div>
        <p class="end-best">${bestLine}</p>
        <div class="end-actions">
          <button class="btn btn-primary btn-big" id="btn-again" type="button">Прожить ещё раз</button>
          <button class="btn btn-big" id="btn-to-menu" type="button">Выбрать другую роль</button>
        </div>
      </section>`;

    $('#btn-again').addEventListener('click', () => {
      Sound.click();
      openSetup(role.id);
    });
    $('#btn-to-menu').addEventListener('click', () => {
      Sound.click();
      state = null;
      showScreen('screen-menu');
      renderMenu();
      const roles = $('#roles');
      if (roles && roles.scrollIntoView) {
        try { roles.scrollIntoView({ behavior: prefersReduced() ? 'auto' : 'smooth', block: 'start' }); } catch (err) { window.scrollTo(0, 0); }
      }
    });
    const endTitle = $('#end-title');
    if (endTitle) endTitle.focus({ preventScroll: true });
  }

  function launchConfetti() {
    if (prefersReduced()) return;
    const old = $('#confetti');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'confetti';
    box.setAttribute('aria-hidden', 'true');
    const colors = ['#FF8A3D', '#3E7BFA', '#8B6CF6', '#FFC53D', '#38B26B', '#F472B6'];
    let html = '';
    for (let i = 0; i < 44; i++) {
      const left = (Math.random() * 100).toFixed(1);
      const delay = (Math.random() * 0.5).toFixed(2);
      const dur = (2.2 + Math.random() * 1.5).toFixed(2);
      const size = Math.round(6 + Math.random() * 6);
      const height = Math.round(size * (0.5 + Math.random()));
      const color = colors[i % colors.length];
      html += `<i style="left:${left}%;animation-delay:${delay}s;animation-duration:${dur}s;width:${size}px;height:${height}px;background:${color}"></i>`;
    }
    box.innerHTML = html;
    document.body.appendChild(box);
    window.setTimeout(() => { if (box.parentNode) box.parentNode.removeChild(box); }, 4300);
  }

  /* ---------- Инициализация ---------- */
  function init() {
    loadSave();
    Sound.muted = !!save.muted;
    updateSoundButtons();
    renderMenu();

    $$('.js-sound').forEach((btn) => btn.addEventListener('click', toggleSound));
    const howto = $('#btn-howto');
    if (howto) howto.addEventListener('click', openHowTo);
    const exitBtn = $('#btn-exit');
    if (exitBtn) exitBtn.addEventListener('click', openExitConfirm);
    const setupBack = $('#btn-setup-back');
    if (setupBack) {
      setupBack.addEventListener('click', () => {
        Sound.click();
        setupChoice = null;
        showScreen('screen-menu');
        window.scrollTo(0, 0);
      });
    }

    const modal = $('#modal');
    if (modal) {
      modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    }
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal && !modal.hidden) { e.preventDefault(); closeModal(); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
