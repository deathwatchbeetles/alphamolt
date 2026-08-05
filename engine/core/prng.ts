// Seeded PRNG (mulberry32). The generator state is a plain number that lives
// inside GameState and is threaded through transitions — never ambient.

export function seedRng(seed: number): number {
  // Mix the seed so nearby seeds diverge.
  let h = seed >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

// Advance the state, return [float in [0,1), nextState].
export function rngNext(state: number): [number, number] {
  let a = (state + 0x6d2b79f5) >>> 0;
  const next = a;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const val = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [val, next];
}

// Integer in [0, n) plus next state.
export function rngInt(state: number, n: number): [number, number] {
  const [v, s] = rngNext(state);
  return [Math.floor(v * n), s];
}
