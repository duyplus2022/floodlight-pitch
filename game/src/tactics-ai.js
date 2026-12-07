// Tactical AI: which team-mate a pass should find, where each athlete ought
// to be standing for the current shape, when the keeper dives, and how the
// outfielders attack, press and support. Every decision reads the live
// match match and nothing else.

import { BODY, FIELD, FORMATIONS } from './config.js';

function clampRange(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

// Grade every team-mate as a pass target: how well they line up with the aim
// direction, how open the lane is, how close the distance is to ideal, and
// a small bonus for moving the ball forward.
export function pickPassReceiver(passer, mates, rivals, aimX, aimY) {
  const aimLen = Math.hypot(aimX, aimY);
  const ax = aimLen > 0.05 ? aimX / aimLen : Math.cos(passer.facing);
  const ay = aimLen > 0.05 ? aimY / aimLen : Math.sin(passer.facing);

  let choice = null;
  let topScore = -Infinity;
  for (let m = 0; m < mates.length; m++) {
    const mate = mates[m];
    if (mate.id === passer.id) continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 620) continue;

    const alignment = (dx * ax + dy * ay) / dist;
    if (alignment < 0.08) continue;

    // A rival standing in the lane docks the score.
    let laneOpen = 1.0;
    for (let r = 0; r < rivals.length; r++) {
      const rival = rivals[r];
      const ox = rival.x - passer.x;
      const oy = rival.y - passer.y;
      const along = (ox * dx + oy * dy) / (dist * dist);
      if (along <= 0.08 || along >= 0.94) continue;
      const across = Math.abs(ox * dy - oy * dx) / dist;
      if (across < 28) laneOpen -= 0.45;
    }

    const forward = passer.team === 'home' ? dx : -dx;
    const forwardBonus = forward > 0 ? 0.25 : -0.1;
    const rangeScore = 1 - Math.abs(dist - 230) / 520;
    const score = alignment * 2.1 + laneOpen * 1.1 + rangeScore * 0.65 + forwardBonus;
    if (score > topScore) {
      topScore = score;
      choice = mate;
    }
  }
  return choice;
}

// Where a athlete should be standing right now, given the shape, the ball,
// and whether their side has it. Keepers shuffle along their line with the
// ball instead of holding a fixed spot.
export function shapeAnchor(athlete, match) {
  const shape = FORMATIONS[match.tacticIndex] ?? FORMATIONS[0];
  const isHome = athlete.team === 'home';
  const dir = isHome ? 1 : -1;
  const ballNX = (match.ball.x - FIELD.left) / FIELD.width;
  const ballNY = (match.ball.y - FIELD.top) / FIELD.height;
  const ownBall = match.possessionTeam === athlete.team;

  if (athlete.role === 'GK') {
    const lineX = isHome ? FIELD.left + 32 : FIELD.right - 32;
    const trackY = clampRange(
      FIELD.centerY + (match.ball.y - FIELD.centerY) * 0.48,
      FIELD.centerY - FIELD.goalHalfH + 14,
      FIELD.centerY + FIELD.goalHalfH - 14,
    );
    const homeEnd = isHome ? 0 : 1;
    const advance = clampRange((1 - Math.abs(ballNX - homeEnd) * 2.2) * 26, 0, 26);
    return { x: lineX + dir * advance, y: trackY };
  }

  let wantNX = athlete.homeX;
  let wantNY = athlete.homeY;

  if (ownBall) {
    // Push up and spread into passing triangles away from the carrier.
    const push = (isHome ? shape.supportPush : 1.04) * 0.17;
    wantNX = clampRange(athlete.homeX + dir * push + (ballNX - 0.5) * 0.28, 0.14, 0.89);
    const laneShift = athlete.role === 'WING' ? -0.06 : athlete.role === 'MID' ? 0.06 : 0;
    wantNY = clampRange(athlete.homeY + (ballNY - 0.5) * 0.22 + laneShift, 0.12, 0.88);
  } else {
    // Drop into a compact defensive shape, shifted toward the ball. A high
    // press stretches the shape toward the ball; a counter shape stays
    // narrow and sits off.
    const pressBias = isHome ? shape.pressLine : 0.54;
    const shift = ((ballNX - 0.5) * 0.42 + (isHome ? (pressBias - 0.5) * 0.16 : 0)) * shape.compact;
    wantNX = clampRange(athlete.homeX + shift, 0.12, 0.88);
    wantNY = clampRange(athlete.homeY * 0.72 + ballNY * 0.28, 0.12, 0.88);
  }

  return {
    x: FIELD.left + wantNX * FIELD.width,
    y: FIELD.top + wantNY * FIELD.height,
  };
}

function driftToward(fromX, fromY, toX, toY, sprint, deadZone) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  const zone = deadZone === undefined ? 4 : deadZone;
  if (dist <= zone) return { moveX: 0, moveY: 0, sprint: false };
  return { moveX: dx / dist, moveY: dy / dist, sprint };
}

function idleIntent() {
  return { moveX: 0, moveY: 0, sprint: false };
}

