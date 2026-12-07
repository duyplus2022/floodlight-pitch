// Deterministic screenshot scenarios: each one stages a fixed moment
// through the live match engine and returns the animation clock for that
// frame, so the shipped screenshots are real renders of the game's own code.
// Called from main.js when the page URL carries ?shot=<name>.

import { MATCH, FIELD, CLUBS } from './config.js';
import { kickPass, kickShot, advanceBall } from './ball-physics.js';
import { beginMatch } from './match-engine.js';

// Place one athlete at a pitch-fraction spot, facing `face` radians.
function putPlayer(m, s) {
  const pl = m.players.find((one) => one.id === s.id);
  if (!pl) return null;
  pl.x = FIELD.left + s.x * FIELD.width;
  pl.y = FIELD.top + s.y * FIELD.height;
  pl.facing = s.face;
  pl.stamina = s.stam ?? 85;
  pl.stride = s.x * 14 + s.y * 9;
  pl.diveTimer = s.dive ?? 0;
  pl.diveDirY = s.diveDir ?? 0;
  return pl;
}

// Fill the scoreboard and the match stats for a frozen moment.
function fillBoard(m, card) {
  m.score = { home: card.home, away: card.away };
  m.timeElapsed = (card.minute / 90) * MATCH.realDurationSec;
  m.stats.shots = { home: card.shots[0], away: card.shots[1] };
  m.stats.onTarget = { home: card.onTarget[0], away: card.onTarget[1] };
  m.stats.passes = { home: card.passes[0], away: card.passes[1] };
  m.stats.passesCompleted = { home: card.completed[0], away: card.completed[1] };
  m.stats.possessionTicks = { home: card.poss[0], away: card.poss[1] };
}

function burstConfetti(m, teamKey, count) {
  const colours = CLUBS[teamKey].crowdColors;
  m.confetti = [];
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const reach = 24 + (i % 7) * 18;
    m.confetti.push({
      x: FIELD.right - 12 + Math.cos(ang) * reach,
      y: FIELD.centerY - 24 + Math.sin(ang) * reach * 0.85,
      vx: 0,
      vy: 0,
      size: 5 + (i % 4),
      rot: i * 0.4,
      vrot: 0,
      color: colours[i % colours.length],
      life: 2,
    });
  }
}

