// Tactical AI: which teammate a pass should find, where each player should be
// standing for the current tactic, when the keeper dives, and how outfield
// players attack, press, and support. All decisions read the live match state.

import { PHYSICS, PITCH, TACTICS } from './config.js';

// Score every teammate as a pass target: alignment with the aim direction,
// how open the lane is, ideal distance, and a forward bonus.
export function findBestPassTarget(passer, teammates, opponents, aimX, aimY) {
  const aimLen = Math.hypot(aimX, aimY);
  const ax = aimLen > 0.05 ? aimX / aimLen : Math.cos(passer.facing);
  const ay = aimLen > 0.05 ? aimY / aimLen : Math.sin(passer.facing);

  let best = null;
  let bestScore = -Infinity;
  for (const mate of teammates) {
    if (mate.id === passer.id) continue;
    const dx = mate.x - passer.x;
    const dy = mate.y - passer.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 620) continue;

    const align = (dx * ax + dy * ay) / dist;
    if (align < 0.08) continue;

    // An opponent standing in the lane docks the score.
    let laneClearance = 1.0;
    for (const opp of opponents) {
      const ox = opp.x - passer.x;
      const oy = opp.y - passer.y;
      const proj = (ox * dx + oy * dy) / (dist * dist);
      if (proj > 0.08 && proj < 0.94) {
        const perp = Math.abs(ox * dy - oy * dx) / dist;
        if (perp < 28) laneClearance -= 0.45;
      }
    }

    const forwardBonus = passer.team === 'home' ? (dx > 0 ? 0.25 : -0.1) : (dx < 0 ? 0.25 : -0.1);
    const distScore = 1 - Math.abs(dist - 230) / 520;
    const score = align * 2.1 + laneClearance * 1.1 + distScore * 0.65 + forwardBonus;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Where a player should be standing right now, given the tactic, the ball,
// and whether their team has it. Keepers track the ball along their line.
export function computeSupportAnchor(player, state) {
  const tactic = TACTICS[state.tacticIndex] ?? TACTICS[0];
  const isHome = player.team === 'home';
  const dir = isHome ? 1 : -1;
  const ballNormX = (state.ball.x - PITCH.left) / PITCH.width;
  const ballNormY = (state.ball.y - PITCH.top) / PITCH.height;
  const teamHasBall = state.possessionTeam === player.team;

  if (player.role === 'GK') {
    const lineX = isHome ? PITCH.left + 32 : PITCH.right - 32;
    const desiredY = Math.max(
      PITCH.centerY - PITCH.goalHalfH + 14,
      Math.min(PITCH.centerY + PITCH.goalHalfH - 14, PITCH.centerY + (state.ball.y - PITCH.centerY) * 0.48),
    );
    const advance = Math.max(0, Math.min(26, (1 - Math.abs(ballNormX - (isHome ? 0 : 1)) * 2.2) * 26));
    return { x: lineX + dir * advance, y: desiredY };
  }

  let targetNormX = player.homeX;
  let targetNormY = player.homeY;

  if (teamHasBall) {
    // Push up and spread into passing triangles away from the carrier.
    const push = (isHome ? tactic.supportPush : 1.04) * 0.17;
    targetNormX = Math.max(0.14, Math.min(0.89, player.homeX + dir * push + (ballNormX - 0.5) * 0.28));
    const laneOffset = player.role === 'WING' ? -0.06 : player.role === 'MID' ? 0.06 : 0;
    targetNormY = Math.max(0.12, Math.min(0.88, player.homeY + (ballNormY - 0.5) * 0.22 + laneOffset));
  } else {
    // Fall back into a compact defensive shape, shifted toward the ball.
    // A high press stretches the shape toward the ball; a counter shape
    // stays narrow and drops off.
    const pressBias = isHome ? tactic.pressLine : 0.54;
    const shift = ((ballNormX - 0.5) * 0.42 + (isHome ? (pressBias - 0.5) * 0.16 : 0)) * tactic.compact;
    targetNormX = Math.max(0.12, Math.min(0.88, player.homeX + shift));
    targetNormY = Math.max(0.12, Math.min(0.88, player.homeY * 0.72 + ballNormY * 0.28));
  }

  return {
    x: PITCH.left + targetNormX * PITCH.width,
    y: PITCH.top + targetNormY * PITCH.height,
  };
}

function moveToward(fromX, fromY, toX, toY, sprint, minDist = 4) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (dist <= minDist) return { moveX: 0, moveY: 0, sprint: false };
  return { moveX: dx / dist, moveY: dy / dist, sprint };
}

