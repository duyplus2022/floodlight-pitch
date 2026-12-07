// 2.5D ball physics. The ball lives in (x, y) on the pitch plus a height
// axis z with vertical velocity vz: ground passes skim low, lobs arc high,
// charged shots climb and their ground shadow visibly pulls away as they
// rise. Posts, the crossbar, the touchlines and both nets are all settled
// here; one step reports which team scored on that frame, if any.

import { BODY, FIELD } from './config.js';

function blankBall() {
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
    // A short window after a kick during which nobody may catch the ball:
    // without it, a defender standing at the kicker's feet would swallow a
    // pass or a shot in the very same frame, before physics moves it at all.
    noCatch: 0,
  };
}

export function newBall() {
  return blankBall();
}

export function placeBallAtCentre(ball) {
  const reset = blankBall();
  reset.lastTouchTeam = ball.lastTouchTeam;
  reset.lastTouchPlayerId = ball.lastTouchPlayerId;
  Object.assign(ball, reset);
}

// Every kick funnels through here: the ball goes loose, the touch is
// recorded, and a 0.15 s no-catch window lets the ball leave the boot.
function strike(ball, kicker, kind, dirX, dirY, speed, vz, spin) {
  ball.ownerId = null;
  ball.lastTouchTeam = kicker.team;
  ball.lastTouchPlayerId = kicker.id;
  ball.shotType = kind;
  ball.vx = dirX * speed;
  ball.vy = dirY * speed;
  ball.vz = vz;
  ball.spin = spin;
  ball.noCatch = 0.15;
}

export function kickPass(ball, kicker, dirX, dirY, speed) {
  strike(ball, kicker, 'pass', dirX, dirY, speed, 32, 0);
}

export function kickLob(ball, kicker, dirX, dirY, speed) {
  strike(ball, kicker, 'lob', dirX, dirY, speed, 280, 0.35);
}

export function kickShot(ball, kicker, dirX, dirY, power, curve = 0) {
  // The harder the charge, the higher the ball climbs off the boot.
  const speed = 470 + power * 365;
  strike(ball, kicker, 'shot', dirX, dirY, speed, 115 + power * 235, curve);
}

function flyBall(ball, dt, speed, events) {
  // A spinning ball bends sideways in flight (Magnus curve).
  if (ball.spin !== 0 && speed > 40) {
    const nx = -ball.vy / speed;
    const ny = ball.vx / speed;
    const bend = ball.spin * 110 * dt;
    ball.vx += nx * bend;
    ball.vy += ny * bend;
    ball.spin *= Math.pow(0.45, dt);
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;

  const flying = ball.z > 0 || ball.vz !== 0;
  if (flying) {
    ball.vz -= BODY.gravity * dt;
    const damp = Math.pow(BODY.airDrag, dt * 60);
    ball.vx *= damp;
    ball.vy *= damp;
    if (ball.z <= 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 75) {
        ball.vz = -ball.vz * BODY.bounceRestitution;
        events.bounced = true;
      } else {
        ball.vz = 0;
      }
    }
  } else {
    ball.z = 0;
    const damp = Math.pow(BODY.groundDrag, dt * 60);
    ball.vx *= damp;
    ball.vy *= damp;
    if (speed < 9) {
      ball.vx = 0;
      ball.vy = 0;
      ball.shotType = 'none';
    }
  }

  ball.rot += speed * dt * 0.045;
}

function fadeTrail(ball, dt, speed) {
  // A motion trail only for fast balls and airborne balls.
  if (speed > 145 || ball.z > 5) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z, type: ball.shotType, alpha: 1 });
    if (ball.trail.length > 18) ball.trail.shift();
  }
  for (let i = ball.trail.length - 1; i >= 0; i--) {
    ball.trail[i].alpha -= dt * 2.6;
    if (ball.trail[i].alpha <= 0) ball.trail.splice(i, 1);
  }
}

function keepInTouchlines(ball) {
  const rad = BODY.ballRadius;
  if (ball.y - rad < FIELD.top) {
    ball.y = FIELD.top + rad;
    ball.vy = Math.abs(ball.vy) * 0.72;
  } else if (ball.y + rad > FIELD.bottom) {
    ball.y = FIELD.bottom - rad;
    ball.vy = -Math.abs(ball.vy) * 0.72;
  }
}

