// Match engine: the whole simulation step. It builds the squads, runs the
// clock, moves every athlete, fires passes, shots and presses, settles
// tackles and pickups, scores goals, and drives the title -> kickoff ->
// playing -> goal -> fulltime flow. The renderer only ever reads this match;
// it never writes to it.

import { BODY, FIELD, FORMATIONS, MATCH, CLUBS } from './config.js';
import { newBall, kickLob, kickPass, kickShot, placeBallAtCentre, advanceBall } from './ball-physics.js';
import { createRng } from './random.js';
import { pickPassReceiver, runKeeperAi, runOutfieldAi } from './tactics-ai.js';

const SIDES = ['home', 'away'];

function blankTallies() {
  const tallies = {};
  for (let s = 0; s < SIDES.length; s++) tallies[SIDES[s]] = 0;
  return tallies;
}

function buildAthlete(slot, teamKey) {
  return {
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
}

export function assembleSquad(teamKey) {
  return CLUBS[teamKey].roster.map((slot) => buildAthlete(slot, teamKey));
}

export function newMatchState(seed = 17) {
  const rng = createRng(seed);
  const players = assembleSquad('home').concat(assembleSquad('away'));
  const m = {
    phase: 'title', // 'title' | 'kickoff' | 'playing' | 'goal' | 'fulltime'
    seed,
    rng,
    timeElapsed: 0,
    phaseTimer: 0,
    score: blankTallies(),
    stats: {
      shots: blankTallies(),
      onTarget: blankTallies(),
      passes: blankTallies(),
      passesCompleted: blankTallies(),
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
  return m;
}

// Where one athlete stands at kickoff. Nobody starts in the opponent's half
// except the kickoff forward, who stands on the centre spot.
function kickoffPlace(pl, kickoffTeam) {
  const home = pl.team === 'home';
  let nx = pl.homeX;
  let ny = pl.homeY;
  if (home && nx > 0.44) nx = 0.43;
  if (!home && nx < 0.56) nx = 0.57;
  if (pl.role === 'FWD' && pl.team === kickoffTeam) {
    nx = home ? 0.485 : 0.515;
    ny = 0.5;
  }
  return {
    x: FIELD.left + nx * FIELD.width,
    y: FIELD.top + ny * FIELD.height,
  };
}

export function setKickoffPositions(m, kickoffTeam) {
  for (const pl of m.players) {
    const spot = kickoffPlace(pl, kickoffTeam);
    const home = pl.team === 'home';
    pl.x = spot.x;
    pl.y = spot.y;
    pl.vx = 0;
    pl.vy = 0;
    pl.facing = home ? 0 : Math.PI;
    pl.tackleCooldown = 0;
    pl.stealImmunity = pl.role === 'FWD' && pl.team === kickoffTeam ? 0.75 : 0;
    pl.aiHoldTimer = 0;
    pl.diveTimer = 0;
  }
  placeBallAtCentre(m.ball);
  const starter = m.players.find((pl) => pl.team === kickoffTeam && pl.role === 'FWD') ?? m.players[0];
  m.ball.ownerId = starter.id;
  m.ball.lastTouchTeam = kickoffTeam;
  m.possessionTeam = kickoffTeam;
  if (kickoffTeam === 'home') m.controlledId = starter.id;
}

export function beginMatch(m, audio) {
  for (let s = 0; s < SIDES.length; s++) {
    const side = SIDES[s];
    m.score[side] = 0;
    m.stats.shots[side] = 0;
    m.stats.onTarget[side] = 0;
    m.stats.passes[side] = 0;
    m.stats.passesCompleted[side] = 0;
    m.stats.possessionTicks[side] = 1;
  }
  m.timeElapsed = 0;
  m.confetti = [];
  m.lastGoal = null;
  m.teamPressEnergy = 100;
  m.crowdExcitement = 0.32;
  for (const pl of m.players) pl.stamina = 100;
  setKickoffPositions(m, 'home');
  m.phase = 'kickoff';
  m.phaseTimer = MATCH.kickoffFreezeSec;
  m.commentary = 'SOLARIS FC KICK OFF UNDER THE FLOODLIGHTS';
  audio?.playWhistle('kickoff');
}

function spawnConfettiPiece(m, originX, colors) {
  const angle = m.rng() * Math.PI * 2;
  const speed = 70 + m.rng() * 240;
  return {
    x: originX + (m.rng() - 0.5) * 140,
    y: FIELD.centerY + (m.rng() - 0.5) * 180,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed - 75,
    size: 4 + m.rng() * 5,
    rot: m.rng() * Math.PI * 2,
    vrot: (m.rng() - 0.5) * 10,
    color: colors[Math.floor(m.rng() * colors.length)],
    life: 2.2 + m.rng() * 1.4,
  };
}

function explodeGoalConfetti(m, teamKey) {
  const colors = CLUBS[teamKey].crowdColors;
  const originX = teamKey === 'home' ? FIELD.right - 20 : FIELD.left + 20;
  const pieces = [];
  for (let i = 0; i < 85; i++) pieces.push(spawnConfettiPiece(m, originX, colors));
  m.confetti = pieces;
}

function deliverPass(m, from, to, lobbed, audio) {
  // Lead the receiver a touch so the ball meets their run.
  const lead = to
    ? Math.min(0.45, Math.hypot(to.x - from.x, to.y - from.y) / 520)
    : 0;
  const destX = to
    ? to.x + to.vx * lead
    : from.x + Math.cos(from.facing) * 200;
  const destY = to
    ? to.y + to.vy * lead
    : from.y + Math.sin(from.facing) * 200;
  const runX = destX - from.x;
  const runY = destY - from.y;
  const runLen = Math.max(1, Math.hypot(runX, runY));
  const pace = lobbed
    ? Math.min(520, Math.max(290, runLen * 1.18))
    : Math.min(590, Math.max(360, runLen * 1.45));
  const unitX = runX / runLen;
  const unitY = runY / runLen;

  if (lobbed) kickLob(m.ball, from, unitX, unitY, pace);
  else kickPass(m.ball, from, unitX, unitY, pace);

  from.tackleCooldown = 0.28;
  m.stats.passes[from.team] += 1;
  m.pendingPassFromTeam = from.team;
  if (from.team === 'home' && to && to.role !== 'GK') {
    m.controlledId = to.id;
  }
  const verb = lobbed ? 'LOFTS A THROUGH-BALL' : 'THREADS A PASS';
  const tail = to ? ' TO ' + to.name : '';
  m.commentary = from.name + ' ' + verb + tail;
  audio?.playKick(lobbed ? 0.62 : 0.45);
}

function fireShot(m, striker, targetX, targetY, power, audio) {
  const runX = targetX - striker.x;
  const runY = targetY - striker.y;
  const runLen = Math.max(1, Math.hypot(runX, runY));
  // A tired shooter sprays the ball: stamina management is a real decision.
  const spread = striker.stamina < BODY.lowStaminaThreshold ? 0.14 : 0.035;
  const shotAngle = Math.atan2(runY, runX) + (m.rng() - 0.5) * spread;
  const bend = (striker.y < FIELD.centerY ? 1 : -1) * power * 0.55;

  kickShot(m.ball, striker, Math.cos(shotAngle), Math.sin(shotAngle), power * striker.shot, bend);
  striker.tackleCooldown = 0.34;
  m.stats.shots[striker.team] += 1;
  const onFrame = Math.abs(targetY - FIELD.centerY) <= FIELD.goalHalfH + 14;
  if (onFrame) m.stats.onTarget[striker.team] += 1;
  m.pendingPassFromTeam = null;
  m.crowdExcitement = Math.min(1, m.crowdExcitement + 0.35);
  if (power > 0.68) {
    m.commentary = striker.name + ' UNLEASHES A RISING ROCKET!';
  } else {
    m.commentary = striker.name + ' STRIKES LOW TOWARD GOAL';
  }
  audio?.playKick(0.75 + power * 0.25);
}

function pickNextControlled(m) {
  const candidates = m.players.filter((pl) => pl.team === 'home' && pl.role !== 'GK');
  candidates.sort((a, b) => {
    const da = (a.x - m.ball.x) ** 2 + (a.y - m.ball.y) ** 2;
    const db = (b.x - m.ball.x) ** 2 + (b.y - m.ball.y) ** 2;
    return da - db;
  });
  const pick = candidates.find((pl) => pl.id !== m.controlledId) ?? candidates[0];
  if (pick) m.controlledId = pick.id;
}

function updateConfetti(m, dt) {
  for (let i = m.confetti.length - 1; i >= 0; i--) {
    const c = m.confetti[i];
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 170 * dt;
    c.vx *= Math.pow(0.96, dt * 60);
    c.rot += c.vrot * dt;
    c.life -= dt;
    if (c.life <= 0) m.confetti.splice(i, 1);
  }
}

// The keeper parries a rocket; everyone else takes the ball clean.
function collectLooseBall(m, pl, audio) {
  const bl = m.ball;
  const speed = Math.hypot(bl.vx, bl.vy);
  if (pl.role === 'GK' && speed > 440 && bl.lastTouchTeam !== pl.team) {
    bl.vx = -bl.vx * 0.48 + (pl.team === 'home' ? 140 : -140);
    bl.vy = (m.rng() - 0.5) * 260;
    bl.vz = 140;
    bl.lastTouchTeam = pl.team;
    pl.tackleCooldown = 0.45;
    m.crowdExcitement = Math.min(1, m.crowdExcitement + 0.4);
    m.commentary = 'FINGERTIP PARRY BY ' + pl.name + '!';
    audio?.playKick(0.7);
    return;
  }
  if (m.pendingPassFromTeam === pl.team) {
    m.stats.passesCompleted[pl.team] += 1;
  }
  m.pendingPassFromTeam = null;
  bl.ownerId = pl.id;
  bl.lastTouchTeam = pl.team;
  bl.lastTouchPlayerId = pl.id;
  bl.z = 0;
  bl.vz = 0;
  bl.shotType = 'none';
  pl.stealImmunity = 0.25;
  m.possessionTeam = pl.team;
  if (pl.team === 'home' && pl.role !== 'GK') m.controlledId = pl.id;
}

// Move one athlete for a step: pick the intent, spend or recover stamina,
// blend velocity toward the target, clamp to the pitch, update facing.
function stepPlayer(m, pl, ctl, dt, kicks) {
  pl.tackleCooldown = Math.max(0, pl.tackleCooldown - dt);
  pl.stealImmunity = Math.max(0, pl.stealImmunity - dt);
  pl.diveTimer = Math.max(0, pl.diveTimer - dt);

  let plan;
  if (pl.id === m.controlledId) {
    plan = { moveX: ctl.move.x, moveY: ctl.move.y, sprint: ctl.sprint };
  } else if (pl.role === 'GK') {
    plan = runKeeperAi(pl, m, dt, kicks);
  } else {
    plan = runOutfieldAi(pl, m, dt, kicks, m.rng);
  }

  const moving = Math.hypot(plan.moveX, plan.moveY) > 0.05;
  const sprinting = plan.sprint && moving && pl.stamina > 3;
  if (sprinting) {
    pl.stamina = Math.max(0, pl.stamina - BODY.staminaDrainPerSec * dt);
  } else {
    const regen = moving ? BODY.staminaRegenPerSec * 0.6 : BODY.staminaRegenPerSec;
    pl.stamina = Math.min(100, pl.stamina + regen * dt);
  }

  const tired = pl.stamina < BODY.lowStaminaThreshold;
  const tiredFactor = tired
    ? 0.78 + (pl.stamina / BODY.lowStaminaThreshold) * 0.22
    : 1.0;
  const topSpeed = (sprinting ? BODY.sprintSpeed : BODY.baseRunSpeed) * pl.pace;
  let speed = topSpeed * tiredFactor;
  if (m.ball.ownerId === pl.id) speed *= BODY.dribblePenalty;

  const blend = Math.min(1, dt * 11);
  pl.vx += (plan.moveX * speed - pl.vx) * blend;
  pl.vy += (plan.moveY * speed - pl.vy) * blend;

  pl.x = Math.max(FIELD.left + 12, Math.min(FIELD.right - 12, pl.x + pl.vx * dt));
  pl.y = Math.max(FIELD.top + 12, Math.min(FIELD.bottom - 12, pl.y + pl.vy * dt));

  const vLen = Math.hypot(pl.vx, pl.vy);
  if (vLen > 12) {
    pl.facing = Math.atan2(pl.vy, pl.vx);
    pl.stride += vLen * dt * 0.095;
  }
}

function pushPlayersApart(m) {
  // Soft separation so athletes never stack on one spot.
  const squad = m.players;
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

function settleCarrier(m, audio) {
  // Ball carrier: stick the ball to the owner's boot, allow clean tackles.
  const bl = m.ball;
  const owner = m.players.find((pl) => pl.id === bl.ownerId);
  if (!owner) {
    bl.ownerId = null;
    return;
  }
  bl.x = owner.x + Math.cos(owner.facing) * BODY.dribbleOffset;
  bl.y = owner.y + Math.sin(owner.facing) * BODY.dribbleOffset;
  bl.z = 0;
  bl.vx = owner.vx;
  bl.vy = owner.vy;
  bl.vz = 0;
  m.possessionTeam = owner.team;
  m.stats.possessionTicks[owner.team] += 1;

  if (owner.stealImmunity > 0) return;
  for (const opp of m.players) {
    if (opp.team === owner.team || opp.tackleCooldown > 0) continue;
    const d = Math.hypot(opp.x - bl.x, opp.y - bl.y);
    if (d >= BODY.tackleRange) continue;
    bl.ownerId = opp.id;
    bl.lastTouchTeam = opp.team;
    bl.lastTouchPlayerId = opp.id;
    opp.stealImmunity = BODY.stealImmunitySec;
    owner.tackleCooldown = BODY.tackleCooldownSec;
    m.possessionTeam = opp.team;
    if (opp.team === 'home' && opp.role !== 'GK') m.controlledId = opp.id;
    m.commentary = opp.name + ' WINS POSSESSION WITH A CLEAN TACKLE';
    audio?.playKick(0.35);
    return;
  }
}

function settleLooseBall(m, audio) {
  // Loose ball: first athlete in reach takes it; a keeper parries rockets.
  // A ball fresh off a boot cannot be caught yet (see ball.noCatch).
  const bl = m.ball;
  for (const pl of m.players) {
    if (pl.tackleCooldown > 0 || bl.noCatch > 0) continue;
    const reach = pl.role === 'GK' ? 28 : 22;
    const maxCatchZ = pl.role === 'GK' ? 42 : 24;
    const d = Math.hypot(pl.x - bl.x, pl.y - bl.y);
    if (d >= reach || bl.z > maxCatchZ) continue;
    collectLooseBall(m, pl, audio);
    return;
  }
}

function registerGoal(m, scoringTeam, audio) {
  m.score[scoringTeam] += 1;
  const bl = m.ball;
  const scorer = m.players.find((pl) => pl.id === bl.lastTouchPlayerId && pl.team === scoringTeam)
    ?? m.players.find((pl) => pl.team === scoringTeam && pl.role === 'FWD');
  const minute = Math.min(
    90,
    Math.max(1, Math.ceil((m.timeElapsed / MATCH.realDurationSec) * MATCH.displayMinutes)),
  );
  m.lastGoal = {
    team: scoringTeam,
    scorerName: scorer ? scorer.name : CLUBS[scoringTeam].code,
    scorerNum: scorer ? scorer.num : 9,
    minute,
  };
  if (scoringTeam === 'home') m.netRipple.right = 1.0;
  else m.netRipple.left = 1.0;
  m.phase = 'goal';
  m.phaseTimer = MATCH.goalCelebrationSec;
  m.crowdExcitement = 1.0;
  m.cameraShake = 1.0;
  m.commentary = 'GOAL! '
    + m.lastGoal.scorerName + ' #' + m.lastGoal.scorerNum
    + ' (' + minute + "') FOR " + CLUBS[scoringTeam].name + '!';
  explodeGoalConfetti(m, scoringTeam);
  audio?.playWhistle('goal');
  audio?.playCrowdRoar(1.0);
}

function stepLivePlay(m, ctl, dt, audio) {
  // The match clock only runs while the ball is live.
  m.timeElapsed += dt;
  if (m.timeElapsed >= MATCH.realDurationSec) {
    m.timeElapsed = MATCH.realDurationSec;
    m.phase = 'fulltime';
    m.ball.vx *= 0.2;
    m.ball.vy *= 0.2;
    m.crowdExcitement = 0.85;
    m.commentary = 'FULL TIME — FINAL WHISTLE!';
    audio?.playWhistle('fulltime');
    return;
  }

  // Team press is a shared energy pool: hold E/P only while defending.
  const pressing = ctl.pressHold && m.possessionTeam !== 'home' && m.teamPressEnergy > 8;
  m.teamPressActive = pressing;
  if (pressing) {
    m.teamPressEnergy = Math.max(0, m.teamPressEnergy - BODY.pressDrainPerSec * dt);
  } else {
    m.teamPressEnergy = Math.min(100, m.teamPressEnergy + 13 * dt);
  }

  if (ctl.switchPlayer && m.ball.ownerId !== m.controlledId) {
    pickNextControlled(m);
  }

  const controlled = m.players.find((pl) => pl.id === m.controlledId) ?? m.players[3];
  const hasBall = m.ball.ownerId === controlled.id;

  // Aim follows the mouse once it has moved; otherwise the athlete's facing.
  const aimDx = ctl.pointer.active ? ctl.pointer.x - controlled.x : Math.cos(controlled.facing);
  const aimDy = ctl.pointer.active ? ctl.pointer.y - controlled.y : Math.sin(controlled.facing);
  if (ctl.pointer.active) {
    m.aimPoint = { x: ctl.pointer.x, y: ctl.pointer.y };
  } else {
    m.aimPoint = {
      x: controlled.x + Math.cos(controlled.facing) * 140,
      y: controlled.y + Math.sin(controlled.facing) * 140,
    };
  }

  const homeSide = m.players.filter((pl) => pl.team === 'home');
  const awaySide = m.players.filter((pl) => pl.team === 'away');
  const bestTarget = pickPassReceiver(controlled, homeSide, awaySide, aimDx, aimDy);
  m.passTargetId = bestTarget ? bestTarget.id : null;

  m.shotCharging = hasBall && ctl.shotCharging;
  m.shotCharge = hasBall ? ctl.shotCharge : 0;

  if (hasBall) {
    if (ctl.pass) {
      deliverPass(m, controlled, bestTarget, false, audio);
    } else if (ctl.lob) {
      deliverPass(m, controlled, bestTarget, true, audio);
    } else if (ctl.shotRelease !== null) {
      const usePointer = ctl.pointer.active && ctl.pointer.x > controlled.x + 20;
      const targetX = usePointer ? ctl.pointer.x : FIELD.right;
      let targetY;
      if (ctl.pointer.active) {
        targetY = Math.max(
          FIELD.centerY - FIELD.goalHalfH - 18,
          Math.min(FIELD.centerY + FIELD.goalHalfH + 18, ctl.pointer.y),
        );
      } else {
        targetY = FIELD.centerY + (controlled.y - FIELD.centerY) * 0.25;
      }
      fireShot(m, controlled, targetX, targetY, ctl.shotRelease, audio);
    }
  }

  // Move every athlete: the user drives one, the AI drives the other nine.
  const kicks = [];
  for (const pl of m.players) stepPlayer(m, pl, ctl, dt, kicks);
  pushPlayersApart(m);

  // AI kicks happen after movement, only if the actor still has the ball.
  for (const kick of kicks) {
    if (m.ball.ownerId !== kick.player.id) continue;
    if (kick.type === 'pass') deliverPass(m, kick.player, kick.target, false, audio);
    if (kick.type === 'shot') fireShot(m, kick.player, kick.targetX, kick.targetY, kick.power, audio);
  }

  if (m.ball.ownerId !== null) settleCarrier(m, audio);
  else settleLooseBall(m, audio);

  const physEvents = advanceBall(m.ball, dt);
  if (physEvents.hitPost) {
    m.cameraShake = 0.5;
    m.crowdExcitement = Math.min(1, m.crowdExcitement + 0.45);
    m.commentary = 'OFF THE WOODWORK! THE CROWD GASPS!';
    audio?.playPostClang();
    audio?.playCrowdRoar(0.65);
  }

  // The crowd leans in whenever the ball enters a penalty area.
  const nearBox = m.ball.x < FIELD.left + FIELD.penaltyDepth
    || m.ball.x > FIELD.right - FIELD.penaltyDepth;
  if (nearBox) m.crowdExcitement = Math.min(0.88, m.crowdExcitement + dt * 0.35);
  audio?.setCrowdEnergy(m.crowdExcitement);

  if (physEvents.goalScoredBy) registerGoal(m, physEvents.goalScoredBy, audio);
}

export function advanceMatch(m, ctl, dt, audio) {
  if (ctl.toggleMute) {
    m.soundMuted = audio?.toggleMute() ?? !m.soundMuted;
  }

  if (ctl.cycleTactic) {
    m.tacticIndex = (m.tacticIndex + 1) % FORMATIONS.length;
    m.commentary = 'TACTIC SHIFT: ' + FORMATIONS[m.tacticIndex].label;
  }

  if (m.phase === 'title') {
    if (ctl.startOrRestart) beginMatch(m, audio);
    return;
  }

  if (m.phase === 'fulltime') {
    updateConfetti(m, dt);
    if (ctl.startOrRestart) beginMatch(m, audio);
    return;
  }

  m.netRipple.left = Math.max(0, m.netRipple.left - dt * 1.4);
  m.netRipple.right = Math.max(0, m.netRipple.right - dt * 1.4);
  m.cameraShake = Math.max(0, m.cameraShake - dt * 2.8);
  m.crowdExcitement = Math.max(0.22, m.crowdExcitement - dt * 0.18);
  updateConfetti(m, dt);

  if (m.phase === 'kickoff') {
    m.phaseTimer -= dt;
    if (m.phaseTimer <= 0) m.phase = 'playing';
    return;
  }

  if (m.phase === 'goal') {
    m.phaseTimer -= dt;
    advanceBall(m.ball, dt);
    if (m.phaseTimer > 0) return;
    if (m.timeElapsed >= MATCH.realDurationSec) {
      m.phase = 'fulltime';
      audio?.playWhistle('fulltime');
    } else {
      const concededBy = m.lastGoal?.team === 'home' ? 'away' : 'home';
      setKickoffPositions(m, concededBy);
      m.phase = 'kickoff';
      m.phaseTimer = MATCH.kickoffFreezeSec;
    }
    return;
  }

  stepLivePlay(m, ctl, dt, audio);
}
