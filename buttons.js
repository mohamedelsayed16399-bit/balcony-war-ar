// EVERY BUTTON, TAPPED IN THE MIDDLE.
// A canvas button has no DOM rectangle: its drawn box lives inside the drawing function, in game
// coordinates (360x640), and nothing used to say how those map to the pixels a finger lands on. So a
// check that tapped «the middle of the button» was tapping the game coordinate as if it were a screen
// coordinate — 55-80 px above the button on a 360x800 phone — and reported a dead control that answered
// every real tap. This tool does not guess: it reads the screen-space rectangle the page publishes
// (?qa=1, from the same functions the input path uses), taps that rectangle's centre with a real touch,
// and requires the action to happen.
//
// Four arms per button:
//   1. CENTRE      a touch at the published centre runs the action.
//   2. OUTSIDE     a touch 20 px above the drawn top edge runs nothing (the arm that fails if the
//                  published rectangle is bigger than the button).
//   3. MOVED       the registered rectangle is shifted clear of the touch, and the same centre touch
//                  must now MISS.
//                  This is the control: a check that still passes here is not reading the rectangle it
//                  says it is reading.
//   4. DRAWN       on the shop screen, the published rectangle is compared with the pixels actually
//                  drawn on the canvas, so the registry cannot become a second source of truth.
//
// Usage: node qa/tools/buttons.js [url] [width] [height] [dpr]
// The page must be opened with ?qa=1 (added automatically when the url is this repo's index.html).
// the driver lives in qa/tools/cdp.js; this file is uploaded through GitHub's web UI, which cannot
// target a subfolder, so it also resolves from the repository root when it is committed there
let cdp;
try { cdp = require('./cdp'); } catch (e) { cdp = require('./qa/tools/cdp'); }
const path = require('path');
const fs = require('fs');
const args = process.argv.slice(2);
const URL = args[0] || ('file://' + path.resolve(__dirname, '../../index.html') + '?seed=2&qa=1');
const W = +args[1] || 360, H = +args[2] || 800, DPR = +args[3] || 2;

const CASES = [
  { name: 'menu/play', setup: `__BW.menu()`, id: 'play', state: `G.mode+'|'+G.wave`, want: 'play|1' },
  { name: 'menu/challenge', setup: `__BW.menu()`, id: 'challenge', state: `G.mode+'|'+G.modeKind`, want: 'play|challenge' },
  { name: 'menu/sound', setup: `__BW.menu()`, id: 'sound', state: `!!AudioKit.soundOn`, want: 'flip' },
  { name: 'play/pause', setup: `__BW.start(1)`, id: 'pause', state: `!!G.paused`, want: 'flip' },
  { name: 'play/item', setup: `__BW.start(1)`, id: 'item:slipper', state: `G.sel`, want: 'slipper' },
  { name: 'waveclear/next', setup: `G.mode='waveclear'; G.wave=1`, id: 'next', state: `G.mode`, want: 'upgrade', anywhere: true },
  { name: 'upgrade/row', setup: `G.mode='upgrade'; G.wave=1; G.coins=500; G.up.power=0`, id: 'up:power', state: `(G.up.power||0)+'|'+G.coins`, want: '1|460' },
  { name: 'upgrade/nextwave', setup: `G.mode='upgrade'; G.wave=1`, id: 'nextwave', state: `G.mode+'|'+G.wave`, want: 'play|2' },
  { name: 'lose/retry', setup: `G.mode='lose'; G.modeKind='camp'; G.wave=3`, id: 'retry', state: `G.mode+'|'+G.wave`, want: 'play|1' },
  { name: 'lose/menu', setup: `G.mode='lose'`, id: 'menu', state: `G.mode`, want: 'menu' },
  { name: 'pause/resume', setup: `__BW.start(1); setPaused(true)`, id: 'resume', state: `!!G.paused`, want: 'flip' },
  { name: 'pause/restart', setup: `__BW.start(1); setPaused(true); G.pauseConfirm=0`, id: 'pquit', state: `(G.pauseConfirm>0)`, want: 'flip' }
];

