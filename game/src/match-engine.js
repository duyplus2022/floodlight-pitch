// Match engine: the whole simulation step. Builds the squads, runs the clock,
// moves every player, fires passes/shots/presses, handles tackles and pickups,
// scores goals, and drives the title -> kickoff -> playing -> goal -> fulltime
// flow. The renderer only ever reads this state; it never changes it.

import { MATCH_CONFIG, PHYSICS, PITCH, TACTICS, TEAMS } from './config.js';
import { createBall, launchLob, launchPass, launchShot, resetBallAtCenter, stepBallPhysics } from './ball-physics.js';
import { createRng } from './random.js';
import { findBestPassTarget, updateGoalkeeperAi, updateOutfieldAi } from './tactics-ai.js';

export function buildTeamPlayers(teamKey) {
  const team = TEAMS[teamKey];
  return team.roster.map((slot) => ({
    id: `${teamKey}-${slot.num}`,
    team: teamKey,
    num: slot.num,
    name: slot.name,
    role: slot.role,
    homeX: slot.homeX,
    homeY: slot.homeY,
    x: PITCH.left + slot.homeX * PITCH.width,
    y: PITCH.top + slot.homeY * PITCH.height,
    vx: 0,
    vy: 0,
    facing: teamKey === 'home' ? 0 : Math.PI,
    stride: 0,
    pace: slot.pace,
    shot: slot.shot,
    pass: slot.pass,
    stamina: 100,
    tackleCooldown: 0,
    stealImmunity: 0,
    aiHoldTimer: 0,
    diveTimer: 0,
    diveDirY: 0,
  }));
}

export function createMatchState(seed = 17) {
  const rng = createRng(seed);
  const players = [...buildTeamPlayers('home'), ...buildTeamPlayers('away')];
  return {
    phase: 'title', // 'title' | 'kickoff' | 'playing' | 'goal' | 'fulltime'
    seed,
    rng,
    timeElapsed: 0,
    phaseTimer: 0,
    score: { home: 0, away: 0 },
    stats: {
      shots: { home: 0, away: 0 },
      onTarget: { home: 0, away: 0 },
      passes: { home: 0, away: 0 },
      passesCompleted: { home: 0, away: 0 },
      possessionTicks: { home: 1, away: 1 },
    },
    players,
    ball: createBall(),
    controlledId: 'home-10',
    passTargetId: 'home-9',
    possessionTeam: 'home',
    tacticIndex: 0,
    teamPressEnergy: 100,
    teamPressActive: false,
    shotCharging: false,
    shotCharge: 0,
    aimPoint: { x: PITCH.right - 80, y: PITCH.centerY },
    lastGoal: null,
    netRipple: { left: 0, right: 0 },
    crowdExcitement: 0.25,
    cameraShake: 0,
    confetti: [],
    kickoffTeam: 'home',
    pendingPassFromTeam: null,
    commentary: 'FLOODLIGHT CUP — KICKOFF READY',
    soundMuted: false,
  };
}

export function positionPlayersForKickoff(state, kickoffTeam) {
  for (const p of state.players) {
    const isHome = p.team === 'home';
    let rx = p.homeX;
    let ry = p.homeY;
    // Nobody starts in the opponent's half except the kickoff forward.
    if (isHome && rx > 0.44) rx = 0.43;
    if (!isHome && rx < 0.56) rx = 0.57;
    if (p.role === 'FWD' && p.team === kickoffTeam) {
      rx = isHome ? 0.485 : 0.515;
      ry = 0.5;
    }
    p.x = PITCH.left + rx * PITCH.width;
    p.y = PITCH.top + ry * PITCH.height;
    p.vx = 0;
    p.vy = 0;
    p.facing = isHome ? 0 : Math.PI;
    p.tackleCooldown = 0;
    p.stealImmunity = p.role === 'FWD' && p.team === kickoffTeam ? 0.75 : 0;
    p.aiHoldTimer = 0;
    p.diveTimer = 0;
  }
  resetBallAtCenter(state.ball);
  const starter = state.players.find((p) => p.team === kickoffTeam && p.role === 'FWD') ?? state.players[0];
  state.ball.ownerId = starter.id;
  state.ball.lastTouchTeam = kickoffTeam;
  state.possessionTeam = kickoffTeam;
  if (kickoffTeam === 'home') state.controlledId = starter.id;
}

