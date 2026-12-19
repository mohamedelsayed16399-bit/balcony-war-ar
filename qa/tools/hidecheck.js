// hidecheck — leaving the game must not cost the wave. Seven real seconds away, and the state must come back
// byte-identical; then a control that stays visible for the same seven seconds and must SHOW a difference,
// otherwise the measurement cannot see anything and its zero means nothing.
const cdp = require('./cdp');
const URL = process.argv[2];
const AWAY = 7;
(async () => {
  await cdp.launch(URL + '?seed=2', 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1400);
  await cdp.tap(180, 509); await cdp.sleep(900);                       // into the game
  const snap = () => cdp.evaluate(`JSON.stringify({ hp: Math.round(G.hp*100)/100, t: Math.round(G.t*100)/100,
    mode: G.mode, paused: G.paused, wave: G.wave, throws: G.throws })`);
  // snapshot AFTER the handler has landed: taking it on the same tick caught the single frame between the
  // event and the pause and reported a 0.05 s difference that was the harness racing itself.
  const a0 = JSON.parse(await snap());
  // hidden: the browser's own event, with document.hidden overridden so the handler sees the truth
  await cdp.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));`);
  await cdp.sleep(150);
  const a = JSON.parse(await snap());
  await cdp.sleep(AWAY * 1000);
  const b = JSON.parse(await snap());
  // come back the way a player does: visible again, then an explicit tap to resume
  await cdp.evaluate(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));`);
  await cdp.sleep(300);
  const c = JSON.parse(await snap());
  // CONTROL: seven visible seconds in the same game must move something
  await cdp.evaluate(`setPaused(false)`);
  const d0 = JSON.parse(await snap());
  await cdp.sleep(AWAY * 1000);
  const d1 = JSON.parse(await snap());
  const frozen = a.hp === b.hp && a.t === b.t;
  // and the other way a phone takes the game away: a call or a banner blurs the window without hiding it
  const blurBefore = JSON.parse(await snap());
  await cdp.evaluate(`window.dispatchEvent(new Event('blur'));`);
  await cdp.sleep(150);
  const blurAfter = JSON.parse(await snap());
  const blurPauses = blurAfter.paused === true;
  if (!blurPauses) { console.error('NOTE: window blur does not pause the game (paused=' + blurAfter.paused + ')'); }
  await cdp.evaluate(`setPaused(false)`);
  await cdp.close();
  const pausedAfter = b.paused === true && c.paused === true;    // still paused until a tap
  const controlMoved = d0.t !== d1.t || d0.hp !== d1.hp;
  console.log(JSON.stringify({ unit: 'seconds; hp and G.t compared before/after', away: AWAY,
    before: a, afterAway: b, afterReturn: c, control: { before: d0, after: d1 },
    blur: { before: blurBefore, after: blurAfter, pauses: blurPauses },
    frozen, stillPausedUntilTap: pausedAfter, controlMoved }));
  if (!frozen) { console.error('FAIL: the game ran while hidden — hp/t changed'); process.exitCode = 1; }
  if (!pausedAfter) { console.error('FAIL: it resumed itself instead of waiting for an explicit tap'); process.exitCode = 1; }
  if (!controlMoved) { console.error('FAIL: the control did not move — the check cannot see anything'); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