export function updateGoalkeeperAi(gk, state, dt, actionsOut) {
  const isHome = gk.team === 'home';
  const ball = state.ball;
  const ownGoalX = isHome ? PITCH.left : PITCH.right;
  const distToOwnGoal = Math.abs(ball.x - ownGoalX);
  const incomingShot =
    ball.ownerId === null &&
    ((isHome && ball.vx < -140) || (!isHome && ball.vx > 140)) &&
    distToOwnGoal < 360;

  // Keeper with the ball: distribute to the best open teammate.
  if (gk.id === ball.ownerId) {
    gk.aiHoldTimer += dt;
    if (gk.aiHoldTimer > 0.52) {
      const teammates = state.players.filter((p) => p.team === gk.team);
      const opponents = state.players.filter((p) => p.team !== gk.team);
      const target = findBestPassTarget(gk, teammates, opponents, isHome ? 1 : -1, 0);
      actionsOut.push({ type: 'pass', player: gk, target });
      gk.aiHoldTimer = 0;
    }
    return { moveX: 0, moveY: 0, sprint: false };
  }

  // A hard shot is coming: sprint to the predicted line and dive.
  if (incomingShot) {
    const timeToLine = Math.max(0.05, Math.abs(ownGoalX - ball.x) / Math.max(120, Math.abs(ball.vx)));
    const predictedY = Math.max(
      PITCH.centerY - PITCH.goalHalfH + 10,
      Math.min(PITCH.centerY + PITCH.goalHalfH - 10, ball.y + ball.vy * timeToLine * 0.72),
    );
    const dy = predictedY - gk.y;
    if (Math.abs(dy) > 18 && distToOwnGoal < 165 && gk.diveTimer <= 0) {
      gk.diveTimer = 0.45;
      gk.diveDirY = Math.sign(dy);
    }
    return moveToward(gk.x, gk.y, ownGoalX + (isHome ? 26 : -26), predictedY, true);
  }

  const anchor = computeSupportAnchor(gk, state);
  return moveToward(gk.x, gk.y, anchor.x, anchor.y, Math.hypot(anchor.x - gk.x, anchor.y - gk.y) > 45, 6);
}

export function updateOutfieldAi(player, state, dt, actionsOut, rng) {
  const ball = state.ball;
  const isHome = player.team === 'home';
  const attackGoalX = isHome ? PITCH.right : PITCH.left;
  const teammates = state.players.filter((p) => p.team === player.team);
  const opponents = state.players.filter((p) => p.team !== player.team);

  // Ball at feet: dribble into space, pass under pressure, shoot in range.
  if (ball.ownerId === player.id) {
    player.aiHoldTimer += dt;
    const distToGoal = Math.hypot(attackGoalX - player.x, PITCH.centerY - player.y);

    if (distToGoal < 285 && player.aiHoldTimer > 0.34) {
      const aimOffsetY = (rng() - 0.5) * (PITCH.goalHalfH * 1.32);
      actionsOut.push({
        type: 'shot',
        player,
        targetX: attackGoalX,
        targetY: PITCH.centerY + aimOffsetY,
        power: 0.58 + rng() * 0.34,
      });
      player.aiHoldTimer = 0;
      return { moveX: 0, moveY: 0, sprint: false };
    }

    let nearestOppDist = Infinity;
    for (const opp of opponents) {
      const d = Math.hypot(opp.x - player.x, opp.y - player.y);
      if (d < nearestOppDist) nearestOppDist = d;
    }

    if ((nearestOppDist < 72 && player.aiHoldTimer > 0.32) || player.aiHoldTimer > 1.25) {
      const forwardX = isHome ? 1 : -1;
      const target = findBestPassTarget(player, teammates, opponents, forwardX, (PITCH.centerY - player.y) * 0.003);
      if (target) {
        actionsOut.push({ type: 'pass', player, target });
        player.aiHoldTimer = 0;
        return { moveX: 0, moveY: 0, sprint: false };
      }
    }

    // Drive diagonally toward the space in front of goal.
    const dx = attackGoalX - player.x;
    const dy = (PITCH.centerY + (player.homeY - 0.5) * 140) - player.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    return { moveX: dx / len, moveY: dy / len, sprint: player.stamina > 35 && distToGoal > 180 };
  }

  // Who on this team should chase the ball? The closest outfield player
  // (never the user-controlled one), or the press caller's pick.
  const nearestOnTeam = teammates
    .filter((p) => p.role !== 'GK' && p.id !== state.controlledId)
    .sort((a, b) => Math.hypot(a.x - ball.x, a.y - ball.y) - Math.hypot(b.x - ball.x, b.y - ball.y))[0];

  const isTeamPressCaller =
    isHome && state.teamPressActive && nearestOnTeam && nearestOnTeam.id === player.id;
  const distToBall = Math.hypot(player.x - ball.x, player.y - ball.y);
  const shouldChaseBall =
    isTeamPressCaller ||
    (!isHome && state.possessionTeam !== 'away' && nearestOnTeam && nearestOnTeam.id === player.id) ||
    (ball.ownerId === null && nearestOnTeam && nearestOnTeam.id === player.id && distToBall < 190);

  if (shouldChaseBall) {
    const shouldSprint = (isTeamPressCaller || distToBall > 55) && player.stamina > PHYSICS.lowStaminaThreshold;
    return moveToward(player.x, player.y, ball.x, ball.y, shouldSprint);
  }

  // Otherwise hold the tactical shape.
  const anchor = computeSupportAnchor(player, state);
  const dist = Math.hypot(anchor.x - player.x, anchor.y - player.y);
  if (dist < 10) return { moveX: 0, moveY: 0, sprint: false };
  return {
    moveX: (anchor.x - player.x) / dist,
    moveY: (anchor.y - player.y) / dist,
    sprint: dist > 135 && player.stamina > 48,
  };
}
