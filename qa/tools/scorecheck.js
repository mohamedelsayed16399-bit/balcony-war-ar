// scorecheck — does the score move by the amount the game says it does? The mutation matrix found nothing
// measures the score's arithmetic: adding a stray +1 to every increment passed all thirteen checks.
// Damage scores round(dmg); a kill adds 40 + wave*6. Both are read from the game's own constants and compared
// against what the score actually did, in one controlled hit.
const cdp = require('./cdp');
const URL = process.argv[2];
(async () => {
  await cdp.launch(URL + '?seed=3', 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(900);
  const r = JSON.parse(await cdp.evaluate(`(() => {
    const out = [];
    for (const dmg of [5, 20, 37]) {
      G.score = 0;
      const e = G.enemies.find(x => x.alive);
      if (!e) return JSON.stringify({ error: 'no live enemy' });
      e.hp = 999;                                  // a hit that cannot kill, so only the damage term applies
      const before = G.score;
      hitEnemy(e, { dmg: dmg, vx: 1, x: e.x, y: e.y });   // the game's own damage path (crit is 0 at level 0)
      out.push({ dmg, got: G.score - before, want: Math.round(dmg) });
    }
    // and the kill term, on a wave we know
    G.score = 0;
    const e2 = G.enemies.find(x => x.alive) || G.enemies[0];
    e2.hp = 1; e2.alive = true;
    const wave = G.wave;
    hitEnemy(e2, { dmg: 999, vx: 1, x: e2.x, y: e2.y });
    out.push({ kill: true, wave, got: G.score, want: Math.round(999) + (e2.alive ? 0 : 40 + wave * 6) });
    return JSON.stringify({ rows: out });
  })()`));
  await cdp.close();
  const bad = (r.rows || []).filter(x => x.got !== x.want);
  console.log(JSON.stringify({ unit: 'points per hit and per kill, measured against the game constants', ...r }));
  if (!r.rows || bad.length) { console.error('FAIL: score moved by the wrong amount on ' + bad.length + ' of ' + (r.rows || []).length); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
