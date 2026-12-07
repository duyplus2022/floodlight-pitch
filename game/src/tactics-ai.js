// Tactical AI: which team-mate a pass should find, where each athlete ought
// to stand for the current shape, when the keeper dives, and how the
// outfielders attack, press and support. Every decision reads the live
// match state and nothing else.

import { BODY, FIELD, FORMATIONS } from './config.js';

function clampNum(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

// Grade every team-mate as a pass target: how well they line up with the aim
// direction, how open the lane is, how close the distance is to ideal, and
// a small bonus for moving the ball forward.
export function pickPassReceiver(from, friends, foes, aimX, aimY) {
  const aimLen = Math.hypot(aimX, aimY);
  const ux = aimLen > 0.05 ? aimX / aimLen : Math.cos(from.facing);
  const uy = aimLen > 0.05 ? aimY / aimLen : Math.sin(from.facing);

  let pick = null;
  let top = -Infinity;
  for (let i = 0; i < friends.length; i++) {
    const mate = friends[i];
    if (mate.id === from.id) continue;
    const dx = mate.x - from.x;
    const dy = mate.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 42 || dist > 620) continue;

    const lineUp = (dx * ux + dy * uy) / dist;
    if (lineUp < 0.08) continue;

    // A rival standing in the lane docks the score.
    let lane = 1.0;
    for (let r = 0; r < foes.length; r++) {
      const foe = foes[r];
      const ox = foe.x - from.x;
      const oy = foe.y - from.y;
      const along = (ox * dx + oy * dy) / (dist * dist);
      if (along <= 0.08 || along >= 0.94) continue;
      const across = Math.abs(ox * dy - oy * dx) / dist;
      if (across < 28) lane -= 0.45;
    }

    const forward = from.team === 'home' ? dx : -dx;
    const fwdBonus = forward > 0 ? 0.25 : -0.1;
    const range = 1 - Math.abs(dist - 230) / 520;
    const total = lineUp * 2.1 + lane * 1.1 + range * 0.65 + fwdBonus;
    if (total > top) {
      top = total;
      pick = mate;
    }
  }
  return pick;
}

// Where an athlete should be standing right now, given the shape, the ball,
// and whether their side has it. Keepers shuffle along their line with the
// ball instead of holding a fixed spot.
export function shapeAnchor(pl, m) {
  const form = FORMATIONS[m.tacticIndex] ?? FORMATIONS[0];
  const home = pl.team === 'home';
  const sign = home ? 1 : -1;
  const bx = (m.ball.x - FIELD.left) / FIELD.width;
  const by = (m.ball.y - FIELD.top) / FIELD.height;
  const ours = m.possessionTeam === pl.team;

  if (pl.role === 'GK') {
    const lineX = home ? FIELD.left + 32 : FIELD.right - 32;
    const trackY = clampNum(
      FIELD.centerY + (m.ball.y - FIELD.centerY) * 0.48,
      FIELD.centerY - FIELD.goalHalfH + 14,
      FIELD.centerY + FIELD.goalHalfH - 14,
    );
    const ownEnd = home ? 0 : 1;
    const stepOut = clampNum((1 - Math.abs(bx - ownEnd) * 2.2) * 26, 0, 26);
    return { x: lineX + sign * stepOut, y: trackY };
  }

  let nx = pl.homeX;
  let ny = pl.homeY;

  if (ours) {
    // Push up and spread into passing triangles away from the carrier.
    const push = (home ? form.supportPush : 1.04) * 0.17;
    nx = clampNum(pl.homeX + sign * push + (bx - 0.5) * 0.28, 0.14, 0.89);
    let lane = 0;
    if (pl.role === 'WING') lane = -0.06;
    else if (pl.role === 'MID') lane = 0.06;
    ny = clampNum(pl.homeY + (by - 0.5) * 0.22 + lane, 0.12, 0.88);
  } else {
    // Drop into a compact defensive shape, shifted toward the ball. A high
    // press stretches the shape toward the ball; a counter shape stays
    // narrow and sits off.
    const press = home ? form.pressLine : 0.54;
    const dx = ((bx - 0.5) * 0.42 + (home ? (press - 0.5) * 0.16 : 0)) * form.compact;
    nx = clampNum(pl.homeX + dx, 0.12, 0.88);
    ny = clampNum(pl.homeY * 0.72 + by * 0.28, 0.12, 0.88);
  }

  return {
    x: FIELD.left + nx * FIELD.width,
    y: FIELD.top + ny * FIELD.height,
  };
}

function headToward(fromX, fromY, toX, toY, sprint, deadZone) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  const zone = deadZone === undefined ? 4 : deadZone;
  if (dist <= zone) return { moveX: 0, moveY: 0, sprint: false };
  return { moveX: dx / dist, moveY: dy / dist, sprint };
}

function holdStill() {
  return { moveX: 0, moveY: 0, sprint: false };
}

