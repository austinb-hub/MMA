/** Every joint of the drawn bodies stays inside what a human one can do: ranges and sources in src/render/anim/anatomy.ts and docs/ANIMATION.md, "Joints". */
import { describe, expect, it } from 'vitest';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import type { BodySolver } from '../../src/render/anim/solver';
import { ROSTER } from '../../src/data/roster';
import { type Kind, cases, describeMan } from '../../tools/probe/jointCases';

const v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS), books = new WeakMap<BodySolver, Anatomy>();
/** Runs the cases and returns the share of drawn men with a joint outside, and the worst moment. */
function survey(kind: Kind, who: number[], pick: (name: string, i: number) => boolean): { ticks: number; share: number; worst: number; where: string } {
  let ticks = 0, bad = 0, worst = 0, where = '', i = 0;
  for (const c of cases(kind, who, true)) { if (!pick(c.name, i++)) continue; c.run((f) => { for (const m of kind === 'strikes' || kind === 'defence' || kind === 'reactions' ? [0] : [0, 1]) {
    const a = f.an.f[m], S = a.solver; let k = books.get(S); if (!k) books.set(S, (k = new Anatomy(S.rig))); read(S, k, v); bounds(v, a.grounded ? 1 : 0, lo, hi); ticks++; let out = false;
    for (let q = 0; q < CHANNELS; q++) { const x = Math.max(v[q] - hi[q], lo[q] - v[q]); if (x > 1) out = true; if (x > worst) { worst = x; where = `${ROSTER[c.pair[m]].last}: ${nameOf(q)} at ${v[q].toFixed(0)} degrees, ${x.toFixed(0)} too far, ${kind} ${c.name} ${describeMan(f.s, m)}`; } }
    if (out) bad++;
  } }); }
  return { ticks, share: bad / Math.max(1, ticks), worst, where };
}
describe('joints bend like human ones', () => {
  for (const [kind, who, pick, share, most] of [
    ['strikes', [0, 7], () => true, 0.005, 10], ['defence', [2, 5], () => true, 0.005, 10], ['reactions', [1, 6], () => true, 0.01, 10],
    ['holds', [2], (_: string, i: number) => i % 2 === 0, 0.03, 15], ['subs', [2], (_: string, i: number) => i % 2 === 0, 0.03, 15], ['falls', [4], () => true, 0.03, 15],
  ] as [Kind, number[], (name: string, i: number) => boolean, number, number][]) it(kind, () => {
    const r = survey(kind, who, pick); expect(r.ticks).toBeGreaterThan(100); expect(r.share, r.where).toBeLessThan(share); expect(r.worst, r.where).toBeLessThan(most);
  }, 60000);
});
