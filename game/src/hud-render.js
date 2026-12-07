// Broadcast HUD: top scoreboard with clock, bottom tactical bar with stamina
// and press meters, goal banner, title screen, and the full-time report.

import { CANVAS_HEIGHT, CANVAS_WIDTH, MATCH_CONFIG, TACTICS, TEAMS } from './config.js';

export function formatMatchClock(timeElapsed) {
  const ratio = Math.min(1, Math.max(0, timeElapsed / MATCH_CONFIG.realDurationSec));
  const totalSimSeconds = Math.floor(ratio * MATCH_CONFIG.displayMinutes * 60);
  const mins = Math.floor(totalSimSeconds / 60);
  const secs = totalSimSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

// Home possession share (0..100) from the running tick counts.
export function homePossessionPercent(state) {
  const total = state.stats.possessionTicks.home + state.stats.possessionTicks.away;
  return Math.round((state.stats.possessionTicks.home / Math.max(1, total)) * 100);
}

export function renderHudOverlay(ctx, state) {
  drawTopScoreboard(ctx, state);
  drawBottomTacticalBar(ctx, state);

  if (state.phase === 'goal' && state.lastGoal) {
    drawGoalBanner(ctx, state.lastGoal);
  } else if (state.phase === 'title') {
    drawTitleOverlay(ctx);
  } else if (state.phase === 'fulltime') {
    drawFullTimeOverlay(ctx, state);
  }
}

function drawTopScoreboard(ctx, state) {
  const boxW = 470;
  const boxH = 48;
  const x = (CANVAS_WIDTH - boxW) / 2;
  const y = 14;

  ctx.fillStyle = 'rgba(9, 17, 28, 0.92)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 10);
  ctx.fill();
  ctx.stroke();

  // Team colour blocks.
  ctx.fillStyle = TEAMS.home.primary;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + 6, 134, 36, 7);
  ctx.fill();
  ctx.fillStyle = TEAMS.away.primary;
  ctx.beginPath();
  ctx.roundRect(x + boxW - 140, y + 6, 134, 36, 7);
  ctx.fill();

  // Team codes and names.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SOL', x + 18, y + 24);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
  ctx.fillText('SOLARIS', x + 56, y + 24);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px "Trebuchet MS", sans-serif';
  ctx.fillText('VAN', x + boxW - 18, y + 24);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = 'bold 10px "Trebuchet MS", sans-serif';
  ctx.fillText('VANGUARD', x + boxW - 58, y + 24);

  // Score digits.
  ctx.fillStyle = '#ffe56b';
  ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(state.score.home), x + 166, y + 25);
  ctx.fillText(String(state.score.away), x + boxW - 166, y + 25);

  // Clock badge in the middle.
  ctx.fillStyle = '#16273c';
  ctx.beginPath();
  ctx.roundRect(x + 190, y + 7, 90, 34, 6);
  ctx.fill();

  const halfTag = state.phase === 'fulltime'
    ? 'FT'
    : state.timeElapsed >= MATCH_CONFIG.realDurationSec * 0.5
      ? '2ND'
      : '1ST';
  ctx.fillStyle = '#7dffb2';
  ctx.font = 'bold 16px "Consolas", monospace';
  ctx.fillText(formatMatchClock(state.timeElapsed), x + boxW / 2, y + 20);
  ctx.fillStyle = '#a8c2d9';
  ctx.font = 'bold 9px "Trebuchet MS", sans-serif';
  ctx.fillText(halfTag, x + boxW / 2, y + 34);

  // Brand tag, top left.
  ctx.fillStyle = 'rgba(9, 17, 28, 0.86)';
  ctx.beginPath();
  ctx.roundRect(22, 16, 174, 34, 8);
  ctx.fill();
  ctx.fillStyle = '#f6c343';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('FLOODLIGHT PITCH', 36, 33);

  // Possession / shots mini-bug, top right.
  const homePoss = homePossessionPercent(state);
  ctx.fillStyle = 'rgba(9, 17, 28, 0.86)';
  ctx.beginPath();
  ctx.roundRect(CANVAS_WIDTH - 228, 16, 206, 34, 8);
  ctx.fill();
  ctx.fillStyle = '#d7e8f7';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`POSS ${homePoss}%-${100 - homePoss}%  |  SHOTS ${state.stats.shots.home}-${state.stats.shots.away}`, CANVAS_WIDTH - 34, 33);
}

