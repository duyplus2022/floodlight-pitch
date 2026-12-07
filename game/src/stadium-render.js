// Broadcast night-stadium renderer: the bowl and its animated crowd, the ad
// boards, the mowed pitch with its chalk lines, goals with rippling nets,
// tactical markers, the players and the 2.5D ball, floodlight glow, and goal
// confetti. Canvas 2D only.

import { HOARDINGS, STAGE_HEIGHT, STAGE_WIDTH, BODY, FIELD, CLUBS } from './config.js';
import { createRng } from './random.js';

const FULL_CIRCLE = Math.PI * 2;

// --- small drawing helpers ------------------------------------------------

function dot(cv, x, y, r) {
  cv.beginPath();
  cv.arc(x, y, r, 0, FULL_CIRCLE);
  cv.fill();
}

function ellipseFill(cv, x, y, rx, ry) {
  cv.beginPath();
  cv.ellipse(x, y, rx, ry, 0, 0, FULL_CIRCLE);
  cv.fill();
}

function ellipseStroke(cv, x, y, rx, ry) {
  cv.beginPath();
  cv.ellipse(x, y, rx, ry, 0, 0, FULL_CIRCLE);
  cv.stroke();
}

function polyFill(cv, points) {
  cv.beginPath();
  for (let i = 0; i < points.length; i++) {
    const [px, py] = points[i];
    if (i === 0) cv.moveTo(px, py);
    else cv.lineTo(px, py);
  }
  cv.closePath();
  cv.fill();
}

// --- crowd ------------------------------------------------------------------

// One fixed crowd layout, seeded so every frame draws the same spectators.
// The helper draws its random numbers in one fixed order (x jitter, y
// jitter, colour, phase, size) so the seeded layout stays stable.
function seedCrowd() {
  const rng = createRng(90210);
  const crowd = [];
  const pick = (palette) => palette[Math.floor(rng() * palette.length)];

  function makeFan(baseX, baseY, palette, sizeBase, sizeSpan, xJit, yJit, team) {
    return {
      x: baseX + (rng() - 0.5) * xJit,
      y: baseY + (rng() - 0.5) * yJit,
      color: pick(palette),
      phase: rng() * FULL_CIRCLE,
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
      crowd.push(makeFan(x, 20 + row * 16, palette, 3.4, 1.4, 6, 4, team));
      crowd.push(makeFan(x, STAGE_HEIGHT - 64 + row * 16, palette, 3.4, 1.4, 6, 4, team));
    }
  }

  // Left and right stands, two columns each.
  for (let col = 0; col < 2; col++) {
    for (let y = 96; y <= STAGE_HEIGHT - 96; y += 16) {
      crowd.push(makeFan(20 + col * 18, y, CLUBS.home.crowdColors, 3.5, 1.3, 5, 5, 'home'));
      crowd.push(makeFan(STAGE_WIDTH - 38 + col * 18, y, CLUBS.away.crowdColors, 3.5, 1.3, 5, 5, 'away'));
    }
  }
  return crowd;
}

const FANS = seedCrowd();

// One spectator's vertical bounce: a rectified sine so the crowd hops up
// from its seat and lands back on it, never below the stand.
function hopHeight(f, t, amplitude, speed) {
  return -Math.abs(Math.sin(t * speed + f.phase)) * amplitude;
}

// --- scene ------------------------------------------------------------------

export function renderStadiumScene(cv, m, t) {
  cv.save();
  if (m.cameraShake > 0.01) {
    const mag = m.cameraShake * 7;
    cv.translate(Math.sin(t * 55) * mag, Math.cos(t * 61) * mag);
  }

  renderBowl(cv, m, t);
  renderHoardings(cv);
  renderPitch(cv);
  renderGoalNets(cv, m, t);
  renderMarkers(cv, m, t);
  renderTrail(cv, m.ball);
  renderActorsSorted(cv, m, t);
  renderGoalPosts(cv, m);
  renderFloodlights(cv, m);
  renderConfetti(cv, m);

  cv.restore();
}

