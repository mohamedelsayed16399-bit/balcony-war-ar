// shots — a wave's HUD, as the screen actually shows it. Not a measurement: this is the eye check that
// sits beside waves.js, which is the measurement.
//   node qa/tools/shots.js <url> <wave> <outPrefix>
const cdp = require('./cdp');
const URL = process.argv[2], WAVE = Number(process.argv[3] || 2), OUT = process.argv[4] || '/tmp/hud';
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1200);
  const info = await cdp.evaluate(`(() => {
    Store.data.up = { power: 0, ammo: 0, hp: 0, crit: 0 };
    __BW.start(${WAVE}, 'camp');
    for (let i = 0; i < 180; i++) update(1/60);
    render();
    return JSON.stringify({ alive: G.enemies.filter(e => e.alive).length, names: G.enemies.map(e => e.short + ' ' + Math.round(e.hp)) });
  })()`);
  await cdp.sleep(200);
  await cdp.shot(OUT + '-all.png');
  await cdp.evaluate(`(() => {
    const e = G.enemies.find(x => x.type === 'sayed') || G.enemies[0];
    e.alive = false; e.koT = 1; render();
    return 'ok';
  })()`);
  await cdp.sleep(200);
  await cdp.shot(OUT + '-one.png');
  cdp.close();
  console.log(info);
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
