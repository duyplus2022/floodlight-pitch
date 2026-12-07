// Broadcast HUD: the top scoreboard with its clock, the bottom tactical bar
// with stamina and press meters, the goal banner, the title screen, and the
// full-time report.

import { STAGE_HEIGHT, STAGE_WIDTH, MATCH, FORMATIONS, CLUBS } from './config.js';

const FONT = '"Trebuchet MS", sans-serif';
const MONO = '"Consolas", monospace';

export function formatMatchClock(timeElapsed) {
  const frac = Math.min(1, Math.max(0, timeElapsed / MATCH.realDurationSec));
  const secs = Math.floor(frac * MATCH.displayMinutes * 60);
  const mm = Math.floor(secs / 60);
  const ss = secs % 60;
  const two = (n) => String(n).padStart(2, '0');
  return two(mm) + ':' + two(ss);
}

// Home possession share (0..100) from the running tick counts.
export function homePossessionPercent(m) {
  const total = m.stats.possessionTicks.home + m.stats.possessionTicks.away;
  const share = m.stats.possessionTicks.home / Math.max(1, total);
  return Math.round(share * 100);
}

// A filled rounded panel with a thin rim, the HUD's basic building block.
function panel(ctx, x, y, w, h, radius, fill, rim, rimWidth) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  if (rim !== undefined) {
    ctx.strokeStyle = rim;
    if (rimWidth === undefined) ctx.lineWidth = 1.5;
    else ctx.lineWidth = rimWidth;
    ctx.stroke();
  }
}

