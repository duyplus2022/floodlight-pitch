// Broadcast HUD: the top scoreboard with its clock, the bottom tactical bar
// with stamina and press meters, the goal banner, the title screen, and the
// full-time report.

import { STAGE_HEIGHT, STAGE_WIDTH, MATCH, FORMATIONS, CLUBS } from './config.js';

const UI_FONT = '"Trebuchet MS", sans-serif';
const CLOCK_FONT = '"Consolas", monospace';

export function formatMatchClock(timeElapsed) {
  const ratio = Math.min(1, Math.max(0, timeElapsed / MATCH.realDurationSec));
  const totalSimSeconds = Math.floor(ratio * MATCH.displayMinutes * 60);
  const mins = Math.floor(totalSimSeconds / 60);
  const secs = totalSimSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return pad(mins) + ':' + pad(secs);
}

// Home possession share (0..100) from the running tick counts.
export function homePossessionPercent(match) {
  const total = match.stats.possessionTicks.home + match.stats.possessionTicks.away;
  const share = match.stats.possessionTicks.home / Math.max(1, total);
  return Math.round(share * 100);
}

// A filled rounded panel with a thin rim, the HUD's basic building block.
function panel(g, x, y, w, h, radius, fill, rim, rimWidth) {
  g.fillStyle = fill;
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.fill();
  if (rim !== undefined) {
    g.strokeStyle = rim;
    g.lineWidth = rimWidth === undefined ? 1.5 : rimWidth;
    g.stroke();
  }
}

function label(g, str, x, y, font, color, align, baseline) {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align === undefined ? 'left' : align;
  g.textBaseline = baseline === undefined ? 'middle' : baseline;
  g.fillText(str, x, y);
}

export function renderHudOverlay(g, match) {
  paintScoreboard(g, match);
  paintTacticalBar(g, match);

  if (match.phase === 'goal' && match.lastGoal) paintGoalBanner(g, match.lastGoal);
  else if (match.phase === 'title') paintTitleScreen(g);
  else if (match.phase === 'fulltime') paintFullTimeReport(g, match);
}

function paintScoreboard(g, match) {
  const boxW = 470;
  const boxH = 48;
  const x = (STAGE_WIDTH - boxW) / 2;
  const y = 14;
  const midX = x + boxW / 2;

  panel(g, x, y, boxW, boxH, 10, 'rgba(9, 17, 28, 0.92)', 'rgba(255, 255, 255, 0.22)');

  // Team colour blocks.
  panel(g, x + 6, y + 6, 134, 36, 7, CLUBS.home.primary);
  panel(g, x + boxW - 140, y + 6, 134, 36, 7, CLUBS.away.primary);

  // Team codes and names.
  label(g, 'SOL', x + 18, y + 24, 'bold 16px ' + UI_FONT, '#ffffff');
  label(g, 'SOLARIS', x + 56, y + 24, 'bold 10px ' + UI_FONT, 'rgba(255,255,255,0.82)');
  label(g, 'VAN', x + boxW - 18, y + 24, 'bold 16px ' + UI_FONT, '#ffffff', 'right');
  label(g, 'VANGUARD', x + boxW - 58, y + 24, 'bold 10px ' + UI_FONT, 'rgba(255,255,255,0.82)', 'right');

  // Score digits.
  label(g, '' + match.score.home, x + 166, y + 25, 'bold 26px ' + UI_FONT, '#ffe56b', 'center');
  label(g, '' + match.score.away, x + boxW - 166, y + 25, 'bold 26px ' + UI_FONT, '#ffe56b', 'center');

  // Clock badge in the middle.
  panel(g, x + 190, y + 7, 90, 34, 6, '#16273c');

  let halfTag = '1ST';
  if (match.phase === 'fulltime') halfTag = 'FT';
  else if (match.timeElapsed >= MATCH.realDurationSec * 0.5) halfTag = '2ND';
  label(g, formatMatchClock(match.timeElapsed), midX, y + 20, 'bold 16px ' + CLOCK_FONT, '#7dffb2', 'center');
  label(g, halfTag, midX, y + 34, 'bold 9px ' + UI_FONT, '#a8c2d9', 'center');

  // Brand tag, top left.
  panel(g, 22, 16, 174, 34, 8, 'rgba(9, 17, 28, 0.86)');
  label(g, 'FLOODLIGHT PITCH', 36, 33, 'bold 13px ' + UI_FONT, '#f6c343');

  // Possession / shots mini-bug, top right.
  const homePoss = homePossessionPercent(match);
  panel(g, STAGE_WIDTH - 228, 16, 206, 34, 8, 'rgba(9, 17, 28, 0.86)');
  const bug = 'POSS ' + homePoss + '%-' + (100 - homePoss) + '%  |  SHOTS '
    + match.stats.shots.home + '-' + match.stats.shots.away;
  label(g, bug, STAGE_WIDTH - 34, 33, 'bold 11px ' + UI_FONT, '#d7e8f7', 'right');
}

