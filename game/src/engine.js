// HAMMER HOUSE — Aurora Curling: pure rules + physics engine.
// No DOM. Loads as a classic script in the browser (window.CurlingEngine)
// and under Node via module.exports, so tests.mjs exercises the exact
// physics the player feels. All units are logical pixels / seconds on a
// 1280x480 sheet: hack on the left, house (button) on the right.
(function (global) {
  'use strict';

  var C = {
    W: 1280, H: 480,
    sheet: { x0: 36, x1: 952, y0: 62, y1: 418 },
    centerY: 240,
    hackX: 96,
    button: { x: 792, y: 240 },
    houseR: 148,          // 12-foot ring
    ring8: 99, ring4: 50, buttonR: 17,
    stoneR: 15,
    hogNear: 300,         // near hog line (release zone ends)
    hogFar: 578,          // far hog line: a stone must fully cross it
    backLine: 930,
    teeX: 792,
    friction: 68,         // px/s^2 ice deceleration
    sweepFriction: 0.60,  // sweeping cuts friction to 60%
    sweepCurl: 0.42,      // ...and straightens curl to 42%
    restitution: 0.93,    // stone-on-stone bounciness (granite is lively)
    minSpeed: 120, maxSpeed: 485,
    ends: 4, stonesPerEnd: 6,
    fgzShots: 4           // free-guard-zone protection: first 4 stones
  };

  // ---- deterministic RNG (mulberry32) + gaussian -------------------------
  function rng(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(rand) { // Box-Muller, mean 0 sd 1
    var u = Math.max(1e-9, rand()), v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  // ---- stones ------------------------------------------------------------
  var nextId = 1;
  function stone(team, x, y) {
    return { id: nextId++, team: team, x: x, y: y, vx: 0, vy: 0,
             spin: 0, moving: false, hitAny: false, delivered: false,
             trail: [] };
  }
  function cloneStones(list) {
    return list.map(function (s) {
      return { id: s.id, team: s.team, x: s.x, y: s.y, vx: 0, vy: 0,
               spin: s.spin || 0, moving: false, hitAny: !!s.hitAny,
               delivered: !!s.delivered, trail: [] };
    });
  }
  function speedOf(s) { return Math.hypot(s.vx, s.vy); }
  function distToButton(s) {
    return Math.hypot(s.x - C.button.x, s.y - C.button.y);
  }
  function inHouse(s) { return distToButton(s) <= C.houseR + C.stoneR; }
  function inFGZ(s) { // between far hog and tee line, outside the house
    return s.x > C.hogFar && s.x < C.teeX && !inHouse(s) &&
           s.y > C.sheet.y0 && s.y < C.sheet.y1;
  }
  function speedForPower(p) { return C.minSpeed + (C.maxSpeed - C.minSpeed) * p; }
  function powerForSpeed(v) {
    return Math.max(0, Math.min(1, (v - C.minSpeed) / (C.maxSpeed - C.minSpeed)));
  }
  // Speed that stops dead after travelling `d` px on clean ice.
  function drawSpeed(d) { return Math.sqrt(2 * C.friction * Math.max(0, d)); }

  // ---- physics -----------------------------------------------------------
  // One fixed step. sweep = {id, amount 0..1} for the stone being swept.
  // Returns collision events [{a, b, impact}] for sound / banners.
  function step(stones, dt, sweep) {
    var events = [], i, j, s;
    for (i = 0; i < stones.length; i++) {
      s = stones[i];
      var sp = speedOf(s);
      if (sp <= 0) { s.moving = false; continue; }
      s.moving = true;
      var swept = sweep && sweep.id === s.id ? sweep.amount : 0;
      var fric = C.friction * (1 - swept * (1 - C.sweepFriction));
      // Curl: lateral acceleration grows as the stone slows (the classic
      // late break). Spin +1 curls toward +y (down-screen, clockwise).
      var curlA = s.spin * (3.4 + 8.6 * Math.max(0, 1 - sp / 430)) *
                  (1 - swept * (1 - C.sweepCurl));
      var ux = s.vx / sp, uy = s.vy / sp;
      s.vx += (-uy * curlA) * dt;
      s.vy += (ux * curlA) * dt;
      var nsp = Math.max(0, sp - fric * dt);
      if (nsp === 0) { s.vx = 0; s.vy = 0; s.moving = false; }
      else { var k = nsp / speedOf(s); s.vx *= k; s.vy *= k; }
      s.x += s.vx * dt; s.y += s.vy * dt;
    }
    // Elastic collisions, equal mass: exchange normal velocity components.
    for (i = 0; i < stones.length; i++) for (j = i + 1; j < stones.length; j++) {
      var a = stones[i], b = stones[j];
      var dx = b.x - a.x, dy = b.y - a.y;
      var d2 = dx * dx + dy * dy, min = C.stoneR * 2;
      if (d2 >= min * min || d2 === 0) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
      var push = (min - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      var rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rvn < 0) {
        var imp = -(1 + C.restitution) / 2 * rvn;
        a.vx -= imp * nx; a.vy -= imp * ny;
        b.vx += imp * nx; b.vy += imp * ny;
        a.hitAny = b.hitAny = true;
        // A struck stone picks up a whisper of the shooter's turn.
        b.spin = a.spin * 0.35; a.spin *= 0.55;
        events.push({ a: a.id, b: b.id, impact: -rvn });
      }
    }
    return events;
  }
  function anyMoving(stones) {
    return stones.some(function (s) { return speedOf(s) > 0.5; });
  }
  // Remove stones that left play. Returns removed stones.
  function cullOut(stones) {
    var removed = [];
    for (var i = stones.length - 1; i >= 0; i--) {
      var s = stones[i];
      var out = s.x - C.stoneR > C.backLine ||
                s.y < C.sheet.y0 + 4 || s.y > C.sheet.y1 - 4 ||
                s.x + C.stoneR < C.sheet.x0;
      if (out) { removed.push(s); stones.splice(i, 1); }
    }
    return removed;
  }
  // Hog-line rule: the delivered stone must fully cross the far hog line
  // unless it struck another stone. Returns true if it was removed.
  function applyHogRule(stones, deliveredId) {
    for (var i = 0; i < stones.length; i++) {
      var s = stones[i];
      if (s.id !== deliveredId) continue;
      if (!s.hitAny && s.x - C.stoneR <= C.hogFar) {
        stones.splice(i, 1); return true;
      }
      return false;
    }
    return false;
  }
  // Free guard zone: among the first fgzShots stones of an end, an
  // opponent guard in the FGZ may not be removed. On violation the guard
  // (and everything else) is restored and the delivered stone is removed.
  function applyFGZ(before, after, deliveredId, shotNumber, shooterTeam) {
    if (shotNumber > C.fgzShots) return { violation: false, stones: after };
    var shooter = null, i;
    for (i = 0; i < after.length; i++)
      if (after[i].id === deliveredId) shooter = after[i];
    var team = shooterTeam || (shooter ? shooter.team : null);
    if (team === null) return { violation: false, stones: after };
    for (i = 0; i < before.length; i++) {
      var g = before[i];
      if (g.team === team || !inFGZ(g)) continue;
      var now = null;
      for (var j = 0; j < after.length; j++)
        if (after[j].id === g.id) now = after[j];
      if (!now || !inFGZ(now)) {
        var restored = cloneStones(before);
        return { violation: true, guardId: g.id, stones: restored };
      }
    }
    return { violation: false, stones: after };
  }

  // ---- scoring / match flow ---------------------------------------------
  // Only one team scores: count its house stones closer than the
  // opponent's best house stone.
  function scoreEnd(stones) {
    var inH = stones.filter(inHouse).map(function (s) {
      return { team: s.team, d: distToButton(s), id: s.id };
    }).sort(function (p, q) { return p.d - q.d; });
    if (!inH.length) return { team: null, points: 0, counting: [] };
    var team = inH[0].team, oppBest = Infinity, counting = [];
    inH.forEach(function (e) {
      if (e.team !== team && e.d < oppBest) oppBest = e.d;
    });
    inH.forEach(function (e) {
      if (e.team === team && e.d < oppBest) counting.push(e.id);
    });
    return { team: team, points: counting.length, counting: counting };
  }
  function shotRock(stones) { // closest stone to the button, or null
    var best = null, bd = Infinity;
    stones.forEach(function (s) {
      if (!inHouse(s)) return;
      var d = distToButton(s);
      if (d < bd) { bd = d; best = s; }
    });
    return best;
  }
  // Throwing order for an end: non-hammer team first, alternating,
  // hammer team throws last.
  function throwOrder(hammerTeam) {
    var first = hammerTeam === 'red' ? 'yellow' : 'red', order = [];
    for (var i = 0; i < C.stonesPerEnd; i++) {
      order.push(first); order.push(hammerTeam);
    }
    return order;
  }
  // Hammer next end: scoring team gives it up; a blank end keeps it.
  function nextHammer(hammerTeam, scoredTeam) {
    if (!scoredTeam) return hammerTeam;
    return scoredTeam === 'red' ? 'yellow' : 'red';
  }

  // ---- shot simulation + aiming solver -----------------------------------
  // Simulate a lone stone (no collisions). Returns landing point + path.
  function simulate(angle, power, spin, sweepAmount) {
    var s = stone('red', C.hackX, C.centerY);
    var v = speedForPower(power);
    s.vx = Math.cos(angle) * v; s.vy = Math.sin(angle) * v; s.spin = spin;
    var path = [{ x: s.x, y: s.y }], dt = 1 / 120, t = 0;
    var arr = [s];
    while (speedOf(s) > 0 && t < 12) {
      step(arr, dt, sweepAmount ? { id: s.id, amount: sweepAmount } : null);
      t += dt;
      if (path.length === 0 || Math.hypot(s.x - path[path.length - 1].x,
          s.y - path[path.length - 1].y) > 26) path.push({ x: s.x, y: s.y });
      if (s.x - C.stoneR > C.backLine || s.y < C.sheet.y0 || s.y > C.sheet.y1) break;
    }
    path.push({ x: s.x, y: s.y });
    return { x: s.x, y: s.y, path: path, time: t };
  }
  // Find angle+power that lands on (tx,ty) with the given spin. extraV is
  // added speed (takeout weight). Brute-force angle scan + refinement,
  // using the real physics, so curl is compensated exactly.
  function aimAt(tx, ty, spin, extraV) {
    var dist = Math.hypot(tx - C.hackX, ty - C.centerY);
    var power = powerForSpeed(drawSpeed(dist) + (extraV || 0));
    var base = Math.atan2(ty - C.centerY, tx - C.hackX);
    var best = null, lo = base - 0.14, hi = base + 0.14, round, i;
    for (round = 0; round < 3; round++) {
      for (i = 0; i <= 28; i++) {
        var ang = lo + (hi - lo) * i / 28;
        var land = simulate(ang, power, spin, 0);
        var err = Math.hypot(land.x - tx, land.y - ty);
        if (!best || err < best.err) best = { angle: ang, err: err, land: land };
      }
      var span = (hi - lo) / 28;
      lo = best.angle - span; hi = best.angle + span;
    }
    return { angle: best.angle, power: power, err: best.err, land: best.land };
  }

  // ---- AI ----------------------------------------------------------------
  var DIFFICULTY = {
    club:     { label: 'CLUB',     angleSd: 0.0105, powerSd: 0.030, takeout: 0.45 },
    pro:      { label: 'PRO',      angleSd: 0.0062, powerSd: 0.018, takeout: 0.75 },
    champion: { label: 'CHAMPION', angleSd: 0.0034, powerSd: 0.010, takeout: 0.95 }
  };
  // state: {stones, team, shotIndex (0-based in end), hammer, scoreDiff
  // (ai - player), end (1-based), difficulty, rand}
  function chooseShot(state) {
    var team = state.team, opp = team === 'red' ? 'yellow' : 'red';
    var diff = DIFFICULTY[state.difficulty] || DIFFICULTY.pro;
    var rand = state.rand;
    var total = C.stonesPerEnd * 2;
    var mineLeft = 0, i;
    var order = throwOrder(state.hammer);
    for (i = state.shotIndex; i < total; i++) if (order[i] === team) mineLeft++;
    var lastStone = state.shotIndex === total - 1;
    var rock = shotRock(state.stones);
    var score = scoreEnd(state.stones);
    var myCount = score.team === team ? score.points : 0;
    var oppCount = score.team === opp ? score.points : 0;
    var guardsMine = state.stones.filter(function (s) {
      return s.team === team && inFGZ(s);
    });
    var spin = rand() < 0.5 ? -0.75 : 0.75;
    var plan = null;

    function draw(tx, ty, label) {
      var a = aimAt(tx, ty, spin, 0);
      return { type: 'draw', label: label, angle: a.angle, power: a.power,
               spin: spin, tx: tx, ty: ty };
    }
    function takeout(target, label) {
      var a = aimAt(target.x, target.y, spin * 0.4, 95);
      return { type: 'takeout', label: label, angle: a.angle, power: a.power,
               spin: spin * 0.4, tx: target.x, ty: target.y, targetId: target.id };
    }
    function guard(ty, label) {
      var a = aimAt(C.hogFar + 40, ty, spin, 0);
      return { type: 'guard', label: label, angle: a.angle, power: a.power,
               spin: spin, tx: C.hogFar + 40, ty: ty };
    }

    if (rock && rock.team === opp && oppCount >= 1) {
      // Opponent is counting. Peel the shot rock unless it is buried
      // behind a guard on the centre line and it is early.
      var buried = state.stones.some(function (s) {
        return s.team === opp && inFGZ(s) &&
               Math.abs(s.y - rock.y) < C.stoneR * 1.6 && s.x < rock.x;
      });
      var wantTakeout = lastStone || oppCount >= 2 || mineLeft <= 2 ||
                        rand() < diff.takeout;
      if (wantTakeout && !buried) plan = takeout(rock, 'TAKEOUT');
      else if (buried) plan = draw(C.button.x - 6,
        C.centerY + (rock.y > C.centerY ? -64 : 64), 'DRAW AROUND');
      else plan = draw(C.button.x - 34,
        C.centerY + (rand() < 0.5 ? -46 : 46), 'DRAW');
    } else if (rock && rock.team === team && myCount >= 1) {
      if (lastStone) plan = guard(C.centerY + (rand() < 0.5 ? -30 : 30), 'GUARD');
      else if (guardsMine.length === 0 && state.shotIndex < total - 4 &&
               rand() < 0.72) {
        plan = guard(rock.y + (rand() < 0.5 ? -12 : 12), 'GUARD');
      } else {
        plan = draw(C.button.x - 20,
          C.centerY + (rand() < 0.5 ? -58 : 58), 'DRAW');
      }
    } else if (state.shotIndex === 0) {
      // Opening stone: centre guard with hammer, corner guard without.
      plan = state.hammer === team
        ? guard(C.centerY + (rand() < 0.5 ? -26 : 26), 'GUARD')
        : draw(C.button.x - 66, C.centerY + (rand() < 0.5 ? -72 : 72), 'DRAW');
    } else if (lastStone) {
      plan = draw(C.button.x - 4, C.centerY, 'DRAW TO THE BUTTON');
    } else if (rand() < 0.3 && guardsMine.length === 0) {
      plan = guard(C.centerY + (rand() < 0.5 ? -44 : 44), 'GUARD');
    } else {
      plan = draw(C.button.x - 26 + rand() * 30,
                  C.centerY + (rand() - 0.5) * 110, 'DRAW');
    }

    // Calibrated execution error by difficulty.
    plan.angle += gauss(rand) * diff.angleSd;
    plan.power = Math.max(0.05, Math.min(1, plan.power + gauss(rand) * diff.powerSd));
    return plan;
  }

  var api = {
    C: C, rng: rng, gauss: gauss, stone: stone, cloneStones: cloneStones,
    speedOf: speedOf, distToButton: distToButton, inHouse: inHouse,
    inFGZ: inFGZ, speedForPower: speedForPower, powerForSpeed: powerForSpeed,
    drawSpeed: drawSpeed, step: step, anyMoving: anyMoving,
    cullOut: cullOut, applyHogRule: applyHogRule, applyFGZ: applyFGZ,
    scoreEnd: scoreEnd, shotRock: shotRock, throwOrder: throwOrder,
    nextHammer: nextHammer, simulate: simulate, aimAt: aimAt,
    DIFFICULTY: DIFFICULTY, chooseShot: chooseShot
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CurlingEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
