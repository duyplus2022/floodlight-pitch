// 2.5D b physics. The b lives in (x, y) on the pitch plus a height
// axis z with vertical velocity vz: passes skim low, lobs arc, charged shots
// climb and their ground shadow visibly pulls away as they rise. Posts, the
// crossbar, the sidelines and both nets are all settled here; a step reports
// which team scored (or null) for that frame.

import { BODY, FIELD } from './config.js';

function blankBallState() {
  return {
    x: FIELD.centerX,
    y: FIELD.centerY,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
    rot: 0,
    ownerId: null,
    lastTouchTeam: null,
    lastTouchPlayerId: null,
    shotType: 'none', // 'none' | 'pass' | 'lob' | 'shot'
    trail: [],
    // A short window after a kick in which nobody may catch the b:
    // without it, a defender standing at the kicker's feet would swallow a
    // pass or a shot in the very same frame, before physics moves it at all.
    noCatch: 0,
  };
}

export function newBall() {
  return blankBallState();
}

export function placeBallAtCentre(b) {
  const fresh = blankBallState();
  fresh.lastTouchTeam = b.lastTouchTeam;
  fresh.lastTouchPlayerId = b.lastTouchPlayerId;
  Object.assign(b, fresh);
}

// Every kick goes through here: loose b, touch recorded, a 0.15 s
// no-catch window so the b can actually leave the boot.
function strikeBall(b, kicker, kind, dirX, dirY, speed, vz, spin) {
  b.ownerId = null;
  b.lastTouchTeam = kicker.team;
  b.lastTouchPlayerId = kicker.id;
  b.shotType = kind;
  b.vx = dirX * speed;
  b.vy = dirY * speed;
  b.vz = vz;
  b.spin = spin;
  b.noCatch = 0.15;
}

export function kickPass(b, kicker, dirX, dirY, speed) {
  strikeBall(b, kicker, 'pass', dirX, dirY, speed, 32, 0);
}

export function kickLob(b, kicker, dirX, dirY, speed) {
  strikeBall(b, kicker, 'lob', dirX, dirY, speed, 280, 0.35);
}

export function kickShot(b, kicker, dirX, dirY, power, curve = 0) {
  // The harder the charge, the higher the b climbs off the boot.
  const speed = 470 + power * 365;
  strikeBall(b, kicker, 'shot', dirX, dirY, speed, 115 + power * 235, curve);
}

function integrateFreeBall(b, step, speed2d, hits) {
  // A spinning b bends sideways in flight (Magnus curve).
  if (b.spin !== 0 && speed2d > 40) {
    const nx = -b.vy / speed2d;
    const ny = b.vx / speed2d;
    const bend = b.spin * 110 * step;
    b.vx += nx * bend;
    b.vy += ny * bend;
    b.spin *= Math.pow(0.45, step);
  }

  b.x += b.vx * step;
  b.y += b.vy * step;
  b.z += b.vz * step;

  const airborne = b.z > 0 || b.vz !== 0;
  if (airborne) {
    b.vz -= BODY.gravity * step;
    const damp = Math.pow(BODY.airDrag, step * 60);
    b.vx *= damp;
    b.vy *= damp;
    if (b.z <= 0) {
      b.z = 0;
      if (Math.abs(b.vz) > 75) {
        b.vz = -b.vz * BODY.bounceRestitution;
        hits.bounced = true;
      } else {
        b.vz = 0;
      }
    }
  } else {
    b.z = 0;
    const damp = Math.pow(BODY.groundDrag, step * 60);
    b.vx *= damp;
    b.vy *= damp;
    if (speed2d < 9) {
      b.vx = 0;
      b.vy = 0;
      b.shotType = 'none';
    }
  }

  b.rot += speed2d * step * 0.045;
}

function updateTrail(b, step, speed2d) {
  // A motion trail only for fast balls and airborne balls.
  if (speed2d > 145 || b.z > 5) {
    b.trail.push({ x: b.x, y: b.y, z: b.z, type: b.shotType, alpha: 1 });
    if (b.trail.length > 18) b.trail.shift();
  }
  for (let i = b.trail.length - 1; i >= 0; i--) {
    b.trail[i].alpha -= step * 2.6;
    if (b.trail[i].alpha <= 0) b.trail.splice(i, 1);
  }
}

function collideSidelines(b) {
  const r = BODY.ballRadius;
  if (b.y - r < FIELD.top) {
    b.y = FIELD.top + r;
    b.vy = Math.abs(b.vy) * 0.72;
  } else if (b.y + r > FIELD.bottom) {
    b.y = FIELD.bottom - r;
    b.vy = -Math.abs(b.vy) * 0.72;
  }
}

