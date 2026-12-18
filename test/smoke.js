/* Быстрая проверка: загрузка меню, отсутствие ошибок, первые скриншоты */
const path = require('path');
const { startServer } = require('./serve');
const { launchChrome, sleep } = require('./cdp');

(async () => {
  const root = path.resolve(__dirname, '..');
  const { server, port } = await startServer(root, 0);
  const url = 'http://127.0.0.1:' + port + '/';
  const { cdp, cleanup, errors } = await launchChrome(url);
  try {
    await cdp.waitFor("document.querySelectorAll('.role-card').length === 3", 8000);
    await sleep(700);
    console.log('title:', await cdp.eval('document.title'));
    console.log('viewport:', await cdp.eval('window.innerWidth + "x" + window.innerHeight'));
    console.log('cards:', await cdp.eval("Array.from(document.querySelectorAll('.role-card .role-name')).map(e => e.textContent).join(', ')"));
    console.log('hero img loaded:', await cdp.eval("(() => { const i = document.querySelector('.hero-art img'); return i.complete && i.naturalWidth > 0; })()"));
    console.log('body scroll width:', await cdp.eval('document.documentElement.scrollWidth'), 'vs', await cdp.eval('window.innerWidth'));
    await cdp.screenshot(path.join(root, 'screenshots', 'menu.png'), { fullPage: true, maxWidth: 1280 });

    // экран настройки дня
    await cdp.eval("document.querySelector('.btn-role[data-role=\"student\"]').click()");
    await cdp.waitFor("!!document.querySelector('#screen-setup.is-active')", 4000);
    await sleep(300);
    console.log('setup:', await cdp.eval("document.querySelectorAll('.grade-btn').length + ' классов, ' + document.querySelectorAll('.arch-card').length + ' типажей'"));
    await cdp.eval("document.querySelector('#btn-setup-back').click()");
    await cdp.waitFor("!!document.querySelector('#screen-menu.is-active')", 4000);
    await sleep(200);

    await cdp.eval("document.querySelector('#btn-howto').click()");
    await cdp.waitFor("!document.querySelector('#modal').hidden");
    await sleep(350);
    console.log('modal title:', await cdp.eval("document.querySelector('#modal-title').textContent"));
    await cdp.eval("document.querySelector('#modal-actions button').click()");
    await sleep(150);
    console.log('modal closed:', await cdp.eval("document.querySelector('#modal').hidden"));

    console.log('errors:', errors.length ? errors : 'none');
  } catch (err) {
    console.error('TEST FAILED:', err.message);
    console.error('page errors:', errors);
    process.exitCode = 1;
  } finally {
    cleanup();
    server.close();
  }
})();
