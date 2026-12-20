// TAUGHT ONCE — the drag line is onboarding, not furniture. It must be on screen before the first throw and gone
// after it, and it must not come back in the same run. Measured as bright text pixels in the bar's own band.
// Usage: node qa/tools/tutcheck.js [url]
const cdp = require('./cdp');
const URL = process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html') + '?seed=2');
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const drag = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 556 }] });
    for (const [x, y] of [[292, 540], [284, 520], [276, 500], [268, 480]]) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); await cdp.sleep(50); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.sleep(900);
  };
  const bright = `(()=>{const cv=document.querySelector('canvas'),c=cv.getContext('2d'),m=c.getTransform();
    const x0=Math.round(84*m.a+m.e), y0=Math.round(484*m.d+m.f), w=Math.round(192*m.a), h=Math.round(30*m.d);
    const d=c.getImageData(x0,y0,w,h).data; let n=0;
    for(let i=0;i<d.length;i+=4){const L=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2]; if(L>200)n++;}
    return n;})()`;
  await tap(180, 509); await cdp.sleep(900);
  const before = await cdp.evaluate(bright);
  await drag();
  const after1 = await cdp.evaluate(bright);
  await drag();
  const after2 = await cdp.evaluate(bright);
  await drag();
  const after3 = await cdp.evaluate(bright);
  const state = await cdp.evaluate('JSON.stringify({throws:G.throws, tut:!!G.tut, mode:G.mode})');
  cdp.close();
  const st = JSON.parse(state);
  const fail = [];
  if (before < 200) fail.push(`the line was not on screen before the first throw (${before} bright px in its band) — it either never fires or the band is wrong`);
  // the design is G.wave === 1 && G.throws < 2: it stays for one throw so the player can read it while the first
  // throw is still in the air, and goes on the second. The check asserts the design, not a guess about it.
  if (after1 < before * .5) fail.push(`the line vanished after a single throw (${after1} vs ${before}) — the design is < 2 throws; if that changed on purpose, change this check`);
  if (after2 > before * .25) fail.push(`the line is still on screen after two throws (${after2} bright px vs ${before}) — onboarding that never ends`);
  if (after3 > before * .25) fail.push(`the line came back after three throws (${after3} bright px vs ${before}) — it repeats inside one run`);
  console.log(JSON.stringify({ unit: 'bright (L>200) device px in the hint pill, game x84-276 y484-514, dpr 2', before, after1, after2, after3, state: st, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
