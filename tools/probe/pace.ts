/**
 * How busy is the computer? Strikes it throws in a round, against people who stand, back off, circle, cover, only counter, mash or play.
 *   npx tsx tools/probe/pace.ts [--level 1,2,3] [--who stands,backs] [--secs 120] [--rounds 3] [--before 0] [--n 1] [--seed 1] [--men] [--kinds]
 * --before 5: after five fights it remembers. --men: every fighter on his own line. Per five minutes of fighting unless it says "a round".
 */
import { PROS, ROSTER, fightersIn } from '../../src/data/roster';
import { runBundled } from '../../tests/bundled/run';
import { FOILS, type PaceJob, type PaceReport } from './paceJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '1'), secs = +opt('secs', '120'), rounds = +opt('rounds', '3'), S = +opt('seed', '1'), before = +opt('before', '0'), kinds = opt('who', [...Object.keys(FOILS), 'computer'].join(',')).split(',');
const med = (l: number[]): number => { const m = [...l].sort((p, q) => p - q); return m.length ? m[m.length >> 1] : 0; };
console.log(`rounds of ${secs} s, ${rounds} of them${before ? `, after ${before} remembered fights` : ''}. Rounds that ended early count by their time; rounds under 20 s are left out.`);
for (const level of opt('level', '1,2,3').split(',').map(Number)) for (const who of kinds) {
  const jobs: PaceJob[] = []; for (let c = 0; c < PROS; c++) for (let k = 0; k < N; k++) { const l = fightersIn(ROSTER[c].weightClass).filter((x) => x !== c); jobs.push({ cpu: c, man: l[(c + k) % 3], who, level, seed: S * 10007 + c * 131 + k * 17, rounds, secs, before }); }
  const out = await runBundled<PaceJob, PaceReport>('tools/probe/paceJob.ts', jobs), full = out.map((o) => o.rounds.filter((r) => r.secs >= 20)), rate = (l: PaceReport['rounds']): number => { const t = l.reduce((x, r) => x + r.secs, 0); return t ? (300 * l.reduce((x, r) => x + r.thrown, 0)) / t : 0; }, all = full.flat(), per = Array.from({ length: PROS }, (_, c) => rate(full.filter((_, i) => jobs[i].cpu === c).flat()) || 999), one = all.map((r) => (r.thrown / r.secs) * 300), sum = (k: 'apart' | 'near' | 'secs' | 'grabs' | 'combos' | 'feints' | 'thrown'): number => all.reduce((x, r) => x + r[k], 0);
  const at = (n: number): string => { const l = full.map((q) => q[n]).filter(Boolean); return l.length ? rate(l).toFixed(0) : '-'; };
  console.log(`level ${level} ${who.padEnd(9)} per 5 min ${rate(all).toFixed(0).padStart(3)} (least of the twenty ${Math.min(...per).toFixed(0)}, ${ROSTER[per.indexOf(Math.min(...per))].last}; emptiest round ${Math.min(...one).toFixed(0)}; rounds under 35: ${Math.round((100 * one.filter((x) => x < 35).length) / one.length)}%)  a round as played ${med(all.map((r) => r.thrown))}  by round ${Array.from({ length: rounds }, (_, i) => at(i)).join(' ')}  in combination ${Math.round((100 * sum('combos')) / Math.max(1, sum('thrown')))}%  grabs ${((300 * sum('grabs')) / sum('secs')).toFixed(1)}  apart ${Math.round((100 * sum('apart')) / sum('secs'))}% within reach ${Math.round((100 * sum('near')) / Math.max(1, sum('apart')))}%  breath ${(all.reduce((x, r) => x + r.stamina, 0) / all.length).toFixed(2)}`);
  if (a.includes('--men')) console.log(`      ${per.map((v, c) => `${ROSTER[c].last.slice(0, 7)} ${v.toFixed(0)}`).join('  ')}`);
  if (a.includes('--kinds')) { const m: Record<string, number> = {}; for (const o of out) for (const k in o.kinds) m[k] = (m[k] ?? 0) + o.kinds[k]; const t = Object.values(m).reduce((x, y) => x + y, 0); console.log(`      ${Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => `${k} ${Math.round((100 * v) / t)}%`).join(', ')}`); }
}
