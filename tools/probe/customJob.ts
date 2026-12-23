/** One CPU fight for tools/probe/custom.ts. A side is a number in the roster or a creator code. */
import { DRAFT, putFighter } from '../../src/data/registry';
import { ROSTER } from '../../src/data/roster';
import { decodeCustom } from '../../src/shared/custom';
import { buildDef } from '../../src/shared/customBuild';
import { MatchPhase } from '../../src/shared/ids';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
export interface CustomJob { f: [number | string, number | string]; seed: number; level: number }
export function run({ f, seed, level }: CustomJob): { winner: number; finish: number } {
  const at = f.map((x, i) => { if (typeof x === 'number') return x; const s = decodeCustom(x); if (typeof s === 'string') throw new Error(s); putFighter(DRAFT + 1 + i, buildDef(s)); return DRAFT + 1 + i; }) as [number, number];
  const s = createMatch({ seed, weightClass: ROSTER[at[0]].weightClass, fighters: at, rounds: 3, roundSeconds: 300 }), c = [createCpu(0, level as Level, seed * 3 + 1), createCpu(1, level as Level, seed * 5 + 2)];
  while (s.phase !== MatchPhase.Over) stepMatch(s, [c[0].think(s), c[1].think(s)]);
  return { winner: s.winner, finish: s.finish };
}