export function startNewMatch(state, audio) {
  state.score.home = 0;
  state.score.away = 0;
  state.timeElapsed = 0;
  state.stats.shots.home = 0;
  state.stats.shots.away = 0;
  state.stats.onTarget.home = 0;
  state.stats.onTarget.away = 0;
  state.stats.passes.home = 0;
  state.stats.passes.away = 0;
  state.stats.passesCompleted.home = 0;
  state.stats.passesCompleted.away = 0;
  state.stats.possessionTicks.home = 1;
  state.stats.possessionTicks.away = 1;
  state.confetti = [];
  state.lastGoal = null;
  state.teamPressEnergy = 100;
  state.crowdExcitement = 0.32;
  for (const p of state.players) p.stamina = 100;
  positionPlayersForKickoff(state, 'home');
  state.phase = 'kickoff';
  state.phaseTimer = MATCH_CONFIG.kickoffFreezeSec;
  state.commentary = 'SOLARIS FC KICK OFF UNDER THE FLOODLIGHTS';
  audio?.playWhistle('kickoff');
}

function spawnGoalConfetti(state, teamKey) {
  const colors = TEAMS[teamKey].crowdColors;
  const originX = teamKey === 'home' ? PITCH.right - 20 : PITCH.left + 20;
  state.confetti = [];
  for (let i = 0; i < 85; i++) {
    const angle = state.rng() * Math.PI * 2;
    const speed = 70 + state.rng() * 240;
    state.confetti.push({
      x: originX + (state.rng() - 0.5) * 140,
      y: PITCH.centerY + (state.rng() - 0.5) * 180,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 75,
      size: 4 + state.rng() * 5,
      rot: state.rng() * Math.PI * 2,
      vrot: (state.rng() - 0.5) * 10,
      color: colors[Math.floor(state.rng() * colors.length)],
      life: 2.2 + state.rng() * 1.4,
    });
  }
}

function executePass(state, passer, target, isLob, audio) {
  // Lead the receiver slightly so the ball meets their run.
  const leadTime = target ? Math.min(0.45, Math.hypot(target.x - passer.x, target.y - passer.y) / 520) : 0;
  const destX = target ? target.x + target.vx * leadTime : passer.x + Math.cos(passer.facing) * 200;
  const destY = target ? target.y + target.vy * leadTime : passer.y + Math.sin(passer.facing) * 200;
  const dx = destX - passer.x;
  const dy = destY - passer.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const speed = isLob
    ? Math.min(520, Math.max(290, dist * 1.18))
    : Math.min(590, Math.max(360, dist * 1.45));

  if (isLob) launchLob(state.ball, passer, dx / dist, dy / dist, speed);
  else launchPass(state.ball, passer, dx / dist, dy / dist, speed);

  passer.tackleCooldown = 0.28;
  state.stats.passes[passer.team]++;
  state.pendingPassFromTeam = passer.team;
  if (passer.team === 'home' && target && target.role !== 'GK') {
    state.controlledId = target.id;
  }
  state.commentary = isLob
    ? `${passer.name} LOFTS A THROUGH-BALL${target ? ` TO ${target.name}` : ''}`
    : `${passer.name} THREADS A PASS${target ? ` TO ${target.name}` : ''}`;
  audio?.playKick(isLob ? 0.62 : 0.45);
}

function executeShot(state, shooter, targetX, targetY, power, audio) {
  const dx = targetX - shooter.x;
  const dy = targetY - shooter.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  // A tired shooter sprays the ball: stamina management is a real decision.
  const fatigueSpread = shooter.stamina < PHYSICS.lowStaminaThreshold
    ? (state.rng() - 0.5) * 0.14
    : (state.rng() - 0.5) * 0.035;
  const baseAngle = Math.atan2(dy, dx) + fatigueSpread;
  const curve = (shooter.y < PITCH.centerY ? 1 : -1) * power * 0.55;

  launchShot(state.ball, shooter, Math.cos(baseAngle), Math.sin(baseAngle), power * shooter.shot, curve);
  shooter.tackleCooldown = 0.34;
  state.stats.shots[shooter.team]++;
  if (Math.abs(targetY - PITCH.centerY) <= PITCH.goalHalfH + 14) {
    state.stats.onTarget[shooter.team]++;
  }
  state.pendingPassFromTeam = null;
  state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.35);
  state.commentary = power > 0.68
    ? `${shooter.name} UNLEASHES A RISING ROCKET!`
    : `${shooter.name} STRIKES LOW TOWARD GOAL`;
  audio?.playKick(0.75 + power * 0.25);
}

