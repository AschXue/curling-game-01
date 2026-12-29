// HAMMER HOUSE self-tests: run with `node tests.mjs` (Node 22+).
// Exercises the exact engine the browser game loads (game/src/engine.js).
import { createRequire } from 'node:module';
const E = createRequire(import.meta.url)('./game/src/engine.js');
const C = E.C;
let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.log(`FAIL  ${name} ${detail}`); }
}
function near(a, b, tol) { return Math.abs(a - b) <= tol; }
function runOut(stones, sweep) {
  let t = 0;
  while (E.anyMoving(stones) && t < 15) { E.step(stones, 1 / 240, sweep); t += 1 / 240; }
  return stones;
}

// --- draw weight & friction ---------------------------------------------
{
  const land = E.simulate(0, E.powerForSpeed(E.drawSpeed(C.button.x - C.hackX)), 0, 0);
  check('draw weight stops on the button', near(land.x, C.button.x, 3) && near(land.y, C.centerY, 1),
    `landed ${land.x.toFixed(1)},${land.y.toFixed(1)}`);
  const swept = E.simulate(0, 0.5, 0, 1), plain = E.simulate(0, 0.5, 0, 0);
  check('sweeping carries the stone farther', swept.x > plain.x + 60,
    `swept ${swept.x.toFixed(0)} vs plain ${plain.x.toFixed(0)}`);
}

// --- curl direction & sweeping straightens -------------------------------
{
  const plus = E.simulate(0, 0.515, 1, 0), minus = E.simulate(0, 0.515, -1, 0);
  check('in-turn (spin +) curls down-screen', plus.y > C.centerY + 22, `y=${plus.y.toFixed(1)}`);
  check('out-turn (spin -) curls up-screen', minus.y < C.centerY - 22, `y=${minus.y.toFixed(1)}`);
  const sweptCurl = E.simulate(0, 0.515, 1, 1);
  check('sweeping straightens curl', Math.abs(sweptCurl.y - C.centerY) < Math.abs(plus.y - C.centerY) * 0.75,
    `swept y=${sweptCurl.y.toFixed(1)}`);
  const aim = E.aimAt(C.button.x, C.button.y, 0.75, 0);
  check('aim solver compensates curl to hit button', aim.err < 4, `err=${aim.err.toFixed(2)}`);
  const guard = E.aimAt(C.hogFar + 40, 200, -0.75, 0);
  check('aim solver lands a guard', guard.err < 4, `err=${guard.err.toFixed(2)}`);
}

// --- collisions: momentum + takeout ---------------------------------------
{
  const a = E.stone('red', 600, 240); a.vx = 300;
  const b = E.stone('yellow', 700, 240);
  const p0 = a.vx + b.vx;
  E.step([a, b], 1 / 240); // no contact yet
  runOut([a, b]);
  check('head-on hit transfers momentum (shooter nearly stops, target runs)',
    b.x > 760 && Math.abs(a.x - 670) < 26, `a=${a.x.toFixed(0)} b=${b.x.toFixed(0)}`);
  check('both stones flagged as having made contact', a.hitAny && b.hitAny);
  const c = E.stone('red', 600, 240); c.vx = 260;
  const d = E.stone('yellow', 700, 252);
  const before = c.vx;
  for (let i = 0; i < 240 * 3 && E.anyMoving([c, d]); i++) E.step([c, d], 1 / 240);
  check('angled hit deflects both stones sideways', Math.abs(c.y - 240) > 6 && Math.abs(d.y - 252) > 6,
    `c.y=${c.y.toFixed(1)} d.y=${d.y.toFixed(1)}`);
  check('friction only removes energy', c.vx + d.vx < before + 40);
}

// --- scoring --------------------------------------------------------------
{
  const S = (team, dx, dy) => E.stone(team, C.button.x + dx, C.button.y + dy);
  let r = E.scoreEnd([S('red', 10, 0), S('red', 40, 0), S('red', 90, 0), S('yellow', 60, 0)]);
  check('counts only stones closer than opponent best', r.team === 'red' && r.points === 2, JSON.stringify(r));
  r = E.scoreEnd([S('yellow', -12, 0), S('red', 30, 0)]);
  check('single closest stone scores 1', r.team === 'yellow' && r.points === 1);
  r = E.scoreEnd([S('red', -260, 0), S('yellow', 0, 200)]);
  check('no stones in house = blank end', r.team === null && r.points === 0);
  r = E.scoreEnd([S('red', C.houseR + C.stoneR - 2, 0)]);
  check('stone biting the 12-foot ring counts', r.team === 'red' && r.points === 1);
  check('shot rock is closest in house',
    E.shotRock([S('red', 50, 0), S('yellow', 20, 0)]).team === 'yellow');
}

// --- hammer / order --------------------------------------------------------
{
  const o = E.throwOrder('red');
  check('hammer team throws last, alternating', o.length === 12 && o[0] === 'yellow' && o[11] === 'red');
  check('scoring team gives up hammer', E.nextHammer('red', 'red') === 'yellow');
  check('steal earns hammer', E.nextHammer('red', 'yellow') === 'red');
  check('blank end retains hammer', E.nextHammer('red', null) === 'red');
}

