# measure.py — how much legible ink each label box actually has, per state.
# NO CONTRAST VERDICT. Three versions of this tried to score readability and every one of them mislabelled
# rimmed text: white letters with a dark rim sit on a bright green fill, so «ink vs the box's median» reports
# 2.06 for text that is plainly readable, and «ink vs its local neighbourhood» reports 1.0 because a 5x5
# window on a 2px stroke is mostly ink. A box statistic cannot see a rim. So this tool reports the one thing
# a box CAN answer honestly — the luminance SPREAD inside it — and fails only when there is nothing legible
# there at all (spread < 0.10), which is what a label that has vanished into its background looks like.
# The sweep that decides readability is the screenshots: contrast.js writes one per state, read at 4x.
import json, sys
import numpy as np
from PIL import Image
D = '/tmp/contrast'
_b = json.load(open(D + '/boxes.json')); boxes = _b['boxes']; S = _b['origin']['scale']
OX, OY = _b['origin']['ox'], _b['origin']['oy']
states = sys.argv[1:] or ['hp100', 'hp22', 'hp8', 'combo', 'ammo0']

def rel_lum(rgb):
    c = rgb / 255.0
    f = np.where(c <= .03928, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return .2126 * f[..., 0] + .7152 * f[..., 1] + .0722 * f[..., 2]

rows = []; flat = []
for st in states:
    a = np.asarray(Image.open(f'{D}/{st}.png').convert('RGB'), dtype=float)
    for name, (x0, y0, x1, y1) in boxes.items():
        L = rel_lum(a[int(y0*S+OY):int(y1*S+OY), int(x0*S+OX):int(x1*S+OX)])
        lo, hi = float(np.percentile(L, 2)), float(np.percentile(L, 98))
        spread = round(hi - lo, 3)
        rows.append((st, name, round(lo, 3), round(hi, 3), spread))
        if spread < .10: flat.append((st, name, spread))
print(f"{'state':7} {'label':6} {'dark':>6} {'light':>6} {'spread':>7}")
for r in rows: print(f"{r[0]:7} {r[1]:6} {r[2]:6} {r[3]:6} {r[4]:7}")
if flat:
    print('FLAT (no legible ink in the box): ' + ', '.join(f'{s}/{n}={sp}' for s, n, sp in flat)); sys.exit(1)
print('OK: every box holds legible ink in every state — readability still needs the 4x screenshots')