function drawBottomTacticalBar(ctx, state) {
  const barY = CANVAS_HEIGHT - 44;
  ctx.fillStyle = 'rgba(8, 15, 24, 0.90)';
  ctx.fillRect(0, barY, CANVAS_WIDTH, 44);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, barY);
  ctx.lineTo(CANVAS_WIDTH, barY);
  ctx.stroke();

  const controlled = state.players.find((p) => p.id === state.controlledId) ?? state.players[3];
  const tactic = TACTICS[state.tacticIndex] ?? TACTICS[0];

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`#${controlled.num} ${controlled.name}`, 20, barY + 22);

  drawMeter(ctx, 118, barY + 15, 118, 14, controlled.stamina / 100, controlled.stamina < 24 ? '#ff5b5b' : '#4ce88b', 'STAMINA');
  drawMeter(ctx, 250, barY + 15, 108, 14, state.teamPressEnergy / 100, state.teamPressActive ? '#ffe047' : '#58b4ff', 'PRESS');

  // Current tactic pill.
  ctx.fillStyle = '#1b3149';
  ctx.beginPath();
  ctx.roundRect(370, barY + 10, 130, 24, 5);
  ctx.fill();
  ctx.fillStyle = '#f6c343';
  ctx.font = 'bold 11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(tactic.label, 435, barY + 22);

  // Commentary ticker, clipped to its own box so it never overlaps the legend.
  ctx.save();
  ctx.beginPath();
  ctx.rect(514, barY, 376, 44);
  ctx.clip();
  ctx.fillStyle = '#e7f2fc';
  ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.commentary, 518, barY + 22);
  ctx.restore();

  // Controls legend, right aligned.
  ctx.fillStyle = '#97b2c9';
  ctx.font = '11px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('WASD Move • LMB/Space Shoot • RMB/J Pass • Shift Sprint • E Press', CANVAS_WIDTH - 16, barY + 22);
}

function drawMeter(ctx, x, y, w, h, ratio, color, label) {
  ctx.fillStyle = '#162435';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.max(0, Math.min(1, ratio))), h - 2, 3);
  ctx.fill();
  // Label drawn twice (dark offset, then white) so it reads on any fill.
  ctx.save();
  ctx.font = 'bold 9px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillText(label, x + w / 2 + 0.8, y + h / 2 + 1.3);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function drawGoalBanner(ctx, goal) {
  const team = TEAMS[goal.team];
  const bx = CANVAS_WIDTH / 2 - 250;
  const by = 82;
  ctx.save();
  ctx.fillStyle = 'rgba(9, 17, 28, 0.92)';
  ctx.strokeStyle = team.secondary;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(bx, by, 500, 74, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = team.primary;
  ctx.beginPath();
  ctx.roundRect(bx + 8, by + 8, 126, 58, 8);
  ctx.fill();

  ctx.fillStyle = '#ffe56b';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('GOAL!', bx + 71, by + 38);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 21px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${goal.scorerName} #${goal.scorerNum}  —  ${goal.minute}'`, bx + 150, by + 29);
  ctx.fillStyle = '#b4cfe8';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.fillText(`${team.name} SEND THE STANDS INTO RAPTURE`, bx + 150, by + 52);
  ctx.restore();
}