function text(ctx, str, x, y, font, color, align, baseline) {
  ctx.font = font;
  ctx.fillStyle = color;
  if (align === undefined) ctx.textAlign = 'left';
  else ctx.textAlign = align;
  if (baseline === undefined) ctx.textBaseline = 'middle';
  else ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

export function renderHudOverlay(ctx, m) {
  scoreboard(ctx, m);
  tacticBar(ctx, m);

  if (m.phase === 'goal' && m.lastGoal) goalBanner(ctx, m.lastGoal);
  else if (m.phase === 'title') titleScreen(ctx);
  else if (m.phase === 'fulltime') fullTimeReport(ctx, m);
}

function scoreboard(ctx, m) {
  const w = 470;
  const h = 48;
  const bx = (STAGE_WIDTH - w) / 2;
  const by = 14;
  const cx = bx + w / 2;

  panel(ctx, bx, by, w, h, 10, 'rgba(9, 17, 28, 0.92)', 'rgba(255, 255, 255, 0.22)');

  // Team colour blocks.
  panel(ctx, bx + 6, by + 6, 134, 36, 7, CLUBS.home.primary);
  panel(ctx, bx + w - 140, by + 6, 134, 36, 7, CLUBS.away.primary);

  // Team codes and names.
  text(ctx, 'SOL', bx + 18, by + 24, 'bold 16px ' + FONT, '#ffffff');
  text(ctx, 'SOLARIS', bx + 56, by + 24, 'bold 10px ' + FONT, 'rgba(255,255,255,0.82)');
  text(ctx, 'VAN', bx + w - 18, by + 24, 'bold 16px ' + FONT, '#ffffff', 'right');
  text(ctx, 'VANGUARD', bx + w - 58, by + 24, 'bold 10px ' + FONT, 'rgba(255,255,255,0.82)', 'right');

  // Score digits.
  text(ctx, '' + m.score.home, bx + 166, by + 25, 'bold 26px ' + FONT, '#ffe56b', 'center');
  text(ctx, '' + m.score.away, bx + w - 166, by + 25, 'bold 26px ' + FONT, '#ffe56b', 'center');

  // Clock badge in the middle.
  panel(ctx, bx + 190, by + 7, 90, 34, 6, '#16273c');

  let half = '1ST';
  if (m.phase === 'fulltime') half = 'FT';
  else if (m.timeElapsed >= MATCH.realDurationSec * 0.5) half = '2ND';
  text(ctx, formatMatchClock(m.timeElapsed), cx, by + 20, 'bold 16px ' + MONO, '#7dffb2', 'center');
  text(ctx, half, cx, by + 34, 'bold 9px ' + FONT, '#a8c2d9', 'center');

  // Brand tag, top left.
  panel(ctx, 22, 16, 174, 34, 8, 'rgba(9, 17, 28, 0.86)');
  text(ctx, 'FLOODLIGHT PITCH', 36, 33, 'bold 13px ' + FONT, '#f6c343');

  // Possession / shots mini-bug, top right.
  const poss = homePossessionPercent(m);
  panel(ctx, STAGE_WIDTH - 228, 16, 206, 34, 8, 'rgba(9, 17, 28, 0.86)');
  const line = 'POSS ' + poss + '%-' + (100 - poss) + '%  |  SHOTS '
    + m.stats.shots.home + '-' + m.stats.shots.away;
  text(ctx, line, STAGE_WIDTH - 34, 33, 'bold 11px ' + FONT, '#d7e8f7', 'right');
}

function tacticBar(ctx, m) {
  const y = STAGE_HEIGHT - 44;
  ctx.fillStyle = 'rgba(8, 15, 24, 0.90)';
  ctx.fillRect(0, y, STAGE_WIDTH, 44);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(STAGE_WIDTH, y);
  ctx.stroke();

  const star = m.players.find((pl) => pl.id === m.controlledId) ?? m.players[3];
  const form = FORMATIONS[m.tacticIndex] ?? FORMATIONS[0];

  text(ctx, '#' + star.num + ' ' + star.name, 20, y + 22, 'bold 13px ' + FONT, '#ffffff');

  let stam = '#4ce88b';
  if (star.stamina < 24) stam = '#ff5b5b';
  meter(ctx, 118, y + 15, 118, 14, star.stamina / 100, stam, 'STAMINA');
  let press = '#58b4ff';
  if (m.teamPressActive) press = '#ffe047';
  meter(ctx, 250, y + 15, 108, 14, m.teamPressEnergy / 100, press, 'PRESS');

  // Current shape pill.
  panel(ctx, 370, y + 10, 130, 24, 5, '#1b3149');
  text(ctx, form.label, 435, y + 22, 'bold 11px ' + FONT, '#f6c343', 'center');

  // Commentary ticker, clipped to its own box so it never overlaps the legend.
  ctx.save();
  ctx.beginPath();
  ctx.rect(514, y, 376, 44);
  ctx.clip();
  text(ctx, m.commentary, 518, y + 22, 'bold 12px ' + FONT, '#e7f2fc');
  ctx.restore();

  // Controls legend, right aligned.
  const keys = 'WASD Move • LMB/Space Shoot • RMB/J Pass • Shift Sprint • E Press';
  text(ctx, keys, STAGE_WIDTH - 16, y + 22, '11px ' + FONT, '#97b2c9', 'right');
}

function meter(ctx, x, y, w, h, fill, color, tag) {
  let r = fill;
  if (r < 0) r = 0;
  if (r > 1) r = 1;
  panel(ctx, x, y, w, h, 4, '#162435');
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, (w - 2) * r, h - 2, 3);
  ctx.fill();
  // Label drawn twice (dark offset, then white) so it reads on any fill.
  ctx.save();
  ctx.font = 'bold 9px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillText(tag, x + w / 2 + 0.8, y + h / 2 + 1.3);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(tag, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function goalBanner(ctx, goal) {
  const club = CLUBS[goal.team];
  const x = STAGE_WIDTH / 2 - 250;
  const y = 82;
  ctx.save();
  panel(ctx, x, y, 500, 74, 12, 'rgba(9, 17, 28, 0.92)', club.secondary, 3);
  panel(ctx, x + 8, y + 8, 126, 58, 8, club.primary);

  text(ctx, 'GOAL!', x + 71, y + 38, 'bold 30px ' + FONT, '#ffe56b', 'center');
  text(ctx, goal.scorerName + ' #' + goal.scorerNum + '  —  ' + goal.minute + "'", x + 150, y + 29, 'bold 21px ' + FONT, '#ffffff');
  text(ctx, club.name + ' SEND THE STANDS INTO RAPTURE', x + 150, y + 52, 'bold 13px ' + FONT, '#b4cfe8');
  ctx.restore();
}

