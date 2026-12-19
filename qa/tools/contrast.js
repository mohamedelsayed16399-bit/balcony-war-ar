// contrast — every label drawn over something that changes, measured at BOTH ends of its range.
// A label is designed against its resting state and broken at the edge it is needed in: «بلكونتك» was
// dark green on the green fill and vanished when the fill emptied. This takes a screenshot per state and
// lets measure.py compute the ink/background separation inside each label's box.
const cdp = require('./cdp');
const fs = require('fs');
const URL = process.argv[2];
const DIR = '/tmp/contrast';
// label boxes in LOGICAL pixels; the screenshot is dpr 2, so measure.py doubles them
const BOXES = {
  hp:        [14, 12, 100, 30],
  wave:      [186, 8, 320, 30],
  score:     [186, 28, 320, 48],
  combo:     [152, 56, 210, 86],
  left:      [250, 26, 356, 50],
  tray0:     [24, 538, 116, 636],
  tray1:     [118, 538, 210, 636],
};
const STATES = [
  { name: 'hp100', js: `G.hp = G.maxHp; G.combo = 0; G.score = 0; G.wave = 1;` },
  { name: 'hp22',  js: `G.hp = Math.round(G.maxHp*.22);` },
  { name: 'hp8',   js: `G.hp = Math.round(G.maxHp*.08);` },
  { name: 'combo', js: `G.hp = G.maxHp; G.combo = 12; G.score = 99999; G.wave = 99;` },
  { name: 'ammo0', js: `G.wave = 1; G.score = 0; G.combo = 0; G.ammo.tomato = 0; G.ammo.shish = 1; G.ammo.water = 0; G.ammo.egg = 0;` },
];
(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  await cdp.launch(URL, 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.tap(180, 509); await cdp.sleep(700);
  const out = [];
  for (const s of STATES) {
    await cdp.evaluate(s.js); await cdp.sleep(220);
    const p = DIR + '/' + s.name + '.png';
    await cdp.shot(p);
    out.push({ state: s.name, file: p });
  }
  // the renderer draws game coordinates through setTransform(scale,0,0,scale,ox,oy) on the device-pixel
  // backing store, so these three numbers are the whole mapping from a label box to a screenshot pixel.
  const off = JSON.parse(await cdp.evaluate(`JSON.stringify({ scale: View.scale, ox: View.ox, oy: View.oy })`));
  await cdp.close();
  // the canvas is not at 0,0 in the viewport: the page letterboxes it, so every logical box needs the
  // canvas origin added before it means anything in a screenshot. Without this every box measured the
  // page background and every label «passed» at 1.0.
  fs.writeFileSync(DIR + '/boxes.json', JSON.stringify({ boxes: BOXES, origin: off }));
  console.log(JSON.stringify({ unit: 'boxes in logical px, shots at dpr 2', states: out.map(o => o.state) }));
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
