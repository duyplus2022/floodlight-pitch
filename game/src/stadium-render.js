// Broadcast night-stadium renderer: the bowl and its animated crowd, the ad
// boards, the mowed pitch with its chalk lines, goals with rippling nets,
// tactical markers, the players and the 2.5D ball, floodlight glow, and goal
// confetti. Canvas 2D only.

import { HOARDINGS, STAGE_HEIGHT, STAGE_WIDTH, BODY, FIELD, CLUBS } from './config.js';
import { createRng } from './random.js';

const TAU = Math.PI * 2;

// --- tiny drawing helpers -------------------------------------------------

function dot(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function disc(g, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
}

function ring(g, x, y, rx, ry) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.stroke();
}

function poly(g, points) {
  g.beginPath();
  points.forEach(([px, py], i) => {
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  });
  g.closePath();
  g.fill();
}

// --- crowd ------------------------------------------------------------------

// One fixed crowd layout, seeded so every frame draws the same spectators.
// The helper draws its random numbers in one fixed order (x jitter, y
// jitter, colour, phase, size) so the seeded layout stays stable.
function crowdLayout() {
  const rng = createRng(90210);
  const crowd = [];
  const pick = (palette) => palette[Math.floor(rng() * palette.length)];

  function oneFan(baseX, baseY, palette, sizeBase, sizeSpan, xJit, yJit, team) {
    return {
      x: baseX + (rng() - 0.5) * xJit,
      y: baseY + (rng() - 0.5) * yJit,
      color: pick(palette),
      phase: rng() * TAU,
      team,
      size: sizeBase + rng() * sizeSpan,
    };
  }

  // Top and bottom stands, three rows each.
  for (let row = 0; row < 3; row++) {
    for (let x = 86; x <= STAGE_WIDTH - 86; x += 15) {
      const homeEnd = x < STAGE_WIDTH * 0.5;
      const palette = homeEnd ? CLUBS.home.crowdColors : CLUBS.away.crowdColors;
      const team = homeEnd ? 'home' : 'away';
      crowd.push(oneFan(x, 20 + row * 16, palette, 3.4, 1.4, 6, 4, team));
      crowd.push(oneFan(x, STAGE_HEIGHT - 64 + row * 16, palette, 3.4, 1.4, 6, 4, team));
    }
  }

  // Left and right stands, two columns each.
  for (let col = 0; col < 2; col++) {
    for (let y = 96; y <= STAGE_HEIGHT - 96; y += 16) {
      crowd.push(oneFan(20 + col * 18, y, CLUBS.home.crowdColors, 3.5, 1.3, 5, 5, 'home'));
      crowd.push(oneFan(STAGE_WIDTH - 38 + col * 18, y, CLUBS.away.crowdColors, 3.5, 1.3, 5, 5, 'away'));
    }
  }
  return crowd;
}

const CROWD = crowdLayout();

// One spectator's vertical bounce: a rectified sine so the crowd hops up
// from its seat and lands back on it, never below the stand.
function fanBounce(fan, clock, amplitude, speed) {
  return -Math.abs(Math.sin(clock * speed + fan.phase)) * amplitude;
}

// --- scene ------------------------------------------------------------------

export function renderStadiumScene(g, match, clock) {
  g.save();
  if (match.cameraShake > 0.01) {
    const mag = match.cameraShake * 7;
    g.translate(Math.sin(clock * 55) * mag, Math.cos(clock * 61) * mag);
  }

  paintBowl(g, match, clock);
  paintHoardings(g);
  paintPitch(g);
  paintGoalNets(g, match, clock);
  paintMarkers(g, match, clock);
  paintTrail(g, match.ball);
  paintActorsSorted(g, match, clock);
  paintGoalPosts(g, match);
  paintFloodlights(g, match);
  paintConfetti(g, match);

  g.restore();
}

