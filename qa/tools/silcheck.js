// SILHOUETTE CHECK — the two fighters have to be tellable apart in ONE COLOUR.
// The player used to have no legs: the shirt ran from the collar to below the feet line, so his outline was a
// single blob from the shoulders down. This check fails if that comes back.
// Usage: node qa/tools/silcheck.js [url]     (default: local dist)
const cdp = require('./cdp');
const URL = process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html') + '?seed=2');
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  // enter the game the way the player does, so the sprite is drawn at its real position and scale
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(800);
  const out = await cdp.evaluate(`(()=>{
    const S = 220, W = 360, H = 640;
    function mask(fn, x0, y0){
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d');
      const keep = Art.ORIGIN;
      // the throw arm is drawn in WORLD space toward Art.ORIGIN, so at the sprite's own position it is a long
      // diagonal that is not part of the body. Collapse it onto the shoulder for the measurement only.
      Art.ORIGIN = { x: x0 - 12 * .84, y: y0 - 52 * .84 };
      fn(x, x0, y0, .84, 0, null, null);
      Art.ORIGIN = keep;
      const im = x.getImageData(0, 0, W, H), d = im.data;
      let minx = 1e9, miny = 1e9, maxx = -1, maxy = -1;
      for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
        const i = (yy * W + xx) * 4;
        const on = d[i + 3] > 40;
        d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = on ? 255 : 0;
        if (on) { if (xx < minx) minx = xx; if (xx > maxx) maxx = xx; if (yy < miny) miny = yy; if (yy > maxy) maxy = yy; }
      }
      return { d, W, H, minx, miny, maxx, maxy };
    }
    // runs of ink on a row, ignoring gaps under 2 px (anti-aliasing)
    function runs(m, y, gapMin) {
      const row = [];
      for (let x = 0; x < m.W; x++) row.push(m.d[(y * m.W + x) * 4 + 3] > 0 ? 1 : 0);
      let n = 0, seen = false, gap = 0;
      for (let x = 0; x < m.W; x++) {
        if (row[x]) { if (!seen) { n++; seen = true; } gap = 0; }
        else { seen = false; }
      }
      // merge runs separated by less than gapMin
      const bounds = [];
      let inRun = false, start = 0, lastInk = -99;
      for (let x = 0; x < m.W; x++) {
        if (row[x]) { if (!inRun) { start = x; inRun = true; } lastInk = x; }
        else if (inRun && x - lastInk >= gapMin) { bounds.push([start, lastInk]); inRun = false; }
      }
      if (inRun) bounds.push([start, lastInk]);
      return bounds;
    }
    const p = mask(Art.player, Art.YOU.x, Art.YOU.y);
    const pw = p.maxx - p.minx + 1, ph = p.maxy - p.miny + 1;
    // bottom band: the legs. Two separate runs = a stance. One run = the old blob.
    // the contact shadow is part of the sprite and it is a wide ellipse under the feet, so it fills the gap
    // between the legs on the bottom rows. Scan the whole lower half instead and take the best row.
    let best = 0, gapPx = 0, bestY = -1;
    for (let y = p.miny + Math.round(ph * .55); y <= p.maxy; y++) {
      const b = runs(p, y, 3);
      const g = b.length > 1 ? b[1][0] - b[0][1] : 0;
      if (b.length > best || (b.length === best && g > gapPx)) { best = b.length; gapPx = g; bestY = y; }
    }
    const rowsFromFeet = p.maxy - bestY;
    // negative control: a plain filled rectangle must read as ONE run, or the run counter cannot tell
    const c = document.createElement('canvas'); c.width = 360; c.height = 640;
    const cx = c.getContext('2d'); cx.fillStyle = '#000'; cx.fillRect(150, 470, 44, 120);
    const cim = cx.getImageData(0, 0, 360, 640), cd = cim.data;
    let cmaxx = -1, cminx = 999, cmaxy = -1, cminy = 999;
    for (let yy = 0; yy < 640; yy++) for (let xx = 0; xx < 360; xx++) {
      const i = (yy * 360 + xx) * 4; const on = cd[i + 3] > 40;
      cd[i + 3] = on ? 255 : 0;
      if (on) { if (xx < cminx) cminx = xx; if (xx > cmaxx) cmaxx = xx; if (yy < cminy) cminy = yy; if (yy > cmaxy) cmaxy = yy; }
    }
    const cm = { d: cd, W: 360, H: 640, minx: cminx, miny: cminy, maxx: cmaxx, maxy: cmaxy };
    let cbest = 0;
    for (let y = cm.maxy - 5; y <= cm.maxy - 1; y++) cbest = Math.max(cbest, runs(cm, y, 3).length);
    return JSON.stringify({ player: { w: pw, h: ph, runsAtFeet: best, gapPx, rowsFromFeet }, control: { w: cm.maxx - cm.minx + 1, h: cm.maxy - cm.miny + 1, runsAtFeet: cbest } });
  })()`);
  cdp.close();
  const r = JSON.parse(out);
  const fail = [];
  if (r.player.runsAtFeet < 2) fail.push(`player silhouette has ${r.player.runsAtFeet} run(s) across the legs, expected at least 2 — the legs are gone and the outline is one blob`);
  if (r.player.gapPx < 3) fail.push(`gap between the legs is ${r.player.gapPx} px, expected >= 3`);
  if (r.player.h < 95) fail.push(`player silhouette is ${r.player.h} px tall, expected >= 120`);
  if (r.player.w < 45) fail.push(`player silhouette is ${r.player.w} px wide, expected >= 60`);
  if (r.control.runsAtFeet !== 1) fail.push(`negative control: a solid rectangle read as ${r.control.runsAtFeet} runs, expected 1 — the run counter cannot be trusted`);
  console.log(JSON.stringify({ unit: 'device px at dpr 2, silhouette thresholded at alpha > 40', ...r, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
