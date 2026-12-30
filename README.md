# HAMMER HOUSE — 10 Ends · 160 Stones · 6 Rinks · 12 Drills · 8 Skips 🥌

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/AschXue/curling-game-01/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/AschXue/curling-game-01/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

Entry for the make.fun bounty "Make the best curling game":
https://make.fun/bounty/best-curling-game-20261228-2125

A complete, original, offline curling championship. You skip the red
stones against a ladder of **8 named AI skips** on **6 themed rinks**,
in three match lengths, plus **12 scored one-stone drills**:

- **QUICK** — 4 ends × 6 stones per team
- **CLASSIC** — 8 ends × 8 stones per team
- **CHAMPIONSHIP** — the full game: **10 ends, 8 stones per team,
  160 stones** thrown in a match

Hammer, steals, blank-end hammer retention, the free-guard-zone rule
(five-rock rule in 8-stone modes) and the hog-line rule — all enforced.

## Open it

Open `game/index.html` in a desktop browser. Fully offline, no build
step, no network, no external assets (classic scripts, so `file://`
works). Sound is synthesized with WebAudio; press **M** to mute.
Ladder unlocks, drill stars and your mode/rink/skip picks persist in
`localStorage` when the browser allows it.

## How to play (30 seconds)

1. **Aim** with the mouse — the dotted line predicts the curling path
   and the ring marks where the stone would stop.
2. **Throw**: hold mouse (or Space) to charge the power meter, release
   to deliver. The meter is marked with GUARD / DRAW / TAKEOUT weights,
   and a ▼ marks the skip's suggested weight.
3. **Sweep**: while your stone runs, hold the mouse or **S**. Sweeping
   cuts friction and straightens curl — carry a draw to the button or
   hold a takeout on line. Your two sweepers and the brush trail show it.

- **Curl**: Q/E, A/D or the mouse wheel set in-turn / out-turn. Curl
  bites harder as the stone slows, exactly when it matters.
- **Shot call**: every turn your skip calls the shot (CENTRE GUARD,
  FREEZE, TAKEOUT, DRAW AROUND…) with the reason in the hint strip.
  Press **C** to line the aim up on the call.
- **Replay**: press **V** (or ▶ REPLAY) after any stone to watch it again.
- Arrows fine-aim, **H** help, **P** pause, **R** restart, **Esc** menu.

## 6 rinks

AURORA (northern lights) · HARBOUR (lantern-lit harbour ice) · VELVET
(velvet hall, spotlight ice) · ALPINE (dawn peaks) · EMERALD (pine
forest) · NEON (midnight arcade). Each rink re-skins the ice, boards,
house ring and scenery; pick on the cover.

## 8 skips — the ladder

Beat a skip to unlock the next, from Pippa "Pebble" Quinn to the
champion Astrid "Hammer" Halvorsen. Each skip has a home rink, a style
(guard-heavy, draw artist, double-takeout fan…), and tighter execution
error the higher you climb. The AI reads the house: guards its shot
rock, draws around buried stones, and takes out your counting stones
(especially with last stone). It aims through the same physics solver
you see in the aim guide, and sweeps its own stones when they look light.

## 12 drills

One stone each, scored 0–100 with ★★★ per drill (36 total):
Draw to the Button, Centre Guard, Corner Guard, Takeout, Hit & Roll,
Freeze, Raise, Double Takeout, Draw Around, Peel the Guard,
Blank the End, Last-Stone Pressure. Retry / next-drill flow, stars saved.

## The rules, exactly

- Alternating throws; the hammer team throws last each end.
- Only one team scores per end: one point for every stone in the house
  closer to the button than the opponent's best stone.
- Scoring team gives up the hammer; a **blank end retains** it; scoring
  without the hammer is a **steal**. Tied after the last end → extra end.
- **Free guard zone**: among the first 4 stones (Quick) or 5 stones
  (Classic/Championship — the modern five-rock rule), a guard between
  the hog line and the tee line cannot be removed — violation restores
  the guard and removes the delivered stone.
- **Hog line**: a delivered stone that stops without fully crossing the
  far hog line (and without contact) is removed.
- Stones past the back line or off the sheet sides are out of play.
- Match stats tracked live: takeouts, guards, shot rocks, average draw
  error vs your aim ring, and seconds swept — shown on the final screen.

## Architecture

- `game/src/engine.js` — pure rules + physics + game data (friction,
  speed-dependent curl, elastic stone collisions, scoring, hammer, FGZ,
  hog line, aim solver, AI shot selection, modes, rinks, skips,
  shot-call advisor, 12 drills with evaluation). No DOM; loads in the
  browser as a classic script and under Node via `module.exports`.
- `game/index.html` — canvas rendering (bright quantified cover, rink
  scenery, pebbled ice, house, sweepers, brush trails, measure
  animation, confetti, replay ghosts), input, sound, match/drill flow.
  Deterministic screenshot staging:
  `?demo=1&scene=cover|aim|drills|ladder|sweep|score`.
- `tests.mjs` — 65 self-tests over the engine (draw weight, curl,
  sweeping, momentum, scoring, hammer, hog/FGZ incl. five-rock rule,
  AI accuracy, full 12- and 16-stone AI ends, modes/rinks/skips,
  shot calls, and a solver-verified scoring line for every drill).
  Run: `node tests.mjs`.

## Build

`node main.ts` (Node 22+) copies `game/` and `screenshots/` to
`$MAKEFUN_OUTPUT_DIR` (or `/output`) and writes `dossier.json` via
`vendor/makefun-game.ts`. Output is deterministic: two runs are
byte-identical.

## License

MIT — see LICENSE.
