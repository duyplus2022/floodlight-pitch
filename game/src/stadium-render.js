// Broadcast night-stadium renderer: the bowl and its animated crowd, ad boards,
// mowed pitch with chalk lines, goals with rippling nets, tactical markers,
// players and the 2.5D ball, floodlight glow, and goal confetti. Canvas 2D only.

import { AD_BOARDS, CANVAS_HEIGHT, CANVAS_WIDTH, PHYSICS, PITCH, TEAMS } from './config.js';
import { createRng } from './random.js';

// One fixed crowd layout, seeded so every frame draws the same spectators.
function buildCrowdSpecs() {
  const rng = createRng(90210);
  const specs = [];
  for (let band = 0; band < 3; band++) {
    for (let x = 86; x <= CANVAS_WIDTH - 86; x += 15) {
      const homeSide = x < CANVAS_WIDTH * 0.5;
      const palette = homeSide ? TEAMS.home.crowdColors : TEAMS.away.crowdColors;
      specs.push({
        x: x + (rng() - 0.5) * 6,
        y: 20 + band * 16 + (rng() - 0.5) * 4,
        color: palette[Math.floor(rng() * palette.length)],
        phase: rng() * Math.PI * 2,
        team: homeSide ? 'home' : 'away',
        size: 3.4 + rng() * 1.4,
      });
      specs.push({
        x: x + (rng() - 0.5) * 6,
        y: CANVAS_HEIGHT - 64 + band * 16 + (rng() - 0.5) * 4,
        color: palette[Math.floor(rng() * palette.length)],
        phase: rng() * Math.PI * 2,
        team: homeSide ? 'home' : 'away',
        size: 3.4 + rng() * 1.4,
      });
    }
  }
  for (let band = 0; band < 2; band++) {
    for (let y = 96; y <= CANVAS_HEIGHT - 96; y += 16) {
      specs.push({
        x: 20 + band * 18 + (rng() - 0.5) * 5,
        y: y + (rng() - 0.5) * 5,
        color: TEAMS.home.crowdColors[Math.floor(rng() * TEAMS.home.crowdColors.length)],
        phase: rng() * Math.PI * 2,
        team: 'home',
        size: 3.5 + rng() * 1.3,
      });
      specs.push({
        x: CANVAS_WIDTH - 38 + band * 18 + (rng() - 0.5) * 5,
        y: y + (rng() - 0.5) * 5,
        color: TEAMS.away.crowdColors[Math.floor(rng() * TEAMS.away.crowdColors.length)],
        phase: rng() * Math.PI * 2,
        team: 'away',
        size: 3.5 + rng() * 1.3,
      });
    }
  }
  return specs;
}

const CROWD_SPECS = buildCrowdSpecs();

// One spectator's vertical bounce: a rectified sine so the crowd hops up
// from its seat and lands back on it, never below the stand.
function crowdBounce(spec, animTime, amplitude, speed) {
  return -Math.abs(Math.sin(animTime * speed + spec.phase)) * amplitude;
}

export function renderStadiumScene(ctx, state, animTime) {
  ctx.save();
  if (state.cameraShake > 0.01) {
    const mag = state.cameraShake * 7;
    ctx.translate(Math.sin(animTime * 55) * mag, Math.cos(animTime * 61) * mag);
  }

  drawStadiumBowl(ctx, state, animTime);
  drawAdvertisingBoards(ctx);
  drawMowedPitchAndLines(ctx);
  drawGoalBackStructures(ctx, state, animTime);
  drawTacticalIndicators(ctx, state, animTime);
  drawBallTrail(ctx, state.ball);
  drawPlayersAndBallSorted(ctx, state, animTime);
  drawGoalTopCrossbars(ctx, state);
  drawFloodlightBeams(ctx, state);
  drawConfetti(ctx, state);

  ctx.restore();
}

function drawStadiumBowl(ctx, state, animTime) {
  ctx.fillStyle = '#0c1520';
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // Tiered concrete stands on all four sides.
  ctx.fillStyle = '#152232';
  ctx.fillRect(0, 0, CANVAS_WIDTH, 76);
  ctx.fillRect(0, CANVAS_HEIGHT - 80, CANVAS_WIDTH, 80);
  ctx.fillRect(0, 76, 62, CANVAS_HEIGHT - 156);
  ctx.fillRect(CANVAS_WIDTH - 62, 76, 62, CANVAS_HEIGHT - 156);

  // Dark apron around the pitch.
  ctx.fillStyle = '#183729';
  ctx.fillRect(62, 76, CANVAS_WIDTH - 124, CANVAS_HEIGHT - 156);

  // Spectators bounce with excitement; the scoring team's end erupts.
  const goalTeam = state.phase === 'goal' ? state.lastGoal?.team : null;
  for (const s of CROWD_SPECS) {
    const isCelebrating = goalTeam === s.team;
    const bounceAmp = isCelebrating ? 5.6 : 1.0 + state.crowdExcitement * 2.2;
    const speed = isCelebrating ? 14 : 4.2 + state.crowdExcitement * 4;
    const dy = crowdBounce(s, animTime, bounceAmp, speed);

    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(s.x, s.y + dy, s.size, 0, Math.PI * 2);
    ctx.fill();

    // Scarves go up during a goal eruption.
    if (isCelebrating && Math.sin(animTime * 11 + s.phase) > 0.25) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x - 4, s.y + dy - 2);
      ctx.lineTo(s.x + 4, s.y + dy - 7);
      ctx.stroke();
    }
  }
}