function titleScreen(ctx) {
  const pw = 520;
  const ph = 236;
  const x = (STAGE_WIDTH - pw) / 2;
  const y = (STAGE_HEIGHT - ph) / 2 - 12;
  const cx = STAGE_WIDTH / 2;

  panel(ctx, x, y, pw, ph, 14, 'rgba(8, 16, 28, 0.88)', '#f6c343', 2.5);

  text(ctx, 'NIGHT STADIUM 5v5 TACTICAL SOCCER', cx, y + 34, 'bold 13px ' + FONT, '#f6c343', 'center');
  text(ctx, 'FLOODLIGHT PITCH', cx, y + 78, 'bold 40px ' + FONT, '#ffffff', 'center');
  text(ctx, 'SOLARIS FC vs VANGUARD SC  •  90-MINUTE FLOODLIGHT MATCH', cx, y + 114, '15px ' + FONT, '#cfe1f2', 'center');
  text(ctx, 'Shape passing moves, manage stamina, call team press, unleash rising shots', cx, y + 142, '13px ' + FONT, '#9ec4e4', 'center');

  panel(ctx, cx - 126, y + 166, 252, 44, 9, '#d92836');
  text(ctx, 'CLICK OR PRESS ENTER TO KICK OFF', cx, y + 189, 'bold 17px ' + FONT, '#ffffff', 'center');
}

function fullTimeReport(ctx, m) {
  const pw = 540;
  const ph = 328;
  const x = (STAGE_WIDTH - pw) / 2;
  const y = (STAGE_HEIGHT - ph) / 2 - 8;
  const cx = STAGE_WIDTH / 2;

  panel(ctx, x, y, pw, ph, 14, 'rgba(7, 14, 24, 0.93)', '#f6c343', 2.5);

  let result = 'FULL-TIME DRAW';
  if (m.score.home > m.score.away) result = 'SOLARIS FC VICTORY';
  else if (m.score.away > m.score.home) result = 'VANGUARD SC VICTORY';

  text(ctx, '90:00 FULL TIME  •  MATCH REPORT', cx, y + 32, 'bold 13px ' + FONT, '#7dffb2', 'center');
  text(ctx, result, cx, y + 66, 'bold 30px ' + FONT, '#ffffff', 'center');

  text(ctx, 'SOLARIS FC', cx - 58, y + 114, 'bold 24px ' + FONT, CLUBS.home.primary, 'right');
  text(ctx, 'VANGUARD SC', cx + 58, y + 114, 'bold 24px ' + FONT, CLUBS.away.primary, 'left');
  text(ctx, m.score.home + ' - ' + m.score.away, cx, y + 115, 'bold 36px ' + FONT, '#ffe56b', 'center');

  const poss = homePossessionPercent(m);
  const pct = (done, total) => {
    if (total > 0) return Math.round((done / total) * 100);
    return 0;
  };
  const homePct = pct(m.stats.passesCompleted.home, m.stats.passes.home);
  const awayPct = pct(m.stats.passesCompleted.away, m.stats.passes.away);

  const lines = [
    ['POSSESSION', poss + '%', (100 - poss) + '%'],
    ['SHOTS (ON TARGET)', m.stats.shots.home + ' (' + m.stats.onTarget.home + ')', m.stats.shots.away + ' (' + m.stats.onTarget.away + ')'],
    ['PASS ACCURACY', homePct + '%', awayPct + '%'],
  ];

  for (let i = 0; i < lines.length; i++) {
    const [name, homeVal, awayVal] = lines[i];
    const ry = y + 162 + i * 36;
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x + 36, ry - 14, pw - 72, 28);
    text(ctx, name, cx, ry, 'bold 12px ' + FONT, '#9fc0dd', 'center');
    text(ctx, homeVal, x + 54, ry, 'bold 14px ' + FONT, '#ffffff');
    text(ctx, awayVal, x + pw - 54, ry, 'bold 14px ' + FONT, '#ffffff', 'right');
  }

  panel(ctx, cx - 122, y + ph - 54, 244, 38, 8, '#1f9d5a');
  text(ctx, 'CLICK OR PRESS R TO PLAY AGAIN', cx, y + ph - 35, 'bold 15px ' + FONT, '#ffffff', 'center');
}