export function runKeeperAi(keeper, match, dt, queued) {
  const isHome = keeper.team === 'home';
  const ball = match.ball;
  const ownLineX = isHome ? FIELD.left : FIELD.right;
  const distToLine = Math.abs(ball.x - ownLineX);
  const shotIncoming =
    ball.ownerId === null &&
    ((isHome && ball.vx < -140) || (!isHome && ball.vx > 140)) &&
    distToLine < 360;

  // Keeper with the ball: hold it a beat, then distribute to the openest mate.
  if (keeper.id === ball.ownerId) {
    keeper.aiHoldTimer += dt;
    if (keeper.aiHoldTimer > 0.52) {
      const mates = match.players.filter((p) => p.team === keeper.team);
      const rivals = match.players.filter((p) => p.team !== keeper.team);
      const target = pickPassReceiver(keeper, mates, rivals, isHome ? 1 : -1, 0);
      queued.push({ type: 'pass', player: keeper, target });
      keeper.aiHoldTimer = 0;
    }
    return idleIntent();
  }

  // A hard shot is coming in: sprint to the predicted line and dive.
  if (shotIncoming) {
    const eta = Math.max(0.05, Math.abs(ownLineX - ball.x) / Math.max(120, Math.abs(ball.vx)));
    const predictedY = clampRange(
      ball.y + ball.vy * eta * 0.72,
      FIELD.centerY - FIELD.goalHalfH + 10,
      FIELD.centerY + FIELD.goalHalfH - 10,
    );
    const dy = predictedY - keeper.y;
    if (Math.abs(dy) > 18 && distToLine < 165 && keeper.diveTimer <= 0) {
      keeper.diveTimer = 0.45;
      keeper.diveDirY = Math.sign(dy);
    }
    return driftToward(keeper.x, keeper.y, ownLineX + (isHome ? 26 : -26), predictedY, true);
  }

  const anchor = shapeAnchor(keeper, match);
  const gap = Math.hypot(anchor.x - keeper.x, anchor.y - keeper.y);
  return driftToward(keeper.x, keeper.y, anchor.x, anchor.y, gap > 45, 6);
}

function closestMateOnBall(mates, ball, excludeId) {
  let best = null;
  let bestDist = Infinity;
  for (const mate of mates) {
    if (mate.role === 'GK' || mate.id === excludeId) continue;
    const d = Math.hypot(mate.x - ball.x, mate.y - ball.y);
    if (d < bestDist) {
      bestDist = d;
      best = mate;
    }
  }
  return best;
}

export function runOutfieldAi(athlete, match, dt, queued, rng) {
  const ball = match.ball;
  const isHome = athlete.team === 'home';
  const targetLineX = isHome ? FIELD.right : FIELD.left;
  const mates = match.players.filter((p) => p.team === athlete.team);
  const rivals = match.players.filter((p) => p.team !== athlete.team);

  // Ball at feet: dribble into space, pass under pressure, shoot in range.
  if (ball.ownerId === athlete.id) {
    athlete.aiHoldTimer += dt;
    const distToGoal = Math.hypot(targetLineX - athlete.x, FIELD.centerY - athlete.y);

    if (distToGoal < 285 && athlete.aiHoldTimer > 0.34) {
      const aimSpread = (rng() - 0.5) * (FIELD.goalHalfH * 1.32);
      queued.push({
        type: 'shot',
        player: athlete,
        targetX: targetLineX,
        targetY: FIELD.centerY + aimSpread,
        power: 0.58 + rng() * 0.34,
      });
      athlete.aiHoldTimer = 0;
      return idleIntent();
    }

    let closestRival = Infinity;
    for (const rival of rivals) {
      const d = Math.hypot(rival.x - athlete.x, rival.y - athlete.y);
      if (d < closestRival) closestRival = d;
    }

    if ((closestRival < 72 && athlete.aiHoldTimer > 0.32) || athlete.aiHoldTimer > 1.25) {
      const forwardX = isHome ? 1 : -1;
      const receiver = pickPassReceiver(athlete, mates, rivals, forwardX, (FIELD.centerY - athlete.y) * 0.003);
      if (receiver) {
        queued.push({ type: 'pass', player: athlete, target: receiver });
        athlete.aiHoldTimer = 0;
        return idleIntent();
      }
    }

    // Drive diagonally toward the space in front of goal.
    const dx = targetLineX - athlete.x;
    const dy = (FIELD.centerY + (athlete.homeY - 0.5) * 140) - athlete.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    return { moveX: dx / len, moveY: dy / len, sprint: athlete.stamina > 35 && distToGoal > 180 };
  }

  // Who on this side should chase the ball? The closest outfielder (never
  // the user-controlled one), or the press caller's pick.
  const nearestMate = closestMateOnBall(mates, ball, match.controlledId);

  const isPressCaller = isHome && match.teamPressActive && nearestMate !== null && nearestMate.id === athlete.id;
  const distToBall = Math.hypot(athlete.x - ball.x, athlete.y - ball.y);
  const chase =
    isPressCaller ||
    (!isHome && match.possessionTeam !== 'away' && nearestMate !== null && nearestMate.id === athlete.id) ||
    (ball.ownerId === null && nearestMate !== null && nearestMate.id === athlete.id && distToBall < 190);

  if (chase) {
    const hurry = (isPressCaller || distToBall > 55) && athlete.stamina > BODY.lowStaminaThreshold;
    return driftToward(athlete.x, athlete.y, ball.x, ball.y, hurry);
  }

  // Otherwise hold the tactical shape.
  const anchor = shapeAnchor(athlete, match);
  const dist = Math.hypot(anchor.x - athlete.x, anchor.y - athlete.y);
  if (dist < 10) return idleIntent();
  return {
    moveX: (anchor.x - athlete.x) / dist,
    moveY: (anchor.y - athlete.y) / dist,
    sprint: dist > 135 && athlete.stamina > 48,
  };
}
