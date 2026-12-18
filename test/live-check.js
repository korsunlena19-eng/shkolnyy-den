/* Проверка опубликованных страниц: хаб и игра на GitHub Pages */
(async () => {
  const stamp = '?t=' + Date.now();
  const hubUrl = 'https://korsunlena19-eng.github.io/' + stamp;
  const hubRes = await fetch(hubUrl, { cache: 'no-store' });
  const hub = await hubRes.text();
  const cards = (hub.match(/<article class="card">/g) || []).length;
  console.log('hub:', hubRes.status, '| карточек:', cards, '| карточка новой игры:', hub.includes('korsunlena19-eng.github.io/shkolnyy-den/'), '| текст про класс и типаж:', hub.includes('Выбери класс и типаж'));

  const img = await fetch('https://korsunlena19-eng.github.io/assets/shkolnyy-den.png', { method: 'HEAD', cache: 'no-store' });
  console.log('обложка в хабе:', img.status, img.headers.get('content-type'));

  const gameBase = 'https://korsunlena19-eng.github.io/shkolnyy-den/';
  const files = ['', 'css/style.css', 'js/game.js', 'js/questions.js', 'js/classes.js', 'js/role-student.js', 'js/role-teacher.js', 'js/role-principal.js', 'assets/hero.svg', 'assets/cover.png'];
  let ok = true;
  for (const file of files) {
    const res = await fetch(gameBase + file + stamp, { cache: 'no-store' });
    if (res.status !== 200) ok = false;
    console.log('game:', res.status, file || 'index.html');
  }
  const index = await (await fetch(gameBase + stamp, { cache: 'no-store' })).text();
  console.log('index: title =', index.includes('Школьный день'), '| роль-контейнер =', index.includes('role-cards'), '| все файлы 200 =', ok);
})();
