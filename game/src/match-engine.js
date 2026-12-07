// Match engine: the whole simulation step. It builds the squads, runs the
// clock, moves every player, fires passes, shots and presses, settles
// tackles and pickups, scores goals, and drives the title -> kickoff ->
// playing -> goal -> fulltime flow. The renderer only ever reads this match;
// it never changes it.

import { BODY, FIELD, FORMATIONS, MATCH, CLUBS } from './config.js';
import { newBall, kickLob, kickPass, kickShot, placeBallAtCentre, advanceBall } from './ball-physics.js';
import { createRng } from './random.js';
import { pickPassReceiver, runKeeperAi, runOutfieldAi } from './tactics-ai.js';

const SIDES = ['home', 'away'];

function zeroedTallies() {
  const tallies = {};
  for (const side of SIDES) tallies[side] = 0;
  return tallies;
}

function makePlayer(slot, teamKey) {
  const athlete = {
    id: teamKey + '-' + slot.num,
    team: teamKey,
    num: slot.num,
    name: slot.name,
    role: slot.role,
    homeX: slot.homeX,
    homeY: slot.homeY,
    x: FIELD.left + slot.homeX * FIELD.width,
    y: FIELD.top + slot.homeY * FIELD.height,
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
  };
  return athlete;
}

export function assembleSquad(teamKey) {
  return CLUBS[teamKey].roster.map((slot) => makePlayer(slot, teamKey));
}

