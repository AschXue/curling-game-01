# HAMMER HOUSE — Aurora Curling 🥌

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/AschXue/curling-game-01/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/AschXue/curling-game-01/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

Entry for the make.fun bounty "Make the best curling game":
https://make.fun/bounty/best-curling-game-20261228-2125

A complete, original, offline curling match under the northern lights.
You skip the red stones against an AI skip in yellow: **4 ends, 6 stones
each per end**, with the hammer, steals, blank-end hammer retention, the
free-guard-zone rule and the hog-line rule — all enforced.

## Open it

Open `game/index.html` in a desktop browser. Fully offline, no build
step, no network, no external assets (classic scripts, so `file://`
works). Sound is synthesized with WebAudio; press **M** to mute.

## How to play

- **Aim** with the mouse — the dotted line predicts the curling path and
  the ring marks where the stone would stop.
- **Throw**: hold mouse (or Space) to charge the power meter, release to
  deliver. The meter is marked with GUARD / DRAW / TAKEOUT weights.
- **Curl**: Q/E, A/D or the mouse wheel set in-turn / out-turn. Curl
  bites harder as the stone slows, exactly when it matters.
- **Sweep**: while your stone runs, hold the mouse or **S**. Sweeping
  cuts friction and straightens curl — carry a draw to the button or
  hold a takeout on line. Your two sweepers and the brush trail show it.
- Arrows fine-aim, **H** help, **P** pause, **R** restart.

## The rules, exactly

- Alternating throws; the hammer team throws last each end.
- Only one team scores per end: one point for every stone in the house
  closer to the button than the opponent's best stone.
- Scoring team gives up the hammer; a **blank end retains** it; scoring
  without the hammer is a **steal**. Tied after 4 ends → extra end.
- **Free guard zone**: among the first 4 stones of an end, a guard
  between the hog line and the tee line cannot be removed — violation
  restores the guard and removes the delivered stone.
- **Hog line**: a delivered stone that stops without fully crossing the
  far hog line (and without contact) is removed.
- Stones past the back line or off the sheet sides are out of play.

## The AI skip

Three difficulties — **Club / Pro / Champion** — with calibrated
execution error. The AI reads the house: guards its shot rock, draws
around buried stones, and takes out your counting stones (especially
with last stone). It aims through the same physics solver you see in
the aim guide, and sweeps its own stones when they look light.

## Architecture

- `game/src/engine.js` — pure rules + physics (friction, speed-dependent
  curl, elastic stone collisions, scoring, hammer, FGZ, hog line, aim
  solver, AI shot selection). No DOM; loads in the browser as a classic
  script and under Node via `module.exports`.
- `game/index.html` — canvas rendering (aurora, pebbled ice, house,
  sweepers, brush trails, measure animation, confetti), input, sound,
  match flow. Deterministic screenshot staging: `?demo=1&scene=cover|aim|sweep|score`.
- `tests.mjs` — 35 self-tests over the engine (draw weight, curl
  direction, sweeping, momentum, scoring, hammer, hog/FGZ, AI accuracy,
  a full simulated AI-vs-AI end). Run: `node tests.mjs`.

## Build

`node main.ts` (Node 22+) copies `game/` and `screenshots/` to
`$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` via
`vendor/makefun-game.ts`. Output is deterministic: two runs are
byte-identical.

## License

MIT — see LICENSE.