function hitPost(ball, postX, postY, radius, events) {
  const dx = ball.x - postX;
  const dy = ball.y - postY;
  const dist = Math.hypot(dx, dy);
  const minDist = radius + 5.5;
  if (dist >= minDist || ball.z > FIELD.crossbarZ + 6 || dist <= 0.001) return;
  const nx = dx / dist;
  const ny = dy / dist;
  ball.x = postX + nx * minDist;
  ball.y = postY + ny * minDist;
  const into = ball.vx * nx + ball.vy * ny;
  if (into >= 0) return;
  ball.vx = (ball.vx - 2 * into * nx) * 0.74;
  ball.vy = (ball.vy - 2 * into * ny) * 0.74;
  events.hitPost = true;
}

function hitBar(ball, goalTop, goalBottom, radius, events) {
  const inGap = ball.y > goalTop + radius * 0.45 && ball.y < goalBottom - radius * 0.45;
  const nearLine = Math.abs(ball.x - FIELD.left) < radius + 4
    || Math.abs(ball.x - FIELD.right) < radius + 4;
  if (!nearLine || !inGap) return;
  if (ball.z <= FIELD.crossbarZ - 5 || ball.z >= FIELD.crossbarZ + 9) return;
  ball.vx = -ball.vx * 0.6;
  ball.vz = Math.abs(ball.vz) * 0.55 + 90;
  events.hitPost = true;
}

// One goal line: inside the mouth and under the bar is a goal and the net
// swallows the ball; anywhere else the line plays like a wall. `scoring`
// names the team that scores when the ball crosses this line.
function goalLine(ball, lineX, isLeft, goalTop, goalBottom, mouth, low, scoring, events) {
  const rad = BODY.ballRadius;
  const crossed = isLeft ? ball.x - rad < lineX : ball.x + rad > lineX;
  if (!crossed) return;
  if (mouth && low) {
    const over = isLeft
      ? ball.x < lineX - rad * 0.35
      : ball.x > lineX + rad * 0.35;
    if (over) events.goalScoredBy = scoring;
    const back = isLeft ? lineX - FIELD.goalDepth + rad : lineX + FIELD.goalDepth - rad;
    if (isLeft ? ball.x < back : ball.x > back) {
      ball.x = back;
      ball.vx = (isLeft ? Math.abs(ball.vx) : -Math.abs(ball.vx)) * BODY.netDamping;
      ball.vy *= 0.45;
    }
    if (ball.y < goalTop + rad) {
      ball.y = goalTop + rad;
      ball.vy = Math.abs(ball.vy) * 0.35;
    } else if (ball.y > goalBottom - rad) {
      ball.y = goalBottom - rad;
      ball.vy = -Math.abs(ball.vy) * 0.35;
    }
    return;
  }
  ball.x = isLeft ? lineX + rad : lineX - rad;
  ball.vx = (isLeft ? Math.abs(ball.vx) : -Math.abs(ball.vx)) * 0.68;
}

export function advanceBall(ball, dt) {
  const events = { goalScoredBy: null, hitPost: false, bounced: false };
  const speed = Math.hypot(ball.vx, ball.vy);
  if (ball.noCatch > 0) ball.noCatch = Math.max(0, ball.noCatch - dt);

  if (ball.ownerId === null) flyBall(ball, dt, speed, events);
  fadeTrail(ball, dt, speed);
  keepInTouchlines(ball);

  const rad = BODY.ballRadius;
  const top = FIELD.centerY - FIELD.goalHalfH;
  const bottom = FIELD.centerY + FIELD.goalHalfH;
  const mouth = ball.y > top + rad * 0.45 && ball.y < bottom - rad * 0.45;
  const low = ball.z <= FIELD.crossbarZ;

  // Four posts: reflect the ball, report the clang.
  hitPost(ball, FIELD.left, top, rad, events);
  hitPost(ball, FIELD.left, bottom, rad, events);
  hitPost(ball, FIELD.right, top, rad, events);
  hitPost(ball, FIELD.right, bottom, rad, events);

  // Crossbar: a ball arriving right at bar height bounces up off it.
  hitBar(ball, top, bottom, rad, events);

  goalLine(ball, FIELD.left, true, top, bottom, mouth, low, 'away', events);
  goalLine(ball, FIELD.right, false, top, bottom, mouth, low, 'home', events);

  return events;
}
