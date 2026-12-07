// Floodlight Pitch — one file holds every number the game can tune: the
// size of the stage, the chalk on the grass, the length of a match, how the
// ball and the athletes move, the three shapes a coach may pick, both
// squads, and the advertising boards that ring the pitch.

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

// The pitch rectangle in stage pixels. Each goal sits flush on its touchline
// and its net hangs goalDepth further out behind the line.
function lock(obj) {
  return Object.freeze(obj);
}

export const FIELD = lock({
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

// Ninety simulated minutes play out in ninety real seconds.
export const MATCH = lock({
  realDurationSec: 90,
  displayMinutes: 90,
  goalCelebrationSec: 2.35,
  kickoffFreezeSec: 0.9,
  fixedDt: 1 / 60,
});

export const BODY = lock({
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

// What one shape does. pressLine says how far up the side pushes once it
// has lost the ball; supportPush says how far team-mates bomb on once it
// has the ball; compact squeezes the defensive shape toward the ball — a
// high press stretches wide (0.86) while a counter shape stays narrow (1.12).
function makeShape(id, label, pressLine, supportPush, compact) {
  return lock({ id, label, pressLine, supportPush, compact });
}

export const FORMATIONS = Object.freeze([
  makeShape('balanced', 'BALANCED 1-2-1', 0.52, 1.0, 1.0),
  makeShape('high-press', 'HIGH PRESS', 0.72, 1.24, 0.86),
  makeShape('counter', 'FAST COUNTER', 0.34, 1.15, 1.12),
]);

// homeX / homeY are pitch fractions (0..1) counted out from the home goal.
function makeFootballer(num, name, role, homeX, homeY, pace, shot, pass) {
  return { num, name, role, homeX, homeY, pace, shot, pass };
}

function makeClub(def) {
  return lock(def);
}

export const CLUBS = lock({
  home: makeClub({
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
      makeFootballer(1, 'KOVA', 'GK', 0.055, 0.5, 0.92, 0.72, 0.82),
      makeFootballer(4, 'SATO', 'DEF', 0.24, 0.5, 0.98, 0.8, 0.9),
      makeFootballer(7, 'VEGA', 'WING', 0.44, 0.24, 1.06, 0.92, 0.94),
      makeFootballer(10, 'MAREN', 'MID', 0.46, 0.74, 1.04, 0.96, 1.0),
      makeFootballer(9, 'OREN', 'FWD', 0.67, 0.49, 1.05, 1.05, 0.88),
    ],
  }),
  away: makeClub({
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
      makeFootballer(1, 'DRAGAN', 'GK', 0.945, 0.5, 0.92, 0.72, 0.82),
      makeFootballer(3, 'NILS', 'DEF', 0.76, 0.5, 0.96, 0.78, 0.88),
      makeFootballer(6, 'TARIQ', 'WING', 0.56, 0.25, 1.02, 0.86, 0.92),
      makeFootballer(8, 'LUCA', 'MID', 0.55, 0.75, 1.01, 0.9, 0.94),
      makeFootballer(11, 'BRAM', 'FWD', 0.36, 0.51, 1.03, 0.98, 0.86),
    ],
  }),
});

function makeHoarding(label, bg, fg) {
  return lock({ label, bg, fg });
}

export const HOARDINGS = Object.freeze([
  makeHoarding('SOLARIS ATHLETIC', '#182838', '#f6c343'),
  makeHoarding('FLOODLIGHT CUP', '#7d1624', '#ffffff'),
  makeHoarding('NORTHWIND BOOTS', '#12385c', '#8ce0ff'),
  makeHoarding('VELVET TURF', '#144432', '#b8f5cd'),
  makeHoarding('SUNDIAL TIME', '#262336', '#f8d264'),
]);
