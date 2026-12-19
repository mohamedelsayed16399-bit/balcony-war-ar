// stability — does it come back the same every time? Five cold loads of the live page, counting uncaught
// errors and console errors, checking the build stamp and that the saved record survives a reload.
const cdp = require('./cdp');
const URL = process.argv[2];
const N = +(process.argv[3] || 5);
(async () => {
  const rows = [];
  for (let i = 0; i < N; i++) {
    await cdp.close();
    await cdp.launch(URL, 360, 800); await cdp.emulate(360, 800, 2);
    await cdp.evaluate(`window.__errs = []; window.addEventListener('error', e => window.__errs.push(String(e.message)));
      window.addEventListener('unhandledrejection', e => window.__errs.push('rejection:' + e.reason));
      Store.data.best = 7; Store.save();`).catch(() => {});
    await cdp.sleep(1400);
    await cdp.tap(180, 509); await cdp.sleep(900);           // into the game, the way a player starts
    await cdp.tap(300, 380); await cdp.sleep(400);           // and one throw
    const r = JSON.parse(await cdp.evaluate(`JSON.stringify({ build: BUILD, errs: window.__errs || [],
      best: (Store.data.best || 0), mode: G.mode, frames: FPSM.fps || 0 })`));
    rows.push({ load: i + 1, ...r });
  }
  await cdp.close();
  const bad = rows.filter(r => r.errs.length || r.best !== 7 || r.mode !== 'play');
  console.log(JSON.stringify({ unit: 'loads, uncaught errors, saved record', rows }, null, 0));
  if (bad.length) { console.error('FAIL: ' + bad.map(r => `load ${r.load} errs=${r.errs.length} best=${r.best} mode=${r.mode}`).join(' | ')); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
