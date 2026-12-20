// THE STAMP IS A DEBUG AFFORDANCE, NOT PART OF THE GAME. On a normal load it must not be in the frame; with
// ?debug=1 it must be; and a triple-tap in the bottom-right corner must turn it on. Asserted both ways, because
// "absent" alone passes for a build that never draws it at all.
// Usage: node qa/tools/debugcheck.js [baseUrl]
const cdp = require('./cdp');
const BASE = (process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html'))).replace(/\?.*$/, '');
// the stamp sits bottom-right; count non-background pixels in its corner box
// the canvas backing store is 720x1600 device px for a 360x800 CSS viewport; the stamp lives in the bottom-right
// corner, so measure that corner in DEVICE pixels and do not go through the render transform at all.
const probe = `(()=>{const cv=View.cv,c=View.ctx;   // NOT document.querySelector('canvas'): that can return a pre-render canvas
  const d=c.getImageData(430,1500,290,100).data;
  let n=0; for(let i=0;i<d.length;i+=4){const L=.2126*d[i]+.7152*d[i+1]+0.0722*d[i+2]; if(L>150)n++;}
  return n;})()`;
(async () => {
  const fail = [];
  // 1. normal load
  await cdp.launch(BASE + '?seed=2', 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  const plain = await cdp.evaluate(probe);
  cdp.close();
  // 2. debug load
  await cdp.launch(BASE + '?seed=2&debug=1', 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  const dbg = await cdp.evaluate(probe);
  cdp.close();
  // 3. triple-tap on a normal load
  await cdp.launch(BASE + '?seed=2', 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  for (let i = 0; i < 3; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 330, y: 620 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.sleep(180);
  }
  await cdp.sleep(900);
  const tapped = await cdp.evaluate(probe);
  cdp.close();
  if (plain > 20) fail.push(`the stamp is in the frame on a normal load (${plain} bright px in its corner)`);
  if (dbg < 60) fail.push(`?debug=1 did not draw the stamp (${dbg} bright px)`);
  if (tapped < 60) fail.push(`three taps in the bottom-right corner did not turn the stamp on (${tapped} bright px)`);
  console.log(JSON.stringify({ unit: 'bright (L>150) device px in the stamp corner, 360x800 at dpr 2', plain, debug: dbg, tripleTap: tapped, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
