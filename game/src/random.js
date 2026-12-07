// A small seeded generator (mulberry32) so AI choices and screenshot
// moments play back identically from one seed instead of drifting with
// Math.random. Text seeds first pass through an FNV-1a hash, which is why
// `?seed=floodlight` behaves just like `?seed=17`.

// FNV-1a over the seed text, folded down to an unsigned 32-bit word.
function fnv1a(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}

export function createRng(seed = 17) {
  let s = typeof seed === 'string'
    ? fnv1a(seed)
    : (Number(seed) || 17) >>> 0;

  return function draw() {
    // One mulberry32 step, split in two stages so the mixing is easy to read.
    s = (s + 0x6d2b79f5) >>> 0;
    const tumbled = Math.imul(s ^ (s >>> 15), s | 1);
    const crushed = (tumbled + Math.imul(tumbled ^ (tumbled >>> 7), tumbled | 61)) ^ tumbled;
    const out = (crushed ^ (crushed >>> 14)) >>> 0;
    return out / 4294967296;
  };
}

export function rangeRandom(rng, low, high) {
  const span = high - low;
  return low + rng() * span;
}
