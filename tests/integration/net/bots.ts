import type { InputFrame } from '../../../src/shared/input';
export class Prng {
  constructor(private s: number) {}
  next(): number { this.s = (this.s + 0x6d2b79f5) | 0; let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  int(n: number): number { return Math.floor(this.next() * n); }
}
/** Human-shaped button mashing: directions held for a while, taps of 3-10 ticks, long holds of guard and modifiers. */
export function fuzzer(seed: number): () => InputFrame {
  const r = new Prng(seed * 7919); let mx = 0, mz = 0, move = 0; const until = new Array(14).fill(0) as number[]; let t = 0;
  return () => {
    t++;
    if (--move <= 0) { move = 8 + r.int(50); mx = [-127, 0, 90, 127, 127][r.int(5)]; mz = [0, 0, -127, 127][r.int(4)]; }
    let b = 0;
    for (let k = 0; k < 14; k++) {
      const hold = k >= 4 && k <= 7;
      if (until[k] <= t && r.next() < (k < 4 ? 0.025 : hold ? 0.012 : 0.006)) until[k] = t + (hold ? 10 + r.int(40) : 3 + r.int(8));
      if (until[k] > t) b |= 1 << k;
    }
    return { b, mx, mz };
  };
}
