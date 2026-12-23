/**
 * Win rates and endings from many CPU fights, on every core. Fast enough to compare roster changes side by side on the same seeds.
 *   npx tsx tools/probe/rates.ts [--n 10] [--seed 0] [--wc 0|1] [--level 2] [--try 'valadao.chin:80;achterberg.kickBias:0.5,achterberg.chin:70']
 */
import { ROSTER, fightersIn } from '../../src/data/roster';
import { Finish } from '../../src/shared/ids';
import { runBundled } from '../../tests/bundled/run';
import type { RateJob, RateReport } from './ratesJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '10'), S0 = +opt('seed', '0'), wcs = opt('wc', '') ? [+opt('wc', '0')] : [0, 2, 3, 4, 1], tries = ['', ...opt('try', '').split(';').filter(Boolean)];
for (const wc of wcs) for (const attr of opt('try', '') && !a.includes('--base') ? tries.slice(1) : tries) {
  const ids = fightersIn(wc), jobs: RateJob[] = []; for (const x of ids) for (const y of ids) if (x !== y) for (let k = 0; k < N; k++) jobs.push({ f: [x, y], seed: (S0 * 1000 + k) * 7919 + x * 131 + y * 17 + 7, level: +opt('level', '2'), attr });
  const out = await runBundled<RateJob, RateReport>('tools/probe/ratesJob.ts', jobs), w = new Map(ids.map((i) => [i, 0])), m = new Map<string, number>(); let ko = 0, sub = 0, kd = 0;
  out.forEach((r, i) => { const f = jobs[i].f; if (r.winner < 0) for (const q of f) w.set(q, w.get(q)! + 0.5); else { w.set(f[r.winner], w.get(f[r.winner])! + 1); const k = `${f[r.winner]}>${f[1 - r.winner]}`; m.set(k, (m.get(k) ?? 0) + 1); } kd += r.kd; if (r.finish <= Finish.TKO) ko++; else if (r.finish <= Finish.TechnicalSubmission) sub++; });
  const per = N * 6; console.log(`${['LW', 'HW', 'WW', 'MW', 'LHW'][wc] ?? wc} ${ids.map((i) => `${ROSTER[i].last.slice(0, 7)} ${((100 * w.get(i)!) / per).toFixed(0)}`).join('  ')}  +-${(50 / Math.sqrt(per)).toFixed(0)} | KO+TKO ${((100 * ko) / jobs.length).toFixed(0)}% (TKO ${((100 * out.filter((r) => r.finish === Finish.TKO).length) / jobs.length).toFixed(0)}%) sub ${((100 * sub) / jobs.length).toFixed(0)}% kd ${(kd / jobs.length).toFixed(2)} | blue corner ${((100 * out.reduce((q, r) => q + (r.winner === 0 ? 1 : r.winner < 0 ? 0.5 : 0), 0)) / jobs.length).toFixed(0)}% draws ${out.filter((r) => r.winner < 0).length} | ${jobs.length} fights ${attr}`);
  if (a.includes('--matrix')) for (const x of ids) console.log(`   ${ROSTER[x].last.padEnd(13)} ${ids.map((y) => (x === y ? '  -' : `${Math.round((100 * (m.get(`${x}>${y}`) ?? 0)) / (2 * N))}`.padStart(3))).join(' ')}`);
}
