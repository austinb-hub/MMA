import { describe, expect, it } from 'vitest';
import { type Sound, TAKES, make } from '../../src/audio/bank';
import { Filter, RATE, peak } from '../../src/audio/dsp';
import { CHANT_BAR, HOUSE_RATE, makeHouse } from '../../src/audio/house';

const above = (x: Float32Array, f: number): number => { const h = new Filter('high', f, 0.7), g = new Filter('high', f, 0.7); let e = 0, t = 0; for (const v of x) { e += g.run(h.run(v)) ** 2; t += v * v; } return e / t; };
const mean = (n: Sound, f: number): number => { let s = 0; for (let i = 0; i < TAKES[n]; i++) s += above(make(n, i), f); return s / TAKES[n]; };
describe('the sounds of the night', () => {
  it('every take is finite, reaches full scale and never passes it, starts and ends in silence', () => {
    for (const n of Object.keys(TAKES) as Sound[]) for (let i = 0; i < TAKES[n]; i++) { const x = make(n, i); expect(x.every(Number.isFinite), n).toBe(true); expect(peak(x), n).toBeGreaterThan(0.9); expect(peak(x), n).toBeLessThanOrEqual(1.001); expect(Math.abs(x[0]), n).toBeLessThan(0.05); expect(Math.abs(x.at(-1)!), n).toBeLessThan(0.02); }
  }, 60000);
  it('no two takes of a blow are the same', () => {
    for (const n of ['glove', 'shin', 'body', 'pad', 'fence'] as const) { const T = Array.from({ length: TAKES[n] }, (_, i) => make(n, i)); for (let i = 0; i < T.length; i++) for (let j = 0; j < i; j++) { let ab = 0, a = 0, b = 0; for (let k = 0; k < T[i].length; k++) { ab += T[i][k] * T[j][k]; a += T[i][k] ** 2; b += T[j][k] ** 2; } expect(Math.abs(ab) / Math.sqrt(a * b), `${n} ${i} ${j}`).toBeLessThan(0.9); } }
  }, 30000);
  it('a glove cracks, a shin slaps lower, a body shot is weight, a body on the canvas is the lowest of all', () => {
    const [glove, shin, body, slam] = (['glove', 'shin', 'body', 'slam'] as const).map((n) => mean(n, 400)); expect(glove).toBeGreaterThan(shin * 0.95); expect(shin).toBeGreaterThan(body * 1.8); expect(body).toBeGreaterThan(slam);
  }, 30000);
  it('the chant goes round without a seam and in time with the stands', () => { const [l] = makeHouse('chant', 0); expect(l.length).toBe(Math.ceil(CHANT_BAR * HOUSE_RATE)); let step = 0; for (let i = 1; i < 4000; i++) step = Math.max(step, Math.abs(l[i] - l[i - 1])); expect(Math.abs(l[0] - l.at(-1)!)).toBeLessThanOrEqual(step * 1.5); void RATE; }, 30000);
});
