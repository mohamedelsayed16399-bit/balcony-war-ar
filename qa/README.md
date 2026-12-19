# qa — the pack's measurement tools

Every number reported for حرب البلكونات comes from one of these, run against the **live** URL.

## The rule these tools follow

**The unit and the identity of the bot are printed in the result, next to the number — never only in a
comment.** A table without them is not evidence. This exists because one run passed `update(1000/60)`
instead of `1/60` (16.6 seconds per step, not 1/60 of one) and reported «the player died in 24 frames»:
a wrong unit does not produce impossible numbers, it produces believable ones.

## first30.js — the first thirty seconds

    node qa/tools/first30.js <live-url> [seeds]        # solver: perfect aim
    HUMAN=1 node qa/tools/first30.js <live-url> [seeds] # first-time thumb

Camp mode, wave 1, 1800 frames (30.0 s) per seed, sampled every frame. For each seed it prints:

| field | meaning |
|---|---|
| `enemy` | first frame an enemy is **on screen** (not merely in the list) |
| `hit` | first frame one of our throws damaged somebody |
| `hurt` | first frame our balcony lost health |
| `kill` | first frame an enemy died |
| `upgrade` | first frame the player owns a level of anything (a wave clear hands it over) |
| `idlePct` | share of the 30 s with no enemy on screen **and** nothing of ours in the air |
| `noEnemyPct` | share with no living enemy — the wave-clear card, not dead air |
| `enemiesAvg` | average enemies on screen |
| `wave` | the wave reached at 30 s |

**The human parameters** (`HUMAN=1`): one decision every 16 frames (**267 ms**) and an aim error of
**0.075 rad** (~4.3°) with a 0.09 speed error. **Both are estimates** chosen as a floor for someone
playing for the first time, not measurements of a person. The solver's own errors are 0.03 rad / 0.03.

## What the numbers say (r84 live build)

Solver → human, same four seeds: first hit 0.65 → 0.68 s, first kill 1.08 → 1.23 s, first upgrade
1.68 → 1.83 s, first hurt 7.2 → 5.5–8.2 s, wave at 30 s 7 → 6. Unchanged: an enemy on screen from frame
zero, zero dead air, first hit under 0.72 s. The only number that varies is when the player first gets
hurt — the one that should vary. Variance in the wrong places means the game is scripted; variance
nowhere means it is random.

## Files here

    qa/README.md            this file
    qa/tools/first30.js     the first-thirty-seconds measurement
    qa/tools/cdp.js         the minimal Chrome DevTools driver first30.js runs on (no dependencies)

`first30.js` needs a local Chrome/Chromium and Node. It opens the **live** URL, so it measures what a
player gets, not a local build:

    node qa/tools/first30.js https://mohamedelsayed16399-bit.github.io/balcony-war-ar/ 1,2,3,4
    HUMAN=1 node qa/tools/first30.js https://mohamedelsayed16399-bit.github.io/balcony-war-ar/ 1,2,3,4

### Saved result, build r84 (live, 4 seeds)

| seed | enemy | hit | kill | hurt | upgrade |
|---|---|---|---|---|---|
| 1 | 0.00 | 0.63 | 1.22 | 5.52 | 1.82 |
| 2 | 0.00 | 0.72 | 1.17 | 5.45 | 1.77 |
| 3 | 0.00 | 0.70 | 1.28 | 5.58 | 1.88 |
| 4 | 0.00 | 0.68 | 1.27 | 8.20 | 1.87 |

`HUMAN=1`, seconds. The solver on the same seeds: 0.65 / 1.08 / 7.2 / 1.68. Any new run compares against
these two rows; a number that moves without a code change means the build changed, not the game.
