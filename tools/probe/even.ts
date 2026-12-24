/**
 * Evens out a division: raises what every fighter has (breath, aim, cover, recovery) for those who win too little and lowers it for those who win too much, averaged over
 * the levels people play at. Leaves what makes each of them different alone.
 *   npx tsx tools/probe/even.ts [--n 10] [--iters 5] [--wc 0] [--all chin:4]      prints overrides in the form rates.ts takes
 */
import { ROSTER, fightersIn } from '../../src/data/roster';
import type { Attributes } from '../../src/shared/fighter';
import { runBundled } from '../../tests/bundled/run';
import type { RateJob, RateReport } from './ratesJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '10'), IT = +opt('iters', '5'), KEYS = ['cardio', 'accuracy', 'blocking', 'recovery'] as const, MOST = 14, [ak, av] = opt('all', 'chin:0').split(':');
for (const wc of opt('wc', '') ? [+opt('wc', '0')] : [0, 2, 3, 4, 1]) {
  const ids = fightersIn(wc), by = new Map(ids.map((i) => [i, 0])); let best = { off: 1e9, attr: '', say: '' };
  for (let it = 0; it < IT; it++) {
    const attr = ids.flatMap((i) => [...KEYS.map((k) => [k, by.get(i)! * (k === 'cardio' || k === 'accuracy' ? 1 : 0.6)] as const), [ak as keyof Attributes, +av] as const].filter((e) => Math.round(e[1])).map(([k, d]) => `${ROSTER[i].id}.${k}:${Math.max(45, Math.min(97, Math.round(ROSTER[i].attr[k] + d)))}`)).join(',');
    const jobs: RateJob[] = []; for (const level of [1, 2, 3]) for (const x of ids) for (const y of ids) if (x !== y) for (let k = 0; k < N; k++) jobs.push({ f: [x, y], seed: (it * 1000 + k) * 7919 + x * 131 + y * 17 + 7, level, attr });
    const out = await runBundled<RateJob, RateReport>('tools/probe/ratesJob.ts', jobs), w = new Map(ids.map((i) => [i, [0, 0, 0]])); let ko = 0;
    out.forEach((r, i) => { const { f, level } = jobs[i]; if (r.winner < 0) for (const q of f) w.get(q)![level - 1] += 0.5; else w.get(f[r.winner])![level - 1]++; if (r.finish <= 2) ko++; });
    const pct = (i: number): number => (100 * w.get(i)!.reduce((q, z) => q + z, 0)) / (N * 18), off = Math.max(...ids.map((i) => Math.abs(pct(i) - 50))), say = ids.map((i) => `${ROSTER[i].last.slice(0, 7)} ${pct(i).toFixed(0)} (${w.get(i)!.map((q) => ((100 * q) / (N * 6)).toFixed(0)).join('/')})`).join('  ') + ` | KO+TKO ${((100 * ko) / out.length).toFixed(0)}%`;
    console.log(`${wc} ${it}: ${say}`); if (off < best.off) best = { off, attr, say };
    for (const i of ids) by.set(i, Math.max(-MOST, Math.min(MOST, by.get(i)! + (50 - pct(i)) * 0.3)));
  }
  console.log(`BEST ${wc}: ${best.say}\n  ${best.attr}`);
}