function paintBowl(g, match, clock) {
  g.fillStyle = '#0c1520';
  g.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  // Tiered concrete stands on all four sides.
  g.fillStyle = '#152232';
  g.fillRect(0, 0, STAGE_WIDTH, 76);
  g.fillRect(0, STAGE_HEIGHT - 80, STAGE_WIDTH, 80);
  g.fillRect(0, 76, 62, STAGE_HEIGHT - 156);
  g.fillRect(STAGE_WIDTH - 62, 76, 62, STAGE_HEIGHT - 156);

  // Dark apron around the pitch.
  g.fillStyle = '#183729';
  g.fillRect(62, 76, STAGE_WIDTH - 124, STAGE_HEIGHT - 156);

  // Spectators bounce with excitement; the scoring team's end erupts.
  const erupting = match.phase === 'goal' ? match.lastGoal?.team : null;
  for (const fan of CROWD) {
    const celebrating = erupting === fan.team;
    const amp = celebrating ? 5.6 : 1.0 + match.crowdExcitement * 2.2;
    const speed = celebrating ? 14 : 4.2 + match.crowdExcitement * 4;
    const dy = fanBounce(fan, clock, amp, speed);

    g.fillStyle = fan.color;
    dot(g, fan.x, fan.y + dy, fan.size);

    // Scarves go up during a goal eruption.
    if (celebrating && Math.sin(clock * 11 + fan.phase) > 0.25) {
      g.strokeStyle = fan.color;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(fan.x - 4, fan.y + dy - 2);
      g.lineTo(fan.x + 4, fan.y + dy - 7);
      g.stroke();
    }
  }
}

function paintHoardings(g) {
  const boardY = 82;
  const boardH = 22;
  const boards = 8;
  const segW = FIELD.width / boards;
  g.font = 'bold 10px "Trebuchet MS", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < boards; i++) {
    const ad = HOARDINGS[i % HOARDINGS.length];
    const x = FIELD.left + i * segW;
    g.fillStyle = ad.bg;
    g.fillRect(x + 2, boardY, segW - 4, boardH);
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 1;
    g.strokeRect(x + 2, boardY, segW - 4, boardH);
    g.fillStyle = ad.fg;
    g.fillText(ad.label, x + segW / 2, boardY + boardH / 2 + 0.5);
  }
}

function paintPitch(g) {
  // Alternating mowed turf stripes.
  const stripes = 12;
  const stripeW = FIELD.width / stripes;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 === 0 ? '#1d6f42' : '#19633a';
    g.fillRect(FIELD.left + i * stripeW, FIELD.top, stripeW + 0.5, FIELD.height);
  }

  // Soft floodlight sheen in the middle of the pitch.
  const sheen = g.createRadialGradient(FIELD.centerX, FIELD.centerY, 40, FIELD.centerX, FIELD.centerY, 560);
  sheen.addColorStop(0, 'rgba(180, 255, 200, 0.08)');
  sheen.addColorStop(1, 'rgba(0, 12, 8, 0.20)');
  g.fillStyle = sheen;
  g.fillRect(FIELD.left, FIELD.top, FIELD.width, FIELD.height);

  // Chalk markings.
  g.strokeStyle = 'rgba(244, 250, 246, 0.92)';
  g.lineWidth = 2.6;
  g.strokeRect(FIELD.left, FIELD.top, FIELD.width, FIELD.height);

  g.beginPath();
  g.moveTo(FIELD.centerX, FIELD.top);
  g.lineTo(FIELD.centerX, FIELD.bottom);
  g.stroke();

  g.beginPath();
  g.arc(FIELD.centerX, FIELD.centerY, FIELD.centerRadius, 0, TAU);
  g.stroke();

  g.fillStyle = '#f6fff8';
  dot(g, FIELD.centerX, FIELD.centerY, 4.2);

  paintEndMarkings(g, true);
  paintEndMarkings(g, false);

  // Corner arcs and flags.
  const corners = [
    [FIELD.left, FIELD.top, 0, Math.PI / 2],
    [FIELD.right, FIELD.top, Math.PI / 2, Math.PI],
    [FIELD.right, FIELD.bottom, Math.PI, Math.PI * 1.5],
    [FIELD.left, FIELD.bottom, Math.PI * 1.5, TAU],
  ];
  for (let c = 0; c < corners.length; c++) {
    const [cx, cy, a0, a1] = corners[c];
    g.beginPath();
    g.arc(cx, cy, FIELD.cornerRadius, a0, a1);
    g.stroke();
    g.fillStyle = '#f6c343';
    poly(g, [[cx, cy], [cx + 10, cy - 12], [cx + 2, cy - 15]]);
  }
}

