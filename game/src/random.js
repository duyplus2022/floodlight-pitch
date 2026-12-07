// Seeded PRNG (mulberry32) so AI decisions and screenshot states are reproducible
// from a single seed instead of drifting with Math.random. A string seed is
// hashed first, so `?seed=floodlight` is as valid as `?seed=17`.

function hashSeed(seed) {
  let h = 2166136261 >>> 0;
  const text = String(seed);
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed = 17) {
  let state = (typeof seed === 'string' ? hashSeed(seed) : (Number(seed) || 17)) >>> 0;
  return function nextFloat() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rangeRandom(rng, min, max) {
  return min + (max - min) * rng();
}
