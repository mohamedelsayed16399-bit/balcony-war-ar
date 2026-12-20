// ONE SUN — every directional cue on screen has to agree on where the light comes from.
// Declared: a low sunset from the UPPER RIGHT. So the alley facade is brighter on its right edge, and every
// character's contact shadow falls to the LEFT of his feet. This check measures both and fails if they disagree.
// Usage: node qa/tools/lightcheck.js [url]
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
    const dev = (x,y)=>[Math.round(x*m.a+m.e), Math.round(y*m.d+m.f)];
    const L = (d,i)=>0.2126*d[i]+0.7152*d[i+1]+0.0722*d[i+2];
    function grab(x0,y0,w,h){ const [dx,dy]=dev(x0,y0); return {d:c.getImageData(dx,dy,Math.round(w*m.a),Math.round(h*m.d)).data, w:Math.round(w*m.a), h:Math.round(h*m.d)}; }
    function lum(g){ const a=new Float64Array(g.w*g.h); for(let i=0,p=0;i<g.d.length;i+=4,p++) a[p]=L(g.d,i); return a; }
    // local variance: 5x5 mean absolute difference from the centre. Low variance = flat wall, not a window or a rail.
    function flatMask(a,w,h){ const out=new Float64Array(w*h); for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
        let s=0; const c0=a[y*w+x];
        for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++) s+=Math.abs(a[(y+dy)*w+(x+dx)]-c0);
        out[y*w+x]=s/25; } return out; }
    function pct(a, mask, lo, hi, q){ const v=[]; for(let i=0;i<a.length;i++) if(!mask || mask[i]<6) v.push(a[i]);
      if(!v.length) return null; v.sort((x,y)=>x-y); return v[Math.floor((v.length-1)*q)]; }
    // 1. the alley facade: the lit edge is the outer ~10 px of each side, so sample THOSE strips, not the whole
    // width. A split at the middle measured the alley's interior, where the directional light never reaches, and
    // reported left 135 vs right 126 — the opposite of what the frame actually shows.
    function strip(x0, x1){
      const [dx,dy]=dev(x0,170); const w=Math.round((x1-x0)*m.a), h=Math.round(170*m.d);
      const d=c.getImageData(dx,dy,w,h).data; const v=[];
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) v.push(L(d,(y*w+x)*4));
      v.sort((a,b)=>a-b); return Math.round(v[Math.floor((v.length-1)*.5)]);
    }
    const alleyL = strip(147, 157), alleyR = strip(198, 208);
    // the sun wash itself: the right third of the frame must be WARMER than the left third. Warmth is R minus B,
    // which is the channel a warm wash moves and a value change does not.
    function warmth(x0, w){
      const [dx,dy]=dev(x0,170); const ww=Math.round(w*m.a), hh=Math.round(300*m.d);
      const d=c.getImageData(dx,dy,ww,hh).data; let sr=0,sb=0,n=0;
      for(let i=0;i<d.length;i+=4){ sr+=d[i]; sb+=d[i+2]; n++; }
      return Math.round((sr-sb)/n);
    }
    const warmRight = warmth(250, 100), warmLeft = warmth(20, 100);
    // 2. the player's contact shadow: centroid of the darkest pixels in the band under his feet
    function shadow(x, y, halfW){
      const g = grab(x-halfW, y-6, 2*halfW, 12); const a = lum(g);
      let min=1e9; for(const v of a) if(v<min) min=v;
      let sw=0,sx=0; for(let i=0;i<a.length;i++){ if(a[i] < min+14){ sw++; sx += (i % g.w); } }
      if(!sw) return null; return { dxPx: Math.round((sx/sw)/m.a - halfW) };
    }
    const p = shadow(Art.YOU.x, Art.YOU.y, 26);
    // 3. control: a shadow painted to the RIGHT on the flattest region we can find, then measured the same way
    let bestX=0, bestY=0, bestV=1e9;
    for(let y=200;y<420;y+=20) for(let x=40;x<300;x+=20){ const g=grab(x-20,y-20,40,40); const a=lum(g); const mk=flatMask(a,g.w,g.h);
      let s=0,n=0; for(let i=0;i<mk.length;i++){ s+=mk[i]; n++; } if(s/n < bestV){ bestV=s/n; bestX=x; bestY=y; } }
    const [cx,cy] = dev(bestX,bestY);
    c.save(); c.setTransform(1,0,0,1,0,0); c.fillStyle='rgba(40,20,14,.9)';
    c.beginPath(); c.ellipse(cx+8*m.a, cy, 12*m.a, 4*m.d, 0, 0, 6.283); c.fill(); c.restore();
    const ctl = shadow(bestX, bestY, 26);
    return JSON.stringify({ alley:{ left: alleyL, right: alleyR }, warmth:{ left: warmLeft, right: warmRight }, player:p, control:ctl, controlAt:[bestX,bestY], controlVariance: Math.round(bestV) });
  })()`);
  cdp.close();
  const r = JSON.parse(out);
  const fail = [];
  if (!(r.warmth.right >= r.warmth.left + 6)) fail.push(`sun wash: right third warmth ${r.warmth.right} vs left ${r.warmth.left} — the frame is not warmer on the sun side`);
  if (!(r.alley.right > r.alley.left + 4)) fail.push(`alley edge strips read left ${r.alley.left} vs right ${r.alley.right} — the lit side is not the right, so the declared sun and the facade disagree`);
  if (!r.player) fail.push('no contact shadow found under the player');
  else if (r.player.dxPx >= 0) fail.push(`the player's contact shadow sits ${r.player.dxPx} px right of his feet; with a sun from the upper right it has to fall LEFT`);
  if (!r.control) fail.push('negative control produced no shadow to measure');
  else if (r.control.dxPx <= 0) fail.push(`negative control: a shadow painted to the RIGHT read as ${r.control.dxPx} px — the centroid cannot see direction`);
  console.log(JSON.stringify({ unit: 'luminance means and shadow centroids, device px at dpr 2', ...r, ok: fail.length === 0 }));
  for (const f of fail) console.log('FAIL ' + f);
  if (fail.length) process.exitCode = 1;
})().catch(e => { console.error('ERROR ' + e.message); cdp.close(); process.exitCode = 1; });
