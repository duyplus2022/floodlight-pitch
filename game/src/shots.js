// Deterministic screenshot scenarios: each one sets up a fixed moment through
// the live match engine and returns the animation clock for that frame, so the
// shipped screenshots are real renders of the game's own code. Called from
// main.js when the page URL carries ?shot=<name>.

import { MATCH_CONFIG, PITCH, TEAMS } from './config.js';
import { launchPass, launchShot, stepBallPhysics } from './ball-physics.js';
import { startNewMatch } from './match-engine.js';

function placePlayer(state, id, normX, normY, facing, stamina = 85, diveTimer = 0, diveDirY = 0) {
  const p = state.players.find((pl) => pl.id === id);
  if (!p) return null;
  p.x = PITCH.left + normX * PITCH.width;
  p.y = PITCH.top + normY * PITCH.height;
  p.facing = facing;
  p.stamina = stamina;
  p.stride = normX * 14 + normY * 9;
  p.diveTimer = diveTimer;
  p.diveDirY = diveDirY;
  return p;
}

function setScoreboard(state, home, away, minute, shotsHome, shotsAway, onHome, onAway, passHome, passAway, compHome, compAway, possHome, possAway) {
  state.score = { home, away };
  state.timeElapsed = (minute / 90) * MATCH_CONFIG.realDurationSec;
  state.stats.shots = { home: shotsHome, away: shotsAway };
  state.stats.onTarget = { home: onHome, away: onAway };
  state.stats.passes = { home: passHome, away: passAway };
  state.stats.passesCompleted = { home: compHome, away: compAway };
  state.stats.possessionTicks = { home: possHome, away: possAway };
}

