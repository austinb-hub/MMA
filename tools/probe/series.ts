/**
 * The computer remembers the person from fight to fight (app.ts). Ten in a row: does that make variety worth more, and does it ever get hopeless?
 *   npx tsx tools/probe/series.ts [--level 1,2] [--only mixer,oneTwo,normal] [--hand expert] [--n 40] [--seed 1] [--then mixer] [--blank]
 * --then: from the sixth fight on he does something else. --blank: the computer forgets him every time, to compare with.
 */
import { fightersIn } from '../../src/data/roster';
import { runBundled } from '../../tests/bundled/run';
import type { SeriesJob } from './seriesJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '40'), S0 = +opt('seed', '1');
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const)));
for (const level of opt('level', '2').split(',').map(Number)) for (const habit of opt('only', 'mixer,oneTwo,normal').split(',')) {
  const out = await runBundled<SeriesJob, number[]>('tools/probe/seriesJob.ts', Array.from({ length: N }, (_, k) => ({ habit, then: opt('then', ''), hand: opt('hand', 'expert'), level, me: PAIRS[(k * 7) % 60][0], cpu: PAIRS[(k * 7) % 60][1], seed: S0 * 100003 + k * 37 + 11, fights: 10, remember: !a.includes('--blank') })));
  const pc = (lo: number, hi: number): string => { let w = 0, n = 0; for (const r of out) for (let i = lo; i <= hi; i++) { w += r[i]; n++; } return `${Math.round((100 * w) / n)}%`.padStart(4); };
  console.log(`level ${level} ${habit.padEnd(9)} wins fight 1 ${pc(0, 0)}  2 to 3 ${pc(1, 2)}  4 to 5 ${pc(3, 4)}  6 ${pc(5, 5)}  7 to 10 ${pc(6, 9)}   (${N} series)`);
}
