/**
 * The heads of MMAnager in the terms of the creator. There a face is a mix of a few characters (square, long, round, broken nose, heavy brow, big nose, full lips); here each of them is
 * a setting of the sliders that moves the same shapes by the same amounts. The creator offers them, and the people round the cage (crew.ts) are mixed from them.
 */
import type { CustomSpec } from '../shared/custom';
type Look = Partial<CustomSpec>;
export const HEADS: readonly (readonly [name: string, set: Look])[] = [
  ['Square', { form: 2, formk: 60, chinw: 65, jaw: 50, chinout: 38, mouthw: 40 }],
  ['Long', { form: 3, formk: 55, chinh: 90, nosel: 44, cheekv: -75, facefat: -55 }],
  ['Round', { form: 1, formk: 60, facefat: 50, cheekv: 62, tipw: 50, chinh: -50 }],
  ['Battered', { broken: 70, nosetop: 60, nosemid: 66, nosehump: 50, cauli: 55, earwing: 38 }],
  ['Heavy brow', { browh: -78, browridge: 75, eyedeep: 55, eyeopen: -35, foreslope: 30 }],
  ['Big nose', { nosesize: 83, noseout: 70, nosetip: -39, nosehump: 35, lipup: -38 }],
  ['Full lips', { lipup: 75, liplow: 75, mouthw: -25, eyesize: 28 }],
];
/** Several characters at once, each by its share. The outline of the head is that of the strongest which has one. */
export function mixHeads(shares: Partial<Record<string, number>>): Look {
  const o: Record<string, number> = {}; let best = 0;
  for (const [name, set] of HEADS) { const k = shares[name] ?? 0; if (!k) continue; for (const [f, v] of Object.entries(set) as [string, number][]) if (f === 'form' || f === 'formk') { if (k > best && f === 'formk') { best = k; o.form = set.form!; o.formk = Math.round(v * k); } } else o[f] = Math.max(-100, Math.min(100, Math.round((o[f] ?? 0) + v * k))); }
  return o as Look;
}
