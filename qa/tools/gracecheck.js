// FIRST-RUN GRACE — a first-time player must not lose health before they have had time to read the wave card and
// make a first throw. Measured as the time from the wave starting to the first damage on the player.
// Control arm: with the grace switched off, the same measurement must come in well under the floor, or the check
// cannot tell a grace period from a game that simply throws slowly.
// Usage: node qa/tools/gracecheck.js [url]
const cdp = require('./cdp');
const URL = process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html') + '?seed=2');
const FLOOR = 5500;   // ms; GRACE_T is 6 s, minus half a second of tolerance for the first frame
const measure = `(async () => {
  const t0 = performance.now(); const hp0 = G.hp;
  for (let i = 0; i < 200; i++) {
    await new Promise(r => setTimeout(r, 100));
    if (G.hp < hp0) return Math.round(performance.now() - t0);
    if (G.mode !== 'play') return -1;
  }
  return -2;
})()`;
(async () => {
  const out = {};
  // arm 1: a fresh player, grace on
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.evaluate(`try { localStorage.clear(); } catch(e){}`);
  await cdp.send('Page.reload', {}); await cdp.sleep(1600);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(700);
  out.graceArmed = JSON.parse(await cdp.evaluate('JSON.stringify({grace:+ (G.grace||0).toFixed(2), eligible:!!G.graceEligible, mode:G.mode})'));
  out.firstDamageWithGrace = await cdp.evaluate(measure);
  cdp.close();
  // arm 2: the control — the same run with the grace forced to zero
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.evaluate(`try { localStorage.clear(); } catch(e){}`);
  await cdp.send('Page.reload', {}); await cdp.sleep(1600);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(700);
  await cdp.evaluate('G.grace = 0;');
  out.firstDamageNoGrace = await cdp.evaluate(measure);
  cdp.close();
  const fail = [];
  if (out.firstDamageWithGrace < FLOOR) fail.push(`first damage landed at ${out.firstDamageWithGrace} ms with the grace on, floor ${FLOOR} ms`);
  if (!(out.firstDamageNoGrace > 0 && out.firstDamageNoGrace < FLOOR)) fail.push(`control arm: without the grace the first damage landed at ${out.firstDamageNoGrace} ms, which is not under the floor — the measurement cannot tell the two apart`);
  console.log(JSON.stringify({ unit: 'ms from wave start to the first damage on the player', floor: FLOOR, ...out, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
