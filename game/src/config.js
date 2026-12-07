// Floodlight Pitch — every fixed number the game shares: canvas, pitch lines,
// match length, ball/player physics, the three tactics, both squads, ad boards.

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;

// Pitch rectangle in canvas pixels. The goals sit on the left/right edges;
// the net extends goalDepth beyond each goal line.
export const PITCH = Object.freeze({
  left: 136,
  right: 1144,
  top: 118,
  bottom: 626,
  width: 1008,
  height: 508,
  centerX: 640,
  centerY: 372,
  penaltyDepth: 152,
  penaltyHalfH: 132,
  goalBoxDepth: 58,
  goalBoxHalfH: 76,
  goalDepth: 46,
  goalHalfH: 64,
  crossbarZ: 46,
  centerRadius: 72,
  penaltySpotOffset: 108,
  cornerRadius: 18,
});

// A full match is 90 simulated minutes played in 90 real seconds.
export const MATCH_CONFIG = Object.freeze({
  realDurationSec: 90,
  displayMinutes: 90,
  goalCelebrationSec: 2.35,
  kickoffFreezeSec: 0.9,
  fixedDt: 1 / 60,
});

export const PHYSICS = Object.freeze({
  gravity: 860,
  groundDrag: 0.985,
  airDrag: 0.996,
  bounceRestitution: 0.56,
  netDamping: 0.24,
  ballRadius: 9.2,
  playerRadius: 16.5,
  dribbleOffset: 19,
  baseRunSpeed: 214,
  sprintSpeed: 306,
  dribblePenalty: 0.87,
  lowStaminaThreshold: 22,
  staminaDrainPerSec: 29,
  staminaRegenPerSec: 17,
  pressDrainPerSec: 22,
  tackleRange: 30,
  tackleCooldownSec: 0.72,
  stealImmunitySec: 0.48,
});

// pressLine: how far up the team pushes when out of possession.
// supportPush: how far teammates push up when their team has the ball.
// compact: scales the defensive shift toward the ball — a high press leaves
// wider gaps (0.86), a counter shape stays narrow (1.12).
export const TACTICS = Object.freeze([
  { id: 'balanced', label: 'BALANCED 1-2-1', pressLine: 0.52, supportPush: 1.0, compact: 1.0 },
  { id: 'high-press', label: 'HIGH PRESS', pressLine: 0.72, supportPush: 1.24, compact: 0.86 },
  { id: 'counter', label: 'FAST COUNTER', pressLine: 0.34, supportPush: 1.15, compact: 1.12 },
]);

// homeX/homeY are fractions of the pitch (0..1), measured from the home goal.
export const TEAMS = Object.freeze({
  home: {
    id: 'home',
    code: 'SOL',
    name: 'SOLARIS FC',
    primary: '#d92836',
    secondary: '#f6c343',
    trim: '#7d101c',
    shorts: '#24141b',
    keeper: '#f09a1e',
    crowdColors: ['#e23845', '#f6c343', '#ff7066', '#ffffff', '#b81d2b'],
    roster: [
      { num: 1, name: 'KOVA', role: 'GK', homeX: 0.055, homeY: 0.5, pace: 0.92, shot: 0.72, pass: 0.82 },
      { num: 4, name: 'SATO', role: 'DEF', homeX: 0.24, homeY: 0.5, pace: 0.98, shot: 0.8, pass: 0.9 },
      { num: 7, name: 'VEGA', role: 'WING', homeX: 0.44, homeY: 0.24, pace: 1.06, shot: 0.92, pass: 0.94 },
      { num: 10, name: 'MAREN', role: 'MID', homeX: 0.46, homeY: 0.74, pace: 1.04, shot: 0.96, pass: 1.0 },
      { num: 9, name: 'OREN', role: 'FWD', homeX: 0.67, homeY: 0.49, pace: 1.05, shot: 1.05, pass: 0.88 },
    ],
  },
  away: {
    id: 'away',
    code: 'VAN',
    name: 'VANGUARD SC',
    primary: '#1f7ae0',
    secondary: '#93e5ff',
    trim: '#113a72',
    shorts: '#e9f2fa',
    keeper: '#1fb57a',
    crowdColors: ['#2c8bf2', '#8ce0ff', '#16529e', '#ffffff', '#4aa8ff'],
    roster: [
      { num: 1, name: 'DRAGAN', role: 'GK', homeX: 0.945, homeY: 0.5, pace: 0.92, shot: 0.72, pass: 0.82 },
      { num: 3, name: 'NILS', role: 'DEF', homeX: 0.76, homeY: 0.5, pace: 0.96, shot: 0.78, pass: 0.88 },
      { num: 6, name: 'TARIQ', role: 'WING', homeX: 0.56, homeY: 0.25, pace: 1.02, shot: 0.86, pass: 0.92 },
      { num: 8, name: 'LUCA', role: 'MID', homeX: 0.55, homeY: 0.75, pace: 1.01, shot: 0.9, pass: 0.94 },
      { num: 11, name: 'BRAM', role: 'FWD', homeX: 0.36, homeY: 0.51, pace: 1.03, shot: 0.98, pass: 0.86 },
    ],
  },
});

export const AD_BOARDS = Object.freeze([
  { label: 'SOLARIS ATHLETIC', bg: '#182838', fg: '#f6c343' },
  { label: 'FLOODLIGHT CUP', bg: '#7d1624', fg: '#ffffff' },
  { label: 'NORTHWIND BOOTS', bg: '#12385c', fg: '#8ce0ff' },
  { label: 'VELVET TURF', bg: '#144432', fg: '#b8f5cd' },
  { label: 'SUNDIAL TIME', bg: '#262336', fg: '#f8d264' },
]);