function drawAdvertisingBoards(ctx) {
  const boardY = 82;
  const boardH = 22;
  const count = 8;
  const segW = PITCH.width / count;
  for (let i = 0; i < count; i++) {
    const ad = AD_BOARDS[i % AD_BOARDS.length];
    const x = PITCH.left + i * segW;
    ctx.fillStyle = ad.bg;
    ctx.fillRect(x + 2, boardY, segW - 4, boardH);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 2, boardY, segW - 4, boardH);
    ctx.fillStyle = ad.fg;
    ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ad.label, x + segW / 2, boardY + boardH / 2 + 0.5);
  }
}

function drawMowedPitchAndLines(ctx) {
  // Alternating mowed turf stripes.
  const stripeCount = 12;
  const stripeW = PITCH.width / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#1d6f42' : '#19633a';
    ctx.fillRect(PITCH.left + i * stripeW, PITCH.top, stripeW + 0.5, PITCH.height);
  }

  // Soft floodlight sheen in the middle of the pitch.
  const sheen = ctx.createRadialGradient(PITCH.centerX, PITCH.centerY, 40, PITCH.centerX, PITCH.centerY, 560);
  sheen.addColorStop(0, 'rgba(180, 255, 200, 0.08)');
  sheen.addColorStop(1, 'rgba(0, 12, 8, 0.20)');
  ctx.fillStyle = sheen;
  ctx.fillRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);

  // Chalk markings.
  ctx.strokeStyle = 'rgba(244, 250, 246, 0.92)';
  ctx.lineWidth = 2.6;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.width, PITCH.height);

  ctx.beginPath();
  ctx.moveTo(PITCH.centerX, PITCH.top);
  ctx.lineTo(PITCH.centerX, PITCH.bottom);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, PITCH.centerRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#f6fff8';
  ctx.beginPath();
  ctx.arc(PITCH.centerX, PITCH.centerY, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // Penalty areas, six-yard boxes, spots and D-arcs at both ends.
  const drawEndMarkings = (isLeft) => {
    const xLine = isLeft ? PITCH.left : PITCH.right;
    const dir = isLeft ? 1 : -1;
    const penX = isLeft ? PITCH.left : PITCH.right - PITCH.penaltyDepth;
    const boxX = isLeft ? PITCH.left : PITCH.right - PITCH.goalBoxDepth;

    ctx.strokeRect(penX, PITCH.centerY - PITCH.penaltyHalfH, PITCH.penaltyDepth, PITCH.penaltyHalfH * 2);
    ctx.strokeRect(boxX, PITCH.centerY - PITCH.goalBoxHalfH, PITCH.goalBoxDepth, PITCH.goalBoxHalfH * 2);

    const spotX = xLine + dir * PITCH.penaltySpotOffset;
    ctx.fillStyle = '#f6fff8';
    ctx.beginPath();
    ctx.arc(spotX, PITCH.centerY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    if (isLeft) ctx.arc(spotX, PITCH.centerY, 64, -0.66, 0.66);
    else ctx.arc(spotX, PITCH.centerY, 64, Math.PI - 0.66, Math.PI + 0.66);
    ctx.stroke();
  };
  drawEndMarkings(true);
  drawEndMarkings(false);

  // Corner arcs and flags.
  const corners = [
    [PITCH.left, PITCH.top, 0, Math.PI / 2],
    [PITCH.right, PITCH.top, Math.PI / 2, Math.PI],
    [PITCH.right, PITCH.bottom, Math.PI, Math.PI * 1.5],
    [PITCH.left, PITCH.bottom, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, PITCH.cornerRadius, a0, a1);
    ctx.stroke();
    ctx.fillStyle = '#f6c343';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + 10, cy - 12);
    ctx.lineTo(cx + 2, cy - 15);
    ctx.closePath();
    ctx.fill();
  }
}

