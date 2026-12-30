// HAMMER HOUSE — Championship Curling: pure rules + physics engine.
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
             role: null, trail: [] };
  }
  function cloneStones(list) {
    return list.map(function (s) {
      return { id: s.id, team: s.team, x: s.x, y: s.y, vx: 0, vy: 0,
               spin: s.spin || 0, moving: false, hitAny: !!s.hitAny,
               delivered: !!s.delivered, role: s.role || null, trail: [] };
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
  function applyFGZ(before, after, deliveredId, shotNumber, shooterTeam, fgzShots) {
    if (shotNumber > (fgzShots || C.fgzShots))
      return { violation: false, stones: after };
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
  function throwOrder(hammerTeam, stonesPerEnd) {
    var first = hammerTeam === 'red' ? 'yellow' : 'red', order = [];
    for (var i = 0; i < (stonesPerEnd || C.stonesPerEnd); i++) {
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
    var diff = state.skip || DIFFICULTY[state.difficulty] || DIFFICULTY.pro;
    var rand = state.rand;
    var perEnd = state.stonesPerEnd || C.stonesPerEnd;
    var total = perEnd * 2;
    var mineLeft = 0, i;
    var order = throwOrder(state.hammer, perEnd);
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

  // ---- modes, rinks, skips ------------------------------------------------
  // Quick keeps the original 4x6; Classic and Championship play the full
  // 8-stones-per-team game with the modern five-rock free guard zone.
  var MODES = {
    quick:        { id: 'quick', label: 'QUICK', ends: 4, stones: 6,
                    fgzShots: 4, blurb: '4 ends · 6 stones' },
    classic:      { id: 'classic', label: 'CLASSIC', ends: 8, stones: 8,
                    fgzShots: 5, blurb: '8 ends · 8 stones' },
    championship: { id: 'championship', label: 'CHAMPIONSHIP', ends: 10,
                    stones: 8, fgzShots: 5, blurb: '10 ends · 160 stones' }
  };
  var RINKS = [
    { id: 'aurora', name: 'AURORA', tag: 'Northern lights over the sheet',
      bg0: '#06182c', bg1: '#0a3350', ice0: '#f2fbfd', ice1: '#cfeef5',
      board: '#0d3b63', accent: '#12b5a5', ring: '#1565d8', deco: 'aurora' },
    { id: 'harbour', name: 'HARBOUR', tag: 'Lantern-lit harbour ice',
      bg0: '#1c1430', bg1: '#3a2350', ice0: '#fdf6e9', ice1: '#f3dfc2',
      board: '#4a2c14', accent: '#ff9f1c', ring: '#0e7c86', deco: 'lanterns' },
    { id: 'velvet', name: 'VELVET', tag: 'Velvet hall, spotlight ice',
      bg0: '#24082e', bg1: '#47104a', ice0: '#fbf2fb', ice1: '#ecd7f2',
      board: '#3d0c3f', accent: '#e53888', ring: '#7b2d8b', deco: 'velvet' },
    { id: 'alpine', name: 'ALPINE', tag: 'Dawn over the high peaks',
      bg0: '#0e2a47', bg1: '#2c5f7c', ice0: '#ffffff', ice1: '#dceefb',
      board: '#274b63', accent: '#ffb703', ring: '#1b7fbf', deco: 'peaks' },
    { id: 'emerald', name: 'EMERALD', tag: 'Pine forest clearing',
      bg0: '#06231a', bg1: '#0d4030', ice0: '#f4fbf2', ice1: '#d9efdc',
      board: '#123f2a', accent: '#2fbf71', ring: '#12805c', deco: 'pines' },
    { id: 'neon', name: 'NEON', tag: 'Midnight neon arcade rink',
      bg0: '#0b0620', bg1: '#1d0b45', ice0: '#eef6ff', ice1: '#cfdcff',
      board: '#1a0f3d', accent: '#00e5ff', ring: '#d81b9a', deco: 'neon' }
  ];
  // Tournament ladder: beat a skip to unlock the next. Execution error
  // (angle/power sd) and takeout appetite rise up the ladder.
  var SKIPS = [
    { name: 'PIPPA “PEBBLE” QUINN', short: 'QUINN', rink: 'emerald',
      style: 'Cheerful club curler. Draws first, asks later.',
      angleSd: 0.0115, powerSd: 0.032, takeout: 0.35 },
    { name: 'BRUNO “BROOM” KELLER', short: 'KELLER', rink: 'alpine',
      style: 'Heavy sweeping, heavier takeouts.',
      angleSd: 0.0095, powerSd: 0.027, takeout: 0.55 },
    { name: 'MARA “LANTERN” VOSS', short: 'VOSS', rink: 'harbour',
      style: 'Harbour tactician. Guards everything she owns.',
      angleSd: 0.0080, powerSd: 0.023, takeout: 0.60 },
    { name: 'THEO “VELVET” MARCHAND', short: 'MARCHAND', rink: 'velvet',
      style: 'Silk draws around guards. Hates open houses.',
      angleSd: 0.0068, powerSd: 0.020, takeout: 0.65 },
    { name: 'INES “ALPINE” BRUNNER', short: 'BRUNNER', rink: 'alpine',
      style: 'Ice-reader. Rarely misses weight twice.',
      angleSd: 0.0056, powerSd: 0.016, takeout: 0.75 },
    { name: 'SOREN “AURORA” LINDQVIST', short: 'LINDQVIST', rink: 'aurora',
      style: 'Northern-lights calm, surgical hit-and-rolls.',
      angleSd: 0.0046, powerSd: 0.013, takeout: 0.85 },
    { name: 'YUKI “NEON” TANAKA', short: 'TANAKA', rink: 'neon',
      style: 'Arcade reflexes. Doubles are her party trick.',
      angleSd: 0.0037, powerSd: 0.011, takeout: 0.92 },
    { name: 'ASTRID “HAMMER” HALVORSEN', short: 'HALVORSEN', rink: 'aurora',
      style: 'The champion. Last stone, last word.',
      angleSd: 0.0028, powerSd: 0.008, takeout: 0.97 }
  ];

  // ---- shot-call advisor ---------------------------------------------------
  // The skip's call for the player: what to throw and why, with a target
  // the UI can snap the aim to. Pure read of the house.
  function shotCall(state) {
    var team = state.team || 'red', opp = team === 'red' ? 'yellow' : 'red';
    var perEnd = state.stonesPerEnd || C.stonesPerEnd;
    var total = perEnd * 2, shotIndex = state.shotIndex || 0;
    var lastStone = shotIndex === total - 1;
    var rock = shotRock(state.stones), score = scoreEnd(state.stones);
    var oppCount = score.team === opp ? score.points : 0;
    var myGuard = state.stones.some(function (s) {
      return s.team === team && inFGZ(s);
    });
    var call;
    if (!rock && shotIndex === 0) {
      call = state.hammer === team
        ? { call: 'CENTRE GUARD', type: 'guard', tx: C.hogFar + 40, ty: C.centerY,
            reason: 'You hold hammer — wall off the house first' }
        : { call: 'CORNER DRAW', type: 'draw', tx: C.button.x - 66,
            ty: C.centerY - 72, reason: 'No hammer — bite the 12-foot early' };
    } else if (rock && rock.team === opp) {
      var buried = state.stones.some(function (s) {
        return s.team === opp && inFGZ(s) &&
               Math.abs(s.y - rock.y) < C.stoneR * 1.6 && s.x < rock.x;
      });
      if (buried && !lastStone) {
        call = { call: 'DRAW AROUND', type: 'draw', tx: C.button.x - 6,
                 ty: C.centerY + (rock.y > C.centerY ? -62 : 62),
                 reason: 'Shot rock is buried — curl in beside it' };
      } else if (oppCount >= 2 || lastStone || shotIndex >= total - 4) {
        call = { call: 'TAKEOUT', type: 'takeout', tx: rock.x, ty: rock.y,
                 reason: oppCount >= 2 ? 'They count ' + oppCount + ' — clear the shot rock'
                                       : 'Remove their shot rock now' };
      } else {
        call = { call: 'FREEZE', type: 'freeze', tx: rock.x - C.stoneR * 2 - 4,
                 ty: rock.y, reason: 'Sit on their shot rock and steal the point' };
      }
    } else if (rock && rock.team === team) {
      if (!myGuard && !lastStone && shotIndex < total - 3) {
        call = { call: 'GUARD', type: 'guard', tx: C.hogFar + 40, ty: rock.y,
                 reason: 'You own shot rock — put a wall in front of it' };
      } else if (lastStone) {
        call = { call: 'DRAW FOR MORE', type: 'draw', tx: C.button.x - 24,
                 ty: C.centerY + (rock.y > C.centerY ? -54 : 54),
                 reason: 'Last stone — add a second counter' };
      } else {
        call = { call: 'DRAW', type: 'draw', tx: C.button.x - 26,
                 ty: C.centerY + (rock.y > C.centerY ? -56 : 56),
                 reason: 'Build the end — second stone in the house' };
      }
    } else if (lastStone) {
      call = { call: 'DRAW TO BUTTON', type: 'draw', tx: C.button.x - 4,
               ty: C.centerY, reason: 'Empty house, last stone — take the point' };
    } else {
      call = { call: 'DRAW', type: 'draw', tx: C.button.x - 30,
               ty: C.centerY + (shotIndex % 4 < 2 ? -48 : 48),
               reason: 'Get a stone counting in the house' };
    }
    var spin = call.ty >= C.centerY ? 0.75 : -0.75;
    var extra = call.type === 'takeout' ? 95 : 0;
    var a = aimAt(call.tx, call.ty, spin, extra);
    call.spin = spin; call.angle = a.angle; call.power = a.power;
    call.weight = call.type === 'takeout' ? 'TAKEOUT weight'
      : call.type === 'guard' ? 'GUARD weight' : 'DRAW weight';
    return call;
  }

  // ---- drills --------------------------------------------------------------
  // 12 one-stone challenges. setup stones are offsets from the button;
  // role marks what evaluation watches ('target', 'own', 'guard').
  var DRILLS = [
    { id: 'draw-button', name: 'DRAW TO THE BUTTON', goal: 'target',
      tx: 0, ty: 0, brief: 'Stop closest to the button. Sweep it home!',
      setup: [{ team: 'yellow', dx: 95, dy: 62, role: 'opp' }] },
    { id: 'centre-guard', name: 'CENTRE GUARD', goal: 'guard',
      tx: -174, ty: 0, brief: 'Park a guard on the centre line, in the FGZ.',
      setup: [{ team: 'red', dx: -14, dy: 0, role: 'own' }] },
    { id: 'corner-guard', name: 'CORNER GUARD', goal: 'guard',
      tx: -150, ty: 105, brief: 'Guard the corner of the house.',
      setup: [{ team: 'red', dx: -40, dy: 70, role: 'own' }] },
    { id: 'takeout', name: 'TAKEOUT', goal: 'remove',
      brief: 'Remove their shot rock. Staying in the house pays extra.',
      setup: [{ team: 'yellow', dx: -10, dy: 0, role: 'target' },
              { team: 'red', dx: 80, dy: -70, role: 'own' }] },
    { id: 'hit-roll', name: 'HIT & ROLL', goal: 'remove-stay',
      brief: 'Take out the shot rock AND roll your stone into the house.',
      setup: [{ team: 'yellow', dx: 30, dy: -42, role: 'target' }] },
    { id: 'freeze', name: 'FREEZE', goal: 'freeze',
      brief: 'Stop touching their shot rock — without moving it.',
      setup: [{ team: 'yellow', dx: -30, dy: 20, role: 'target' }] },
    { id: 'raise', name: 'RAISE', goal: 'raise',
      brief: 'Promote your guard into the house, closer than their rock.',
      setup: [{ team: 'red', dx: -185, dy: 0, role: 'own' },
              { team: 'yellow', dx: -25, dy: 0, role: 'target' }] },
    { id: 'double', name: 'DOUBLE TAKEOUT', goal: 'double',
      brief: 'One stone, two removals. Angle is everything.',
      setup: [{ team: 'yellow', dx: -55, dy: -35, role: 'target' },
              { team: 'yellow', dx: 45, dy: 30, role: 'target' }] },
    { id: 'draw-around', name: 'DRAW AROUND', goal: 'around',
      brief: 'Curl behind their guard and out-count the shot rock.',
      setup: [{ team: 'yellow', dx: -174, dy: 0, role: 'guard' },
              { team: 'yellow', dx: 42, dy: 38, role: 'target' }] },
    { id: 'peel', name: 'PEEL THE GUARD', goal: 'peel',
      brief: 'Blast their guard out of the way. Through is perfect.',
      setup: [{ team: 'yellow', dx: -174, dy: -10, role: 'target' },
              { team: 'yellow', dx: 0, dy: 0, role: 'opp' }] },
    { id: 'blank', name: 'BLANK THE END', goal: 'blank',
      brief: 'Remove their rock and roll out — keep the hammer, no score.',
      setup: [{ team: 'yellow', dx: -6, dy: 6, role: 'target' }] },
    { id: 'last-stone', name: 'LAST-STONE PRESSURE', goal: 'pressure',
      brief: 'They count 2. Last stone: steal the end back.',
      setup: [{ team: 'yellow', dx: -20, dy: -25, role: 'target' },
              { team: 'yellow', dx: 25, dy: 30, role: 'opp' },
              { team: 'red', dx: 80, dy: -60, role: 'own' }] }
  ];
  function drillStones(drill) {
    return drill.setup.map(function (p) {
      var s = stone(p.team, C.button.x + p.dx, C.button.y + p.dy);
      s.role = p.role; return s;
    });
  }
  function starsFor(points) {
    return points >= 85 ? 3 : points >= 60 ? 2 : points >= 35 ? 1 : 0;
  }
  // before/after: stone lists around the thrown stone (after = settled,
  // culled). Returns {points 0..100, stars, headline}.
  function evaluateDrill(drill, before, after, deliveredId) {
    var delivered = null, i;
    for (i = 0; i < after.length; i++)
      if (after[i].id === deliveredId) delivered = after[i];
    function byRole(list, role) {
      return list.filter(function (s) { return s.role === role; });
    }
    function stillThere(s) {
      return after.some(function (a) { return a.id === s.id; });
    }
    function finalOf(s) {
      for (var j = 0; j < after.length; j++)
        if (after[j].id === s.id) return after[j];
      return null;
    }
    var pts = 0, head = '';
    if (drill.goal === 'target' || drill.goal === 'guard') {
      var tx = C.button.x + drill.tx, ty = C.button.y + drill.ty;
      if (!delivered) { head = 'Stone lost — hogged or out!'; }
      else {
        var d = Math.hypot(delivered.x - tx, delivered.y - ty);
        pts = Math.max(0, Math.round(100 - d * 0.55));
        if (drill.goal === 'guard' && !inFGZ(delivered)) {
          pts = Math.min(pts, 25); head = 'Not in the free guard zone!';
        } else head = d <= 20 ? 'Dead on the mark!' :
          d <= 55 ? 'Close — ' + Math.round(d) + ' from the mark' :
                    Math.round(d) + ' away from the mark';
      }
    } else if (drill.goal === 'remove' || drill.goal === 'remove-stay' ||
               drill.goal === 'peel' || drill.goal === 'blank') {
      var gone = byRole(before, 'target').every(function (s) {
        var f = finalOf(s); return !f || !inHouse(f) && drill.goal !== 'peel' ||
               drill.goal === 'peel' && !f;
      });
      var stay = delivered && inHouse(delivered);
      if (!gone) { pts = 10; head = 'Target still standing!'; }
      else if (drill.goal === 'remove') {
        pts = stay ? 100 : 75;
        head = stay ? 'Takeout — and you stayed!' : 'Takeout! Shooter rolled out';
      } else if (drill.goal === 'remove-stay') {
        pts = stay ? 100 : 45;
        head = stay ? 'Hit & roll — textbook!' : 'Hit, but no roll into the house';
      } else if (drill.goal === 'peel') {
        pts = !delivered ? 100 : 80;
        head = !delivered ? 'Peeled clean through!' : 'Guard gone!';
      } else {
        pts = !stay ? 100 : 55;
        head = !stay ? 'Blank end — hammer kept!' : 'Removed, but you scored instead';
      }
    } else if (drill.goal === 'freeze') {
      var t = byRole(before, 'target')[0], tf = t && finalOf(t);
      if (!delivered || !tf) { pts = 5; head = 'You moved their rock!'; }
      else {
        var moved = Math.hypot(tf.x - t.x, tf.y - t.y);
        var gap = Math.hypot(delivered.x - tf.x, delivered.y - tf.y);
        pts = Math.max(0, Math.round(100 - Math.abs(gap - 32) * 1.1 - moved * 1.6));
        head = gap <= 44 && moved < 12 ? 'Frozen solid!' :
               'Gap of ' + Math.round(gap) + ' — snuggle closer';
      }
    } else if (drill.goal === 'raise') {
      var own = byRole(before, 'own')[0], of = own && finalOf(own);
      var oppRock = byRole(before, 'target')[0], orf = oppRock && finalOf(oppRock);
      if (!of || !inHouse(of)) { pts = 10; head = 'Your guard never reached the house'; }
      else if (!orf || distToButton(of) < distToButton(orf)) {
        pts = Math.max(70, Math.round(110 - distToButton(of) * 0.4));
        head = 'Raised in — you count!';
      } else { pts = 45; head = 'In the house, but still second shot'; }
    } else if (drill.goal === 'double') {
      var removed = byRole(before, 'target').filter(function (s) {
        var f = finalOf(s); return !f || !inHouse(f);
      }).length;
      pts = removed === 2 ? 100 : removed === 1 ? 45 : 5;
      head = removed === 2 ? 'DOUBLE! Both gone!' :
             removed === 1 ? 'Only one removed' : 'Both still standing';
    } else if (drill.goal === 'around') {
      var guardAlive = byRole(before, 'guard').every(stillThere);
      var rock2 = shotRock(after);
      if (delivered && rock2 && rock2.id === delivered.id) {
        pts = guardAlive ? 100 : 70;
        head = guardAlive ? 'Around the guard — shot rock!' : 'Shot rock, but guard moved';
      } else if (delivered && inHouse(delivered)) {
        pts = 45; head = 'In the house, but they still count';
      } else { pts = 10; head = 'Never reached the house'; }
    } else if (drill.goal === 'pressure') {
      var sc = scoreEnd(after);
      if (sc.team === 'red') {
        pts = sc.points >= 2 ? 100 : 85;
        head = 'You steal ' + sc.points + ' under pressure!';
      } else if (sc.team === 'yellow' && sc.points === 1) {
        pts = 40; head = 'Held them to 1 — damage limited';
      } else { pts = 5; head = 'They still count ' + sc.points; }
    }
    pts = Math.max(0, Math.min(100, pts));
    return { points: pts, stars: starsFor(pts), headline: head };
  }

  var api = {
    C: C, rng: rng, gauss: gauss, stone: stone, cloneStones: cloneStones,
    speedOf: speedOf, distToButton: distToButton, inHouse: inHouse,
    inFGZ: inFGZ, speedForPower: speedForPower, powerForSpeed: powerForSpeed,
    drawSpeed: drawSpeed, step: step, anyMoving: anyMoving,
    cullOut: cullOut, applyHogRule: applyHogRule, applyFGZ: applyFGZ,
    scoreEnd: scoreEnd, shotRock: shotRock, throwOrder: throwOrder,
    nextHammer: nextHammer, simulate: simulate, aimAt: aimAt,
    DIFFICULTY: DIFFICULTY, chooseShot: chooseShot,
    MODES: MODES, RINKS: RINKS, SKIPS: SKIPS, shotCall: shotCall,
    DRILLS: DRILLS, drillStones: drillStones, evaluateDrill: evaluateDrill,
    starsFor: starsFor
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.CurlingEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
