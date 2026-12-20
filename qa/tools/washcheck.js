// WASH CHECK — a character has to separate from the wall behind him by value, not only by hue.
// Measures, on the live canvas, the luminance of each fighter's torso against the wall beside him, and fails under
// 25% of the 0-255 range. A synthetic negative control (same colour as the wall) proves the measurement can fail.
// Usage: node qa/tools/washcheck.js [url]
const cdp = require('./cdp');
const URL = process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html') + '?seed=2');
const FLOOR = 0.25;
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(1200);
  const out = await cdp.evaluate(`(()=>{
    const cv = document.querySelector('canvas'), ctx = cv.getContext('2d');
    const m = ctx.getTransform();
    const dev = (x, y) => [Math.round(x * m.a + m.e), Math.round(y * m.d + m.f)];
    const lum = (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    function patch(x, y, r) {
      const [dx, dy] = dev(x, y);
      const w = 2 * r + 1, im = ctx.getImageData(dx - r, dy - r, w, w).data;
      const v = []; for (let i = 0; i < im.length; i += 4) v.push(lum(im, i));
      v.sort((a, b) => a - b); return v[Math.floor(v.length / 2)];
    }
    function pair(x, y, halfW) {
      const charL = patch(x, y, 2);
      // the wall beside him, same height, clear of the sprite: three samples each side, median of six
      const s = [patch(x - halfW - 8, y, 2), patch(x - halfW - 14, y, 2), patch(x - halfW - 20, y, 2),
                 patch(x + halfW + 8, y, 2), patch(x + halfW + 14, y, 2), patch(x + halfW + 20, y, 2)].sort((a, b) => a - b);
      const wallL = (s[2] + s[3]) / 2;
      return { charL: Math.round(charL), wallL: Math.round(wallL), delta: Math.round(Math.abs(charL - wallL)), pct: +(Math.abs(charL - wallL) / 255).toFixed(3) };
    }
    const player = pair(Art.YOU.x, Art.YOU.y - 30 * .84, 14);
    const e = G.enemies.find(z => z.alive);
    let enemy = null;
    if (e) enemy = pair(e.x, e.y - 34 * e.s, Math.round(14 * e.s) + 2);
    // NEGATIVE CONTROL: a rectangle painted in the wall's own colour must read under the floor, or the
    // measurement is not measuring separation.
    // sample the MEDIAN colour of the wall patch the control will sit on, paint a 28x28 rect in exactly that
    // colour, then measure it the same way. If the measurement reports separation for a shape that has none,
    // the measurement is worthless.
    const [rx, ry] = dev(60, 300);
    const sample = ctx.getImageData(rx - 20, ry - 20, 41, 41).data;
    const ch = [[], [], []];
    for (let i = 0; i < sample.length; i += 4) { ch[0].push(sample[i]); ch[1].push(sample[i + 1]); ch[2].push(sample[i + 2]); }
    const med = ch.map(a => { a.sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; });
    ctx.save(); ctx.fillStyle = 'rgb(' + med[0] + ',' + med[1] + ',' + med[2] + ')';
    ctx.fillRect(rx - 14, ry - 14, 28, 28);
    const ctlChar = patch(60, 300, 2);
    // median of four points on a ring around the control, so one of them landing on a window frame cannot decide it
    const ring = [patch(60 - 22, 300, 2), patch(60 + 22, 300, 2), patch(60, 300 - 22, 2), patch(60, 300 + 22, 2)].sort((a, b) => a - b);
    const ctlWall = (ring[1] + ring[2]) / 2;
    ctx.restore();
    const control = { delta: Math.round(Math.abs(ctlChar - ctlWall)), pct: +(Math.abs(ctlChar - ctlWall) / 255).toFixed(3) };
    return JSON.stringify({ player, enemy, control });
  })()`);
  cdp.close();
  const r = JSON.parse(out);
  const fail = [];
  if (r.player.pct < FLOOR) fail.push(`player vs wall ${r.player.delta}/255 = ${(r.player.pct * 100).toFixed(1)}%, floor ${FLOOR * 100}%`);
  if (!r.enemy) fail.push('no living enemy on screen to measure');
  else if (r.enemy.pct < FLOOR) fail.push(`enemy vs wall ${r.enemy.delta}/255 = ${(r.enemy.pct * 100).toFixed(1)}%, floor ${FLOOR * 100}%`);
  if (r.control.pct >= FLOOR) fail.push(`negative control read ${(r.control.pct * 100).toFixed(1)}% for a shape painted in the wall's own colour — the measurement cannot be trusted`);
  console.log(JSON.stringify({ unit: 'luminance 0-255, median of 5x5 device patches on the live canvas', floor: FLOOR, ...r, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
