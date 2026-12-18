/* Мини-клиент Chrome DevTools Protocol для проверки игры в headless Chrome */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = [];
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = () => reject(new Error('WebSocket connection failed'));
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message)); else res(msg.result);
        } else if (msg.method) {
          this.listeners.forEach((fn) => fn(msg));
        }
      };
    });
  }
  send(method, params) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  on(fn) { this.listeners.push(fn); }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails.exception && r.exceptionDetails.exception.description;
      throw new Error('Page eval error: ' + (d || r.exceptionDetails.text));
    }
    return r.result.value;
  }
  async waitFor(expression, timeout, interval) {
    const limit = timeout || 8000;
    const step = interval || 80;
    const t0 = Date.now();
    let lastErr = null;
    while (Date.now() - t0 < limit) {
      try { if (await this.eval(expression)) return true; } catch (err) { lastErr = err; }
      await sleep(step);
    }
    throw new Error('Timeout waiting for: ' + expression + (lastErr ? ' (' + lastErr.message + ')' : ''));
  }
  async screenshot(file, opts) {
    opts = opts || {};
    const params = { format: 'png' };
    if (opts.fullPage) {
      const metrics = await this.send('Page.getLayoutMetrics');
      const cs = metrics.cssContentSize || metrics.contentSize;
      const width = Math.min(cs.width, opts.maxWidth || 1280);
      params.clip = { x: 0, y: 0, width, height: cs.height, scale: 1 };
      params.captureBeyondViewport = true;
    }
    const r = await this.send('Page.captureScreenshot', params);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  async setViewport(width, height, mobile) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: mobile ? 2 : 1, mobile: !!mobile
    });
  }
  close() { try { this.ws.close(); } catch (err) { /* ignore */ } }
}

/**
 * Запускает headless Chrome, открывает указанный URL и возвращает { cdp, cleanup, errors }.
 */
async function launchChrome(url, options) {
  options = options || {};
  const port = options.port || 9333;
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shkolnyy-den-chrome-'));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--remote-debugging-port=' + port, '--user-data-dir=' + userDir,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--window-size=1280,900', 'about:blank'
  ];
  const proc = spawn(CHROME_PATH, args, { stdio: 'ignore' });
  let target = null;
  for (let i = 0; i < 150 && !target; i++) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await res.json();
      target = list.find((t) => t.type === 'page');
    } catch (err) { /* Chrome ещё стартует */ }
    if (!target) await sleep(100);
  }
  if (!target) { try { proc.kill(); } catch (err) { /* ignore */ } throw new Error('Chrome did not start on port ' + port); }

  const cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.connect();
  const errors = [];
  cdp.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params && msg.params.exceptionDetails;
      errors.push('EXCEPTION: ' + ((d && d.exception && d.exception.description) || (d && d.text) || 'unknown'));
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push('CONSOLE ERROR: ' + (msg.params.args || []).map((a) => a.value || a.description || '').join(' '));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry && msg.params.entry.level === 'error') {
      errors.push('LOG ERROR: ' + msg.params.entry.text);
    }
  });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Log.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url });

  const cleanup = () => {
    cdp.close();
    try { proc.kill(); } catch (err) { /* ignore */ }
    setTimeout(() => { try { fs.rmSync(userDir, { recursive: true, force: true }); } catch (err) { /* ignore */ } }, 300);
  };
  return { cdp, cleanup, errors, proc };
}

module.exports = { launchChrome, CDP, sleep, CHROME_PATH };
