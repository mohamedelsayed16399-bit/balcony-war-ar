// placecheck — WHERE things are on screen, in pixels, read straight out of the canvas.
// The mutation matrix showed nothing measures placement: moving the «بلكونتك» label 280 px down the screen
// passed all thirteen checks, because contrast only asks whether a box holds ink, never where the box is.
// This counts near-white label ink inside the top bar and forbids it anywhere below.
const cdp = require('./cdp');
const URL = process.argv[2];
(async () => {
  await cdp.launch(URL + '?seed=2', 360, 800); await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(900);
  const r = JSON.parse(await cdp.evaluate(`(() => {
    const S = View.scale, OX = View.ox, OY = View.oy;
    const d = View.ctx.getImageData(0, 0, View.cv.width, View.cv.height).data;
    const count = (x0, y0, x1, y1) => {
      let n = 0;
      for (let y = Math.round(y0 * S + OY); y < Math.round(y1 * S + OY); y++)
        for (let x = Math.round(x0 * S + OX); x < Math.round(x1 * S + OX); x++) {
          const i = (View.cv.width * y + x) << 2;
          if (d[i] > 215 && d[i + 1] > 230 && d[i + 2] > 215) n++;
        }
      return n;
    };
    return JSON.stringify({ inBar: count(10, 6, 110, 52), below: count(10, 70, 110, 340) });
  })()`));
  await cdp.close();
  console.log(JSON.stringify({ unit: 'device px of near-white label ink, canvas read directly', ...r }));
  if (r.inBar < 60) { console.error('FAIL: the health label is not inside the top bar'); process.exitCode = 1; }
  // 150 is a calibration, not a guess: a clean frame holds ~36 near-white pixels in that band (a lit window),
  // and the same band with the label moved down to y=300 holds 516. Anything between is worth a look.
  if (r.below > 150) { console.error('FAIL: label-coloured ink found below the bar (' + r.below + ' px) — something moved'); process.exitCode = 1; }
})().catch(e => { console.error(e.message); cdp.close(); process.exitCode = 1; });