// Penalty area, six-yard box, spot and D-arc at one end.
function paintEndMarkings(g, isLeft) {
  const lineX = isLeft ? FIELD.left : FIELD.right;
  const dir = isLeft ? 1 : -1;
  const penX = isLeft ? FIELD.left : FIELD.right - FIELD.penaltyDepth;
  const boxX = isLeft ? FIELD.left : FIELD.right - FIELD.goalBoxDepth;

  g.strokeRect(penX, FIELD.centerY - FIELD.penaltyHalfH, FIELD.penaltyDepth, FIELD.penaltyHalfH * 2);
  g.strokeRect(boxX, FIELD.centerY - FIELD.goalBoxHalfH, FIELD.goalBoxDepth, FIELD.goalBoxHalfH * 2);

  const spotX = lineX + dir * FIELD.penaltySpotOffset;
  g.fillStyle = '#f6fff8';
  dot(g, spotX, FIELD.centerY, 3.6);

  g.beginPath();
  if (isLeft) g.arc(spotX, FIELD.centerY, 64, -0.66, 0.66);
  else g.arc(spotX, FIELD.centerY, 64, Math.PI - 0.66, Math.PI + 0.66);
  g.stroke();
}

function paintGoalNets(g, match, clock) {
  const goalTop = FIELD.centerY - FIELD.goalHalfH;
  const goalH = FIELD.goalHalfH * 2;

  const paintOneNet = (isLeft, ripple) => {
    const x0 = isLeft ? FIELD.left - FIELD.goalDepth : FIELD.right;
    const w = FIELD.goalDepth;
    const bulge = ripple * Math.sin(clock * 28) * 7;

    g.fillStyle = 'rgba(7, 24, 16, 0.68)';
    g.fillRect(x0, goalTop, w, goalH);

    // Net mesh; the bulge makes it shudder when a goal goes in.
    g.strokeStyle = ripple > 0.05 ? 'rgba(255, 236, 150, 0.85)' : 'rgba(226, 238, 245, 0.36)';
    g.lineWidth = 1.1;
    g.beginPath();
    for (let x = x0; x <= x0 + w; x += 9) {
      const sway = (isLeft ? -bulge : bulge) * 0.4;
      g.moveTo(x + sway, goalTop);
      g.lineTo(x + sway, goalTop + goalH);
    }
    for (let y = goalTop; y <= goalTop + goalH; y += 10) {
      const midBulge = Math.sin(((y - goalTop) / goalH) * Math.PI) * bulge;
      g.moveTo(x0, y);
      g.quadraticCurveTo(x0 + w * 0.5 + (isLeft ? -midBulge : midBulge), y, x0 + w, y);
    }
    g.stroke();

    g.strokeStyle = '#d7e3ec';
    g.lineWidth = 3;
    g.strokeRect(x0, goalTop, w, goalH);
  };

  paintOneNet(true, match.netRipple.left);
  paintOneNet(false, match.netRipple.right);
}

function paintGoalPosts(g, match) {
  const goalTop = FIELD.centerY - FIELD.goalHalfH;
  const goalBottom = FIELD.centerY + FIELD.goalHalfH;
  const paintPosts = (lineX, glow) => {
    g.save();
    if (glow > 0.05) {
      g.shadowColor = '#f6c343';
      g.shadowBlur = 18 * glow;
    }
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4.6;
    g.beginPath();
    g.moveTo(lineX, goalTop);
    g.lineTo(lineX, goalBottom);
    g.stroke();
    g.fillStyle = '#ffffff';
    dot(g, lineX, goalTop, 5.2);
    dot(g, lineX, goalBottom, 5.2);
    g.restore();
  };
  paintPosts(FIELD.left, match.netRipple.left);
  paintPosts(FIELD.right, match.netRipple.right);
}