function renderBowl(cv, m, t) {
  cv.fillStyle = '#0c1520';
  cv.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  // Tiered concrete stands on all four sides.
  cv.fillStyle = '#152232';
  cv.fillRect(0, 0, STAGE_WIDTH, 76);
  cv.fillRect(0, STAGE_HEIGHT - 80, STAGE_WIDTH, 80);
  cv.fillRect(0, 76, 62, STAGE_HEIGHT - 156);
  cv.fillRect(STAGE_WIDTH - 62, 76, 62, STAGE_HEIGHT - 156);

  // Dark apron around the pitch.
  cv.fillStyle = '#183729';
  cv.fillRect(62, 76, STAGE_WIDTH - 124, STAGE_HEIGHT - 156);

  // Spectators bounce with excitement; the scoring team's end erupts.
  const erupting = m.phase === 'goal' ? m.lastGoal?.team : null;
  for (let i = 0; i < FANS.length; i++) {
    const f = FANS[i];
    const celebrating = erupting === f.team;
    const amp = celebrating ? 5.6 : 1.0 + m.crowdExcitement * 2.2;
    const speed = celebrating ? 14 : 4.2 + m.crowdExcitement * 4;
    const dy = hopHeight(f, t, amp, speed);

    cv.fillStyle = f.color;
    dot(cv, f.x, f.y + dy, f.size);

    // Scarves go up during a goal eruption.
    if (celebrating && Math.sin(t * 11 + f.phase) > 0.25) {
      cv.strokeStyle = f.color;
      cv.lineWidth = 2;
      cv.beginPath();
      cv.moveTo(f.x - 4, f.y + dy - 2);
      cv.lineTo(f.x + 4, f.y + dy - 7);
      cv.stroke();
    }
  }
}

function renderHoardings(cv) {
  const boardY = 82;
  const boardH = 22;
  const boards = 8;
  const segW = FIELD.width / boards;
  cv.font = 'bold 10px "Trebuchet MS", sans-serif';
  cv.textAlign = 'center';
  cv.textBaseline = 'middle';
  for (let i = 0; i < boards; i++) {
    const ad = HOARDINGS[i % HOARDINGS.length];
    const x = FIELD.left + i * segW;
    cv.fillStyle = ad.bg;
    cv.fillRect(x + 2, boardY, segW - 4, boardH);
    cv.strokeStyle = 'rgba(255,255,255,0.18)';
    cv.lineWidth = 1;
    cv.strokeRect(x + 2, boardY, segW - 4, boardH);
    cv.fillStyle = ad.fg;
    cv.fillText(ad.label, x + segW / 2, boardY + boardH / 2 + 0.5);
  }
}

function renderPitch(cv) {
  // Alternating mowed turf stripes.
  const stripes = 12;
  const stripeW = FIELD.width / stripes;
  for (let i = 0; i < stripes; i++) {
    cv.fillStyle = i % 2 === 0 ? '#1d6f42' : '#19633a';
    cv.fillRect(FIELD.left + i * stripeW, FIELD.top, stripeW + 0.5, FIELD.height);
  }

  // Soft floodlight sheen in the middle of the pitch.
  const sheen = cv.createRadialGradient(FIELD.centerX, FIELD.centerY, 40, FIELD.centerX, FIELD.centerY, 560);
  sheen.addColorStop(0, 'rgba(180, 255, 200, 0.08)');
  sheen.addColorStop(1, 'rgba(0, 12, 8, 0.20)');
  cv.fillStyle = sheen;
  cv.fillRect(FIELD.left, FIELD.top, FIELD.width, FIELD.height);

  // Chalk markings.
  cv.strokeStyle = 'rgba(244, 250, 246, 0.92)';
  cv.lineWidth = 2.6;
  cv.strokeRect(FIELD.left, FIELD.top, FIELD.width, FIELD.height);

  cv.beginPath();
  cv.moveTo(FIELD.centerX, FIELD.top);
  cv.lineTo(FIELD.centerX, FIELD.bottom);
  cv.stroke();

  cv.beginPath();
  cv.arc(FIELD.centerX, FIELD.centerY, FIELD.centerRadius, 0, FULL_CIRCLE);
  cv.stroke();

  cv.fillStyle = '#f6fff8';
  dot(cv, FIELD.centerX, FIELD.centerY, 4.2);

  renderEndMarkings(cv, true);
  renderEndMarkings(cv, false);

  // Corner arcs and flags.
  const corners = [
    [FIELD.left, FIELD.top, 0, Math.PI / 2],
    [FIELD.right, FIELD.top, Math.PI / 2, Math.PI],
    [FIELD.right, FIELD.bottom, Math.PI, Math.PI * 1.5],
    [FIELD.left, FIELD.bottom, Math.PI * 1.5, FULL_CIRCLE],
  ];
  for (let c = 0; c < corners.length; c++) {
    const [cx, cy, a0, a1] = corners[c];
    cv.beginPath();
    cv.arc(cx, cy, FIELD.cornerRadius, a0, a1);
    cv.stroke();
    cv.fillStyle = '#f6c343';
    polyFill(cv, [[cx, cy], [cx + 10, cy - 12], [cx + 2, cy - 15]]);
  }
}

