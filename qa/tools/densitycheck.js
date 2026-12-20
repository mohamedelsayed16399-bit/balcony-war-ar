// DENSITY — the play area must carry more detail than the frame's outer bands, or the eye has no reason to settle.
// Detail is HIGH-PASS energy: only neighbour steps above 6 luminance units count, so a smooth gradient contributes
// nothing. The first version of this metric summed every neighbour difference, which meant a veil or a matte scored
// as MORE detail the moment it added a ramp — that is how a change that only darkens passed for a density fix.
// Usage: node qa/tools/densitycheck.js [url]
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
    const dev=(x,y)=>[Math.round(x*m.a+m.e), Math.round(y*m.d+m.f)];
    const L=(d,i)=>0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2];
    function detail(x0,y0,w,h){
      const [dx,dy]=dev(x0,y0); const ww=Math.round(w*m.a), hh=Math.round(h*m.d);
      const d=c.getImageData(dx,dy,ww,hh).data; let s=0,n=0;
      for(let y=1;y<hh-1;y++) for(let x=1;x<ww-1;x++){
        const i=(y*ww+x)*4, c0=L(d,i);
        for(const j of [i-4,i+4,i-ww*4,i+ww*4]){ const dd=Math.abs(c0-L(d,j)); if(dd>6) s+=dd; }
        n++;
      }
      return +(s/n).toFixed(2);
    }
    const centre = detail(150,250,120,200), bandL = detail(2,180,56,300), bandR = detail(302,180,56,300), top = detail(60,150,240,60);
    // NEGATIVE CONTROL: a flat rectangle painted on the wall must read as no detail at all, or the metric is
    // counting something other than edges.
    const [px,py]=dev(60,420);
    c.save(); c.setTransform(1,0,0,1,0,0); c.fillStyle='#c6a078'; c.fillRect(px-40,py-40,80,80); c.restore();
    const flat = detail(45,405,30,30);
    return JSON.stringify({ centre, bandL, bandR, top, flat });
  })()`);
  cdp.close();
  const r = JSON.parse(out);
  const fail = [];
  if (r.centre < r.bandL * 1.3) fail.push(`centre ${r.centre} vs left band ${r.bandL} — the play area is not denser than the left edge`);
  if (r.centre < r.bandR * 1.3) fail.push(`centre ${r.centre} vs right band ${r.bandR} — the play area is not denser than the right edge`);
  if (r.centre < r.top * 1.3) fail.push(`centre ${r.centre} vs top band ${r.top} — the play area is not denser than the top edge`);
  if (r.flat > 1.0) fail.push(`negative control: a flat patch read ${r.flat} — the metric is not measuring edges`);
  console.log(JSON.stringify({ unit: 'high-pass detail, neighbour steps > 6 only, device px at dpr 2', ...r, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
