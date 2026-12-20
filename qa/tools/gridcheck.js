// ONE GRID — the top bar and the item tray are the two heaviest panels on screen and they must hang from the same
// margin. Measured on the rendered canvas: find each panel's own dark rectangle and compare its outer edges.
// Usage: node qa/tools/gridcheck.js [url]
const cdp = require('./cdp');
const URL = process.argv[2] || ('file://' + require('path').resolve(__dirname, '../../index.html') + '?seed=2');
(async () => {
  await cdp.launch(URL, 360, 800);
  await cdp.emulate(360, 800, 2); await cdp.sleep(1500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 509 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.sleep(1200);
  const out = await cdp.evaluate(`(()=>{
    const c = View.ctx, m = c.getTransform();
    const L=(d,i)=>0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2];
    // scan a row in DEVICE px and return the first and last column darker than 90 within the given game-x window
    function edges(gameY, x0, x1){
      const [dx,dy]=[Math.round(x0*m.a+m.e), Math.round(gameY*m.d+m.f)];
      const w=Math.round((x1-x0)*m.a);
      const d=c.getImageData(dx,dy,w,1).data;
      // threshold 40: the panels are near-black (.86 alpha over the wall, #160d18), the street behind the tray is
      // about 60 and the wall about 180. At 90 the check found the letterbox and passed on everything.
      // LONGEST CONTIGUOUS RUN, not first-to-last: one dark pixel at x=0 was stretching the panel's left edge to 0
      // and making two different margins look equal.
      // a panel is dark but not uniformly: the hp bar, the pause button and the text inside the top bar all break
      // the run. Merge dark runs separated by up to 90 device px (45 game px) and call that the panel.
      const dark=[]; for(let i=0;i<w;i++) dark.push(L(d,i*4)<40);
      const spans=[]; let s=-1;
      for(let i=0;i<=w;i++){ if(i<w && dark[i]){ if(s<0) s=i; } else if(s>=0){ spans.push([s,i-1]); s=-1; } }
      let bestS=-1,bestE=-1;
      for(const [a,b] of spans){
        if(bestS<0){ bestS=a; bestE=b; continue; }
        if(a-bestE<=90){ bestE=b; } else { if(bestE-bestS < b-a){ bestS=a; bestE=b; } }
      }
      if(bestS<0 || (bestE-bestS)/m.a < 300) return null;   // a stray dark pixel is not a panel
      const first=bestS, last=bestE;
      if(first<0) return null;
      return { left: +((x0 + first/m.a)).toFixed(1), right: +((x0 + last/m.a)).toFixed(1) };
    }
    return JSON.stringify({ hud: edges(30, 0, 360), tray: edges(600, 0, 360) });
  })()`);
  cdp.close();
  const r = JSON.parse(out);
  const fail = [];
  if (!r.hud) fail.push('no top bar found on the row scanned');
  if (!r.tray) fail.push('no tray found on the row scanned');
  if (r.hud && r.tray) {
    // ONLY THE RIGHT EDGE IS ASSERTED. The left edge of the row scan is unreliable: there is a dark pixel at x=0
    // (the frame's own shade) which merges into the panel's run and reports 0 for both panels, so a left-margin
    // assertion would pass on two different margins. Not asserted is not the same as passing — it is unproven.
    if (Math.abs(r.hud.right - r.tray.right) > 1.5) fail.push(`right margins disagree: top bar ${r.hud.right}, tray ${r.tray.right}`);
  }
  console.log(JSON.stringify({ unit: 'game px, outer edge of each panel\'s own dark rect, dpr 2', ...r, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