function paintTacticalBar(g, match) {
  const barY = STAGE_HEIGHT - 44;
  g.fillStyle = 'rgba(8, 15, 24, 0.90)';
  g.fillRect(0, barY, STAGE_WIDTH, 44);
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(0, barY);
  g.lineTo(STAGE_WIDTH, barY);
  g.stroke();

  const controlled = match.players.find((p) => p.id === match.controlledId) ?? match.players[3];
  const shape = FORMATIONS[match.tacticIndex] ?? FORMATIONS[0];

  label(g, '#' + controlled.num + ' ' + controlled.name, 20, barY + 22, 'bold 13px ' + UI_FONT, '#ffffff');

  const stamColor = controlled.stamina < 24 ? '#ff5b5b' : '#4ce88b';
  paintMeter(g, 118, barY + 15, 118, 14, controlled.stamina / 100, stamColor, 'STAMINA');
  const pressColor = match.teamPressActive ? '#ffe047' : '#58b4ff';
  paintMeter(g, 250, barY + 15, 108, 14, match.teamPressEnergy / 100, pressColor, 'PRESS');

  // Current shape pill.
  panel(g, 370, barY + 10, 130, 24, 5, '#1b3149');
  label(g, shape.label, 435, barY + 22, 'bold 11px ' + UI_FONT, '#f6c343', 'center');

  // Commentary ticker, clipped to its own box so it never overlaps the legend.
  g.save();
  g.beginPath();
  g.rect(514, barY, 376, 44);
  g.clip();
  label(g, match.commentary, 518, barY + 22, 'bold 12px ' + UI_FONT, '#e7f2fc');
  g.restore();

  // Controls legend, right aligned.
  const legend = 'WASD Move • LMB/Space Shoot • RMB/J Pass • Shift Sprint • E Press';
  label(g, legend, STAGE_WIDTH - 16, barY + 22, '11px ' + UI_FONT, '#97b2c9', 'right');
}

function paintMeter(g, x, y, w, h, ratio, color, caption) {
  const clamped = Math.max(0, Math.min(1, ratio));
  panel(g, x, y, w, h, 4, '#162435');
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x + 1, y + 1, (w - 2) * clamped, h - 2, 3);
  g.fill();
  // Label drawn twice (dark offset, then white) so it reads on any fill.
  g.save();
  g.font = 'bold 9px ' + UI_FONT;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(0, 0, 0, 0.72)';
  g.fillText(caption, x + w / 2 + 0.8, y + h / 2 + 1.3);
  g.fillStyle = '#ffffff';
  g.fillText(caption, x + w / 2, y + h / 2 + 0.5);
  g.restore();
}

function paintGoalBanner(g, goal) {
  const team = CLUBS[goal.team];
  const bx = STAGE_WIDTH / 2 - 250;
  const by = 82;
  g.save();
  panel(g, bx, by, 500, 74, 12, 'rgba(9, 17, 28, 0.92)', team.secondary, 3);
  panel(g, bx + 8, by + 8, 126, 58, 8, team.primary);

  label(g, 'GOAL!', bx + 71, by + 38, 'bold 30px ' + UI_FONT, '#ffe56b', 'center');
  label(g, goal.scorerName + ' #' + goal.scorerNum + '  —  ' + goal.minute + "'", bx + 150, by + 29, 'bold 21px ' + UI_FONT, '#ffffff');
  label(g, team.name + ' SEND THE STANDS INTO RAPTURE', bx + 150, by + 52, 'bold 13px ' + UI_FONT, '#b4cfe8');
  g.restore();
}

