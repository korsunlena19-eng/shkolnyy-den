/* Школьный день — выбор класса и класса персонажа (типажа).
   Класс (5–11) задаёт сложность блица, типаж — стартовые показатели и особый бонус. */
const GAME_SETUP = {
  grades: [
    { id: '5', band: 'junior' },
    { id: '6', band: 'junior' },
    { id: '7', band: 'middle' },
    { id: '8', band: 'middle' },
    { id: '9', band: 'senior' },
    { id: '10', band: 'senior' },
    { id: '11', band: 'senior' }
  ],
  bands: {
    junior: {
      short: 'младшие',
      title: '5–6 классы',
      lvl: 1,
      timeBonus: 4,
      quizBonus: 0,
      desc: 'Вопросы в блице попроще, а времени на ответ — на 4 секунды больше.'
    },
    middle: {
      short: 'средние',
      title: '7–8 классы',
      lvl: 2,
      timeBonus: 0,
      quizBonus: 0,
      desc: 'Вопросы обычной сложности и стандартное время на ответ.'
    },
    senior: {
      short: 'старшие',
      title: '9–11 классы',
      lvl: 3,
      timeBonus: -2,
      quizBonus: 1,
      desc: 'Вопросы сложнее, времени на 2 секунды меньше, зато за каждый верный ответ в блице — +1 к главному показателю.'
    }
  },
  archetypes: {
    student: [
      {
        id: 'otlichnik', emoji: '📚', name: 'Отличник',
        desc: 'Учёба даётся легко, но одноклассники считают занудой.',
        start: { grades: 12, rep: -5, mood: -2 },
        perk: 'Блиц: +1 к успеваемости за каждый верный ответ',
        mods: { quizPerCorrect: { grades: 1 } }
      },
      {
        id: 'huligan', emoji: '😎', name: 'Хулиган',
        desc: 'Весело, шумно, но с оценками беда.',
        start: { rep: 12, mood: 4, grades: -8 },
        perk: 'Варианты, повышающие популярность, дают ещё +2',
        mods: { optionGain: { rep: 2 } }
      },
      {
        id: 'sportsmen', emoji: '🏀', name: 'Спортсмен',
        desc: 'Сила, скорость и мяч — а над учебниками скучно.',
        start: { mood: 8, rep: 4, grades: -4 },
        perk: 'Ловкость: зелёная зона в бросках шире',
        mods: { timingZoneBonus: 0.06 }
      },
      {
        id: 'starosta', emoji: '🎓', name: 'Староста',
        desc: 'Ты отвечаешь за класс и всегда в курсе дел.',
        start: { grades: 6, rep: 5, mood: -5 },
        perk: 'Собранность: +5 секунд на каждый вопрос блица',
        mods: { quizTimeBonus: 5 }
      }
    ],
    teacher: [
      {
        id: 'strict', emoji: '📏', name: 'Строгий учитель',
        desc: 'Дисциплина превыше всего.',
        start: { order: 12, knowledge: -4, energy: -2 },
        perk: 'Варианты, повышающие порядок, дают ещё +2',
        mods: { optionGain: { order: 2 } }
      },
      {
        id: 'kind', emoji: '😊', name: 'Добрый учитель',
        desc: 'Дети тебя любят, а дисциплина чуть хромает.',
        start: { knowledge: 8, order: -6, energy: 4 },
        perk: 'Блиц: +1 к знаниям класса за каждый верный ответ',
        mods: { quizPerCorrect: { knowledge: 1 } }
      },
      {
        id: 'young', emoji: '🌱', name: 'Молодой специалист',
        desc: 'Много энтузиазма и мало опыта.',
        start: { energy: 12, order: -4, knowledge: -2 },
        perk: 'Энтузиазм: +5 секунд на каждый вопрос блица',
        mods: { quizTimeBonus: 5 }
      }
    ],
    principal: [
      {
        id: 'strict', emoji: '👔', name: 'Строгий руководитель',
        desc: 'Порядок в школе — прежде всего.',
        start: { order: 12, rep: -5, budget: -2 },
        perk: 'Варианты, повышающие порядок, дают ещё +2',
        mods: { optionGain: { order: 2 } }
      },
      {
        id: 'diplomat', emoji: '🤝', name: 'Дипломат',
        desc: 'Умеешь договариваться со всеми.',
        start: { rep: 12, order: -5, budget: -2 },
        perk: 'Блиц: +1 к репутации за каждый верный ответ',
        mods: { quizPerCorrect: { rep: 1 } }
      },
      {
        id: 'manager', emoji: '💼', name: 'Хозяйственник',
        desc: 'Каждая копейка на счету.',
        start: { budget: 12, rep: -4, order: -2 },
        perk: 'Варианты, повышающие бюджет, дают ещё +2',
        mods: { optionGain: { budget: 2 } }
      }
    ]
  }
};

if (typeof module !== 'undefined') module.exports = GAME_SETUP;
