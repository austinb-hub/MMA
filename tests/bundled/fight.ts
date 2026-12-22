/** One whole CPU fight, and everything the tests want to know about it. */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { ROSTER } from '../../src/data/roster';
import { HitResult, MatchPhase, Pos } from '../../src/shared/ids';
import type { SimEvent } from '../../src/shared/state';

export interface FightJob { fighters: [number, number]; seed: number; maxTicks?: number }
export interface FightReport { winner: number; finish: number; phase: number; ticks: number; strikes: number[]; positions: number[]; subs: number[]; results: number[]; longestClinch: number; finite: boolean }
export function run({ fighters: f, seed, maxTicks = 90000 }: FightJob): FightReport {
  const s = createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)];
  const strikes = new Set<number>(), positions = new Set<number>(), subs = new Set<number>(), results = new Set<number>(); let longestClinch = 0, clinch = 0, finite = true;
  const emit = (e: SimEvent): void => { if (e.type === 'contact') { results.add(e.result); if (e.result === HitResult.Clean) strikes.add(e.strike); } else if (e.type === 'sub' && e.outcome === 'attempt') subs.add(e.sub); };
  while (s.phase !== MatchPhase.Over && s.tick < maxTicks) {
    stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], emit);
    const p = s.grapple.pos; if (p) positions.add(p); clinch = p && p < Pos.DoubleLegShot ? clinch + 1 : 0; if (clinch > longestClinch) longestClinch = clinch;
    for (const x of s.fighters) if (!Number.isFinite(x.x + x.z + x.yaw + x.stamina)) finite = false;
  }
  return { winner: s.winner, finish: s.finish, phase: s.phase, ticks: s.tick, strikes: [...strikes], positions: [...positions], subs: [...subs], results: [...results], longestClinch, finite };
}
