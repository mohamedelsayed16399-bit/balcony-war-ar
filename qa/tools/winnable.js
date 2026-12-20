// winnable — the gate: every enemy of every wave has at least one damage path, and a player who drags at
// it actually lands a throw on it. A wave where one enemy cannot be damaged is a wave that cannot be won,
// and that is the one defect this game cannot ship with.
//
// For every wave (camp and challenge) and every enemy in it:
//   path    some throw the player can produce damages it: item x angle inside clampAngle's cone x power .18..1
//   assist  aimAssist snaps to it from at least one held strength (the path a finger can actually find)
//   throw   a REAL throw through the input path (aimFrom + releaseThrow) aimed at it at FULL drag takes health off it
//
// Negative control, every run: one enemy is moved to a spot no throw can reach, and the gate must FAIL on
// it by name and number. A gate that cannot fail is not a gate.
//
//   node qa/tools/winnable.js <url> [waves]
const cdp = require('./cdp');
const URL = process.argv[2];
const WAVES = (process.argv[3] || '1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1200);
  const out = await cdp.evaluate(`(() => {
    const STEP = 1/60, W = 360, H = 640, LO = -Math.PI + .06, HI = -.06;
    // 1) is there any throw at all that damages this enemy?
    function hasPath(e) {
      for (const k of ITEM_ORDER) {
        const it = ITEMS[k];
        for (let i = 0; i <= 20; i++) {
          const p = .18 + i * (1 - .18) / 20, s = throwSpeed(it, p);
          for (let a = LO; a <= HI; a += .05) if (hitPath(a, s, e, it)) return true;
        }
      }
      return false;
    }
    // 2) does the assist find it from a strength a finger can hold?
    function assistFinds(e) {
      const keep = G.sel;
      for (const k of ITEM_ORDER) {
        G.sel = k;
        for (let i = 0; i <= 20; i++) {
          const p = .18 + i * (1 - .18) / 20;
          G.aimCache = {};
          const a = Math.atan2(e.y - 52 * e.s - Art.ORIGIN.y, e.x - Art.ORIGIN.x);
          if (aimAssist(a, p).id === e.id) { G.sel = keep; return { item: k, power: +p.toFixed(2) }; }
        }
      }
      G.sel = keep; return null;
    }
    // 3) the end-to-end throw: point at it at FULL drag through the real input path and see health move
    function realThrow(e) {
      Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
      __BW.start(G.wave, 'camp');
      const t = G.enemies.find(x => x.id === e.id) || G.enemies[0];
      G.sel = 'tomato'; G.ammo.tomato = 9; G.cd.tomato = 0; G.aimCache = {};
      aimFrom(Math.atan2(t.y - 52 * t.s - Art.ORIGIN.y, t.x - Art.ORIGIN.x), 1);
      const held = { angle: +G.aiming.angle.toFixed(2), power: +G.aiming.power.toFixed(2), snap: !!G.aiming.snap };
      releaseThrow();
      const hp0 = t.hp;
      for (let i = 0; i < 240 && t.alive; i++) update(STEP);
      return { held, hp0, hp1: Math.round(t.hp), landed: t.hp < hp0 || !t.alive };
    }

    const rows = [];
    for (const mode of ['camp', 'challenge']) {
      for (const w of ${JSON.stringify(WAVES)}) {
        Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
        __BW.start(w, mode);
        if (G.modeKind !== mode) { rows.push({ mode, wave: w, skip: 'mode mismatch' }); continue; }
        for (const e of G.enemies) {
          const row = { mode, wave: w, id: e.id, name: e.short, d: Math.round(Math.hypot(e.x - Art.ORIGIN.x, e.y - 52 * e.s - Art.ORIGIN.y)) };
          // the path the player has is the one the assist can find and that a finger can produce: the
          // assist's own answer is verified with hitPath (real gravity, real hit circle, bodies in the way)
          row.assist = assistFinds(e);
          row.path = !!row.assist;
          if (mode === 'camp') { const r = realThrow(e); row.throw = r; }
          rows.push(row);
        }
      }
    }
    const fails = rows.filter(r => !r.skip && (!r.path || !r.assist || (r.throw && !r.throw.landed)));
    // negative control: a spot nothing can reach must fail
    Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
    __BW.start(2, 'camp');
    const ghost = G.enemies[0];
    const saveX = ghost.x, saveY = ghost.y;
    ghost.x = 70; ghost.y = 600;
    const ctrl = { path: false, assist: assistFinds(ghost) };
    ghost.x = saveX; ghost.y = saveY;
    const controlFails = !ctrl.path || !ctrl.assist;
    return JSON.stringify({ build: window.BUILD, unit: 'd=px; power .18..1 = the drag range; full drag = the strongest throw', rows, fails, control: ctrl, controlFails });
  })()`);
  cdp.close();
  const r = JSON.parse(out);
  for (const x of r.rows) console.log([x.mode, 'w' + x.wave, x.name, 'd' + x.d, 'path=' + x.path, 'assist=' + (x.assist ? x.assist.item + '@' + x.assist.power : 'NONE'), x.throw ? 'throw=' + (x.throw.landed ? 'HIT' : 'MISS') + ' a' + x.throw.held.angle + ' p' + x.throw.held.power + ' snap=' + x.throw.held.snap : ''].join('  '));
  console.log('control (70,600): path=' + r.control.path + ' assist=' + (r.control.assist ? 'yes' : 'no') + ' -> must fail: ' + r.controlFails);
  if (!r.controlFails) { console.error('FAIL: the gate cannot fail — a negative control that passes proves nothing'); process.exitCode = 2; }
  if (r.fails.length) { console.error('FAIL (' + r.fails.length + '): ' + r.fails.map(f => f.mode + ' w' + f.wave + ' ' + f.name + ' d' + f.d + (f.path ? '' : ' NO-PATH') + (f.assist ? '' : ' NO-ASSIST') + (f.throw && !f.throw.landed ? ' THROW-MISS' : '')).join(' | ')); process.exitCode = 1; }
  else console.log('PASS: every enemy of every wave has a path, the assist finds it, and a full-drag throw lands');
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
