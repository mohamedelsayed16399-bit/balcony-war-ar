// lockcheck — «أطول مدة اللاعب فيها مش قادر يغيّر النتيجة».
// The player has exactly one verb: throw. So «cannot change the outcome» has a precise shape here — no
// item left to throw (all ammo spent, or every item still cooling down) WHILE taking damage. If that lasts
// more than 1.5 s the player watches themselves lose without a move to make, which is the thing that makes
// someone close a game. Measures the longest such run, per seed, with a first-time-thumb bot.
const cdp = require('./cdp');
const URL = process.argv[2];
const SEEDS = (process.argv[3] || '1,2,3,4,5,6').split(',');
const LIMIT = 1.5;
(async () => {
  const rows = [];
  for (const seed of SEEDS) {
    await cdp.close();
    await cdp.launch(URL + '?seed=' + seed, 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1200);
    const r = JSON.parse(await cdp.evaluate(`(() => {
      Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
      __BW.start(1, 'camp');
      BOT.errorAngle = .075; BOT.errorSpeed = .09;
      const canAct = () => ITEM_ORDER.some(k => (G.ammo[k] || 0) > 0 && !(G.cd[k] > 0));
      let lastHurt = -999, run = 0, best = 0, bestAt = null, hpPrev = G.hp, frames = 0, dead = 0;
      for (let f = 0; f < 5400 && G.mode !== 'lose'; f++) {      // up to 90 s
        if (G.hp < hpPrev) lastHurt = f;
        hpPrev = G.hp;
        const locked = !canAct() && (f - lastHurt) < 60;         // no verb, and hit within the last second
        if (locked) { run++; if (run > best) { best = run; bestAt = +(f / 60).toFixed(2); } } else run = 0;
        if (!canAct()) dead++;
        frames++;
        if (G.mode === 'play' && f % 16 === 0) BOT.step();
        else if (G.mode === 'waveclear') G.mode = 'upgrade';
        else if (G.mode === 'upgrade') { let b = true, g = 0;
          while (b && g++ < 12) { b = false; for (const u of UPGRADES) { const l = G.up[u.key] || 0;
            if (l < u.max && G.coins >= u.cost(l)) { buyUpgrade(u.key); b = true; break; } } }
          startWave(G.wave + 1); }
        update(1 / 60);
      }
      return JSON.stringify({ seed: ${JSON.stringify(seed)}, longestLock: +(best / 60).toFixed(2), at: bestAt,
        noVerbPct: +(dead / frames * 100).toFixed(0), wave: G.wave, mode: G.mode, seconds: +(frames / 60).toFixed(1) });
    })()`));
    rows.push(r);
  }
  // THE CONTROL. A check that cannot fail is not a check: if «always has a verb» were a property of the
  // measurement rather than of the game, every seed would score 0 and we would learn nothing. So the last
  // run takes the verb away on purpose — all ammo zeroed, health drained — and the check must see the lock.
  await cdp.close();
  await cdp.launch(URL + '?seed=1', 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1200);
  const ctl = JSON.parse(await cdp.evaluate(`(() => {
    Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
    __BW.start(1, 'camp');
    let run = 0, best = 0;
    for (let f = 0; f < 180; f++) {                 // three seconds with no verb, under fire
      for (const k of ITEM_ORDER) G.ammo[k] = 0;
      G.hp = Math.max(1, G.hp - .5);                // a hit every frame keeps lastHurt current
      const canAct = ITEM_ORDER.some(k => (G.ammo[k] || 0) > 0 && !(G.cd[k] > 0));
      if (!canAct) { run++; best = Math.max(best, run); } else run = 0;
      update(1 / 60);
    }
    return JSON.stringify({ seed: 'control (verb removed on purpose)', longestLock: +(best / 60).toFixed(2), at: null, noVerbPct: 100, wave: G.wave, mode: G.mode, seconds: 3 });
  })()`));
  rows.push(ctl);
  await cdp.close();
  console.log(JSON.stringify({ unit: 'seconds; lock = no item to throw AND hit within the last second; limit ' + LIMIT, rows }));
  const real = rows.filter(r => r.seed !== 'control (verb removed on purpose)');
  const bad = real.filter(r => r.longestLock > LIMIT);
  if (ctl.longestLock < 2.9) { console.error('FAIL: the control could not produce a lock (' + ctl.longestLock + 's) — the measurement is blind'); process.exitCode = 1; }
  if (bad.length) { console.error('FAIL: ' + bad.map(r => 'seed ' + r.seed + ' locked ' + r.longestLock + 's at ' + r.at + 's').join(' | ')); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
