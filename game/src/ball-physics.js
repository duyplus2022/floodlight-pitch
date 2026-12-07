// 2.5D ball physics. The ball lives in (x, y) on the pitch plus a height axis
// z with vertical velocity vz: passes skim low, lobs arc, charged shots rise
// and their ground shadow visibly separates as they climb. Posts, crossbar,
// sidelines and both nets are all handled here; goal detection reports which
// team scored (or null) for the frame.

import { PHYSICS, PITCH } from './config.js';

export function createBall() {
  return {
    x: PITCH.centerX,
    y: PITCH.centerY,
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
    // Brief window after a kick during which nobody may catch the ball:
    // without it, a defender standing at the kicker's feet would swallow a
    // pass or shot in the same frame, before physics has moved it at all.
    noCatch: 0,
  };
}

export function resetBallAtCenter(ball) {
  ball.x = PITCH.centerX;
  ball.y = PITCH.centerY;
  ball.z = 0;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spin = 0;
  ball.ownerId = null;
  ball.shotType = 'none';
  ball.trail = [];
  ball.noCatch = 0;
}

function armBall(ball, kicker, kind, dirX, dirY, speed, vz, spin) {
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

export function launchPass(ball, kicker, dirX, dirY, speed) {
  armBall(ball, kicker, 'pass', dirX, dirY, speed, 32, 0);
}

export function launchLob(ball, kicker, dirX, dirY, speed) {
  armBall(ball, kicker, 'lob', dirX, dirY, speed, 280, 0.35);
}

export function launchShot(ball, kicker, dirX, dirY, power, curve = 0) {
  const speed = 470 + power * 365;
  // The higher the charge, the higher the ball climbs off the boot.
  armBall(ball, kicker, 'shot', dirX, dirY, speed, 115 + power * 235, curve);
}

export function stepBallPhysics(ball, dt) {
  const events = { goalScoredBy: null, hitPost: false, bounced: false };
  const speed2d = Math.hypot(ball.vx, ball.vy);
  if (ball.noCatch > 0) ball.noCatch = Math.max(0, ball.noCatch - dt);

  if (ball.ownerId === null) {
    // Magnus curve bends a spinning ball sideways in flight.
    if (ball.spin !== 0 && speed2d > 40) {
      const nx = -ball.vy / speed2d;
      const ny = ball.vx / speed2d;
      ball.vx += nx * ball.spin * 110 * dt;
      ball.vy += ny * ball.spin * 110 * dt;
      ball.spin *= Math.pow(0.45, dt);
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;

    if (ball.z > 0 || ball.vz !== 0) {
      ball.vz -= PHYSICS.gravity * dt;
      const airDamp = Math.pow(PHYSICS.airDrag, dt * 60);
      ball.vx *= airDamp;
      ball.vy *= airDamp;
      if (ball.z <= 0) {
        ball.z = 0;
        if (Math.abs(ball.vz) > 75) {
          ball.vz = -ball.vz * PHYSICS.bounceRestitution;
          events.bounced = true;
        } else {
          ball.vz = 0;
        }
      }
    } else {
      ball.z = 0;
      const groundDamp = Math.pow(PHYSICS.groundDrag, dt * 60);
      ball.vx *= groundDamp;
      ball.vy *= groundDamp;
      if (speed2d < 9) {
        ball.vx = 0;
        ball.vy = 0;
        ball.shotType = 'none';
      }
    }

    ball.rot += speed2d * dt * 0.045;
  }

  // Motion trail: only fast balls and airborne balls leave one.
  if (speed2d > 145 || ball.z > 5) {
    ball.trail.push({ x: ball.x, y: ball.y, z: ball.z, type: ball.shotType, alpha: 1 });
    if (ball.trail.length > 18) ball.trail.shift();
  }
  for (let i = ball.trail.length - 1; i >= 0; i--) {
    ball.trail[i].alpha -= dt * 2.6;
    if (ball.trail[i].alpha <= 0) ball.trail.splice(i, 1);
  }

  // Sidelines bounce the ball back in (arcade pace, no throw-ins).
  const r = PHYSICS.ballRadius;
  if (ball.y - r < PITCH.top) {
    ball.y = PITCH.top + r;
    ball.vy = Math.abs(ball.vy) * 0.72;
  } else if (ball.y + r > PITCH.bottom) {
    ball.y = PITCH.bottom - r;
    ball.vy = -Math.abs(ball.vy) * 0.72;
  }

  const goalTop = PITCH.centerY - PITCH.goalHalfH;
  const goalBottom = PITCH.centerY + PITCH.goalHalfH;
  const inGoalMouthY = ball.y > goalTop + r * 0.45 && ball.y < goalBottom - r * 0.45;
  const underBar = ball.z <= PITCH.crossbarZ;

  // Four posts: reflect the ball, report the clang.
  const posts = [
    { x: PITCH.left, y: goalTop },
    { x: PITCH.left, y: goalBottom },
    { x: PITCH.right, y: goalTop },
    { x: PITCH.right, y: goalBottom },
  ];
  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = r + 5.5;
    if (dist < minDist && ball.z <= PITCH.crossbarZ + 6 && dist > 0.001) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = post.x + nx * minDist;
      ball.y = post.y + ny * minDist;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx = (ball.vx - 2 * dot * nx) * 0.74;
        ball.vy = (ball.vy - 2 * dot * ny) * 0.74;
        events.hitPost = true;
      }
    }
  }

  // Crossbar: a ball arriving right at bar height bounces up off it.
  const nearGoalLine = Math.abs(ball.x - PITCH.left) < r + 4 || Math.abs(ball.x - PITCH.right) < r + 4;
  if (nearGoalLine && inGoalMouthY && ball.z > PITCH.crossbarZ - 5 && ball.z < PITCH.crossbarZ + 9) {
    ball.vx = -ball.vx * 0.6;
    ball.vz = Math.abs(ball.vz) * 0.55 + 90;
    events.hitPost = true;
  }

  // Goal lines: inside the mouth and under the bar is a goal; the net then
  // swallows the ball. Anywhere else the goal line plays like a wall.
  if (ball.x - r < PITCH.left) {
    if (inGoalMouthY && underBar) {
      if (ball.x < PITCH.left - r * 0.35) events.goalScoredBy = 'away';
      if (ball.x < PITCH.left - PITCH.goalDepth + r) {
        ball.x = PITCH.left - PITCH.goalDepth + r;
        ball.vx = Math.abs(ball.vx) * PHYSICS.netDamping;
        ball.vy *= 0.45;
      }
      if (ball.y < goalTop + r) {
        ball.y = goalTop + r;
        ball.vy = Math.abs(ball.vy) * 0.35;
      } else if (ball.y > goalBottom - r) {
        ball.y = goalBottom - r;
        ball.vy = -Math.abs(ball.vy) * 0.35;
      }
    } else {
      ball.x = PITCH.left + r;
      ball.vx = Math.abs(ball.vx) * 0.68;
    }
  } else if (ball.x + r > PITCH.right) {
    if (inGoalMouthY && underBar) {
      if (ball.x > PITCH.right + r * 0.35) events.goalScoredBy = 'home';
      if (ball.x > PITCH.right + PITCH.goalDepth - r) {
        ball.x = PITCH.right + PITCH.goalDepth - r;
        ball.vx = -Math.abs(ball.vx) * PHYSICS.netDamping;
        ball.vy *= 0.45;
      }
      if (ball.y < goalTop + r) {
        ball.y = goalTop + r;
        ball.vy = Math.abs(ball.vy) * 0.35;
      } else if (ball.y > goalBottom - r) {
        ball.y = goalBottom - r;
        ball.vy = -Math.abs(ball.vy) * 0.35;
      }
    } else {
      ball.x = PITCH.right - r;
      ball.vx = -Math.abs(ball.vx) * 0.68;
    }
  }

  return events;
}