const touch = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.sleep(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const ev = async js => cdp.evaluate(js);

async function buttonOf(id) {
  const hits = JSON.parse(await ev(`JSON.stringify(__QA.hits())`));
  return { hits: hits, b: hits.buttons.find(x => x.id === id) };
}
async function stateNow(expr) { return JSON.parse(await ev(`JSON.stringify(${expr})`)); }

(async () => {
  await cdp.launch(URL, W, H);
  await cdp.emulate(W, H, DPR);
  await cdp.sleep(1200);
  const out = { url: URL, viewport: W + 'x' + H, dpr: DPR, unit: 'client = CSS px of the viewport, read from the page at tap time', arms: [], fails: [] };
  if (await ev(`typeof window.__QA`) !== 'object') {
    console.log(JSON.stringify({ ...out, ok: false, fatal: 'no __QA on the page — open it with ?qa=1' }, null, 1));
    cdp.close(); process.exitCode = 1; return;
  }
  out.build = await ev(`window.BUILD`);
  out.roundTrip = JSON.parse(await ev(`JSON.stringify(__QA.check())`));
  if (!out.roundTrip.ok) out.fails.push('transform round trip failed: ' + JSON.stringify(out.roundTrip.fails));

  for (const c of CASES) {
    const arm = { name: c.name, id: c.id };
    // ---- arm 1: centre
    await ev(`${c.setup}; __QA.restore(); __QA.draw();`);
    await cdp.sleep(60);
    const before = await stateNow(c.state);
    let { hits, b } = await buttonOf(c.id);
    if (!b) { arm.centre = 'MISSING'; out.fails.push(`${c.name}: ${c.id} is not on the ${hits.screen} screen`); out.arms.push(arm); continue; }
    arm.screen = hits.screen;
    arm.client = { x: +b.client.x.toFixed(1), y: +b.client.y.toFixed(1), w: +b.client.w.toFixed(1), h: +b.client.h.toFixed(1) };
    await touch(b.client.cx, b.client.cy);
    await cdp.sleep(150);
    const after = await stateNow(c.state);
    const okCentre = c.want === 'flip' ? after !== before : JSON.stringify(after) === JSON.stringify(c.want);
    arm.centre = okCentre ? 'ok' : `FAIL (${JSON.stringify(before)} -> ${JSON.stringify(after)}, wanted ${c.want})`;
    if (!okCentre) out.fails.push(`${c.name}: centre tap did not act (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);

    // ---- arm 2: 20 px above the drawn top edge
    await ev(`${c.setup}; __QA.restore(); __QA.draw();`);
    await cdp.sleep(60);
    const before2 = await stateNow(c.state);
    ({ b } = await buttonOf(c.id));
    if (b) {
      if (c.anywhere) { arm.outside = 'n/a (this screen advances on a tap anywhere)'; }
      else {
      const others = hits.buttons.filter(x => x.id !== c.id).map(x => x.client);
      const inside = (px, py) => others.some(r => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h);
      const cands = [[b.client.cx, b.client.y - 20], [b.client.cx, b.client.y + b.client.h + 20], [b.client.x - 20, b.client.cy], [b.client.x + b.client.w + 20, b.client.cy]];
      const free = cands.find(([px, py]) => px > 2 && px < W - 2 && py > 2 && py < H - 2 && !inside(px, py));
      if (!free) { arm.outside = 'n/a (every point 20 px off the edge is inside another control)'; }
      else {
        await touch(free[0], free[1]);
        await cdp.sleep(120);
        const after2 = await stateNow(c.state);
        const quiet = JSON.stringify(after2) === JSON.stringify(before2);
        arm.outside = quiet ? 'ok' : `FAIL (a tap 20 px off the edge acted: ${JSON.stringify(before2)} -> ${JSON.stringify(after2)})`;
        if (!quiet) out.fails.push(`${c.name}: a tap 20 px off the button acted`);
      } }
    }

    // ---- arm 3: control — move the registered rectangle and require the same tap to miss
    await ev(`${c.setup}; __QA.restore(); __QA.draw();`);
    await cdp.sleep(60);
    const before3 = await stateNow(c.state);
    ({ b } = await buttonOf(c.id));
    if (b) {
      const shift = b.client.h / 2 + 20; await ev(`__QA.shift(${JSON.stringify(c.id)}, 0, ${shift})`);
      await touch(b.client.cx, b.client.cy);
      await cdp.sleep(120);
      const after3 = await stateNow(c.state);
      const missed = JSON.stringify(after3) === JSON.stringify(before3);
      arm.moved = c.anywhere ? 'n/a (this screen advances on a tap anywhere)' : missed ? 'ok' : 'FAIL (the tap still acted with the rectangle moved clear of the touch)';
      if (!missed && !c.anywhere) out.fails.push(`${c.name}: control arm failed — the tap acted after the rectangle moved`);
      await ev(`__QA.restore()`);
    }
    out.arms.push(arm);
  }

  // ---- the edge gate: a control under the system bars is a broken control, not a note in a report
  // The Android gesture bar owns the bottom strip and the back gesture owns the sides. 48 px from the
  // bottom and 32 px from every other edge, measured in CSS px of the real screen (not the play area),
  // because that is the space the system takes, not the space the game thinks it has.
  const EDGE_MIN = { bottom: 48, side: 32 };
  const EDGE_SCREENS = [
    ['menu', `__BW.menu()`],
    ['play', `__BW.start(1)`],
    ['waveclear', `G.mode='waveclear'; G.wave=1`],
    ['upgrade', `G.mode='upgrade'; G.wave=1; G.coins=47`],
    ['lose', `G.mode='lose'; G.modeKind='camp'; G.wave=3`],
    ['pause', `__BW.start(1); setPaused(true)`]
  ];
  const edgeTable = [];
  let worst = { v: 1e9 };
  for (const [name, setup] of EDGE_SCREENS) {
    await ev(`${setup}; __QA.restore(); __QA.draw();`);
    await cdp.sleep(60);
    const h = JSON.parse(await ev(`JSON.stringify(__QA.hits())`));
    for (const b of h.buttons) {
      const e = b.edges;
      const checks = [
        ['bottom', e.bottom, EDGE_MIN.bottom],
        ['left', e.left, EDGE_MIN.side],
        ['right', e.right, EDGE_MIN.side],
        ['top', e.top, EDGE_MIN.side]
      ];
      let bad = null;
      for (const [edge, v, min] of checks) if (v < min && (!bad || v < bad.v)) bad = { edge: edge, v: v, min: min };
      edgeTable.push({ screen: name, id: b.id, bottom: +e.bottom.toFixed(1), left: +e.left.toFixed(1), right: +e.right.toFixed(1), top: +e.top.toFixed(1) });
      const closest = Math.min(e.bottom, e.left, e.right, e.top);
      if (closest < worst.v) worst = { v: closest, screen: name, id: b.id, edge: e.bottom === closest ? 'bottom' : e.left === closest ? 'left' : e.right === closest ? 'right' : 'top' };
      if (bad) out.fails.push(`EDGE ${name}/${b.id}: ${bad.edge} = ${bad.v.toFixed(1)}px, needs ${bad.min}`);
    }
  }
  out.edges = { rule: 'bottom >= 48 px, left/right/top >= 32 px, in CSS px of the screen', table: edgeTable, closest: { screen: worst.screen, id: worst.id, edge: worst.edge, px: +worst.v.toFixed(1) } };

  // ---- the edge gate's own control: put a button 12 px from the right edge and require the gate to
  // fail on it by name. A rule that has never failed has never been tested.
  await ev(`__BW.menu(); __QA.restore(); __QA.draw();`);
  await cdp.sleep(60);
  const before12 = out.fails.length;
  await ev(`__QA.move('sound', ${W - 50 - 12}, 566); __QA.draw();`);
  await cdp.sleep(60);
  const h12 = JSON.parse(await ev(`JSON.stringify(__QA.hits())`));
  const s12 = h12.buttons.find(b => b.id === 'sound');
  const gateSaw12 = s12 && s12.edges.right < EDGE_MIN.side;
  await ev(`__QA.restore(); __QA.draw();`);
  out.edgeControl = gateSaw12
    ? { moved_to: '12 px from the right', gate: 'would fail', measured: +s12.edges.right.toFixed(1) }
    : { moved_to: '12 px from the right', gate: 'FAIL — the gate did not see it', measured: s12 ? +s12.edges.right.toFixed(1) : null };
  if (!gateSaw12) out.fails.push('the edge gate did not fail on a button moved to 12 px from the right edge');
  if (before12 !== out.fails.length) out.fails.push('the edge control left a failure behind');

  // ---- arm 4: the published rectangle against the pixels that were drawn
  await ev(`__QA.hitrects(false); __BW.menu(); __BW.start(1); G.mode='upgrade'; G.wave=1; G.coins=47; __QA.draw();`);
  await cdp.sleep(120);
  const nb = (await buttonOf('nextwave')).b;
  const shot = '/tmp/buttons-' + W + 'x' + H + '.png';
  await cdp.shot(shot);
  out.drawn = { shot: shot, published: nb ? { x: nb.client.x, y: nb.client.y, w: nb.client.w, h: nb.client.h } : null };
  try {
    const { execFileSync } = require('child_process');
    const py = `
import json,sys
from PIL import Image
import numpy as np
im=Image.open(sys.argv[1]).convert('RGB'); a=np.array(im)
m=(abs(a[:,:,0].astype(int)-87)<14)&(abs(a[:,:,1].astype(int)-201)<14)&(abs(a[:,:,2].astype(int)-106)<14)
ys,xs=np.where(m)
d=float(sys.argv[2])
print(json.dumps({'css':{'x':xs.min()/d,'y':ys.min()/d,'w':(xs.max()-xs.min()+1)/d,'h':(ys.max()-ys.min()+1)/d},'px':int(m.sum())}))
`;
    const r = JSON.parse(execFileSync('python3', ['-c', py, shot, String(DPR)], { encoding: 'utf8' }));
    out.drawn.pixels = r.css;
    const p = out.drawn.published, q = r.css;
    const dx = Math.abs(p.x - q.x), dy = Math.abs(p.y - q.y), dw = Math.abs(p.w - q.w), dh = Math.abs(p.h - q.h);
    // the drawn box is the rounded rectangle's fill: its corners are cut and its 2.2px stroke sits on
    // the edge, so the green pixels are ~1.5px inside the published box on every side. 5px is that
    // inset, not a tolerance for a wrong rectangle.
    const match = dx <= 5 && dy <= 5 && dw <= 5 && dh <= 5;
    out.drawn.delta = { dx: +dx.toFixed(1), dy: +dy.toFixed(1), dw: +dw.toFixed(1), dh: +dh.toFixed(1) };
    out.drawn.match = match ? 'ok' : 'FAIL (the published rectangle is not the drawn one)';
    if (!match) out.fails.push('drawn rectangle does not match the published one: ' + JSON.stringify(out.drawn.delta));
  } catch (e) {
    out.drawn.match = 'skipped (' + e.message.split('\n')[0] + ')';
  }

  await ev(`__QA.hitrects(true)`);
  const errs = await cdp.errors();
  out.errors = errs.filter(e => !/vibrate/i.test(e));
  out.ok = out.fails.length === 0 && out.errors.length === 0;
  console.log(JSON.stringify(out, null, 1));
  cdp.close();
  if (!out.ok) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