export function applyShotScenario(m, shotName) {
  beginMatch(m, null);
  m.phase = 'playing';

  if (shotName === 'cover') {
    // Live broadcast moment: Solaris attacking into the Vanguard half at 1-1,
    // Maren shaping a move with a charged shot, Oren on the run.
    fillBoard(m, {
      home: 1,
      away: 1,
      minute: 64.3,
      shots: [7, 5],
      onTarget: [4, 3],
      passes: [28, 23],
      completed: [24, 19],
      poss: [56, 44],
    });
    m.crowdExcitement = 0.58;
    m.tacticIndex = 1; // HIGH PRESS

    putPlayer(m, { id: 'home-1', x: 0.06, y: 0.5, face: 0, stam: 96 });
    putPlayer(m, { id: 'home-4', x: 0.34, y: 0.52, face: 0.08, stam: 84 });
    putPlayer(m, { id: 'home-7', x: 0.61, y: 0.24, face: 0.22, stam: 74 });
    const maker = putPlayer(m, {
      id: 'home-10',
      x: 0.54,
      y: 0.62,
      face: -0.25,
      stam: 68,
    });
    putPlayer(m, { id: 'home-9', x: 0.77, y: 0.44, face: 0.05, stam: 64 });

    putPlayer(m, { id: 'away-1', x: 0.94, y: 0.49, face: Math.PI, stam: 95 });
    putPlayer(m, { id: 'away-3', x: 0.74, y: 0.56, face: Math.PI - 0.18, stam: 78 });
    putPlayer(m, { id: 'away-6', x: 0.62, y: 0.35, face: Math.PI + 0.15, stam: 72 });
    putPlayer(m, { id: 'away-8', x: 0.58, y: 0.71, face: Math.PI - 0.35, stam: 66 });
    putPlayer(m, { id: 'away-11', x: 0.42, y: 0.48, face: Math.PI, stam: 79 });

    m.controlledId = 'home-10';
    m.passTargetId = 'home-9';
    m.possessionTeam = 'home';
    m.ball.ownerId = maker.id;
    m.ball.x = maker.x + 19;
    m.ball.y = maker.y - 4;
    m.aimPoint = {
      x: FIELD.left + 0.77 * FIELD.width,
      y: FIELD.top + 0.44 * FIELD.height,
    };
    m.shotCharging = true;
    m.shotCharge = 0.64;
    m.commentary = 'MAREN #10 SHAPES THE MOVE — OREN #9 ON THE RUN';
    return 1.4;
  }

  if (shotName === 'pass') {
    // A diagonal pass travelling into Vega's overlapping run while Vanguard press.
    fillBoard(m, {
      home: 1,
      away: 1,
      minute: 71.2,
      shots: [8, 5],
      onTarget: [5, 3],
      passes: [34, 26],
      completed: [30, 21],
      poss: [58, 42],
    });
    m.crowdExcitement = 0.62;
    m.teamPressActive = true;
    m.teamPressEnergy = 66;

    putPlayer(m, { id: 'home-1', x: 0.06, y: 0.5, face: 0, stam: 95 });
    const from = putPlayer(m, {
      id: 'home-4',
      x: 0.37,
      y: 0.66,
      face: -0.52,
      stam: 76,
    });
    putPlayer(m, { id: 'home-7', x: 0.69, y: 0.25, face: 0.12, stam: 62 });
    putPlayer(m, { id: 'home-10', x: 0.52, y: 0.74, face: -0.35, stam: 58 });
    putPlayer(m, { id: 'home-9', x: 0.78, y: 0.48, face: 0.02, stam: 54 });

    putPlayer(m, { id: 'away-1', x: 0.94, y: 0.46, face: Math.PI, stam: 95 });
    putPlayer(m, { id: 'away-3', x: 0.76, y: 0.54, face: Math.PI - 0.1, stam: 70 });
    putPlayer(m, { id: 'away-6', x: 0.59, y: 0.37, face: 2.75, stam: 64 });
    putPlayer(m, { id: 'away-8', x: 0.45, y: 0.6, face: 2.85, stam: 52 });
    putPlayer(m, { id: 'away-11', x: 0.39, y: 0.43, face: 1.4, stam: 71 });

    m.controlledId = 'home-7';
    m.passTargetId = 'home-9';
    m.possessionTeam = 'home';
    m.ball.x = from.x + 14;
    m.ball.y = from.y - 10;
    kickPass(m.ball, from, 0.81, -0.58, 560);
    for (let i = 0; i < 18; i++) advanceBall(m.ball, 1 / 60);
    m.commentary = 'SATO THREADS A DIAGONAL PASS INTO VEGA #7';
    return 2.6;
  }

  if (shotName === 'goal') {
    // Rising top-corner rocket crossing the line past the diving keeper.
    fillBoard(m, {
      home: 2,
      away: 1,
      minute: 82.4,
      shots: [11, 6],
      onTarget: [7, 3],
      passes: [40, 31],
      completed: [35, 25],
      poss: [59, 41],
    });

    putPlayer(m, { id: 'home-1', x: 0.08, y: 0.5, face: 0, stam: 96 });
    putPlayer(m, { id: 'home-4', x: 0.46, y: 0.53, face: 0.04, stam: 72 });
    putPlayer(m, { id: 'home-7', x: 0.74, y: 0.25, face: 0.36, stam: 56 });
    putPlayer(m, { id: 'home-10', x: 0.71, y: 0.67, face: -0.32, stam: 48 });
    const finisher = putPlayer(m, {
      id: 'home-9',
      x: 0.8,
      y: 0.56,
      face: -0.34,
      stam: 42,
    });

    putPlayer(m, {
      id: 'away-1',
      x: 0.945,
      y: 0.46,
      face: Math.PI,
      stam: 90,
      dive: 0.35,
      diveDir: -1,
    });
    putPlayer(m, { id: 'away-3', x: 0.84, y: 0.58, face: -0.2, stam: 58 });
    putPlayer(m, { id: 'away-6', x: 0.76, y: 0.36, face: 0.15, stam: 61 });
    putPlayer(m, { id: 'away-8', x: 0.66, y: 0.65, face: -0.1, stam: 64 });
    putPlayer(m, { id: 'away-11', x: 0.51, y: 0.47, face: 0.05, stam: 74 });

    // Step a real rising shot forward so the ball is inside the rippling net.
    m.ball.x = finisher.x + 16;
    m.ball.y = finisher.y - 6;
    kickShot(m.ball, finisher, 0.994, -0.105, 0.78, -0.18);
    for (let i = 0; i < 20; i++) advanceBall(m.ball, 1 / 60);

    m.phase = 'goal';
    m.lastGoal = { team: 'home', scorerName: 'OREN', scorerNum: 9, minute: 83 };
    m.netRipple.right = 0.95;
    m.crowdExcitement = 1.0;
    m.controlledId = 'home-9';
    m.commentary = "GOAL! OREN #9 (83') RISING TOP-CORNER ROCKET!";
    burstConfetti(m, m.lastGoal.team, 64);
    return 4.2;
  }

  if (shotName === 'fulltime') {
    fillBoard(m, {
      home: 3,
      away: 1,
      minute: 90,
      shots: [13, 7],
      onTarget: [8, 4],
      passes: [46, 35],
      completed: [41, 27],
      poss: [61, 39],
    });
    m.phase = 'fulltime';
    m.crowdExcitement = 0.88;
    m.commentary = 'FULL TIME — SOLARIS FC WIN 3-1';
    return 6.0;
  }

  return 0;
}
