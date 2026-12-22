/** What the fight leaves on the bodies (src/sim/night/wear.ts): same on both screens, complete for a player who comes back. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { MatchPhase, Spot } from '../../src/shared/ids';
import type { SimEvent } from '../../src/shared/state';
import { Night } from '../../src/sim/night';
import { FULL, RUNS, RUN_MM, Soil, blowSpot, runSpot } from '../../src/sim/night/wear';

function fight(seed: number, f: [number, number], ticks: number, each: (s: ReturnType<typeof createMatch>, ev: SimEvent[]) => void): ReturnType<typeof createMatch> {
  const s = createMatch({ seed, weightClass: f[0] < 4 ? 0 : 1, fighters: f, rounds: 3, roundSeconds: 60 }), a = createCpu(0, 2, seed + 1), b = createCpu(1, 2, seed + 2);
  for (let t = 0; t < ticks && s.phase !== MatchPhase.Over; t++) { const ev: SimEvent[] = []; stepMatch(s, [a.think(s), b.think(s)], (e) => ev.push(e)); each(s, ev); } return s;
}
describe('wear', () => {
  it('a player who comes back in the middle ends with the same bodies, byte for byte', () => {
    for (const [seed, f] of [[3, [0, 1]], [8, [5, 7]]] as [number, [number, number]][]) {
      const night = new Night(seed); let late: Night | null = null, n = 0;
      fight(seed, f, 9000, (s, ev) => { night.step(s, ev); late?.step(s, ev); if (++n === 2500) { late = new Night(seed); late.load(night.encode()); expect(late.encode()).toEqual(night.encode()); } });
      expect(late!.encode()).toEqual(night.encode()); expect(night.wear.men.some((m) => m.rev > 0)).toBe(true);
    }
  }, 60000);
  it('marks are where blows landed, trails only come from open cuts, and nothing leaves its range', () => {
    const night = new Night(5), hit = [new Set<number>(), new Set<number>()]; let runs = 0;
    fight(5, [5, 7], 14000, (s, ev) => {
      if (s.tick === 600) { s.fighters[0].cuts[Spot.LeftEye] = 0.7; s.fighters[0].body.bleed = 0.6; } // opened by hand: whether this seed ever draws blood is the fight's business, not this test's
      for (const e of ev) if (e.type === 'contact') { hit[e.victim].add(e.spot); hit[e.who].add(Spot.LeftCalf).add(Spot.RightCalf); } night.step(s, ev);
      for (let i = 0; i < 2; i++) { const b = night.wear.men[i]; for (const x of b.blow) if (x) expect(hit[i].has(blowSpot(x))).toBe(true); for (let k = 0; k < RUNS; k++) if (b.runMm[k]) { runs++; expect(s.fighters[i].cuts[runSpot(b.run[k])]).toBeGreaterThan(0); expect(b.runMm[k]).toBeLessThanOrEqual(RUN_MM); } for (let k = 0; k < Soil.COUNT; k++) { expect(b.soil[k]).toBeGreaterThanOrEqual(0); expect(b.soil[k]).toBeLessThanOrEqual(FULL); } }
    }); expect(runs).toBeGreaterThan(0);
  }, 60000);
});