function drawTitleOverlay(ctx) {
  const w = 520;
  const h = 236;
  const x = (CANVAS_WIDTH - w) / 2;
  const y = (CANVAS_HEIGHT - h) / 2 - 12;

  ctx.fillStyle = 'rgba(8, 16, 28, 0.88)';
  ctx.strokeStyle = '#f6c343';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f6c343';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.fillText('NIGHT STADIUM 5v5 TACTICAL SOCCER', CANVAS_WIDTH / 2, y + 34);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 40px "Trebuchet MS", sans-serif';
  ctx.fillText('FLOODLIGHT PITCH', CANVAS_WIDTH / 2, y + 78);

  ctx.fillStyle = '#cfe1f2';
  ctx.font = '15px "Trebuchet MS", sans-serif';
  ctx.fillText('SOLARIS FC vs VANGUARD SC  •  90-MINUTE FLOODLIGHT MATCH', CANVAS_WIDTH / 2, y + 114);
  ctx.fillStyle = '#9ec4e4';
  ctx.font = '13px "Trebuchet MS", sans-serif';
  ctx.fillText('Shape passing moves, manage stamina, call team press, unleash rising shots', CANVAS_WIDTH / 2, y + 142);

  ctx.fillStyle = '#d92836';
  ctx.beginPath();
  ctx.roundRect(CANVAS_WIDTH / 2 - 126, y + 166, 252, 44, 9);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillText('CLICK OR PRESS ENTER TO KICK OFF', CANVAS_WIDTH / 2, y + 189);
}

function drawFullTimeOverlay(ctx, state) {
  const w = 540;
  const h = 328;
  const x = (CANVAS_WIDTH - w) / 2;
  const y = (CANVAS_HEIGHT - h) / 2 - 8;

  ctx.fillStyle = 'rgba(7, 14, 24, 0.93)';
  ctx.strokeStyle = '#f6c343';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 14);
  ctx.fill();
  ctx.stroke();

  const winner =
    state.score.home > state.score.away
      ? 'SOLARIS FC VICTORY'
      : state.score.away > state.score.home
        ? 'VANGUARD SC VICTORY'
        : 'FULL-TIME DRAW';

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7dffb2';
  ctx.font = 'bold 13px "Trebuchet MS", sans-serif';
  ctx.fillText('90:00 FULL TIME  •  MATCH REPORT', CANVAS_WIDTH / 2, y + 32);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.fillText(winner, CANVAS_WIDTH / 2, y + 66);

  ctx.fillStyle = TEAMS.home.primary;
  ctx.font = 'bold 24px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('SOLARIS FC', CANVAS_WIDTH / 2 - 58, y + 114);
  ctx.fillStyle = TEAMS.away.primary;
  ctx.textAlign = 'left';
  ctx.fillText('VANGUARD SC', CANVAS_WIDTH / 2 + 58, y + 114);
  ctx.fillStyle = '#ffe56b';
  ctx.font = 'bold 36px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${state.score.home} - ${state.score.away}`, CANVAS_WIDTH / 2, y + 115);

  const homePoss = homePossessionPercent(state);
  const homePassPct = state.stats.passes.home > 0
    ? Math.round((state.stats.passesCompleted.home / state.stats.passes.home) * 100)
    : 0;
  const awayPassPct = state.stats.passes.away > 0
    ? Math.round((state.stats.passesCompleted.away / state.stats.passes.away) * 100)
    : 0;

  const rows = [
    ['POSSESSION', `${homePoss}%`, `${100 - homePoss}%`],
    ['SHOTS (ON TARGET)', `${state.stats.shots.home} (${state.stats.onTarget.home})`, `${state.stats.shots.away} (${state.stats.onTarget.away})`],
    ['PASS ACCURACY', `${homePassPct}%`, `${awayPassPct}%`],
  ];

  let ry = y + 162;
  for (const [label, lv, rv] of rows) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + 36, ry - 14, w - 72, 28);
    ctx.fillStyle = '#9fc0dd';
    ctx.font = 'bold 12px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, CANVAS_WIDTH / 2, ry);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(lv, x + 54, ry);
    ctx.textAlign = 'right';
    ctx.fillText(rv, x + w - 54, ry);
    ry += 36;
  }

  ctx.fillStyle = '#1f9d5a';
  ctx.beginPath();
  ctx.roundRect(CANVAS_WIDTH / 2 - 122, y + h - 54, 244, 38, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CLICK OR PRESS R TO PLAY AGAIN', CANVAS_WIDTH / 2, y + h - 35);
}
