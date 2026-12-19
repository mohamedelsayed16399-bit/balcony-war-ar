// flowcheck — can the player advance a wave by PRESSING THE BUTTON? Every other check calls startWave()
// directly, so the mutation matrix found that breaking the button (startWave(G.wave) instead of +1) passed all
// thirteen. This one plays the two taps a player makes between waves and nothing else.
const cdp = require('./cdp');
const URL = process.argv[2];
(async () => {
  await cdp.launch(URL + '?seed=2', 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(900);
  // clear the wave the honest way: kill what is on screen
  await cdp.evaluate(`G.enemies.forEach(e => { if (e.alive) { e.hp = 0; e.alive = false; e.koT = 0; } });`);
  await cdp.sleep(700);
  const s1 = JSON.parse(await cdp.evaluate(`JSON.stringify({ mode: G.mode, wave: G.wave })`));
  // tap anywhere on the wave-clear screen: it opens the upgrade card
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 300 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(500);
  const s2 = JSON.parse(await cdp.evaluate(`JSON.stringify({ mode: G.mode, wave: G.wave })`));
  // find the «ابدأ الموجة» button the renderer pushed and press it
  // the button is stored in GAME coordinates; a touch is in CSS pixels, and the renderer draws the game area
  // at oy/scale — so the tap has to be converted, or it lands 80 px above the button and nothing happens
  const geo = JSON.parse(await cdp.evaluate('JSON.stringify({s:View.scale, oy:View.oy})'));
  const btn = JSON.parse(await cdp.evaluate(`(() => { render(0);
    const b = (G.buttons || []).find(b => b.id === 'nextwave'); return JSON.stringify(b || null); })()`));
  if (!btn) { console.error('FAIL: no next-wave button on the upgrade screen'); process.exitCode = 1; await cdp.close(); return; }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: btn.x + btn.w / 2, y: btn.y + btn.h / 2 + geo.oy / geo.s }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(600);
  const s3 = JSON.parse(await cdp.evaluate(`JSON.stringify({ mode: G.mode, wave: G.wave })`));
  await cdp.close();
  console.log(JSON.stringify({ unit: 'wave number before and after two taps, no direct calls', cleared: s1, card: s2, afterTap: s3 }));
  if (s3.wave !== s2.wave + 1) { console.error('FAIL: pressing the next-wave button left the wave at ' + s3.wave + ' (was ' + s2.wave + ')'); process.exitCode = 1; }
  if (s3.mode !== 'play') { console.error('FAIL: the wave advanced but the game is in mode ' + s3.mode); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