function drawGoalBackStructures(ctx, state, animTime) {
  const goalTop = PITCH.centerY - PITCH.goalHalfH;
  const goalH = PITCH.goalHalfH * 2;

  const drawOneGoal = (isLeft, ripple) => {
    const x0 = isLeft ? PITCH.left - PITCH.goalDepth : PITCH.right;
    const w = PITCH.goalDepth;
    const bulge = ripple * Math.sin(animTime * 28) * 7;

    ctx.fillStyle = 'rgba(7, 24, 16, 0.68)';
    ctx.fillRect(x0, goalTop, w, goalH);

    // Net mesh; the bulge makes it shudder when a goal goes in.
    ctx.strokeStyle = ripple > 0.05 ? 'rgba(255, 236, 150, 0.85)' : 'rgba(226, 238, 245, 0.36)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let x = x0; x <= x0 + w; x += 9) {
      ctx.moveTo(x + (isLeft ? -bulge * 0.4 : bulge * 0.4), goalTop);
      ctx.lineTo(x + (isLeft ? -bulge * 0.4 : bulge * 0.4), goalTop + goalH);
    }
    for (let y = goalTop; y <= goalTop + goalH; y += 10) {
      const midBulge = Math.sin(((y - goalTop) / goalH) * Math.PI) * bulge;
      ctx.moveTo(x0, y);
      ctx.quadraticCurveTo(x0 + w * 0.5 + (isLeft ? -midBulge : midBulge), y, x0 + w, y);
    }
    ctx.stroke();

    ctx.strokeStyle = '#d7e3ec';
    ctx.lineWidth = 3;
    ctx.strokeRect(x0, goalTop, w, goalH);
  };

  drawOneGoal(true, state.netRipple.left);
  drawOneGoal(false, state.netRipple.right);
}

