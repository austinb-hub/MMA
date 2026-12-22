/** Seeded RNG whose whole state is one uint32 stored in MatchState.rng, so it rolls back with the sim. */
export interface RngHolder { rng: number }
export function rand(h: RngHolder): number {
  h.rng = (h.rng + 0x6d2b79f5) >>> 0;
  let t = h.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randRange = (h: RngHolder, lo: number, hi: number): number => lo + (hi - lo) * rand(h);
export const chance = (h: RngHolder, p: number): boolean => rand(h) < p;
