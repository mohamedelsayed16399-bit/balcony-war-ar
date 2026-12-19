// matrix — does the gate actually see a defect? Six deliberate breaks, each of a DIFFERENT KIND, and every
// check run against every one of them. A cell says caught or passed. A check whose whole column passes is
// either not looking at that kind of thing (fine, if it is written down) or not looking at anything.
//
//   node qa/tools/matrix.js [--only breakName] [--checks a,b,c]
//
// Each break is applied to a COPY of the project in /tmp/mut/<name>/, built there, so the real dist and the
// live file are never touched. Results accumulate in /tmp/matrix.json so a long sweep can be resumed.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const OUT = '/tmp/mut';
const RES = '/tmp/matrix.json';

const BREAKS = [
  { name: 'value',   type: 'قيمة',    file: 'src/04_world.js', from: 'const UP_GAIN = { power: .07,', to: 'const UP_GAIN = { power: .08,' },
  { name: 'input',   type: 'إدخال',   file: 'src/06_input.js', from: 'const dx = p.x - ax, dy = p.y - ay;', to: 'const dx = ax - p.x, dy = p.y - ay;' },
  { name: 'layout',  type: 'تخطيط',   file: 'src/05_render.js', from: "text(ctx, 'بلكونتك', 56, 21,", to: "text(ctx, 'بلكونتك', 56, 300," },
  { name: 'logic',   type: 'منطق',    file: 'src/04_world.js', from: 'G.score += ', to: 'G.score += 1 + ' },
  { name: 'asset',   type: 'أصل',     file: 'src/05_render.js', from: 'function drawShot(ctx, p) {', to: 'function drawShot(ctx, p) { if (1) return;' },
  { name: 'flow',    type: 'تدفق',    file: 'src/06_input.js', from: 'startWave(G.wave + 1);', to: 'startWave(G.wave);' },
];
// hidecheck and losecheck are left out of the default sweep only for TIME: each opens and closes a browser
// several times and together they cost more than the other thirteen. Run them by name when the sweep matters
// more than the clock: --checks hidecheck,losecheck
const CHECKS = ['shopcheck', 'nextcheck', 'upcheck', 'rewardcheck', 'framecheck', 'seedcheck', 'notecheck',
  'tagcheck', 'traycheck', 'runcheck', 'inputcheck', 'aimdrag', 'wordcheck',
  'placecheck', 'scorecheck', 'flowcheck', 'drawcheck'];

function build(name, br) {
  const dir = path.join(OUT, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'build.js'), path.join(dir, 'build.js'));
  fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
  const f = path.join(dir, br.file);
  const s = fs.readFileSync(f, 'utf8');
  if (!s.includes(br.from)) return { ok: false, why: 'pattern not found in ' + br.file };
  fs.writeFileSync(f, s.replace(br.from, br.to));
  execFileSync('node', [path.join(dir, 'build.js')], { env: { ...process.env, BW_BUILD: 'mutant-' + name } });
  return { ok: true, page: 'file://' + path.join(dir, 'dist/index.html') };
}

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const checksArg = args.includes('--checks') ? args[args.indexOf('--checks') + 1].split(',') : CHECKS;
const prev = fs.existsSync(RES) ? JSON.parse(fs.readFileSync(RES, 'utf8')) : {};
const results = prev;

for (const br of BREAKS) {
  if (only && br.name !== only) continue;
  const b = build(br.name, br);
  if (!b.ok) { console.error('SKIP ' + br.name + ': ' + b.why); continue; }
  results[br.name] = results[br.name] || { type: br.type, cells: {} };
  for (const c of checksArg) {
    const script = path.join(ROOT, 'qa/tools/' + c + '.js');
    const alt = path.join(ROOT, 'tools/' + c + '.js');
    const run = fs.existsSync(script) ? script : alt;
    if (!fs.existsSync(run)) { results[br.name].cells[c] = 'missing'; continue; }
    let code = 0;
    try { execFileSync('node', [run, b.page], { stdio: 'pipe', timeout: 90000 }); }
    catch (e) { code = e.status == null ? 124 : e.status; }
    results[br.name].cells[c] = code === 0 ? 'passed' : 'CAUGHT';
  }
  fs.writeFileSync(RES, JSON.stringify(results, null, 1));
  console.log(br.name + ' done');
}
console.log(JSON.stringify(results));
