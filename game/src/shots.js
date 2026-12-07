// Deterministic screenshot scenarios: each one stages a fixed moment
// through the live match engine and returns the animation clock for that
// frame, so the shipped screenshots are real renders of the game's own code.
// Called from main.js when the page URL carries ?shot=<name>.

import { MATCH, FIELD, CLUBS } from './config.js';
import { kickPass, kickShot, advanceBall } from './ball-physics.js';
import { beginMatch } from './match-engine.js';

// Stage one player at a pitch-fraction spot, facing `face` radians.
function stagePlayer(match, spec) {
  const p = match.players.find((pl) => pl.id === spec.id);
  if (!p) return null;
  p.x = FIELD.left + spec.x * FIELD.width;
  p.y = FIELD.top + spec.y * FIELD.height;
  p.facing = spec.face;
  p.stamina = spec.stam ?? 85;
  p.stride = spec.x * 14 + spec.y * 9;
  p.diveTimer = spec.dive ?? 0;
  p.diveDirY = spec.diveDir ?? 0;
  return p;
}

// Fill the scoreboard and the match stats for a frozen moment.
function stageBoard(match, board) {
  match.score = { home: board.home, away: board.away };
  match.timeElapsed = (board.minute / 90) * MATCH.realDurationSec;
  match.stats.shots = { home: board.shots[0], away: board.shots[1] };
  match.stats.onTarget = { home: board.onTarget[0], away: board.onTarget[1] };
  match.stats.passes = { home: board.passes[0], away: board.passes[1] };
  match.stats.passesCompleted = { home: board.completed[0], away: board.completed[1] };
  match.stats.possessionTicks = { home: board.poss[0], away: board.poss[1] };
}

function burstConfettiAtGoal(match, teamKey, count) {
  const palette = CLUBS[teamKey].crowdColors;
  match.confetti = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const dist = 24 + (i % 7) * 18;
    match.confetti.push({
      x: FIELD.right - 12 + Math.cos(a) * dist,
      y: FIELD.centerY - 24 + Math.sin(a) * dist * 0.85,
      vx: 0,
      vy: 0,
      size: 5 + (i % 4),
      rot: i * 0.4,
      vrot: 0,
      color: palette[i % palette.length],
      life: 2,
    });
  }
}

