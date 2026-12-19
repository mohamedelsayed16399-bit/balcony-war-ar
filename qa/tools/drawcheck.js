// drawcheck — is the thrown thing actually ON THE SCREEN? The mutation matrix found that a build where
// drawShot() returns immediately — no projectile drawn at all — passed all thirteen checks: every one of them
// reads state, and state said the throw happened. So this counts PIXELS: the same frame with the projectile and
// without it, and the difference has to be the projectile. Nothing else moves between the two captures.
const cdp = require('./cdp');
const URL = process.argv[2];
(async () => {
  await cdp.launch(URL + '?seed=2', 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(900);
  const r = JSON.parse(await cdp.evaluate(`(() => {
    const W2 = View.cv.width, H2 = View.cv.height;
    const grab = () => View.ctx.getImageData(0, 0, W2, H2).data;
    const mk = () => ({
      type: 'tomato', x: 200, y: 300, vx: -120, vy: -80, r: ITEMS.tomato.r, dmg: 10, grav: GRAV,
      from: 'you', rot: .3, vr: 3, splash: 0, splashDmg: 0, stun: 0, wet: 0, bounce: 0, dead: false,
      life: .2, boost: 1, trail: [{ x: 208, y: 308 }, { x: 204, y: 304 }]
    });
    const d = (a, b) => { let n = 0;
      for (let i = 0; i < a.length; i += 4)
        if (Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]) > 30) n++;
      return n; };
    // the control first: two renders of the SAME state must be byte-identical, or a difference later means
    // nothing. (G.paused must not be used to freeze the frame — with it set, the pause card covers the shot.)
    render(0); const a = grab(); render(0); const b = grab(); const control = d(a, b);
    G.shots = [mk()]; render(0); const c = grab();
    const diff = d(b, c);
    G.shots = []; render(0);
    return JSON.stringify({ control, diff, unit: 'device px that differ between the same frame with and without the throw' });
  })()`));
  await cdp.close();
  console.log(JSON.stringify(r));
  if (r.control !== 0) { console.error('FAIL: two renders of the same state differ by ' + r.control + ' px — the measurement is blind'); process.exitCode = 1; }
  if (r.diff < 300) { console.error('FAIL: the thrown item changes only ' + r.diff + ' px — it is not on the screen'); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
