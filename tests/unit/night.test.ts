import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { LEAST_FALL, MAX_MARKS, Mark, Night } from '../../src/sim/night';
import { MatchPhase } from '../../src/shared/ids';
import type { SimEvent } from '../../src/shared/state';
import { fenceDistance } from '../../src/sim/cage';

/** A CPU fight whose men are already cut, so there is something to remember. */
function fight(seed: number, ticks: number, each: (t: number, n: Night) => void): Night {
  const s = createMatch({ seed, weightClass: 1, fighters: [4, 6], rounds: 2, roundSeconds: 60, intro: true }), cpu = [createCpu(0, 2, 5), createCpu(1, 2, 9)], n = new Night(seed);
  for (const f of s.fighters) { f.cuts[0] = 0.6; f.cuts[2] = 0.5; f.body.bleed = 0.5; }
  for (let t = 0; t < ticks && s.phase !== MatchPhase.Over; t++) { const ev: SimEvent[] = []; stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], (e) => ev.push(e)); n.step(s, ev); each(t, n); }
  return n;
}
describe('the night remembers', () => {
  it('is the same for whoever watched it all and whoever came back in the middle', () => {
    const late = new Night(3); let joined = -1; const S = createMatch({ seed: 3, weightClass: 1, fighters: [4, 6], rounds: 2, roundSeconds: 60, intro: true }), cpu = [createCpu(0, 2, 5), createCpu(1, 2, 9)], n = new Night(3);
    for (const f of S.fighters) { f.cuts[0] = 0.6; f.cuts[2] = 0.5; f.body.bleed = 0.5; }
    for (let t = 0; t < 6000 && S.phase !== MatchPhase.Over; t++) { const ev: SimEvent[] = []; stepMatch(S, [cpu[0].think(S), cpu[1].think(S)], (e) => ev.push(e)); n.step(S, ev); if (joined >= 0) late.step(S, ev); if (t === 2500) { late.load(n.encode()); joined = t; expect(late.generation).toBe(1); expect(late.encode()).toEqual(n.encode()); } }
    expect(joined).toBeGreaterThan(0); expect(n.count).toBeGreaterThan(20); expect(late.encode()).toEqual(n.encode()); expect(n.encode().length).toBeLessThan(60000);
  });
  it('marks lie inside the cage, never land before they can be confirmed, and are never taken away', () => {
    let last = 0; const kinds = new Set<number>();
    const n = fight(8, 9000, (_t, q) => { expect(q.count).toBeGreaterThanOrEqual(last); for (let i = last; i < q.count; i++) { kinds.add(q.kind[i]); expect(fenceDistance(q.x[i] / 1000, q.z[i] / 1000).dist).toBeGreaterThan(0.02); } last = q.count; });
    expect(n.count).toBeLessThanOrEqual(MAX_MARKS); expect(kinds.has(Mark.Drip)).toBe(true); expect(LEAST_FALL).toBeGreaterThanOrEqual(24); expect(n.heat).toBeGreaterThanOrEqual(0); expect(n.heat).toBeLessThanOrEqual(1);
  });
});
