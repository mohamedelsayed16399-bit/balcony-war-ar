// INPUT LATCH — every input must go back to zero when it is released. An input assigned on press and never
// assigned on release keeps the last value, and the character keeps moving (or keeps aiming) for ever.
// Arms: (1) a normal press-release, (2) a release that never reaches the canvas (the dropped-up case that latches
// in the wild), (3) a tap control, and (4) a CONTROL ARM that puts the old assign-only logic back and must fail.
// Usage: node qa/tools/inputcheck.js [url]
const cdp = require('./cdp');
const URL = process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html') + '?seed=2');
const state = `JSON.stringify({ dragging: (typeof dragging!=='undefined'?!!dragging:null), aiming: !!(G.aiming), paused: !!G.paused, sel: G.sel, mode: G.mode })`;
const down = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); };
const move = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] }); };
const up = async () => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await down(180, 509); await up(); await cdp.sleep(900);            // العب
  const fail = [], out = {};
  // ARM 1 — press, drag, release on the canvas
  await down(300, 556); await cdp.sleep(60);
  await move(284, 520); await move(268, 480); await cdp.sleep(60);
  const held = JSON.parse(await cdp.evaluate(state));
  await up(); await cdp.sleep(200);
  const released = JSON.parse(await cdp.evaluate(state));
  out.aim = { held: held.aiming, afterRelease: released.aiming, dragging: released.dragging };
  if (!held.aiming) fail.push('the drag did not start an aim at all — the arm is measuring nothing');
  if (released.aiming) fail.push(`the aim is still set after release (aiming=${released.aiming})`);
  if (released.dragging) fail.push(`dragging is still true after release`);
  // ARM 2 — the release never reaches the canvas: dispatch the pointerup on document, where the canvas listener
  // cannot see it. This is the phone case: the finger lifts off the viewport edge, or the OS eats the event.
  await down(300, 556); await cdp.sleep(60);
  await move(276, 500); await cdp.sleep(60);
  await cdp.evaluate(`document.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, clientX:276, clientY:500, pointerId:1}))`);
  await cdp.sleep(200);
  const lostUp = JSON.parse(await cdp.evaluate(state));
  out.lostUp = { aiming: lostUp.aiming, dragging: lostUp.dragging };
  if (lostUp.aiming || lostUp.dragging) fail.push(`a release that misses the canvas leaves the input latched (aiming=${lostUp.aiming}, dragging=${lostUp.dragging})`);
  // the browser still thinks the finger is down after the synthetic pointerup, so release the real touch too and
  // clear any state the arm left behind — otherwise the next arm's touchStart is a second finger and never lands
  await up(); await cdp.sleep(120);
  await cdp.evaluate(`if (typeof cancelInput==='function') cancelInput(); else { dragging=false; G.aiming=null; }`);
  await cdp.sleep(120);
  // ARM 3 — a tap control: pause on, pause off
  // the pause control is at game y 10-46; a CSS tap maps to game y = css - View.oy/1, so tap through the mapping
  const pt = JSON.parse(await cdp.evaluate(`JSON.stringify({ pb: G.pauseBtn, oy: View.oy, dpr: View.dpr, mode: G.mode })`));
  out.pauseArm = pt;
  out.pauseBefore = JSON.parse(await cdp.evaluate(state)).paused;
  await down(pt.pb.x + pt.pb.w / 2, pt.pb.y + pt.pb.h / 2 + pt.oy / pt.dpr);
  await cdp.sleep(120);
  out.pauseAfterDown = JSON.parse(await cdp.evaluate(state)).paused;
  await up(); await cdp.sleep(250);
  const pausedOn = JSON.parse(await cdp.evaluate(state));
  out.pause = { afterTap: pausedOn.paused };
  if (!pausedOn.paused) fail.push('the pause tap did not pause — the arm is measuring nothing');
  await cdp.evaluate(`setPaused(false)`); await cdp.sleep(150);
  const pausedOff = JSON.parse(await cdp.evaluate(state));
  out.pause.afterResume = pausedOff.paused;
  if (pausedOff.paused) fail.push('the pause state did not clear');
  // ARM 4 — CONTROL: put the assign-only logic back and require the latch
  await cdp.evaluate(`window.__onUp = onUp; window.onUp = function(){};`);
  await down(300, 556); await cdp.sleep(60); await move(280, 500); await cdp.sleep(60);
  await up(); await cdp.sleep(200);
  const ctl = JSON.parse(await cdp.evaluate(state));
  out.control = { aimingAfterRelease: ctl.aiming };
  await cdp.evaluate(`window.onUp = window.__onUp;`);
  if (!ctl.aiming) fail.push('control arm: with the release handler stubbed out the aim did NOT latch, so this check cannot tell a latch from a clean release');
  cdp.close();
  console.log(JSON.stringify({ unit: 'state read one frame after each event', ...out, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
