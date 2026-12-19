// minimal CDP driver: launch chrome, evaluate JS, screenshot
const { spawn } = require('child_process');
const fs = require('fs');

const PORT = 9333;
let proc = null, ws = null, id = 0;
const pending = new Map();
const events = [];
let onEvent = null;
function setEventHandler(fn) { onEvent = fn; }

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function httpJson(path) {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, { method: path.startsWith('/json/new') ? 'PUT' : 'GET' });
  return r.json();
}

async function launch(url, w = 360, h = 800) {
  proc = spawn('google-chrome', [
    '--headless=new', `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run',
    `--window-size=${w},${h}`, '--force-device-scale-factor=2',
    '--user-data-dir=/tmp/bwprof' + Date.now(), 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  proc.stderr.on('data', d => { const s = d.toString(); if (/ERROR|error/i.test(s) && !/Fontconfig|GPU|gpu|dbus|sandbox/i.test(s)) process.stderr.write('[chrome] ' + s); });
  for (let i = 0; i < 100; i++) {
    try { const v = await httpJson('/json/version'); if (v.webSocketDebuggerUrl) break; } catch (e) { }
    await sleep(100);
  }
  const list = await httpJson('/json/list');
  const page = list.find(t => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) { events.push(m); if (onEvent) { try { onEvent(m); } catch (e) { } } }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.navigate', { url });
  await sleep(1200);
}

function send(method, params = {}) {
  return new Promise((res, rej) => {
    const i = ++id;
    pending.set(i, m => m.error ? rej(new Error(method + ': ' + JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}

async function evaluate(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, allowUnsafeEvalBlobs: true });
  if (r.exceptionDetails) throw new Error('page error: ' + JSON.stringify(r.exceptionDetails).slice(0, 800));
  return r.result.value;
}

async function shot(file) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  return file;
}

async function tap(x, y) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, pointerType: 'touch' });
  await sleep(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', pointerType: 'touch' });
  await sleep(40);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, pointerType: 'touch' });
}

async function errors() {
  const out = [];
  for (const e of events) {
    if (e.method === 'Runtime.exceptionThrown') out.push('EXCEPTION: ' + JSON.stringify(e.params.exceptionDetails.exception && e.params.exceptionDetails.exception.description || e.params.exceptionDetails.text));
    if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') out.push('console.error: ' + e.params.args.map(a => a.value || a.description).join(' '));
    if (e.method === 'Log.entryAdded' && e.params.entry.level === 'error') out.push('log: ' + e.params.entry.text);
  }
  return out;
}

function close() { try { ws && ws.close(); } catch (e) { } try { proc && proc.kill('SIGKILL'); } catch (e) { } }

async function emulate(width, height, dpr = 2) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(300);
}
module.exports = { launch, send, evaluate, shot, tap, errors, close, sleep, emulate, setEventHandler };
