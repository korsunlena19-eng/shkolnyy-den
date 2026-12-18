/* Рендерит assets/cover.svg в assets/cover.png (1200x675) для карточки в хабе */
const path = require('path');
const { startServer } = require('./serve');
const { launchChrome, sleep } = require('./cdp');

(async () => {
  const root = path.resolve(__dirname, '..');
  const { server, port } = await startServer(root, 0);
  const { cdp, cleanup, errors } = await launchChrome('http://127.0.0.1:' + port + '/assets/cover.svg');
  try {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 675, deviceScaleFactor: 1, mobile: false });
    await sleep(900);
    const dims = await cdp.eval('({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, innerW: window.innerWidth, innerH: window.innerHeight })');
    console.log('cover dimensions:', JSON.stringify(dims));
    await cdp.screenshot(path.join(root, 'assets', 'cover.png'));
    console.log('saved assets/cover.png');
    if (errors.length) console.log('errors:', errors);
  } finally {
    cleanup();
    server.close();
  }
})();