// Penalty area, six-yard box, spot and D-arc at one end.
function renderEndMarkings(cv, isLeft) {
  const lineX = isLeft ? FIELD.left : FIELD.right;
  const dir = isLeft ? 1 : -1;
  const penX = isLeft ? FIELD.left : FIELD.right - FIELD.penaltyDepth;
  const boxX = isLeft ? FIELD.left : FIELD.right - FIELD.goalBoxDepth;

  cv.strokeRect(penX, FIELD.centerY - FIELD.penaltyHalfH, FIELD.penaltyDepth, FIELD.penaltyHalfH * 2);
  cv.strokeRect(boxX, FIELD.centerY - FIELD.goalBoxHalfH, FIELD.goalBoxDepth, FIELD.goalBoxHalfH * 2);

  const spotX = lineX + dir * FIELD.penaltySpotOffset;
  cv.fillStyle = '#f6fff8';
  dot(cv, spotX, FIELD.centerY, 3.6);

  cv.beginPath();
  if (isLeft) cv.arc(spotX, FIELD.centerY, 64, -0.66, 0.66);
  else cv.arc(spotX, FIELD.centerY, 64, Math.PI - 0.66, Math.PI + 0.66);
  cv.stroke();
}

function renderGoalNets(cv, m, t) {
  const goalTop = FIELD.centerY - FIELD.goalHalfH;
  const goalH = FIELD.goalHalfH * 2;

  const renderOneNet = (isLeft, ripple) => {
    const x0 = isLeft ? FIELD.left - FIELD.goalDepth : FIELD.right;
    const w = FIELD.goalDepth;
    const bulge = ripple * Math.sin(t * 28) * 7;

    cv.fillStyle = 'rgba(7, 24, 16, 0.68)';
    cv.fillRect(x0, goalTop, w, goalH);

    // Net mesh; the bulge makes it shudder when a goal goes in.
    cv.strokeStyle = ripple > 0.05
      ? 'rgba(255, 236, 150, 0.85)'
      : 'rgba(226, 238, 245, 0.36)';
    cv.lineWidth = 1.1;
    cv.beginPath();
    for (let x = x0; x <= x0 + w; x += 9) {
      const sway = (isLeft ? -bulge : bulge) * 0.4;
      cv.moveTo(x + sway, goalTop);
      cv.lineTo(x + sway, goalTop + goalH);
    }
    for (let y = goalTop; y <= goalTop + goalH; y += 10) {
      const midBulge = Math.sin(((y - goalTop) / goalH) * Math.PI) * bulge;
      cv.moveTo(x0, y);
      cv.quadraticCurveTo(x0 + w * 0.5 + (isLeft ? -midBulge : midBulge), y, x0 + w, y);
    }
    cv.stroke();

    cv.strokeStyle = '#d7e3ec';
    cv.lineWidth = 3;
    cv.strokeRect(x0, goalTop, w, goalH);
  };

  renderOneNet(true, m.netRipple.left);
  renderOneNet(false, m.netRipple.right);
}

function renderGoalPosts(cv, m) {
  const goalTop = FIELD.centerY - FIELD.goalHalfH;
  const goalBottom = FIELD.centerY + FIELD.goalHalfH;
  const renderPosts = (lineX, glow) => {
    cv.save();
    if (glow > 0.05) {
      cv.shadowColor = '#f6c343';
      cv.shadowBlur = 18 * glow;
    }
    cv.strokeStyle = '#ffffff';
    cv.lineWidth = 4.6;
    cv.beginPath();
    cv.moveTo(lineX, goalTop);
    cv.lineTo(lineX, goalBottom);
    cv.stroke();
    cv.fillStyle = '#ffffff';
    dot(cv, lineX, goalTop, 5.2);
    dot(cv, lineX, goalBottom, 5.2);
    cv.restore();
  };
  renderPosts(FIELD.left, m.netRipple.left);
  renderPosts(FIELD.right, m.netRipple.right);
}

