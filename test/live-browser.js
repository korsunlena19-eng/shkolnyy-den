/* Проверка опубликованных страниц в браузере: хаб и игра на GitHub Pages */
const path = require('path');
const { launchChrome, sleep } = require('./cdp');

(async () => {
  const outDir = __dirname;
  const { cdp, cleanup, errors } = await launchChrome('https://korsunlena19-eng.github.io/?t=' + Date.now());
  try {
    await cdp.waitFor("document.querySelectorAll('.card').length === 5", 15000);
    await cdp.waitFor("Array.from(document.querySelectorAll('.card img')).every(i => i.complete && i.naturalWidth > 0)", 15000);
    console.log('hub cards:', await cdp.eval("Array.from(document.querySelectorAll('.card h2')).map(e => e.textContent).join(' | ')"));
    await sleep(700);
    await cdp.screenshot(path.join(outDir, 'live-hub-check.png'));

    await cdp.send('Page.navigate', { url: 'https://korsunlena19-eng.github.io/shkolnyy-den/?t=' + Date.now() });
    await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 15000);
    await sleep(600);
    console.log('live game cards:', await cdp.eval("Array.from(document.querySelectorAll('.role-card .role-name')).map(e => e.textContent).join(', ')"));
    console.log('live hero loaded:', await cdp.eval("(() => { const i = document.querySelector('.hero-art img'); return i.complete && i.naturalWidth > 0; })()"));
    await cdp.eval("document.querySelector('.btn-role[data-role=\"teacher\"]').click()");
    await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')", 5000);
    await sleep(300);
    console.log('live setup:', await cdp.eval("document.querySelector('#setup-title').textContent + ' | классов: ' + document.querySelectorAll('.grade-btn').length + ' | типажей: ' + document.querySelectorAll('.arch-card').length"));
    console.log('live setup summary:', await cdp.eval("document.querySelector('#setup-summary').textContent.replace(/\\s+/g, ' ').trim()"));
    await cdp.eval("document.querySelector('.grade-btn[data-grade=\"10\"]').click()");
    await sleep(150);
    console.log('live setup note (10 класс):', await cdp.eval("document.querySelector('#grade-note').textContent"));
    await cdp.eval("document.querySelector('#btn-setup-start').click()");
    await cdp.waitFor("!!document.querySelector('#screen-game.is-active')", 5000);
    await sleep(300);
    console.log('live role chip:', await cdp.eval("document.querySelector('#role-chip').textContent.replace(/\\s+/g, ' ').trim()"));
    await cdp.eval("document.querySelectorAll('#event-card .option')[0].click()");
    await cdp.waitFor("!!document.querySelector('#btn-next')", 5000);
    console.log('live stage flow ok: reply is shown');
    await cdp.screenshot(path.join(outDir, 'live-game-check.png'));
    console.log('errors:', errors.length ? errors : 'none');
    if (errors.length) process.exitCode = 1;
  } catch (err) {
    console.error('LIVE CHECK FAILED:', err.message, errors);
    process.exitCode = 1;
  } finally {
    cleanup();
  }
})();