function drawGoalTopCrossbars(ctx, state) {
  const goalTop = PITCH.centerY - PITCH.goalHalfH;
  const goalBottom = PITCH.centerY + PITCH.goalHalfH;
  const drawPosts = (xLine, glow) => {
    ctx.save();
    if (glow > 0.05) {
      ctx.shadowColor = '#f6c343';
      ctx.shadowBlur = 18 * glow;
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(xLine, goalTop);
    ctx.lineTo(xLine, goalBottom);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (const py of [goalTop, goalBottom]) {
      ctx.beginPath();
      ctx.arc(xLine, py, 5.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  drawPosts(PITCH.left, state.netRipple.left);
  drawPosts(PITCH.right, state.netRipple.right);
}

function drawTacticalIndicators(ctx, state, animTime) {
  const controlled = state.players.find((p) => p.id === state.controlledId);
  if (controlled && state.phase === 'playing') {
    // Gold ring under the player you control.
    ctx.strokeStyle = '#f6c343';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(controlled.x, controlled.y + 6, 22, 14, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Shot-charge arc filling up as the shot is held.
    if (state.shotCharging && state.shotCharge > 0.02) {
      const endAngle = -Math.PI / 2 + Math.PI * 2 * state.shotCharge;
      ctx.strokeStyle = state.shotCharge > 0.72 ? '#ff5733' : '#ffe047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(controlled.x, controlled.y, 26, -Math.PI / 2, endAngle);
      ctx.stroke();
    }

    // Dashed aim guide while the controlled player has the ball.
    if (state.ball.ownerId === controlled.id) {
      const dx = state.aimPoint.x - controlled.x;
      const dy = state.aimPoint.y - controlled.y;
      const dist = Math.min(130, Math.hypot(dx, dy));
      if (dist > 20) {
        const ang = Math.atan2(dy, dx);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 232, 118, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(controlled.x + Math.cos(ang) * 24, controlled.y + Math.sin(ang) * 24);
        ctx.lineTo(controlled.x + Math.cos(ang) * dist, controlled.y + Math.sin(ang) * dist);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Green chevron over the teammate a pass would reach.
  if (state.passTargetId && state.possessionTeam === 'home' && state.phase === 'playing') {
    const target = state.players.find((p) => p.id === state.passTargetId);
    if (target) {
      const bob = Math.sin(animTime * 7) * 3;
      ctx.fillStyle = '#7dffb2';
      ctx.beginPath();
      ctx.moveTo(target.x, target.y - 30 + bob);
      ctx.lineTo(target.x - 6, target.y - 39 + bob);
      ctx.lineTo(target.x + 6, target.y - 39 + bob);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawBallTrail(ctx, ball) {
  if (ball.trail.length < 2) return;
  for (let i = 1; i < ball.trail.length; i++) {
    const prev = ball.trail[i - 1];
    const curr = ball.trail[i];
    const isShot = curr.type === 'shot';
    const isLob = curr.type === 'lob';
    ctx.strokeStyle = isShot
      ? `rgba(255, 198, 66, ${Math.max(0, curr.alpha * 0.85)})`
      : isLob
        ? `rgba(125, 255, 188, ${Math.max(0, curr.alpha * 0.72)})`
        : `rgba(230, 247, 255, ${Math.max(0, curr.alpha * 0.65)})`;
    ctx.lineWidth = (isShot ? 7.5 : 4.5) * (i / ball.trail.length);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y - prev.z * 0.72);
    ctx.lineTo(curr.x, curr.y - curr.z * 0.72);
    ctx.stroke();
  }
}

function drawPlayersAndBallSorted(ctx, state, animTime) {
  const items = state.players.map((p) => ({ kind: 'player', y: p.y, ref: p }));
  items.push({ kind: 'ball', y: state.ball.y + 4, ref: state.ball });
  items.sort((a, b) => a.y - b.y);

  for (const item of items) {
    if (item.kind === 'player') drawPlayer(ctx, item.ref, state);
    else drawSoccerBall(ctx, item.ref);
  }
}

function drawPlayer(ctx, p, state) {
  const team = TEAMS[p.team];
  const isKeeper = p.role === 'GK';
  const jersey = isKeeper ? team.keeper : team.primary;
  const trim = isKeeper ? '#162820' : team.secondary;
  const isControlled = p.id === state.controlledId;

  // Ground shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + 11, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Running feet, alternating with the stride phase.
  const strideOffset = Math.sin(p.stride) * 5.5;
  ctx.fillStyle = '#11161d';
  ctx.beginPath();
  ctx.arc(p.x - 5 + Math.cos(p.facing) * strideOffset, p.y + 8, 3.6, 0, Math.PI * 2);
  ctx.arc(p.x + 5 - Math.cos(p.facing) * strideOffset, p.y + 8, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(p.x, p.y);
  // A diving keeper leans sideways.
  if (p.diveTimer > 0) ctx.rotate(p.diveDirY * 0.55);

  // Shorts.
  ctx.fillStyle = team.shorts;
  ctx.beginPath();
  ctx.roundRect(-10, 1, 20, 8, 3);
  ctx.fill();

  // Jersey with a coloured sash and a gold outline for the controlled player.
  ctx.fillStyle = jersey;
  ctx.strokeStyle = isControlled ? '#ffe56b' : '#0c151f';
  ctx.lineWidth = isControlled ? 2.2 : 1.6;
  ctx.beginPath();
  ctx.roundRect(-13, -12, 26, 16, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = trim;
  ctx.fillRect(-12, -10, 24, 4);

  // Head.
  ctx.fillStyle = '#f2c79d';
  ctx.beginPath();
  ctx.arc(0, -17, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.team === 'home' ? '#2c1e18' : '#1a2433';
  ctx.beginPath();
  ctx.arc(0, -19, 6.0, Math.PI, Math.PI * 2);
  ctx.fill();

  // Jersey number.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), 0, -2);
  ctx.restore();

  // Stamina bar under the controlled player and any tired runner.
  if (isControlled || p.stamina < 60) {
    const barW = 28;
    const barX = p.x - barW / 2;
    const barY = p.y + 18;
    ctx.fillStyle = 'rgba(8, 14, 22, 0.78)';
    ctx.fillRect(barX, barY, barW, 4);
    ctx.fillStyle = p.stamina < PHYSICS.lowStaminaThreshold ? '#ff5b5b' : '#58eb8f';
    ctx.fillRect(barX + 0.5, barY + 0.5, (barW - 1) * (p.stamina / 100), 3);
  }
}

function drawSoccerBall(ctx, ball) {
  // The shadow shrinks and lightens as the ball climbs, so height reads.
  const shadowScale = Math.max(0.45, 1 - ball.z / 140);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.38 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(ball.x + ball.z * 0.14, ball.y + 7, 10.5 * shadowScale, 5.8 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // The drawn ball lifts up the screen with z and grows slightly.
  const bx = ball.x;
  const by = ball.y - ball.z * 0.72;
  const r = PHYSICS.ballRadius * (1 + Math.min(0.45, ball.z / 115));

  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(ball.rot);

  const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#f0f4f8');
  grad.addColorStop(1, '#bcc8d4');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#141c26';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Pentagon panels make the spin visible at speed.
  ctx.fillStyle = '#18222e';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const px = Math.cos(a) * (r * 0.36);
    const py = Math.sin(a) * (r * 0.36);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + 0.31;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * (r * 0.82), Math.sin(a) * (r * 0.82), r * 0.19, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFloodlightBeams(ctx, state) {
  const corners = [
    [0, 0],
    [CANVAS_WIDTH, 0],
    [0, CANVAS_HEIGHT],
    [CANVAS_WIDTH, CANVAS_HEIGHT],
  ];
  const boost = state.phase === 'goal' ? 0.14 : 0.08;
  for (const [cx, cy] of corners) {
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 290);
    g.addColorStop(0, `rgba(255, 248, 214, ${boost * 1.9})`);
    g.addColorStop(0.45, `rgba(215, 238, 255, ${boost * 0.6})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
  }
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
    ctx.restore();
  }
}