function paintMarkers(g, match, clock) {
  const controlled = match.players.find((p) => p.id === match.controlledId);
  if (!controlled || match.phase !== 'playing') return;

  // Gold ring under the player you control.
  g.strokeStyle = '#f6c343';
  g.lineWidth = 2.4;
  ring(g, controlled.x, controlled.y + 6, 22, 14);

  // Shot-charge arc filling up as the shot is held.
  if (match.shotCharging && match.shotCharge > 0.02) {
    const endAngle = -Math.PI / 2 + TAU * match.shotCharge;
    g.strokeStyle = match.shotCharge > 0.72 ? '#ff5733' : '#ffe047';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(controlled.x, controlled.y, 26, -Math.PI / 2, endAngle);
    g.stroke();
  }

  // Dashed aim guide while the controlled player has the ball.
  if (match.ball.ownerId === controlled.id) {
    const dx = match.aimPoint.x - controlled.x;
    const dy = match.aimPoint.y - controlled.y;
    const dist = Math.min(130, Math.hypot(dx, dy));
    if (dist > 20) {
      const ang = Math.atan2(dy, dx);
      g.save();
      g.strokeStyle = 'rgba(255, 232, 118, 0.55)';
      g.lineWidth = 1.8;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.moveTo(controlled.x + Math.cos(ang) * 24, controlled.y + Math.sin(ang) * 24);
      g.lineTo(controlled.x + Math.cos(ang) * dist, controlled.y + Math.sin(ang) * dist);
      g.stroke();
      g.restore();
    }
  }

  // Green chevron over the team-mate a pass would reach.
  if (match.passTargetId && match.possessionTeam === 'home') {
    const target = match.players.find((p) => p.id === match.passTargetId);
    if (target) {
      const bob = Math.sin(clock * 7) * 3;
      g.fillStyle = '#7dffb2';
      poly(g, [
        [target.x, target.y - 30 + bob],
        [target.x - 6, target.y - 39 + bob],
        [target.x + 6, target.y - 39 + bob],
      ]);
    }
  }
}

function paintTrail(g, ball) {
  if (ball.trail.length < 2) return;
  for (let i = 1; i < ball.trail.length; i++) {
    const prev = ball.trail[i - 1];
    const curr = ball.trail[i];
    const isShot = curr.type === 'shot';
    const isLob = curr.type === 'lob';
    const alpha = Math.max(0, curr.alpha * (isShot ? 0.85 : isLob ? 0.72 : 0.65));
    g.strokeStyle = isShot
      ? 'rgba(255, 198, 66, ' + alpha + ')'
      : isLob
        ? 'rgba(125, 255, 188, ' + alpha + ')'
        : 'rgba(230, 247, 255, ' + alpha + ')';
    g.lineWidth = (isShot ? 7.5 : 4.5) * (i / ball.trail.length);
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(prev.x, prev.y - prev.z * 0.72);
    g.lineTo(curr.x, curr.y - curr.z * 0.72);
    g.stroke();
  }
}

function paintActorsSorted(g, match, clock) {
  const items = match.players.map((p) => ({ kind: 'player', y: p.y, ref: p }));
  items.push({ kind: 'ball', y: match.ball.y + 4, ref: match.ball });
  items.sort((a, b) => a.y - b.y);

  for (const item of items) {
    if (item.kind === 'player') paintPlayer(g, item.ref, match);
    else paintBall(g, item.ref);
  }
}