export function newMatchState(seed = 17) {
  const rng = createRng(seed);
  const players = assembleSquad('home').concat(assembleSquad('away'));
  const match = {
    phase: 'title', // 'title' | 'kickoff' | 'playing' | 'goal' | 'fulltime'
    seed,
    rng,
    timeElapsed: 0,
    phaseTimer: 0,
    score: zeroedTallies(),
    stats: {
      shots: zeroedTallies(),
      onTarget: zeroedTallies(),
      passes: zeroedTallies(),
      passesCompleted: zeroedTallies(),
      possessionTicks: { home: 1, away: 1 },
    },
    players,
    ball: newBall(),
    controlledId: 'home-10',
    passTargetId: 'home-9',
    possessionTeam: 'home',
    tacticIndex: 0,
    teamPressEnergy: 100,
    teamPressActive: false,
    shotCharging: false,
    shotCharge: 0,
    aimPoint: { x: FIELD.right - 80, y: FIELD.centerY },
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
  return match;
}

// Where one player stands at kickoff. Nobody starts in the opponent's half
// except the kickoff forward, who stands on the centre spot.
function kickoffSpot(p, kickoffTeam) {
  const isHome = p.team === 'home';
  let nx = p.homeX;
  let ny = p.homeY;
  if (isHome && nx > 0.44) nx = 0.43;
  if (!isHome && nx < 0.56) nx = 0.57;
  if (p.role === 'FWD' && p.team === kickoffTeam) {
    nx = isHome ? 0.485 : 0.515;
    ny = 0.5;
  }
  return { x: FIELD.left + nx * FIELD.width, y: FIELD.top + ny * FIELD.height };
}

export function setKickoffPositions(match, kickoffTeam) {
  match.players.forEach((p) => {
    const spot = kickoffSpot(p, kickoffTeam);
    const isHome = p.team === 'home';
    p.x = spot.x;
    p.y = spot.y;
    p.vx = 0;
    p.vy = 0;
    p.facing = isHome ? 0 : Math.PI;
    p.tackleCooldown = 0;
    p.stealImmunity = p.role === 'FWD' && p.team === kickoffTeam ? 0.75 : 0;
    p.aiHoldTimer = 0;
    p.diveTimer = 0;
  });
  placeBallAtCentre(match.ball);
  const starter = match.players.find((p) => p.team === kickoffTeam && p.role === 'FWD') ?? match.players[0];
  match.ball.ownerId = starter.id;
  match.ball.lastTouchTeam = kickoffTeam;
  match.possessionTeam = kickoffTeam;
  if (kickoffTeam === 'home') match.controlledId = starter.id;
}

export function beginMatch(match, audio) {
  for (const side of SIDES) {
    match.score[side] = 0;
    match.stats.shots[side] = 0;
    match.stats.onTarget[side] = 0;
    match.stats.passes[side] = 0;
    match.stats.passesCompleted[side] = 0;
    match.stats.possessionTicks[side] = 1;
  }
  match.timeElapsed = 0;
  match.confetti = [];
  match.lastGoal = null;
  match.teamPressEnergy = 100;
  match.crowdExcitement = 0.32;
  match.players.forEach((p) => { p.stamina = 100; });
  setKickoffPositions(match, 'home');
  match.phase = 'kickoff';
  match.phaseTimer = MATCH.kickoffFreezeSec;
  match.commentary = 'SOLARIS FC KICK OFF UNDER THE FLOODLIGHTS';
  audio?.playWhistle('kickoff');
}

function oneConfettiPiece(match, originX, colors) {
  const angle = match.rng() * Math.PI * 2;
  const speed = 70 + match.rng() * 240;
  return {
    x: originX + (match.rng() - 0.5) * 140,
    y: FIELD.centerY + (match.rng() - 0.5) * 180,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed - 75,
    size: 4 + match.rng() * 5,
    rot: match.rng() * Math.PI * 2,
    vrot: (match.rng() - 0.5) * 10,
    color: colors[Math.floor(match.rng() * colors.length)],
    life: 2.2 + match.rng() * 1.4,
  };
}

function burstGoalConfetti(match, teamKey) {
  const colors = CLUBS[teamKey].crowdColors;
  const originX = teamKey === 'home' ? FIELD.right - 20 : FIELD.left + 20;
  const pieces = [];
  for (let i = 0; i < 85; i++) pieces.push(oneConfettiPiece(match, originX, colors));
  match.confetti = pieces;
}

function playPass(match, passer, target, isLob, audio) {
  // Lead the receiver a touch so the ball meets their run.
  const lead = target ? Math.min(0.45, Math.hypot(target.x - passer.x, target.y - passer.y) / 520) : 0;
  const destX = target ? target.x + target.vx * lead : passer.x + Math.cos(passer.facing) * 200;
  const destY = target ? target.y + target.vy * lead : passer.y + Math.sin(passer.facing) * 200;
  const runX = destX - passer.x;
  const runY = destY - passer.y;
  const runLen = Math.max(1, Math.hypot(runX, runY));
  const pace = isLob
    ? Math.min(520, Math.max(290, runLen * 1.18))
    : Math.min(590, Math.max(360, runLen * 1.45));
  const unitX = runX / runLen;
  const unitY = runY / runLen;

  if (isLob) kickLob(match.ball, passer, unitX, unitY, pace);
  else kickPass(match.ball, passer, unitX, unitY, pace);

  passer.tackleCooldown = 0.28;
  match.stats.passes[passer.team] += 1;
  match.pendingPassFromTeam = passer.team;
  if (passer.team === 'home' && target && target.role !== 'GK') {
    match.controlledId = target.id;
  }
  const verb = isLob ? 'LOFTS A THROUGH-BALL' : 'THREADS A PASS';
  const tail = target ? ' TO ' + target.name : '';
  match.commentary = passer.name + ' ' + verb + tail;
  audio?.playKick(isLob ? 0.62 : 0.45);
}

function takeShot(match, shooter, targetX, targetY, power, audio) {
  const runX = targetX - shooter.x;
  const runY = targetY - shooter.y;
  const runLen = Math.max(1, Math.hypot(runX, runY));
  // A tired shooter sprays the ball: stamina management is a real decision.
  const spread = shooter.stamina < BODY.lowStaminaThreshold ? 0.14 : 0.035;
  const shotAngle = Math.atan2(runY, runX) + (match.rng() - 0.5) * spread;
  const bend = (shooter.y < FIELD.centerY ? 1 : -1) * power * 0.55;

  kickShot(match.ball, shooter, Math.cos(shotAngle), Math.sin(shotAngle), power * shooter.shot, bend);
  shooter.tackleCooldown = 0.34;
  match.stats.shots[shooter.team] += 1;
  const onFrame = Math.abs(targetY - FIELD.centerY) <= FIELD.goalHalfH + 14;
  if (onFrame) match.stats.onTarget[shooter.team] += 1;
  match.pendingPassFromTeam = null;
  match.crowdExcitement = Math.min(1, match.crowdExcitement + 0.35);
  match.commentary = power > 0.68
    ? shooter.name + ' UNLEASHES A RISING ROCKET!'
    : shooter.name + ' STRIKES LOW TOWARD GOAL';
  audio?.playKick(0.75 + power * 0.25);
}

function cycleControlledPlayer(match) {
  const candidates = match.players.filter((p) => p.team === 'home' && p.role !== 'GK');
  candidates.sort((a, b) => {
    const da = (a.x - match.ball.x) ** 2 + (a.y - match.ball.y) ** 2;
    const db = (b.x - match.ball.x) ** 2 + (b.y - match.ball.y) ** 2;
    return da - db;
  });
  const pick = candidates.find((p) => p.id !== match.controlledId) ?? candidates[0];
  if (pick) match.controlledId = pick.id;
}

function advanceConfetti(match, step) {
  for (let i = match.confetti.length - 1; i >= 0; i--) {
    const c = match.confetti[i];
    c.x += c.vx * step;
    c.y += c.vy * step;
    c.vy += 170 * step;
    c.vx *= Math.pow(0.96, step * 60);
    c.rot += c.vrot * step;
    c.life -= step;
    if (c.life <= 0) match.confetti.splice(i, 1);
  }
}

// The keeper parries a rocket; everyone else takes the ball clean.
function tryCatchLooseBall(match, p, audio) {
  const ball = match.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (p.role === 'GK' && speed > 440 && ball.lastTouchTeam !== p.team) {
    ball.vx = -ball.vx * 0.48 + (p.team === 'home' ? 140 : -140);
    ball.vy = (match.rng() - 0.5) * 260;
    ball.vz = 140;
    ball.lastTouchTeam = p.team;
    p.tackleCooldown = 0.45;
    match.crowdExcitement = Math.min(1, match.crowdExcitement + 0.4);
    match.commentary = 'FINGERTIP PARRY BY ' + p.name + '!';
    audio?.playKick(0.7);
    return;
  }
  if (match.pendingPassFromTeam === p.team) {
    match.stats.passesCompleted[p.team] += 1;
  }
  match.pendingPassFromTeam = null;
  ball.ownerId = p.id;
  ball.lastTouchTeam = p.team;
  ball.lastTouchPlayerId = p.id;
  ball.z = 0;
  ball.vz = 0;
  ball.shotType = 'none';
  p.stealImmunity = 0.25;
  match.possessionTeam = p.team;
  if (p.team === 'home' && p.role !== 'GK') match.controlledId = p.id;
}

// Move one player for a step: pick the intent, spend or recover stamina,
// blend velocity toward the target, clamp to the pitch, update facing.
function advancePlayer(match, p, pad, step, queuedKicks) {
  p.tackleCooldown = Math.max(0, p.tackleCooldown - step);
  p.stealImmunity = Math.max(0, p.stealImmunity - step);
  p.diveTimer = Math.max(0, p.diveTimer - step);

  let intent;
  if (p.id === match.controlledId) {
    intent = { moveX: pad.move.x, moveY: pad.move.y, sprint: pad.sprint };
  } else if (p.role === 'GK') {
    intent = runKeeperAi(p, match, step, queuedKicks);
  } else {
    intent = runOutfieldAi(p, match, step, queuedKicks, match.rng);
  }

  const moving = Math.hypot(intent.moveX, intent.moveY) > 0.05;
  const sprinting = intent.sprint && moving && p.stamina > 3;
  if (sprinting) {
    p.stamina = Math.max(0, p.stamina - BODY.staminaDrainPerSec * step);
  } else {
    const regen = moving ? BODY.staminaRegenPerSec * 0.6 : BODY.staminaRegenPerSec;
    p.stamina = Math.min(100, p.stamina + regen * step);
  }

  const tired = p.stamina < BODY.lowStaminaThreshold;
  const tiredFactor = tired ? 0.78 + (p.stamina / BODY.lowStaminaThreshold) * 0.22 : 1.0;
  const topSpeed = (sprinting ? BODY.sprintSpeed : BODY.baseRunSpeed) * p.pace;
  let speed = topSpeed * tiredFactor;
  if (match.ball.ownerId === p.id) speed *= BODY.dribblePenalty;

  const blend = Math.min(1, step * 11);
  p.vx += (intent.moveX * speed - p.vx) * blend;
  p.vy += (intent.moveY * speed - p.vy) * blend;

  p.x = Math.max(FIELD.left + 12, Math.min(FIELD.right - 12, p.x + p.vx * step));
  p.y = Math.max(FIELD.top + 12, Math.min(FIELD.bottom - 12, p.y + p.vy * step));

  const vLen = Math.hypot(p.vx, p.vy);
  if (vLen > 12) {
    p.facing = Math.atan2(p.vy, p.vx);
    p.stride += vLen * step * 0.095;
  }
}

function separatePlayers(match) {
  // Soft separation so players never stack on one spot.
  const squad = match.players;
  for (let i = 0; i < squad.length; i++) {
    for (let j = i + 1; j < squad.length; j++) {
      const a = squad[i];
      const b = squad[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = BODY.playerRadius * 1.9;
      if (dist <= 0.001 || dist >= minDist) continue;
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

function resolveCarrier(match, audio) {
  // Ball carrier: stick the ball to the owner's boot, allow clean tackles.
  const ball = match.ball;
  const owner = match.players.find((p) => p.id === ball.ownerId);
  if (!owner) {
    ball.ownerId = null;
    return;
  }
  ball.x = owner.x + Math.cos(owner.facing) * BODY.dribbleOffset;
  ball.y = owner.y + Math.sin(owner.facing) * BODY.dribbleOffset;
  ball.z = 0;
  ball.vx = owner.vx;
  ball.vy = owner.vy;
  ball.vz = 0;
  match.possessionTeam = owner.team;
  match.stats.possessionTicks[owner.team] += 1;

  if (owner.stealImmunity > 0) return;
  for (const opp of match.players) {
    if (opp.team === owner.team || opp.tackleCooldown > 0) continue;
    const d = Math.hypot(opp.x - ball.x, opp.y - ball.y);
    if (d >= BODY.tackleRange) continue;
    ball.ownerId = opp.id;
    ball.lastTouchTeam = opp.team;
    ball.lastTouchPlayerId = opp.id;
    opp.stealImmunity = BODY.stealImmunitySec;
    owner.tackleCooldown = BODY.tackleCooldownSec;
    match.possessionTeam = opp.team;
    if (opp.team === 'home' && opp.role !== 'GK') match.controlledId = opp.id;
    match.commentary = opp.name + ' WINS POSSESSION WITH A CLEAN TACKLE';
    audio?.playKick(0.35);
    return;
  }
}

function resolveLooseBall(match, audio) {
  // Loose ball: first player in reach takes it; a keeper parries rockets.
  // A ball fresh off a boot cannot be caught yet (see ball.noCatch).
  const ball = match.ball;
  for (const p of match.players) {
    if (p.tackleCooldown > 0 || ball.noCatch > 0) continue;
    const reach = p.role === 'GK' ? 28 : 22;
    const maxCatchZ = p.role === 'GK' ? 42 : 24;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    if (d >= reach || ball.z > maxCatchZ) continue;
    tryCatchLooseBall(match, p, audio);
    return;
  }
}

function finishGoal(match, scoringTeam, audio) {
  match.score[scoringTeam] += 1;
  const ball = match.ball;
  const scorer = match.players.find((p) => p.id === ball.lastTouchPlayerId && p.team === scoringTeam)
    ?? match.players.find((p) => p.team === scoringTeam && p.role === 'FWD');
  const minute = Math.min(
    90,
    Math.max(1, Math.ceil((match.timeElapsed / MATCH.realDurationSec) * MATCH.displayMinutes)),
  );
  match.lastGoal = {
    team: scoringTeam,
    scorerName: scorer ? scorer.name : CLUBS[scoringTeam].code,
    scorerNum: scorer ? scorer.num : 9,
    minute,
  };
  if (scoringTeam === 'home') match.netRipple.right = 1.0;
  else match.netRipple.left = 1.0;
  match.phase = 'goal';
  match.phaseTimer = MATCH.goalCelebrationSec;
  match.crowdExcitement = 1.0;
  match.cameraShake = 1.0;
  match.commentary = 'GOAL! ' + match.lastGoal.scorerName + ' #' + match.lastGoal.scorerNum + ' (' + minute + "') FOR " + CLUBS[scoringTeam].name + '!';
  burstGoalConfetti(match, scoringTeam);
  audio?.playWhistle('goal');
  audio?.playCrowdRoar(1.0);
}

function playLiveBall(match, pad, step, audio) {
  // The match clock only runs while the ball is live.
  match.timeElapsed += step;
  if (match.timeElapsed >= MATCH.realDurationSec) {
    match.timeElapsed = MATCH.realDurationSec;
    match.phase = 'fulltime';
    match.ball.vx *= 0.2;
    match.ball.vy *= 0.2;
    match.crowdExcitement = 0.85;
    match.commentary = 'FULL TIME — FINAL WHISTLE!';
    audio?.playWhistle('fulltime');
    return;
  }

  // Team press is a shared energy pool: hold E/P only while defending.
  const pressing = pad.pressHold && match.possessionTeam !== 'home' && match.teamPressEnergy > 8;
  match.teamPressActive = pressing;
  if (pressing) {
    match.teamPressEnergy = Math.max(0, match.teamPressEnergy - BODY.pressDrainPerSec * step);
  } else {
    match.teamPressEnergy = Math.min(100, match.teamPressEnergy + 13 * step);
  }

  if (pad.switchPlayer && match.ball.ownerId !== match.controlledId) {
    cycleControlledPlayer(match);
  }

  const controlled = match.players.find((p) => p.id === match.controlledId) ?? match.players[3];
  const hasBall = match.ball.ownerId === controlled.id;

  // Aim follows the mouse once it has moved; otherwise the player's facing.
  const aimDx = pad.pointer.active ? pad.pointer.x - controlled.x : Math.cos(controlled.facing);
  const aimDy = pad.pointer.active ? pad.pointer.y - controlled.y : Math.sin(controlled.facing);
  if (pad.pointer.active) {
    match.aimPoint = { x: pad.pointer.x, y: pad.pointer.y };
  } else {
    match.aimPoint = {
      x: controlled.x + Math.cos(controlled.facing) * 140,
      y: controlled.y + Math.sin(controlled.facing) * 140,
    };
  }

  const homeSide = match.players.filter((p) => p.team === 'home');
  const awaySide = match.players.filter((p) => p.team === 'away');
  const bestTarget = pickPassReceiver(controlled, homeSide, awaySide, aimDx, aimDy);
  match.passTargetId = bestTarget ? bestTarget.id : null;

  match.shotCharging = hasBall && pad.shotCharging;
  match.shotCharge = hasBall ? pad.shotCharge : 0;

  if (hasBall) {
    if (pad.pass) {
      playPass(match, controlled, bestTarget, false, audio);
    } else if (pad.lob) {
      playPass(match, controlled, bestTarget, true, audio);
    } else if (pad.shotRelease !== null) {
      const usePointer = pad.pointer.active && pad.pointer.x > controlled.x + 20;
      const targetX = usePointer ? pad.pointer.x : FIELD.right;
      const targetY = pad.pointer.active
        ? Math.max(FIELD.centerY - FIELD.goalHalfH - 18, Math.min(FIELD.centerY + FIELD.goalHalfH + 18, pad.pointer.y))
        : FIELD.centerY + (controlled.y - FIELD.centerY) * 0.25;
      takeShot(match, controlled, targetX, targetY, pad.shotRelease, audio);
    }
  }

  // Move every player: the user drives one, the AI drives the other nine.
  const queuedKicks = [];
  for (const p of match.players) advancePlayer(match, p, pad, step, queuedKicks);
  separatePlayers(match);

  // AI kicks happen after movement, only if the actor still has the ball.
  for (const kick of queuedKicks) {
    if (match.ball.ownerId !== kick.player.id) continue;
    if (kick.type === 'pass') playPass(match, kick.player, kick.target, false, audio);
    if (kick.type === 'shot') takeShot(match, kick.player, kick.targetX, kick.targetY, kick.power, audio);
  }

  if (match.ball.ownerId !== null) resolveCarrier(match, audio);
  else resolveLooseBall(match, audio);

  const physEvents = advanceBall(match.ball, step);
  if (physEvents.hitPost) {
    match.cameraShake = 0.5;
    match.crowdExcitement = Math.min(1, match.crowdExcitement + 0.45);
    match.commentary = 'OFF THE WOODWORK! THE CROWD GASPS!';
    audio?.playPostClang();
    audio?.playCrowdRoar(0.65);
  }

  // The crowd leans in whenever the ball enters a penalty area.
  const nearBox = match.ball.x < FIELD.left + FIELD.penaltyDepth || match.ball.x > FIELD.right - FIELD.penaltyDepth;
  if (nearBox) match.crowdExcitement = Math.min(0.88, match.crowdExcitement + step * 0.35);
  audio?.setCrowdEnergy(match.crowdExcitement);

  if (physEvents.goalScoredBy) finishGoal(match, physEvents.goalScoredBy, audio);
}

export function advanceMatch(match, pad, step, audio) {
  if (pad.toggleMute) {
    match.soundMuted = audio?.toggleMute() ?? !match.soundMuted;
  }

  if (pad.cycleTactic) {
    match.tacticIndex = (match.tacticIndex + 1) % FORMATIONS.length;
    match.commentary = 'TACTIC SHIFT: ' + FORMATIONS[match.tacticIndex].label;
  }

  if (match.phase === 'title') {
    if (pad.startOrRestart) beginMatch(match, audio);
    return;
  }

  if (match.phase === 'fulltime') {
    advanceConfetti(match, step);
    if (pad.startOrRestart) beginMatch(match, audio);
    return;
  }

  match.netRipple.left = Math.max(0, match.netRipple.left - step * 1.4);
  match.netRipple.right = Math.max(0, match.netRipple.right - step * 1.4);
  match.cameraShake = Math.max(0, match.cameraShake - step * 2.8);
  match.crowdExcitement = Math.max(0.22, match.crowdExcitement - step * 0.18);
  advanceConfetti(match, step);

  if (match.phase === 'kickoff') {
    match.phaseTimer -= step;
    if (match.phaseTimer <= 0) match.phase = 'playing';
    return;
  }

  if (match.phase === 'goal') {
    match.phaseTimer -= step;
    advanceBall(match.ball, step);
    if (match.phaseTimer > 0) return;
    if (match.timeElapsed >= MATCH.realDurationSec) {
      match.phase = 'fulltime';
      audio?.playWhistle('fulltime');
    } else {
      const concededBy = match.lastGoal?.team === 'home' ? 'away' : 'home';
      setKickoffPositions(match, concededBy);
      match.phase = 'kickoff';
      match.phaseTimer = MATCH.kickoffFreezeSec;
    }
    return;
  }

  playLiveBall(match, pad, step, audio);
}