function paintTitleScreen(g) {
  const w = 520;
  const h = 236;
  const x = (STAGE_WIDTH - w) / 2;
  const y = (STAGE_HEIGHT - h) / 2 - 12;
  const cx = STAGE_WIDTH / 2;

  panel(g, x, y, w, h, 14, 'rgba(8, 16, 28, 0.88)', '#f6c343', 2.5);

  label(g, 'NIGHT STADIUM 5v5 TACTICAL SOCCER', cx, y + 34, 'bold 13px ' + UI_FONT, '#f6c343', 'center');
  label(g, 'FLOODLIGHT PITCH', cx, y + 78, 'bold 40px ' + UI_FONT, '#ffffff', 'center');
  label(g, 'SOLARIS FC vs VANGUARD SC  •  90-MINUTE FLOODLIGHT MATCH', cx, y + 114, '15px ' + UI_FONT, '#cfe1f2', 'center');
  label(g, 'Shape passing moves, manage stamina, call team press, unleash rising shots', cx, y + 142, '13px ' + UI_FONT, '#9ec4e4', 'center');

  panel(g, cx - 126, y + 166, 252, 44, 9, '#d92836');
  label(g, 'CLICK OR PRESS ENTER TO KICK OFF', cx, y + 189, 'bold 17px ' + UI_FONT, '#ffffff', 'center');
}

function paintFullTimeReport(g, match) {
  const w = 540;
  const h = 328;
  const x = (STAGE_WIDTH - w) / 2;
  const y = (STAGE_HEIGHT - h) / 2 - 8;
  const cx = STAGE_WIDTH / 2;

  panel(g, x, y, w, h, 14, 'rgba(7, 14, 24, 0.93)', '#f6c343', 2.5);

  let winner = 'FULL-TIME DRAW';
  if (match.score.home > match.score.away) winner = 'SOLARIS FC VICTORY';
  else if (match.score.away > match.score.home) winner = 'VANGUARD SC VICTORY';

  label(g, '90:00 FULL TIME  •  MATCH REPORT', cx, y + 32, 'bold 13px ' + UI_FONT, '#7dffb2', 'center');
  label(g, winner, cx, y + 66, 'bold 30px ' + UI_FONT, '#ffffff', 'center');

  label(g, 'SOLARIS FC', cx - 58, y + 114, 'bold 24px ' + UI_FONT, CLUBS.home.primary, 'right');
  label(g, 'VANGUARD SC', cx + 58, y + 114, 'bold 24px ' + UI_FONT, CLUBS.away.primary, 'left');
  label(g, match.score.home + ' - ' + match.score.away, cx, y + 115, 'bold 36px ' + UI_FONT, '#ffe56b', 'center');

  const homePoss = homePossessionPercent(match);
  const passPct = (done, total) => (total > 0 ? Math.round((done / total) * 100) : 0);
  const homePassPct = passPct(match.stats.passesCompleted.home, match.stats.passes.home);
  const awayPassPct = passPct(match.stats.passesCompleted.away, match.stats.passes.away);

  const rows = [
    ['POSSESSION', homePoss + '%', (100 - homePoss) + '%'],
    ['SHOTS (ON TARGET)', match.stats.shots.home + ' (' + match.stats.onTarget.home + ')', match.stats.shots.away + ' (' + match.stats.onTarget.away + ')'],
    ['PASS ACCURACY', homePassPct + '%', awayPassPct + '%'],
  ];

  rows.forEach(([name, homeVal, awayVal], i) => {
    const ry = y + 162 + i * 36;
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(x + 36, ry - 14, w - 72, 28);
    label(g, name, cx, ry, 'bold 12px ' + UI_FONT, '#9fc0dd', 'center');
    label(g, homeVal, x + 54, ry, 'bold 14px ' + UI_FONT, '#ffffff');
    label(g, awayVal, x + w - 54, ry, 'bold 14px ' + UI_FONT, '#ffffff', 'right');
  });

  panel(g, cx - 122, y + h - 54, 244, 38, 8, '#1f9d5a');
  label(g, 'CLICK OR PRESS R TO PLAY AGAIN', cx, y + h - 35, 'bold 15px ' + UI_FONT, '#ffffff', 'center');
}