// --- hog line & out of play ------------------------------------------------
{
  const short = E.stone('red', C.hogFar - 40, 240);
  const arr = [short];
  check('stone stopping short of hog line (no contact) removed', E.applyHogRule(arr, short.id) && arr.length === 0);
  const hit = E.stone('red', C.hogFar - 40, 240); hit.hitAny = true;
  check('stone that made contact is exempt from hog rule', !E.applyHogRule([hit], hit.id));
  const crossed = E.stone('red', C.hogFar + C.stoneR + 1, 240);
  check('fully crossed stone stays', !E.applyHogRule([crossed], crossed.id));
  const out = [E.stone('red', C.backLine + C.stoneR + 2, 240),
               E.stone('yellow', 700, C.sheet.y0 + 2), E.stone('red', 792, 240)];
  const removed = E.cullOut(out);
  check('back-line and side-line stones culled, house stone stays',
    removed.length === 2 && out.length === 1);
}

// --- free guard zone -------------------------------------------------------
{
  const guardStone = E.stone('yellow', C.hogFar + 34, 240);
  const before = E.cloneStones([guardStone]);
  const shooter = E.stone('red', 760, 240);
  const after = [shooter]; // guard knocked out
  const res = E.applyFGZ(before, after, shooter.id, 3, 'red');
  check('FGZ: removing a protected guard is a violation', res.violation === true);
  check('FGZ: guard restored, shooter removed',
    res.stones.length === 1 && res.stones[0].team === 'yellow' &&
    near(res.stones[0].x, guardStone.x, 0.01));
  const late = E.applyFGZ(before, [E.stone('red', 760, 240)], 99999, 6, 'red');
  check('FGZ protection ends after the 4th stone', late.violation === false);
  const moved = E.stone('yellow', C.hogFar + 34, 300); moved.id = guardStone.id;
  const res2 = E.applyFGZ(before, [moved, E.stone('red', 700, 240)], 99998, 2, 'red');
  check('FGZ: guard merely moved within zone is legal', res2.violation === false);
}

// --- AI --------------------------------------------------------------------
{
  for (const diff of ['club', 'pro', 'champion']) {
    const rand = E.rng(42);
    const plan = E.chooseShot({ stones: [], team: 'yellow', shotIndex: 0,
      hammer: 'yellow', scoreDiff: 0, end: 1, difficulty: diff, rand });
    check(`AI (${diff}) opens with a legal shot`,
      plan.power > 0.05 && plan.power <= 1 && Math.abs(plan.angle) < 0.35,
      JSON.stringify(plan));
  }
  // AI must try to remove an opponent shot rock late in the end.
  const rock = E.stone('red', C.button.x - 8, C.centerY);
  let takeouts = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const plan = E.chooseShot({ stones: [rock], team: 'yellow', shotIndex: 11,
      hammer: 'yellow', scoreDiff: 0, end: 4, difficulty: 'champion', rand: E.rng(seed) });
    if (plan.type === 'takeout') takeouts++;
  }
  check('champion AI takes out shot rock with last stone', takeouts >= 10, `${takeouts}/12`);
  // Champion execution error is smaller than club (same seeds, landing spread).
  function spread(diff) {
    let errs = [];
    for (let seed = 1; seed <= 30; seed++) {
      const plan = E.chooseShot({ stones: [], team: 'yellow', shotIndex: 11,
        hammer: 'yellow', scoreDiff: 0, end: 1, difficulty: diff, rand: E.rng(seed * 7) });
      const land = E.simulate(plan.angle, plan.power, plan.spin, 0);
      errs.push(Math.hypot(land.x - plan.tx, land.y - plan.ty));
    }
    return errs.reduce((a, b) => a + b, 0) / errs.length;
  }
  check('champion AI is more accurate than club AI', spread('champion') < spread('club'),
    `champ ${spread('champion').toFixed(1)} vs club ${spread('club').toFixed(1)}`);
}

// --- full simulated end (AI vs AI) settles and scores ----------------------
{
  const rand = E.rng(20261229);
  let stones = [], hammer = 'red';
  const order = E.throwOrder(hammer);
  for (let i = 0; i < order.length; i++) {
    const team = order[i];
    const plan = E.chooseShot({ stones, team, shotIndex: i, hammer,
      scoreDiff: 0, end: 1, difficulty: 'pro', rand });
    const before = E.cloneStones(stones);
    const s = E.stone(team, C.hackX, C.centerY);
    const v = E.speedForPower(plan.power);
    s.vx = Math.cos(plan.angle) * v; s.vy = Math.sin(plan.angle) * v; s.spin = plan.spin;
    stones.push(s);
    let t = 0;
    while (E.anyMoving(stones) && t < 15) {
      E.step(stones, 1 / 240); E.cullOut(stones); t += 1 / 240;
    }
    stones = E.applyFGZ(before, stones, s.id, i + 1, team).stones;
    E.applyHogRule(stones, s.id);
  }
  const r = E.scoreEnd(stones);
  check('simulated AI-vs-AI end completes with a sane score',
    stones.length <= 12 && r.points <= 6, `stones=${stones.length} score=${JSON.stringify(r)}`);
  check('all surviving stones are in bounds',
    stones.every(s => s.y > C.sheet.y0 && s.y < C.sheet.y1 && s.x - C.stoneR <= C.backLine));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