function paintPlayer(g, p, match) {
  const team = CLUBS[p.team];
  const isKeeper = p.role === 'GK';
  const jersey = isKeeper ? team.keeper : team.primary;
  const trim = isKeeper ? '#162820' : team.secondary;
  const isControlled = p.id === match.controlledId;

  // Ground shadow.
  g.fillStyle = 'rgba(0, 0, 0, 0.34)';
  disc(g, p.x, p.y + 11, 14, 7);

  // Running feet, alternating with the stride phase.
  const step = Math.sin(p.stride) * 5.5;
  const facingCos = Math.cos(p.facing);
  g.fillStyle = '#11161d';
  dot(g, p.x - 5 + facingCos * step, p.y + 8, 3.6);
  dot(g, p.x + 5 - facingCos * step, p.y + 8, 3.6);

  g.save();
  g.translate(p.x, p.y);
  // A diving keeper leans sideways.
  if (p.diveTimer > 0) g.rotate(p.diveDirY * 0.55);

  // Shorts.
  g.fillStyle = team.shorts;
  g.beginPath();
  g.roundRect(-10, 1, 20, 8, 3);
  g.fill();

  // Jersey with a coloured sash and a gold outline for the controlled player.
  g.fillStyle = jersey;
  g.strokeStyle = isControlled ? '#ffe56b' : '#0c151f';
  g.lineWidth = isControlled ? 2.2 : 1.6;
  g.beginPath();
  g.roundRect(-13, -12, 26, 16, 6);
  g.fill();
  g.stroke();

  g.fillStyle = trim;
  g.fillRect(-12, -10, 24, 4);

  // Head.
  g.fillStyle = '#f2c79d';
  dot(g, 0, -17, 6.2);
  g.fillStyle = p.team === 'home' ? '#2c1e18' : '#1a2433';
  g.beginPath();
  g.arc(0, -19, 6.0, Math.PI, TAU);
  g.fill();

  // Jersey number.
  g.fillStyle = '#ffffff';
  g.font = 'bold 10px "Trebuchet MS", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(p.num), 0, -2);
  g.restore();

  // Stamina bar under the controlled player and any tired runner.
  if (isControlled || p.stamina < 60) {
    const barW = 28;
    const barX = p.x - barW / 2;
    const barY = p.y + 18;
    g.fillStyle = 'rgba(8, 14, 22, 0.78)';
    g.fillRect(barX, barY, barW, 4);
    g.fillStyle = p.stamina < BODY.lowStaminaThreshold ? '#ff5b5b' : '#58eb8f';
    g.fillRect(barX + 0.5, barY + 0.5, (barW - 1) * (p.stamina / 100), 3);
  }
}

function paintBall(g, ball) {
  // The shadow shrinks and lightens as the ball climbs, so height reads.
  const shadowScale = Math.max(0.45, 1 - ball.z / 140);
  g.fillStyle = 'rgba(0, 0, 0, ' + 0.38 * shadowScale + ')';
  disc(g, ball.x + ball.z * 0.14, ball.y + 7, 10.5 * shadowScale, 5.8 * shadowScale);

  // The drawn ball lifts up the screen with z and grows slightly.
  const bx = ball.x;
  const by = ball.y - ball.z * 0.72;
  const r = BODY.ballRadius * (1 + Math.min(0.45, ball.z / 115));

  g.save();
  g.translate(bx, by);
  g.rotate(ball.rot);

  const grad = g.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#f0f4f8');
  grad.addColorStop(1, '#bcc8d4');
  g.fillStyle = grad;
  g.strokeStyle = '#141c26';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
  g.stroke();

  // Pentagon panels make the spin visible at speed.
  const panelPts = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5;
    panelPts.push([Math.cos(a) * (r * 0.36), Math.sin(a) * (r * 0.36)]);
  }
  g.fillStyle = '#18222e';
  poly(g, panelPts);

  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 + 0.31;
    dot(g, Math.cos(a) * (r * 0.82), Math.sin(a) * (r * 0.82), r * 0.19);
  }
  g.restore();
}

function paintFloodlights(g, match) {
  const corners = [
    [0, 0],
    [STAGE_WIDTH, 0],
    [0, STAGE_HEIGHT],
    [STAGE_WIDTH, STAGE_HEIGHT],
  ];
  const boost = match.phase === 'goal' ? 0.14 : 0.08;
  for (let c = 0; c < corners.length; c++) {
    const [cx, cy] = corners[c];
    const glow = g.createRadialGradient(cx, cy, 8, cx, cy, 290);
    glow.addColorStop(0, 'rgba(255, 248, 214, ' + boost * 1.9 + ')');
    glow.addColorStop(0.45, 'rgba(215, 238, 255, ' + boost * 0.6 + ')');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  }
}

function paintConfetti(g, match) {
  for (const c of match.confetti) {
    g.save();
    g.translate(c.x, c.y);
    g.rotate(c.rot);
    g.fillStyle = c.color;
    g.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
    g.restore();
  }
}