export function runKeeperAi(gk, m, dt, queued) {
  const home = gk.team === 'home';
  const bl = m.ball;
  const lineX = home ? FIELD.left : FIELD.right;
  const gap = Math.abs(bl.x - lineX);
  const incoming =
    bl.ownerId === null &&
    ((home && bl.vx < -140) || (!home && bl.vx > 140)) &&
    gap < 360;

  // Keeper with the ball: hold it a beat, then distribute to the openest mate.
  if (gk.id === bl.ownerId) {
    gk.aiHoldTimer += dt;
    if (gk.aiHoldTimer > 0.52) {
      const friends = m.players.filter((pl) => pl.team === gk.team);
      const foes = m.players.filter((pl) => pl.team !== gk.team);
      const target = pickPassReceiver(gk, friends, foes, home ? 1 : -1, 0);
      queued.push({ type: 'pass', player: gk, target });
      gk.aiHoldTimer = 0;
    }
    return holdStill();
  }

  // A hard shot is coming in: sprint to the predicted line and dive.
  if (incoming) {
    const timeToLine = Math.max(0.05, Math.abs(lineX - bl.x) / Math.max(120, Math.abs(bl.vx)));
    const meetY = clampNum(
      bl.y + bl.vy * timeToLine * 0.72,
      FIELD.centerY - FIELD.goalHalfH + 10,
      FIELD.centerY + FIELD.goalHalfH - 10,
    );
    const rise = meetY - gk.y;
    if (Math.abs(rise) > 18 && gap < 165 && gk.diveTimer <= 0) {
      gk.diveTimer = 0.45;
      gk.diveDirY = Math.sign(rise);
    }
    return headToward(gk.x, gk.y, lineX + (home ? 26 : -26), meetY, true);
  }

  const spot = shapeAnchor(gk, m);
  const far = Math.hypot(spot.x - gk.x, spot.y - gk.y);
  return headToward(gk.x, gk.y, spot.x, spot.y, far > 45, 6);
}

function closestMate(mates, bl, excludeId) {
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < mates.length; i++) {
    const mate = mates[i];
    if (mate.role === 'GK' || mate.id === excludeId) continue;
    const d = Math.hypot(mate.x - bl.x, mate.y - bl.y);
    if (d < bestDist) {
      bestDist = d;
      best = mate;
    }
  }
  return best;
}

export function runOutfieldAi(pl, m, dt, queued, rng) {
  const bl = m.ball;
  const home = pl.team === 'home';
  const goalX = home ? FIELD.right : FIELD.left;
  const friends = m.players.filter((p) => p.team === pl.team);
  const foes = m.players.filter((p) => p.team !== pl.team);

  // Ball at feet: dribble into space, pass under pressure, shoot in range.
  if (bl.ownerId === pl.id) {
    pl.aiHoldTimer += dt;
    const range = Math.hypot(goalX - pl.x, FIELD.centerY - pl.y);

    if (range < 285 && pl.aiHoldTimer > 0.34) {
      const spread = (rng() - 0.5) * (FIELD.goalHalfH * 1.32);
      queued.push({
        type: 'shot',
        player: pl,
        targetX: goalX,
        targetY: FIELD.centerY + spread,
        power: 0.58 + rng() * 0.34,
      });
      pl.aiHoldTimer = 0;
      return holdStill();
    }

    let closestFoe = Infinity;
    for (let i = 0; i < foes.length; i++) {
      const foe = foes[i];
      const d = Math.hypot(foe.x - pl.x, foe.y - pl.y);
      if (d < closestFoe) closestFoe = d;
    }

    if ((closestFoe < 72 && pl.aiHoldTimer > 0.32) || pl.aiHoldTimer > 1.25) {
      const forwardX = home ? 1 : -1;
      const receiver = pickPassReceiver(pl, friends, foes, forwardX, (FIELD.centerY - pl.y) * 0.003);
      if (receiver) {
        queued.push({ type: 'pass', player: pl, target: receiver });
        pl.aiHoldTimer = 0;
        return holdStill();
      }
    }

    // Drive diagonally toward the space in front of goal.
    const dx = goalX - pl.x;
    const dy = (FIELD.centerY + (pl.homeY - 0.5) * 140) - pl.y;
    const len = Math.max(1, Math.hypot(dx, dy));
    return {
      moveX: dx / len,
      moveY: dy / len,
      sprint: pl.stamina > 35 && range > 180,
    };
  }

  // Who on this side should chase the ball? The closest outfielder (never
  // the user-controlled one), or the press caller's pick.
  const hunter = closestMate(friends, bl, m.controlledId);

  const pressLead = home && m.teamPressActive && hunter !== null && hunter.id === pl.id;
  const gap = Math.hypot(pl.x - bl.x, pl.y - bl.y);
  const go =
    pressLead ||
    (!home && m.possessionTeam !== 'away' && hunter !== null && hunter.id === pl.id) ||
    (bl.ownerId === null && hunter !== null && hunter.id === pl.id && gap < 190);

  if (go) {
    const rush = (pressLead || gap > 55) && pl.stamina > BODY.lowStaminaThreshold;
    return headToward(pl.x, pl.y, bl.x, bl.y, rush);
  }

  // Otherwise hold the tactical shape.
  const spot = shapeAnchor(pl, m);
  const far = Math.hypot(spot.x - pl.x, spot.y - pl.y);
  if (far < 10) return holdStill();
  return {
    moveX: (spot.x - pl.x) / far,
    moveY: (spot.y - pl.y) / far,
    sprint: far > 135 && pl.stamina > 48,
  };
}