function renderMarkers(cv, m, t) {
  const star = m.players.find((pl) => pl.id === m.controlledId);
  if (!star || m.phase !== 'playing') return;

  // Gold ring under the player you control.
  cv.strokeStyle = '#f6c343';
  cv.lineWidth = 2.4;
  ellipseStroke(cv, star.x, star.y + 6, 22, 14);

  // Shot-charge arc filling up as the shot is held.
  if (m.shotCharging && m.shotCharge > 0.02) {
    const endAngle = -Math.PI / 2 + FULL_CIRCLE * m.shotCharge;
    cv.strokeStyle = m.shotCharge > 0.72 ? '#ff5733' : '#ffe047';
    cv.lineWidth = 4;
    cv.beginPath();
    cv.arc(star.x, star.y, 26, -Math.PI / 2, endAngle);
    cv.stroke();
  }

  // Dashed aim guide while the controlled player has the ball.
  if (m.ball.ownerId === star.id) {
    const dx = m.aimPoint.x - star.x;
    const dy = m.aimPoint.y - star.y;
    const dist = Math.min(130, Math.hypot(dx, dy));
    if (dist > 20) {
      const ang = Math.atan2(dy, dx);
      cv.save();
      cv.strokeStyle = 'rgba(255, 232, 118, 0.55)';
      cv.lineWidth = 1.8;
      cv.setLineDash([6, 6]);
      cv.beginPath();
      cv.moveTo(star.x + Math.cos(ang) * 24, star.y + Math.sin(ang) * 24);
      cv.lineTo(star.x + Math.cos(ang) * dist, star.y + Math.sin(ang) * dist);
      cv.stroke();
      cv.restore();
    }
  }

  // Green chevron over the team-mate a pass would reach.
  if (m.passTargetId && m.possessionTeam === 'home') {
    const mark = m.players.find((pl) => pl.id === m.passTargetId);
    if (mark) {
      const bob = Math.sin(t * 7) * 3;
      cv.fillStyle = '#7dffb2';
      polyFill(cv, [
        [mark.x, mark.y - 30 + bob],
        [mark.x - 6, mark.y - 39 + bob],
        [mark.x + 6, mark.y - 39 + bob],
      ]);
    }
  }
}

function renderTrail(cv, bl) {
  if (bl.trail.length < 2) return;
  for (let i = 1; i < bl.trail.length; i++) {
    const prev = bl.trail[i - 1];
    const curr = bl.trail[i];
    const isShot = curr.type === 'shot';
    const isLob = curr.type === 'lob';
    const alpha = Math.max(0, curr.alpha * (isShot ? 0.85 : isLob ? 0.72 : 0.65));
    if (isShot) cv.strokeStyle = 'rgba(255, 198, 66, ' + alpha + ')';
    else if (isLob) cv.strokeStyle = 'rgba(125, 255, 188, ' + alpha + ')';
    else cv.strokeStyle = 'rgba(230, 247, 255, ' + alpha + ')';
    cv.lineWidth = (isShot ? 7.5 : 4.5) * (i / bl.trail.length);
    cv.lineCap = 'round';
    cv.beginPath();
    cv.moveTo(prev.x, prev.y - prev.z * 0.72);
    cv.lineTo(curr.x, curr.y - curr.z * 0.72);
    cv.stroke();
  }
}

function renderActorsSorted(cv, m, t) {
  const items = m.players.map((pl) => ({ kind: 'player', y: pl.y, ref: pl }));
  items.push({ kind: 'ball', y: m.ball.y + 4, ref: m.ball });
  items.sort((a, b) => a.y - b.y);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'player') renderPlayer(cv, item.ref, m);
    else renderBall(cv, item.ref);
  }
}