function collideOnePost(b, postX, postY, radius, hits) {
  const dx = b.x - postX;
  const dy = b.y - postY;
  const dist = Math.hypot(dx, dy);
  const minDist = radius + 5.5;
  if (dist >= minDist || b.z > FIELD.crossbarZ + 6 || dist <= 0.001) return;
  const nx = dx / dist;
  const ny = dy / dist;
  b.x = postX + nx * minDist;
  b.y = postY + ny * minDist;
  const into = b.vx * nx + b.vy * ny;
  if (into >= 0) return;
  b.vx = (b.vx - 2 * into * nx) * 0.74;
  b.vy = (b.vy - 2 * into * ny) * 0.74;
  hits.hitPost = true;
}

function collideCrossbar(b, goalTop, goalBottom, radius, hits) {
  const inMouth = b.y > goalTop + radius * 0.45 && b.y < goalBottom - radius * 0.45;
  const huggingLine = Math.abs(b.x - FIELD.left) < radius + 4 || Math.abs(b.x - FIELD.right) < radius + 4;
  if (!huggingLine || !inMouth) return;
  if (b.z <= FIELD.crossbarZ - 5 || b.z >= FIELD.crossbarZ + 9) return;
  b.vx = -b.vx * 0.6;
  b.vz = Math.abs(b.vz) * 0.55 + 90;
  hits.hitPost = true;
}

// One goal line: inside the mouth and under the bar is a goal and the net
// swallows the b; anywhere else the line plays like a wall. `scoring`
// is the team that scores when the b crosses this line.
function settleGoalLine(b, lineX, isLeft, goalTop, goalBottom, inMouth, underBar, scoring, hits) {
  const r = BODY.ballRadius;
  const crossed = isLeft ? b.x - r < lineX : b.x + r > lineX;
  if (!crossed) return;
  if (inMouth && underBar) {
    const pastLine = isLeft
      ? b.x < lineX - r * 0.35
      : b.x > lineX + r * 0.35;
    if (pastLine) hits.goalScoredBy = scoring;
    const netBack = isLeft ? lineX - FIELD.goalDepth + r : lineX + FIELD.goalDepth - r;
    if (isLeft ? b.x < netBack : b.x > netBack) {
      b.x = netBack;
      b.vx = (isLeft ? Math.abs(b.vx) : -Math.abs(b.vx)) * BODY.netDamping;
      b.vy *= 0.45;
    }
    if (b.y < goalTop + r) {
      b.y = goalTop + r;
      b.vy = Math.abs(b.vy) * 0.35;
    } else if (b.y > goalBottom - r) {
      b.y = goalBottom - r;
      b.vy = -Math.abs(b.vy) * 0.35;
    }
    return;
  }
  b.x = isLeft ? lineX + r : lineX - r;
  b.vx = (isLeft ? Math.abs(b.vx) : -Math.abs(b.vx)) * 0.68;
}

export function advanceBall(b, step) {
  const hits = { goalScoredBy: null, hitPost: false, bounced: false };
  const speed2d = Math.hypot(b.vx, b.vy);
  if (b.noCatch > 0) b.noCatch = Math.max(0, b.noCatch - step);

  if (b.ownerId === null) integrateFreeBall(b, step, speed2d, hits);
  updateTrail(b, step, speed2d);
  collideSidelines(b);

  const r = BODY.ballRadius;
  const goalTop = FIELD.centerY - FIELD.goalHalfH;
  const goalBottom = FIELD.centerY + FIELD.goalHalfH;
  const inMouth = b.y > goalTop + r * 0.45 && b.y < goalBottom - r * 0.45;
  const underBar = b.z <= FIELD.crossbarZ;

  // Four posts: reflect the b, report the clang.
  collideOnePost(b, FIELD.left, goalTop, r, hits);
  collideOnePost(b, FIELD.left, goalBottom, r, hits);
  collideOnePost(b, FIELD.right, goalTop, r, hits);
  collideOnePost(b, FIELD.right, goalBottom, r, hits);

  // Crossbar: a b arriving right at bar height bounces up off it.
  collideCrossbar(b, goalTop, goalBottom, r, hits);

  settleGoalLine(b, FIELD.left, true, goalTop, goalBottom, inMouth, underBar, 'away', hits);
  settleGoalLine(b, FIELD.right, false, goalTop, goalBottom, inMouth, underBar, 'home', hits);

  return hits;
}