export function applyShotScenario(state, shotName) {
  startNewMatch(state, null);
  state.phase = 'playing';

  if (shotName === 'cover') {
    // Live broadcast moment: Solaris attacking into the Vanguard half at 1-1,
    // Maren shaping a move with a charged shot, Oren on the run.
    setScoreboard(state, 1, 1, 64.3, 7, 5, 4, 3, 28, 23, 24, 19, 56, 44);
    state.crowdExcitement = 0.58;
    state.tacticIndex = 1; // HIGH PRESS

    placePlayer(state, 'home-1', 0.06, 0.5, 0, 96);
    placePlayer(state, 'home-4', 0.34, 0.52, 0.08, 84);
    placePlayer(state, 'home-7', 0.61, 0.24, 0.22, 74);
    const maren = placePlayer(state, 'home-10', 0.54, 0.62, -0.25, 68);
    placePlayer(state, 'home-9', 0.77, 0.44, 0.05, 64);

    placePlayer(state, 'away-1', 0.94, 0.49, Math.PI, 95);
    placePlayer(state, 'away-3', 0.74, 0.56, Math.PI - 0.18, 78);
    placePlayer(state, 'away-6', 0.62, 0.35, Math.PI + 0.15, 72);
    placePlayer(state, 'away-8', 0.58, 0.71, Math.PI - 0.35, 66);
    placePlayer(state, 'away-11', 0.42, 0.48, Math.PI, 79);

    state.controlledId = 'home-10';
    state.passTargetId = 'home-9';
    state.possessionTeam = 'home';
    state.ball.ownerId = maren.id;
    state.ball.x = maren.x + 19;
    state.ball.y = maren.y - 4;
    state.aimPoint = { x: PITCH.left + 0.77 * PITCH.width, y: PITCH.top + 0.44 * PITCH.height };
    state.shotCharging = true;
    state.shotCharge = 0.64;
    state.commentary = 'MAREN #10 SHAPES THE MOVE — OREN #9 ON THE RUN';
    return 1.4;
  }

  if (shotName === 'pass') {
    // A diagonal pass travelling into Vega's overlapping run while Vanguard press.
    setScoreboard(state, 1, 1, 71.2, 8, 5, 5, 3, 34, 26, 30, 21, 58, 42);
    state.crowdExcitement = 0.62;
    state.teamPressActive = true;
    state.teamPressEnergy = 66;

    placePlayer(state, 'home-1', 0.06, 0.5, 0, 95);
    const sato = placePlayer(state, 'home-4', 0.37, 0.66, -0.52, 76);
    placePlayer(state, 'home-7', 0.69, 0.25, 0.12, 62);
    placePlayer(state, 'home-10', 0.52, 0.74, -0.35, 58);
    placePlayer(state, 'home-9', 0.78, 0.48, 0.02, 54);

    placePlayer(state, 'away-1', 0.94, 0.46, Math.PI, 95);
    placePlayer(state, 'away-3', 0.76, 0.54, Math.PI - 0.1, 70);
    placePlayer(state, 'away-6', 0.59, 0.37, 2.75, 64);
    placePlayer(state, 'away-8', 0.45, 0.6, 2.85, 52);
    placePlayer(state, 'away-11', 0.39, 0.43, 1.4, 71);

    state.controlledId = 'home-7';
    state.passTargetId = 'home-9';
    state.possessionTeam = 'home';
    state.ball.x = sato.x + 14;
    state.ball.y = sato.y - 10;
    launchPass(state.ball, sato, 0.81, -0.58, 560);
    for (let i = 0; i < 18; i++) stepBallPhysics(state.ball, 1 / 60);
    state.commentary = 'SATO THREADS A DIAGONAL PASS INTO VEGA #7';
    return 2.6;
  }

  if (shotName === 'goal') {
    // Rising top-corner rocket crossing the line past the diving keeper.
    setScoreboard(state, 2, 1, 82.4, 11, 6, 7, 3, 40, 31, 35, 25, 59, 41);

    placePlayer(state, 'home-1', 0.08, 0.5, 0, 96);
    placePlayer(state, 'home-4', 0.46, 0.53, 0.04, 72);
    placePlayer(state, 'home-7', 0.74, 0.25, 0.36, 56);
    placePlayer(state, 'home-10', 0.71, 0.67, -0.32, 48);
    const oren = placePlayer(state, 'home-9', 0.8, 0.56, -0.34, 42);

    placePlayer(state, 'away-1', 0.945, 0.46, Math.PI, 90, 0.35, -1);
    placePlayer(state, 'away-3', 0.84, 0.58, -0.2, 58);
    placePlayer(state, 'away-6', 0.76, 0.36, 0.15, 61);
    placePlayer(state, 'away-8', 0.66, 0.65, -0.1, 64);
    placePlayer(state, 'away-11', 0.51, 0.47, 0.05, 74);

    // Step a real rising shot forward so the ball is inside the rippling net.
    state.ball.x = oren.x + 16;
    state.ball.y = oren.y - 6;
    launchShot(state.ball, oren, 0.994, -0.105, 0.78, -0.18);
    for (let i = 0; i < 20; i++) stepBallPhysics(state.ball, 1 / 60);

    state.phase = 'goal';
    state.lastGoal = { team: 'home', scorerName: 'OREN', scorerNum: 9, minute: 83 };
    state.netRipple.right = 0.95;
    state.crowdExcitement = 1.0;
    state.controlledId = 'home-9';
    state.commentary = "GOAL! OREN #9 (83') RISING TOP-CORNER ROCKET!";
    state.confetti = [];
    const homePalette = TEAMS[goal.team === 'home' ? 'home' : 'away'].crowdColors;
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const dist = 24 + (i % 7) * 18;
      state.confetti.push({
        x: PITCH.right - 12 + Math.cos(a) * dist,
        y: PITCH.centerY - 24 + Math.sin(a) * dist * 0.85,
        vx: 0,
        vy: 0,
        size: 5 + (i % 4),
        rot: i * 0.4,
        vrot: 0,
        color: homePalette[i % homePalette.length],
        life: 2,
      });
    }
    return 4.2;
  }

  if (shotName === 'fulltime') {
    setScoreboard(state, 3, 1, 90, 13, 7, 8, 4, 46, 35, 41, 27, 61, 39);
    state.phase = 'fulltime';
    state.crowdExcitement = 0.88;
    state.commentary = 'FULL TIME — SOLARIS FC WIN 3-1';
    return 6.0;
  }

  return 0;
}
