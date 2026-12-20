// waves — every enemy of every wave, measured by STATE, not by looking at the screen.
//
// Two probes, both inside the page against the page's own functions:
//   hud     the exact string drawHUD sends to fillText for the enemy counter, beside the real number of
//           living enemies, at every count from 0 up to the wave's size (enemies killed one by one).
//   enemies per enemy: distance from the thrower to its hit circle, whether ANY throw the player can
//           produce (item x angle in clampAngle's cone x power in .18..1) damages it, the power band that
//           does, whether the aim assist snaps to it at full and at half strength, and how many times it
//           throws over IDLE seconds while the player does nothing.
//
//   node qa/tools/waves.js <url> [waves] [idleSeconds]
const cdp = require('./cdp');
const URL = process.argv[2];
const WAVES = (process.argv[3] || '1,2,3,4,5,6,7,8,9,10').split(',').map(Number);
const IDLE = Number(process.argv[4] || 20);
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1200);
  const out = await cdp.evaluate(`(() => {
    const STEP = 1/60, W = 360, H = 640;
    const LO = -Math.PI + .06, HI = -.06;            // clampAngle's cone, radians
    // one player throw, simulated with update()'s own numbers: same gravity, hit circle and death lines
    function shotHits(itemKey, a, power, e) {
      const it = ITEMS[itemKey], s = throwSpeed(it, power), g = GRAV * it.grav;
      let x = Art.ORIGIN.x, y = Art.ORIGIN.y, vx = Math.cos(a) * s, vy = Math.sin(a) * s, bounce = it.bounce || 0;
      const cx = e.x, cy = e.y - 52 * e.s, rr = 28 * e.s + it.r;
      for (let i = 0; i < 400; i++) {
        vy += g * STEP; x += vx * STEP; y += vy * STEP;
        if (Math.hypot(x - cx, y - cy) < rr) return true;
        if (bounce && x > W - 4 && vx > 0) { vx *= -.55; bounce--; }
        if (y > 520 && x < 250) return false;        // the game's own «بعيد» kill line
        if (x < -60 || x > W + 60 || y > H + 60) return false;
      }
      return false;
    }
    function reach(e) {
      const out = {};
      for (const k of ITEM_ORDER) {
        let hits = 0, total = 0, pMin = null, pMax = null, bestA = null, bestP = null, bestPct = -1;
        for (let p = .18; p <= 1.0001; p += .04) {
          let rowHits = 0;
          for (let a = LO; a <= HI; a += .04) { total++; if (shotHits(k, a, p, e)) { hits++; rowHits++; if (pMin === null) pMin = p; pMax = p; if (rowHits > bestPct) { bestPct = rowHits; bestA = a; bestP = p; } } }
        }
        let band = null;
        if (bestA !== null) {
          let lo = null, hi = null;
          for (let p = .18; p <= 1.0001; p += .005) if (shotHits(k, bestA, p, e)) { if (lo === null) lo = p; hi = p; }
          band = lo === null ? null : [+lo.toFixed(2), +hi.toFixed(2)];
        }
        out[k] = { pct: +(hits / total * 100).toFixed(1), band, angle: bestA === null ? null : +bestA.toFixed(2), p: bestP };
      }
      return out;
    }
    function assistAt(e, power) {
      const a = Math.atan2(e.y - 52 * e.s - Art.ORIGIN.y, e.x - Art.ORIGIN.x);
      const keep = G.sel;
      let hit = null;
      for (const k of ITEM_ORDER) { G.sel = k; const r = aimAssist(a, power); if (r.id === e.id) { hit = { item: k, angle: +r.angle.toFixed(2) }; break; } }
      G.sel = keep; return hit;
    }
    // the HUD string, read off the drawing call itself
    let hud = [];
    const proto = CanvasRenderingContext2D.prototype, origFill = proto.fillText;
    proto.fillText = function (s, ...rest) { if (typeof s === 'string' && /فاضل|خلصوا/.test(s)) hud.push(s); return origFill.call(this, s, ...rest); };
    function hudText() { hud = []; render(); return hud.length ? hud[hud.length - 1] : '(none)'; }

    const hudRows = [], enemyRows = [], waveRows = [];
    for (const w of ${JSON.stringify(WAVES)}) {
      // ---- hud: real count vs drawn text, one enemy killed at a time
      Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
      __BW.start(w, 'camp'); G.paused = false;
      const n = G.enemies.length;
      for (let k = 0; k <= n; k++) {
        G.enemies.forEach((e, i) => { e.alive = i >= k; e.koT = i >= k ? 1 : 0; });
        const alive = G.enemies.filter(e => e.alive).length;
        hudRows.push({ wave: w, real: alive, of: n, hud: hudText() });
      }
      // ---- enemies: reach, assist, and whether they throw
      Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
      __BW.start(w, 'camp'); G.paused = false;
      const origThrow = enemyThrow;
      enemyThrow = function (e) { e.__thrown = (e.__thrown || 0) + 1; return origThrow(e); };
      const list = G.enemies.map(e => ({ id: e.id, name: e.short, type: e.type, x: e.x, y: e.y, s: e.s, hp: Math.round(e.hp),
        d: Math.round(Math.hypot(e.x - Art.ORIGIN.x, e.y - 52 * e.s - Art.ORIGIN.y)),
        reach: reach(e), aFull: assistAt(e, 1), aHalf: assistAt(e, .5), aMin: assistAt(e, .18) }));
      const hp0 = G.hp;
      let secs = 0;
      for (let i = 0; i < Math.round(${IDLE} * 60); i++) { if (G.mode !== 'play') break; update(STEP); secs += STEP; }
      const hp1 = G.hp, aliveAfter = G.enemies.filter(e => e.alive).length;
      enemyThrow = origThrow;
      list.forEach((r, i) => {
        const e = G.enemies[i];
        const anyReach = Object.values(r.reach).some(v => v.pct > 0);
        enemyRows.push({ wave: w, name: r.name, type: r.type, d: r.d, hp: r.hp,
          reachable: anyReach,
          tomatoPct: r.reach.tomato.pct, tomatoBand: r.reach.tomato.band,
          bestPct: Math.max(...Object.values(r.reach).map(v => v.pct)),
          aFull: r.aFull ? r.aFull.item : null, aHalf: r.aHalf ? r.aHalf.item : null, aMin: r.aMin ? r.aMin.item : null,
          thrown: e.__thrown || 0, alive: e.alive });
      });
      waveRows.push({ wave: w, size: n, aliveAfter, hpLost: Math.round((hp0 - hp1) * 10) / 10, secs: +secs.toFixed(1),
        hud: hudText() });
    }
    proto.fillText = origFill;
    return JSON.stringify({ build: window.BUILD, unit: 'd=px thrower->hit circle; pct=% of the (angle,power) grid that damages; band=power range that lands at the best angle; idle=' + ${IDLE} + 's', hudRows, enemyRows, waveRows });
  })()`);
  cdp.close();
  console.log(out);
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