function renderPlayer(cv, pl, m) {
  const team = CLUBS[pl.team];
  const keeper = pl.role === 'GK';
  const jersey = keeper ? team.keeper : team.primary;
  const trim = keeper ? '#162820' : team.secondary;
  const isControlled = pl.id === m.controlledId;

  // Ground shadow.
  cv.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ellipseFill(cv, pl.x, pl.y + 11, 14, 7);

  // Running feet, alternating with the stride phase.
  const step = Math.sin(pl.stride) * 5.5;
  const facingCos = Math.cos(pl.facing);
  cv.fillStyle = '#11161d';
  dot(cv, pl.x - 5 + facingCos * step, pl.y + 8, 3.6);
  dot(cv, pl.x + 5 - facingCos * step, pl.y + 8, 3.6);

  cv.save();
  cv.translate(pl.x, pl.y);
  // A diving keeper leans sideways.
  if (pl.diveTimer > 0) cv.rotate(pl.diveDirY * 0.55);

  // Shorts.
  cv.fillStyle = team.shorts;
  cv.beginPath();
  cv.roundRect(-10, 1, 20, 8, 3);
  cv.fill();

  // Jersey with a coloured sash and a gold outline for the controlled player.
  cv.fillStyle = jersey;
  cv.strokeStyle = isControlled ? '#ffe56b' : '#0c151f';
  cv.lineWidth = isControlled ? 2.2 : 1.6;
  cv.beginPath();
  cv.roundRect(-13, -12, 26, 16, 6);
  cv.fill();
  cv.stroke();

  cv.fillStyle = trim;
  cv.fillRect(-12, -10, 24, 4);

  // Head.
  cv.fillStyle = '#f2c79d';
  dot(cv, 0, -17, 6.2);
  cv.fillStyle = pl.team === 'home' ? '#2c1e18' : '#1a2433';
  cv.beginPath();
  cv.arc(0, -19, 6.0, Math.PI, FULL_CIRCLE);
  cv.fill();

  // Jersey number.
  cv.fillStyle = '#ffffff';
  cv.font = 'bold 10px "Trebuchet MS", sans-serif';
  cv.textAlign = 'center';
  cv.textBaseline = 'middle';
  cv.fillText(String(pl.num), 0, -2);
  cv.restore();

  // Stamina bar under the controlled player and any tired runner.
  if (isControlled || pl.stamina < 60) {
    const barW = 28;
    const barX = pl.x - barW / 2;
    const barY = pl.y + 18;
    cv.fillStyle = 'rgba(8, 14, 22, 0.78)';
    cv.fillRect(barX, barY, barW, 4);
    cv.fillStyle = pl.stamina < BODY.lowStaminaThreshold ? '#ff5b5b' : '#58eb8f';
    cv.fillRect(barX + 0.5, barY + 0.5, (barW - 1) * (pl.stamina / 100), 3);
  }
}

function renderBall(cv, bl) {
  // The shadow shrinks and lightens as the ball climbs, so height reads.
  const shadowScale = Math.max(0.45, 1 - bl.z / 140);
  cv.fillStyle = 'rgba(0, 0, 0, ' + 0.38 * shadowScale + ')';
  ellipseFill(cv, bl.x + bl.z * 0.14, bl.y + 7, 10.5 * shadowScale, 5.8 * shadowScale);

  // The drawn ball lifts up the screen with z and grows slightly.
  const bx = bl.x;
  const by = bl.y - bl.z * 0.72;
  const r = BODY.ballRadius * (1 + Math.min(0.45, bl.z / 115));

  cv.save();
  cv.translate(bx, by);
  cv.rotate(bl.rot);

  const grad = cv.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.75, '#f0f4f8');
  grad.addColorStop(1, '#bcc8d4');
  cv.fillStyle = grad;
  cv.strokeStyle = '#141c26';
  cv.lineWidth = 1.6;
  cv.beginPath();
  cv.arc(0, 0, r, 0, FULL_CIRCLE);
  cv.fill();
  cv.stroke();

  // Pentagon panels make the spin visible at speed.
  const panelPts = [];
  for (let i = 0; i < 5; i++) {
    const a = (i * FULL_CIRCLE) / 5;
    panelPts.push([Math.cos(a) * (r * 0.36), Math.sin(a) * (r * 0.36)]);
  }
  cv.fillStyle = '#18222e';
  polyFill(cv, panelPts);

  for (let i = 0; i < 5; i++) {
    const a = (i * FULL_CIRCLE) / 5 + 0.31;
    dot(cv, Math.cos(a) * (r * 0.82), Math.sin(a) * (r * 0.82), r * 0.19);
  }
  cv.restore();
}

function renderFloodlights(cv, m) {
  const corners = [
    [0, 0],
    [STAGE_WIDTH, 0],
    [0, STAGE_HEIGHT],
    [STAGE_WIDTH, STAGE_HEIGHT],
  ];
  const boost = m.phase === 'goal' ? 0.14 : 0.08;
  for (let c = 0; c < corners.length; c++) {
    const [cx, cy] = corners[c];
    const glow = cv.createRadialGradient(cx, cy, 8, cx, cy, 290);
    glow.addColorStop(0, 'rgba(255, 248, 214, ' + boost * 1.9 + ')');
    glow.addColorStop(0.45, 'rgba(215, 238, 255, ' + boost * 0.6 + ')');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    cv.fillStyle = glow;
    cv.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  }
}

function renderConfetti(cv, m) {
  for (let i = 0; i < m.confetti.length; i++) {
    const c = m.confetti[i];
    cv.save();
    cv.translate(c.x, c.y);
    cv.rotate(c.rot);
    cv.fillStyle = c.color;
    cv.fillRect(-c.size / 2, -c.size / 3, c.size, c.size * 0.66);
    cv.restore();
  }
}
