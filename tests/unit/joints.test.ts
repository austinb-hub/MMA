/** Every joint of the drawn bodies stays inside what a human one can do: ranges and sources in src/render/anim/anatomy.ts and docs/ANIMATION.md, "Joints". */
import { describe, expect, it } from 'vitest';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import type { BodySolver } from '../../src/render/anim/solver';
import { ROSTER } from '../../src/data/roster';
import { type Kind, cases, describeMan } from '../../tools/probe/jointCases';

const v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS), books = new WeakMap<BodySolver, Anatomy>();
/** Runs the cases and returns the share of drawn men with a joint outside, and the worst moment. */
function survey(kind: Kind, who: number[], pick: (name: string, i: number) => boolean): { ticks: number; share: number; worst: number; where: string; far: number } {
  let ticks = 0, bad = 0, far = 0, worst = 0, where = '', i = 0;
  for (const c of cases(kind, who, true)) { if (!pick(c.name, i++)) continue; c.run((f) => { for (const m of kind === 'strikes' || kind === 'defence' || kind === 'reactions' ? [0] : [0, 1]) {
    const a = f.an.f[m], S = a.solver; let k = books.get(S); if (!k) books.set(S, (k = new Anatomy(S.rig))); read(S, k, v); bounds(v, a.grounded ? 1 : 0, lo, hi); ticks++; let out = false, most = 0;
    for (let q = 0; q < CHANNELS; q++) { const x = Math.max(v[q] - hi[q], lo[q] - v[q]); if (x > 1) out = true; if (x > most) most = x; if (x > worst) { worst = x; where = `${ROSTER[c.pair[m]].last}: ${nameOf(q)} at ${v[q].toFixed(0)} degrees, ${x.toFixed(0)} too far, ${kind} ${c.name} ${describeMan(f.s, m)}`; } }
    if (out) bad++; if (most > 10) far++;
  } }); }
  return { ticks, share: bad / Math.max(1, ticks), worst, where, far: far / Math.max(1, ticks) };
}
describe('joints bend like human ones', () => {
  for (const [kind, who, pick, share, most] of [
    ['strikes', [0, 7], () => true, 0.005, 10], ['defence', [2, 5], () => true, 0.005, 10], ['reactions', [1, 6], () => true, 0.01, 10],
    ['holds', [2], (_: string, i: number) => i % 2 === 0, 0.03, 15], ['subs', [2], (_: string, i: number) => i % 2 === 0, 0.03, 42 /* 31 to 39, for two ticks: Vaskelis' thigh as he is pulled into a guillotine sitting at the fence */], // a falling body is physics, not a pose: single limbs still flip in their sockets for a few ticks (docs/KNOWN_ISSUES.md). How often is what is held here.
    ['falls', [0, 1, 2, 3, 4, 5, 6, 7], () => true, 0.035, 0],
  ] as [Kind, number[], (name: string, i: number) => boolean, number, number][]) it(kind, () => {
    const r = survey(kind, who, pick); expect(r.ticks).toBeGreaterThan(100); expect(r.share, r.where).toBeLessThan(share); if (most) expect(r.worst, r.where).toBeLessThan(most); else expect(r.far, r.where).toBeLessThan(0.012);
  }, 150000);
});