function switchControlledPlayer(state) {
  const homeOutfield = state.players.filter((p) => p.team === 'home' && p.role !== 'GK');
  homeOutfield.sort(
    (a, b) => Math.hypot(a.x - state.ball.x, a.y - state.ball.y) - Math.hypot(b.x - state.ball.x, b.y - state.ball.y),
  );
  const pick = homeOutfield.find((p) => p.id !== state.controlledId) ?? homeOutfield[0];
  if (pick) state.controlledId = pick.id;
}

function updateConfetti(state, dt) {
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const c = state.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 170 * dt;
    c.vx *= Math.pow(0.96, dt * 60);
    c.rot += c.vrot * dt;
    c.life -= dt;
    if (c.life <= 0) state.confetti.splice(i, 1);
  }
}

export function stepMatch(state, actions, dt, audio) {
  if (actions.toggleMute) {
    state.soundMuted = audio?.toggleMute() ?? !state.soundMuted;
  }

  if (actions.cycleTactic) {
    state.tacticIndex = (state.tacticIndex + 1) % TACTICS.length;
    state.commentary = `TACTIC SHIFT: ${TACTICS[state.tacticIndex].label}`;
  }

  if (state.phase === 'title') {
    if (actions.startOrRestart) startNewMatch(state, audio);
    return;
  }

  if (state.phase === 'fulltime') {
    updateConfetti(state, dt);
    if (actions.startOrRestart) startNewMatch(state, audio);
    return;
  }

  state.netRipple.left = Math.max(0, state.netRipple.left - dt * 1.4);
  state.netRipple.right = Math.max(0, state.netRipple.right - dt * 1.4);
  state.cameraShake = Math.max(0, state.cameraShake - dt * 2.8);
  state.crowdExcitement = Math.max(0.22, state.crowdExcitement - dt * 0.18);
  updateConfetti(state, dt);

  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) state.phase = 'playing';
    return;
  }

  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    stepBallPhysics(state.ball, dt);
    if (state.phaseTimer <= 0) {
      if (state.timeElapsed >= MATCH_CONFIG.realDurationSec) {
        state.phase = 'fulltime';
        audio?.playWhistle('fulltime');
      } else {
        const concedeTeam = state.lastGoal?.team === 'home' ? 'away' : 'home';
        positionPlayersForKickoff(state, concedeTeam);
        state.phase = 'kickoff';
        state.phaseTimer = MATCH_CONFIG.kickoffFreezeSec;
      }
    }
    return;
  }

  // The match clock only runs while the ball is live.
  state.timeElapsed += dt;
  if (state.timeElapsed >= MATCH_CONFIG.realDurationSec) {
    state.timeElapsed = MATCH_CONFIG.realDurationSec;
    state.phase = 'fulltime';
    state.ball.vx *= 0.2;
    state.ball.vy *= 0.2;
    state.crowdExcitement = 0.85;
    state.commentary = 'FULL TIME — FINAL WHISTLE!';
    audio?.playWhistle('fulltime');
    return;
  }

  // Team press is a shared energy pool: hold E/P only while defending.
  const wantsPress = actions.pressHold && state.possessionTeam !== 'home' && state.teamPressEnergy > 8;
  state.teamPressActive = wantsPress;
  if (wantsPress) {
    state.teamPressEnergy = Math.max(0, state.teamPressEnergy - PHYSICS.pressDrainPerSec * dt);
  } else {
    state.teamPressEnergy = Math.min(100, state.teamPressEnergy + 13 * dt);
  }

  if (actions.switchPlayer && state.ball.ownerId !== state.controlledId) {
    switchControlledPlayer(state);
  }

  const controlled = state.players.find((p) => p.id === state.controlledId) ?? state.players[3];
  const hasBall = state.ball.ownerId === controlled.id;

  // Aim follows the mouse when it has moved, otherwise the player's facing.
  const aimDx = actions.pointer.active ? actions.pointer.x - controlled.x : Math.cos(controlled.facing);
  const aimDy = actions.pointer.active ? actions.pointer.y - controlled.y : Math.sin(controlled.facing);
  state.aimPoint = actions.pointer.active
    ? { x: actions.pointer.x, y: actions.pointer.y }
    : { x: controlled.x + Math.cos(controlled.facing) * 140, y: controlled.y + Math.sin(controlled.facing) * 140 };

  const homeTeam = state.players.filter((p) => p.team === 'home');
  const awayTeam = state.players.filter((p) => p.team === 'away');
  const bestTarget = findBestPassTarget(controlled, homeTeam, awayTeam, aimDx, aimDy);
  state.passTargetId = bestTarget ? bestTarget.id : null;

  state.shotCharging = hasBall && actions.shotCharging;
  state.shotCharge = hasBall ? actions.shotCharge : 0;

  if (hasBall) {
    if (actions.pass) {
      executePass(state, controlled, bestTarget, false, audio);
    } else if (actions.lob) {
      executePass(state, controlled, bestTarget, true, audio);
    } else if (actions.shotRelease !== null) {
      const targetX = actions.pointer.active && actions.pointer.x > controlled.x + 20 ? actions.pointer.x : PITCH.right;
      const targetY = actions.pointer.active
        ? Math.max(PITCH.centerY - PITCH.goalHalfH - 18, Math.min(PITCH.centerY + PITCH.goalHalfH + 18, actions.pointer.y))
        : PITCH.centerY + (controlled.y - PITCH.centerY) * 0.25;
      executeShot(state, controlled, targetX, targetY, actions.shotRelease, audio);
    }
  }

  // Move every player: the user drives one, the AI drives the other nine.
  const aiActions = [];
  for (const p of state.players) {
    p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    p.stealImmunity = Math.max(0, p.stealImmunity - dt);
    p.diveTimer = Math.max(0, p.diveTimer - dt);

    let intent;
    if (p.id === state.controlledId) {
      intent = { moveX: actions.move.x, moveY: actions.move.y, sprint: actions.sprint };
    } else if (p.role === 'GK') {
      intent = updateGoalkeeperAi(p, state, dt, aiActions);
    } else {
      intent = updateOutfieldAi(p, state, dt, aiActions, state.rng);
    }

    const moving = Math.hypot(intent.moveX, intent.moveY) > 0.05;
    const canSprint = intent.sprint && moving && p.stamina > 3;
    if (canSprint) {
      p.stamina = Math.max(0, p.stamina - PHYSICS.staminaDrainPerSec * dt);
    } else {
      p.stamina = Math.min(100, p.stamina + (moving ? PHYSICS.staminaRegenPerSec * 0.6 : PHYSICS.staminaRegenPerSec) * dt);
    }

    const fatigueFactor = p.stamina < PHYSICS.lowStaminaThreshold
      ? 0.78 + (p.stamina / PHYSICS.lowStaminaThreshold) * 0.22
      : 1.0;
    let speed = (canSprint ? PHYSICS.sprintSpeed : PHYSICS.baseRunSpeed) * p.pace * fatigueFactor;
    if (state.ball.ownerId === p.id) speed *= PHYSICS.dribblePenalty;

    const targetVx = intent.moveX * speed;
    const targetVy = intent.moveY * speed;
    const accel = Math.min(1, dt * 11);
    p.vx += (targetVx - p.vx) * accel;
    p.vy += (targetVy - p.vy) * accel;

    p.x = Math.max(PITCH.left + 12, Math.min(PITCH.right - 12, p.x + p.vx * dt));
    p.y = Math.max(PITCH.top + 12, Math.min(PITCH.bottom - 12, p.y + p.vy * dt));

    const vLen = Math.hypot(p.vx, p.vy);
    if (vLen > 12) {
      p.facing = Math.atan2(p.vy, p.vx);
      p.stride += vLen * dt * 0.095;
    }
  }

  // Soft separation so players never stack on one spot.
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i];
      const b = state.players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = PHYSICS.playerRadius * 1.9;
      if (dist > 0.001 && dist < minDist) {
        const push = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // AI kicks happen after movement, only if the actor still has the ball.
  for (const act of aiActions) {
    if (state.ball.ownerId !== act.player.id) continue;
    if (act.type === 'pass') executePass(state, act.player, act.target, false, audio);
    if (act.type === 'shot') executeShot(state, act.player, act.targetX, act.targetY, act.power, audio);
  }

  // Ball carrier: stick the ball to the owner's boot, allow clean tackles.
  const ball = state.ball;
  if (ball.ownerId !== null) {
    const owner = state.players.find((p) => p.id === ball.ownerId);
    if (owner) {
      ball.x = owner.x + Math.cos(owner.facing) * PHYSICS.dribbleOffset;
      ball.y = owner.y + Math.sin(owner.facing) * PHYSICS.dribbleOffset;
      ball.z = 0;
      ball.vx = owner.vx;
      ball.vy = owner.vy;
      ball.vz = 0;
      state.possessionTeam = owner.team;
      state.stats.possessionTicks[owner.team]++;

      if (owner.stealImmunity <= 0) {
        for (const opp of state.players) {
          if (opp.team === owner.team || opp.tackleCooldown > 0) continue;
          const d = Math.hypot(opp.x - ball.x, opp.y - ball.y);
          if (d < PHYSICS.tackleRange) {
            ball.ownerId = opp.id;
            ball.lastTouchTeam = opp.team;
            ball.lastTouchPlayerId = opp.id;
            opp.stealImmunity = PHYSICS.stealImmunitySec;
            owner.tackleCooldown = PHYSICS.tackleCooldownSec;
            state.possessionTeam = opp.team;
            if (opp.team === 'home' && opp.role !== 'GK') state.controlledId = opp.id;
            state.commentary = `${opp.name} WINS POSSESSION WITH A CLEAN TACKLE`;
            audio?.playKick(0.35);
            break;
          }
        }
      }
    } else {
      ball.ownerId = null;
    }
  } else {
    // Loose ball: first player in reach takes it; a keeper parries rockets.
    // A ball fresh off a boot cannot be caught yet (see ball.noCatch).
    for (const p of state.players) {
      if (p.tackleCooldown > 0 || ball.noCatch > 0) continue;
      const reach = p.role === 'GK' ? 28 : 22;
      const maxCatchZ = p.role === 'GK' ? 42 : 24;
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < reach && ball.z <= maxCatchZ) {
        const speed = Math.hypot(ball.vx, ball.vy);
        if (p.role === 'GK' && speed > 440 && ball.lastTouchTeam !== p.team) {
          ball.vx = -ball.vx * 0.48 + (p.team === 'home' ? 140 : -140);
          ball.vy = (state.rng() - 0.5) * 260;
          ball.vz = 140;
          ball.lastTouchTeam = p.team;
          p.tackleCooldown = 0.45;
          state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.4);
          state.commentary = `FINGERTIP PARRY BY ${p.name}!`;
          audio?.playKick(0.7);
          break;
        }
        if (state.pendingPassFromTeam === p.team) {
          state.stats.passesCompleted[p.team]++;
        }
        state.pendingPassFromTeam = null;
        ball.ownerId = p.id;
        ball.lastTouchTeam = p.team;
        ball.lastTouchPlayerId = p.id;
        ball.z = 0;
        ball.vz = 0;
        ball.shotType = 'none';
        p.stealImmunity = 0.25;
        state.possessionTeam = p.team;
        if (p.team === 'home' && p.role !== 'GK') state.controlledId = p.id;
        break;
      }
    }
  }

  const physEvents = stepBallPhysics(ball, dt);
  if (physEvents.hitPost) {
    state.cameraShake = 0.5;
    state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.45);
    state.commentary = 'OFF THE WOODWORK! THE CROWD GASPS!';
    audio?.playPostClang();
    audio?.playCrowdRoar(0.65);
  }

  // The crowd leans in whenever the ball enters a penalty area.
  const nearBox = ball.x < PITCH.left + PITCH.penaltyDepth || ball.x > PITCH.right - PITCH.penaltyDepth;
  if (nearBox) state.crowdExcitement = Math.min(0.88, state.crowdExcitement + dt * 0.35);
  audio?.setCrowdEnergy(state.crowdExcitement);

  if (physEvents.goalScoredBy) {
    const scoringTeam = physEvents.goalScoredBy;
    state.score[scoringTeam]++;
    const scorer = state.players.find((p) => p.id === ball.lastTouchPlayerId && p.team === scoringTeam)
      ?? state.players.find((p) => p.team === scoringTeam && p.role === 'FWD');
    const minute = Math.min(
      90,
      Math.max(1, Math.ceil((state.timeElapsed / MATCH_CONFIG.realDurationSec) * MATCH_CONFIG.displayMinutes)),
    );
    state.lastGoal = {
      team: scoringTeam,
      scorerName: scorer ? scorer.name : TEAMS[scoringTeam].code,
      scorerNum: scorer ? scorer.num : 9,
      minute,
    };
    if (scoringTeam === 'home') state.netRipple.right = 1.0;
    else state.netRipple.left = 1.0;
    state.phase = 'goal';
    state.phaseTimer = MATCH_CONFIG.goalCelebrationSec;
    state.crowdExcitement = 1.0;
    state.cameraShake = 1.0;
    state.commentary = `GOAL! ${state.lastGoal.scorerName} #${state.lastGoal.scorerNum} (${minute}') FOR ${TEAMS[scoringTeam].name}!`;
    spawnGoalConfetti(state, scoringTeam);
    audio?.playWhistle('goal');
    audio?.playCrowdRoar(1.0);
  }
}
