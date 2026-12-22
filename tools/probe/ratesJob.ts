/** One CPU fight for tools/probe/rates.ts, with roster values replaced for this job only. */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { ROSTER } from '../../src/data/roster';
import { MatchPhase } from '../../src/shared/ids';
export interface RateJob { f: [number, number]; seed: number; level: number; attr: string }
export interface RateReport { winner: number; finish: number; kd: number; landed: number[]; damage: number[]; round: number }
const pick = (k: string): [Record<string, number>, string] => { const [id, f] = k.split('.'), d = ROSTER.find((x) => x.id === id); if (!d) throw new Error(`no fighter ${id}`); const t = (f in d.attr ? d.attr : f in d.style ? d.style : d.physique) as unknown as Record<string, number>; if (!(f in t)) throw new Error(`no field ${f}`); return [t, f]; };
export function run({ f, seed, level, attr }: RateJob): RateReport {
  const undo: (() => void)[] = []; for (const kv of attr.split(',').filter(Boolean)) { const [k, v] = kv.split(':'), [t, n] = pick(k), was = t[n]; t[n] = Number(v); undo.push(() => { t[n] = was; }); }
  try {
    const s = createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300 }), c = [createCpu(0, level as Level, seed * 3 + 1), createCpu(1, level as Level, seed * 5 + 2)];
    while (s.phase !== MatchPhase.Over) stepMatch(s, [c[0].think(s), c[1].think(s)]);
    return { winner: s.winner, finish: s.finish, round: s.round, kd: s.fighters[0].body.knockdowns + s.fighters[1].body.knockdowns, landed: s.fighters.map((x) => x.stats.sigLanded), damage: s.fighters.map((x) => x.stats.damage) };
  } finally { for (const u of undo.reverse()) u(); }
}
