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

// --- modes / rinks / skip ladder -------------------------------------------
{
  check('three modes: quick 4x6, classic 8x8, championship 10x8',
    E.MODES.quick.ends === 4 && E.MODES.quick.stones === 6 &&
    E.MODES.classic.ends === 8 && E.MODES.classic.stones === 8 &&
    E.MODES.championship.ends === 10 && E.MODES.championship.stones === 8);
  check('championship throws 160 stones in a match',
    E.MODES.championship.ends * E.MODES.championship.stones * 2 === 160);
  check('six rinks, each with a full palette',
    E.RINKS.length === 6 &&
    E.RINKS.every(r => r.name && r.ice0 && r.ice1 && r.board && r.ring && r.deco));
  check('eight named skips, error shrinking up the ladder',
    E.SKIPS.length === 8 &&
    E.SKIPS.every((s, i) => s.name && s.style &&
      (i === 0 || s.angleSd < E.SKIPS[i - 1].angleSd)));
  check('every skip has a home rink that exists',
    E.SKIPS.every(s => E.RINKS.some(r => r.id === s.rink)));
  const o16 = E.throwOrder('yellow', 8);
  check('8-stone end: 16 throws, hammer last',
    o16.length === 16 && o16[0] === 'red' && o16[15] === 'yellow');
  // Five-rock rule in 8-stone modes: guard still protected on stone 5.
  const g = E.stone('yellow', C.hogFar + 34, 240);
  const before = E.cloneStones([g]);
  check('FGZ five-rock rule protects guard on 5th stone',
    E.applyFGZ(before, [E.stone('red', 760, 240)], 99997, 5, 'red', 5).violation);
  check('FGZ five-rock rule releases on 6th stone',
    !E.applyFGZ(before, [E.stone('red', 760, 240)], 99996, 6, 'red', 5).violation);
  // AI plays a full 16-stone championship end against the champion skip.
  const rand = E.rng(777);
  let stones = [];
  const order = E.throwOrder('red', 8);
  for (let i = 0; i < order.length; i++) {
    const team = order[i];
    const plan = E.chooseShot({ stones, team, shotIndex: i, hammer: 'red',
      scoreDiff: 0, end: 10, skip: E.SKIPS[7], stonesPerEnd: 8, rand });
    const b4 = E.cloneStones(stones);
    const s = E.stone(team, C.hackX, C.centerY);
    const v = E.speedForPower(plan.power);
    s.vx = Math.cos(plan.angle) * v; s.vy = Math.sin(plan.angle) * v; s.spin = plan.spin;
    stones.push(s);
    let t = 0;
    while (E.anyMoving(stones) && t < 15) { E.step(stones, 1 / 240); E.cullOut(stones); t += 1 / 240; }
    stones = E.applyFGZ(b4, stones, s.id, i + 1, team, 5).stones;
    E.applyHogRule(stones, s.id);
  }
  check('championship 16-stone AI end settles in bounds',
    stones.length <= 16 && stones.every(s => s.y > C.sheet.y0 && s.y < C.sheet.y1),
    `stones=${stones.length}`);
}

// --- shot-call advisor -------------------------------------------------------
{
  const open = E.shotCall({ stones: [], team: 'red', shotIndex: 0, hammer: 'red', stonesPerEnd: 8 });
  check('call: centre guard with hammer on stone 1', open.call === 'CENTRE GUARD');
  const open2 = E.shotCall({ stones: [], team: 'red', shotIndex: 0, hammer: 'yellow', stonesPerEnd: 8 });
  check('call: corner draw without hammer', open2.call === 'CORNER DRAW');
  const oppRock = E.stone('yellow', C.button.x - 10, C.centerY);
  const late = E.shotCall({ stones: [oppRock], team: 'red', shotIndex: 15, hammer: 'red', stonesPerEnd: 8 });
  check('call: takeout their shot rock with last stone', late.call === 'TAKEOUT');
  const guard = E.stone('yellow', C.hogFar + 40, C.centerY);
  const buried = E.shotCall({ stones: [oppRock, guard], team: 'red', shotIndex: 6, hammer: 'red', stonesPerEnd: 8 });
  check('call: draw around a buried shot rock', buried.call === 'DRAW AROUND');
  const mine = E.stone('red', C.button.x - 12, C.centerY);
  const protect = E.shotCall({ stones: [mine], team: 'red', shotIndex: 4, hammer: 'red', stonesPerEnd: 8 });
  check('call: guard your own shot rock', protect.call === 'GUARD');
  check('every call carries aim, spin, weight and a reason',
    [open, open2, late, buried, protect].every(c =>
      isFinite(c.angle) && c.power > 0 && c.power <= 1 && c.weight && c.reason));
}

// --- drills: 12 challenges, each with a solver-verified scoring line --------
{
  check('twelve drills with briefs and setups',
    E.DRILLS.length === 12 && E.DRILLS.every(d => d.name && d.brief && d.setup.length >= 1));
  check('star thresholds 35/60/85',
    E.starsFor(34) === 0 && E.starsFor(35) === 1 && E.starsFor(60) === 2 &&
    E.starsFor(85) === 3 && E.starsFor(100) === 3);
  function attempt(drill, tx, ty, spin, extra) {
    const before = E.drillStones(drill);
    const stones = E.cloneStones(before);
    const a = E.aimAt(tx, ty, spin, extra || 0);
    const s = E.stone('red', C.hackX, C.centerY);
    const v = E.speedForPower(a.power);
    s.vx = Math.cos(a.angle) * v; s.vy = Math.sin(a.angle) * v; s.spin = spin;
    stones.push(s);
    let t = 0;
    while (E.anyMoving(stones) && t < 15) { E.step(stones, 1 / 240); E.cullOut(stones); t += 1 / 240; }
    E.applyHogRule(stones, s.id);
    return E.evaluateDrill(drill, before, stones, s.id);
  }
  const D = id => E.DRILLS.find(d => d.id === id);
  const B = C.button;
  const lines = [
    ['draw-button', B.x, B.y, 0.75, 0, 3],
    ['centre-guard', B.x - 174, B.y, 0.75, 0, 3],
    ['corner-guard', B.x - 150, B.y + 105, 0.75, 0, 3],
    ['takeout', B.x - 10, B.y, 0.3, 95, 2],
    ['hit-roll', B.x + 30, B.y - 42, 0.3, 95, 2],
    ['freeze', B.x - 64, B.y + 20, 0.75, 0, 2],
    ['raise', B.x - 185, B.y, 0.3, 130, 2],
    ['double', B.x - 55, B.y - 49, 0.3, 150, 3],
    ['draw-around', B.x - 35, B.y + 40, -0.75, 0, 1],
    ['peel', B.x - 190, B.y - 26, -0.3, 150, 2],
    ['blank', B.x - 26, B.y - 14, 0.3, 110, 3],
    ['last-stone', B.x - 2, B.y - 2, 0.75, 0, 3]
  ];
  for (const [id, tx, ty, spin, extra, minStars] of lines) {
    const r = attempt(D(id), tx, ty, spin, extra);
    check(`drill ${id} is beatable (${r.points} pts)`, r.stars >= minStars,
      `${r.points} pts, ${r.stars} stars: ${r.headline}`);
  }
  // A whiff scores nothing: hogged stone on the draw drill.
  const whiff = attempt(D('draw-button'), B.x, B.y, 0.75, -260);
  check('drill whiff earns no stars', whiff.stars === 0, JSON.stringify(whiff));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