export function applyShotScenario(match, shotName) {
  beginMatch(match, null);
  match.phase = 'playing';

  if (shotName === 'cover') {
    // Live broadcast moment: Solaris attacking into the Vanguard half at 1-1,
    // Maren shaping a move with a charged shot, Oren on the run.
    stageBoard(match, {
      home: 1, away: 1, minute: 64.3,
      shots: [7, 5], onTarget: [4, 3], passes: [28, 23], completed: [24, 19], poss: [56, 44],
    });
    match.crowdExcitement = 0.58;
    match.tacticIndex = 1; // HIGH PRESS

    stagePlayer(match, { id: 'home-1', x: 0.06, y: 0.5, face: 0, stam: 96 });
    stagePlayer(match, { id: 'home-4', x: 0.34, y: 0.52, face: 0.08, stam: 84 });
    stagePlayer(match, { id: 'home-7', x: 0.61, y: 0.24, face: 0.22, stam: 74 });
    const playmaker = stagePlayer(match, { id: 'home-10', x: 0.54, y: 0.62, face: -0.25, stam: 68 });
    stagePlayer(match, { id: 'home-9', x: 0.77, y: 0.44, face: 0.05, stam: 64 });

    stagePlayer(match, { id: 'away-1', x: 0.94, y: 0.49, face: Math.PI, stam: 95 });
    stagePlayer(match, { id: 'away-3', x: 0.74, y: 0.56, face: Math.PI - 0.18, stam: 78 });
    stagePlayer(match, { id: 'away-6', x: 0.62, y: 0.35, face: Math.PI + 0.15, stam: 72 });
    stagePlayer(match, { id: 'away-8', x: 0.58, y: 0.71, face: Math.PI - 0.35, stam: 66 });
    stagePlayer(match, { id: 'away-11', x: 0.42, y: 0.48, face: Math.PI, stam: 79 });

    match.controlledId = 'home-10';
    match.passTargetId = 'home-9';
    match.possessionTeam = 'home';
    match.ball.ownerId = playmaker.id;
    match.ball.x = playmaker.x + 19;
    match.ball.y = playmaker.y - 4;
    match.aimPoint = { x: FIELD.left + 0.77 * FIELD.width, y: FIELD.top + 0.44 * FIELD.height };
    match.shotCharging = true;
    match.shotCharge = 0.64;
    match.commentary = 'MAREN #10 SHAPES THE MOVE — OREN #9 ON THE RUN';
    return 1.4;
  }

  if (shotName === 'pass') {
    // A diagonal pass travelling into Vega's overlapping run while Vanguard press.
    stageBoard(match, {
      home: 1, away: 1, minute: 71.2,
      shots: [8, 5], onTarget: [5, 3], passes: [34, 26], completed: [30, 21], poss: [58, 42],
    });
    match.crowdExcitement = 0.62;
    match.teamPressActive = true;
    match.teamPressEnergy = 66;

    stagePlayer(match, { id: 'home-1', x: 0.06, y: 0.5, face: 0, stam: 95 });
    const passer = stagePlayer(match, { id: 'home-4', x: 0.37, y: 0.66, face: -0.52, stam: 76 });
    stagePlayer(match, { id: 'home-7', x: 0.69, y: 0.25, face: 0.12, stam: 62 });
    stagePlayer(match, { id: 'home-10', x: 0.52, y: 0.74, face: -0.35, stam: 58 });
    stagePlayer(match, { id: 'home-9', x: 0.78, y: 0.48, face: 0.02, stam: 54 });

    stagePlayer(match, { id: 'away-1', x: 0.94, y: 0.46, face: Math.PI, stam: 95 });
    stagePlayer(match, { id: 'away-3', x: 0.76, y: 0.54, face: Math.PI - 0.1, stam: 70 });
    stagePlayer(match, { id: 'away-6', x: 0.59, y: 0.37, face: 2.75, stam: 64 });
    stagePlayer(match, { id: 'away-8', x: 0.45, y: 0.6, face: 2.85, stam: 52 });
    stagePlayer(match, { id: 'away-11', x: 0.39, y: 0.43, face: 1.4, stam: 71 });

    match.controlledId = 'home-7';
    match.passTargetId = 'home-9';
    match.possessionTeam = 'home';
    match.ball.x = passer.x + 14;
    match.ball.y = passer.y - 10;
    kickPass(match.ball, passer, 0.81, -0.58, 560);
    for (let i = 0; i < 18; i++) advanceBall(match.ball, 1 / 60);
    match.commentary = 'SATO THREADS A DIAGONAL PASS INTO VEGA #7';
    return 2.6;
  }

  if (shotName === 'goal') {
    // Rising top-corner rocket crossing the line past the diving keeper.
    stageBoard(match, {
      home: 2, away: 1, minute: 82.4,
      shots: [11, 6], onTarget: [7, 3], passes: [40, 31], completed: [35, 25], poss: [59, 41],
    });

    stagePlayer(match, { id: 'home-1', x: 0.08, y: 0.5, face: 0, stam: 96 });
    stagePlayer(match, { id: 'home-4', x: 0.46, y: 0.53, face: 0.04, stam: 72 });
    stagePlayer(match, { id: 'home-7', x: 0.74, y: 0.25, face: 0.36, stam: 56 });
    stagePlayer(match, { id: 'home-10', x: 0.71, y: 0.67, face: -0.32, stam: 48 });
    const striker = stagePlayer(match, { id: 'home-9', x: 0.8, y: 0.56, face: -0.34, stam: 42 });

    stagePlayer(match, { id: 'away-1', x: 0.945, y: 0.46, face: Math.PI, stam: 90, dive: 0.35, diveDir: -1 });
    stagePlayer(match, { id: 'away-3', x: 0.84, y: 0.58, face: -0.2, stam: 58 });
    stagePlayer(match, { id: 'away-6', x: 0.76, y: 0.36, face: 0.15, stam: 61 });
    stagePlayer(match, { id: 'away-8', x: 0.66, y: 0.65, face: -0.1, stam: 64 });
    stagePlayer(match, { id: 'away-11', x: 0.51, y: 0.47, face: 0.05, stam: 74 });

    // Step a real rising shot forward so the ball is inside the rippling net.
    match.ball.x = striker.x + 16;
    match.ball.y = striker.y - 6;
    kickShot(match.ball, striker, 0.994, -0.105, 0.78, -0.18);
    for (let i = 0; i < 20; i++) advanceBall(match.ball, 1 / 60);

    match.phase = 'goal';
    match.lastGoal = { team: 'home', scorerName: 'OREN', scorerNum: 9, minute: 83 };
    match.netRipple.right = 0.95;
    match.crowdExcitement = 1.0;
    match.controlledId = 'home-9';
    match.commentary = "GOAL! OREN #9 (83') RISING TOP-CORNER ROCKET!";
    burstConfettiAtGoal(match, match.lastGoal.team, 64);
    return 4.2;
  }

  if (shotName === 'fulltime') {
    stageBoard(match, {
      home: 3, away: 1, minute: 90,
      shots: [13, 7], onTarget: [8, 4], passes: [46, 35], completed: [41, 27], poss: [61, 39],
    });
    match.phase = 'fulltime';
    match.crowdExcitement = 0.88;
    match.commentary = 'FULL TIME — SOLARIS FC WIN 3-1';
    return 6.0;
  }

  return 0;
}
