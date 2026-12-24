/**
 * The computer comes to fight, also when nobody gives it anything to answer. The owner met opponents who threw under five strikes a round: against a man
 * who stood there or backed away it had been waiting for him. Numbers and method: tools/probe/pace.ts, docs/AI.md.
 */
import { describe, expect, it } from 'vitest';
import { PROS, ROSTER, fightersIn } from '../../src/data/roster';
import { runBundled } from '../bundled/run';
import type { PaceJob, PaceReport } from '../../tools/probe/paceJob';

/** Strikes thrown in a full two-minute round: [on average, by the quietest of the twenty, three fights each, so with room for one slow night]. Measured: 32 and more at sparring, 43 to 60 above it. */
const LEAST: [number, number][] = [[24, 11], [38, 24], [42, 27], [44, 27]];
describe('a computer that fights', () => {
  for (const [level, [mean, each]] of LEAST.entries()) it(`throws enough at somebody who stands, backs off or circles, level ${level}`, async () => {
    const jobs: PaceJob[] = []; for (const who of ['stands', 'backs', 'circles']) for (let cpu = 0; cpu < PROS; cpu++) { const others = fightersIn(ROSTER[cpu].weightClass).filter((x) => x !== cpu); jobs.push({ cpu, man: others[(cpu + jobs.length) % 3], who, level, seed: 4100 + jobs.length * 53, rounds: 2, secs: 120, before: 0 }); }
    const out = await runBundled<PaceJob, PaceReport>('tools/probe/paceJob.ts', jobs), sum = (l: PaceReport[]): number => { const r = l.flatMap((o) => o.rounds).filter((q) => q.secs >= 15), t = r.reduce((x, q) => x + q.secs, 0); return t ? (120 * r.reduce((x, q) => x + q.thrown, 0)) / t : NaN; };
    for (const who of ['stands', 'backs', 'circles']) expect(sum(out.filter((_, i) => jobs[i].who === who)), who).toBeGreaterThan(mean);
    for (let cpu = 0; cpu < PROS; cpu++) { const n = sum(out.filter((_, i) => jobs[i].cpu === cpu)); if (!Number.isNaN(n)) expect(n, ROSTER[cpu].last).toBeGreaterThan(each); } // NaN: he knocked all three out at once, which is not passive either
  }, 120000);
});
