// first30 — the first thirty seconds, measured per frame. Four seeds, camp mode, wave 1, a bot that throws
// the way the game's own sim throws. What a player actually meets, in seconds:
//   enemy   first frame an enemy is ON SCREEN (not merely in the list)
//   hit     first frame one of our throws damaged somebody
//   hurt    first frame our balcony lost health
//   kill    first frame an enemy died
//   upgrade first frame the player owns a level of anything (what a wave clear hands them)
//   idle    share of the thirty seconds with no enemy on screen and nothing of ours in the air
const cdp = require('./cdp');
const URL = process.argv[2];
const SEEDS = (process.argv[3] || '1,2,3,4').split(',');
// HUMAN=1: a first-time thumb. 267 ms between decisions, .075 rad aim error. Both numbers are ESTIMATES
// chosen here (about 4 frames of reaction and roughly 4 degrees of wobble), not measured from a person;
// they are a floor for a beginner, not a model of one. The result prints them, so no table can be read
// as if it came from a different hand.
const HUMAN = process.env.HUMAN === '1';
(async () => {
  const rows = [];
  for (const seed of SEEDS) {
    await cdp.close();
    await cdp.launch(URL + '?seed=' + seed, 360, 800);
    await cdp.emulate(360, 800, 2); await cdp.sleep(1200);
    const out = await cdp.evaluate(`(() => {
      Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
      const HUMAN = ${HUMAN ? 'true' : 'false'};
      if (HUMAN) { BOT.errorAngle = .075; BOT.errorSpeed = .09; }   // rad — errorAngle بتتزاد على atan2؛ errorSpeed وحدة سرعة مش زاوية
      __BW.start(1, 'camp');
      const STEP = 1 / 60, R = { enemy: null, hit: null, hurt: null, kill: null, upgrade: null, frames: 0, idle: 0, dead: 0, enSum: 0 };
      const hp0 = G.hp; let alive0 = 0;
      for (let f = 0; f < 1800 && G.mode !== 'lose'; f++) {
        const t = f / 60;
        const onScreen = G.enemies.some(e => e.alive && e.x > -20 && e.x < 380 && e.y > 60 && e.y < 660);   // px — العالم W=360, H=640؛ y<660 = 20px تحت الأرض، x بهامش 20px
        const alive = G.enemies.filter(e => e.alive).length;
        if (R.enemy === null && onScreen) R.enemy = +t.toFixed(2);
        if (R.hit === null && G.hits > 0) R.hit = +t.toFixed(2);
        if (R.hurt === null && G.hp < hp0) R.hurt = +t.toFixed(2);
        if (R.kill === null && alive < alive0) R.kill = +t.toFixed(2);
        if (R.upgrade === null && Object.values(G.up).some(v => v > 0)) R.upgrade = +t.toFixed(2);
        if (!onScreen && G.shots.length === 0) R.idle++;
        if (alive === 0) R.dead++;
        R.enSum += alive;
        R.frames++; alive0 = alive;
        if (G.mode === 'play' && (!HUMAN || f % 16 === 0)) BOT.step();
        else if (G.mode === 'waveclear') G.mode = 'upgrade';
        else if (G.mode === 'upgrade') { let b = true, g = 0;
          while (b && g++ < 12) { b = false; for (const u of UPGRADES) { const l = G.up[u.key] || 0;
            if (l < u.max && G.coins >= u.cost(l)) { buyUpgrade(u.key); b = true; break; } } }
          startWave(G.wave + 1); }
        update(STEP);
      }
      R.idlePct = +(R.idle / R.frames * 100).toFixed(0);
      R.noEnemyPct = +(R.dead / R.frames * 100).toFixed(0);
      R.enemiesAvg = +(R.enSum / R.frames).toFixed(2);
      R.wave = G.wave; R.mode = G.mode;
      return JSON.stringify(R);
    })()`);
    const r = JSON.parse(out); r.seed = seed; rows.push(r);
  }
  cdp.close();
  console.log(JSON.stringify({ bot: HUMAN ? 'human: 267ms reaction, error .075 rad (estimate)' : 'solver', unit: 'seconds, STEP=1/60', rows }, null, 0));
  const miss = rows.filter(r => r.enemy === null || r.kill === null);
  if (miss.length) { console.error('FAIL: seed(s) ' + miss.map(r => r.seed).join(',') + ' never saw an enemy or a kill'); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
