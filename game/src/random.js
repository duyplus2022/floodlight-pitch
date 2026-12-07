// A tiny seeded generator (mulberry32) so AI choices and screenshot moments
// play back the same way from one seed instead of wandering with
// Math.random. Text seeds go through a FNV-1a hash first, which means
// `?seed=floodlight` works just as well as `?seed=17`.

// FNV-1a over the seed text, folded to an unsigned 32-bit word.
function textToSeed(seedText) {
  let acc = 2166136261;
  for (const ch of String(seedText)) {
    acc = Math.imul(acc ^ ch.charCodeAt(0), 16777619);
  }
  return acc >>> 0;
}

export function createRng(seed = 17) {
  let cursor = typeof seed === 'string'
    ? textToSeed(seed)
    : (Number(seed) || 17) >>> 0;

  return function draw() {
    // mulberry32 step, written out in two stages so the mixing reads plainly.
    cursor = (cursor + 0x6d2b79f5) >>> 0;
    const mixed = Math.imul(cursor ^ (cursor >>> 15), cursor | 1);
    const folded = (mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)) ^ mixed;
    return ((folded ^ (folded >>> 14)) >>> 0) / 4294967296;
  };
}

export function rangeRandom(rng, low, high) {
  return low + rng() * (high - low);
}
