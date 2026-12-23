/**
 * How people go down against the computer, and it against them: what the man was doing, what hit him.
 *   npx tsx tools/probe/downs.ts [--only mixer,oneTwo] [--level 1,2] [--hand expert] [--n 60] [--seed 1]
 */
import { fightersIn } from '../../src/data/roster';
import { runBundled } from '../../tests/bundled/run';
import type { HabitJob } from './habitsJob';
import type { Down } from './downsJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '60'), S0 = +opt('seed', '1'), names = opt('only', 'mixer,oneTwo').split(','), levels = opt('level', '2').split(',').map(Number);
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const)));
for (const level of levels) for (const habit of names) {
  const jobs: HabitJob[] = Array.from({ length: N }, (_, k) => ({ habit, hand: opt('hand', 'expert'), level, me: PAIRS[(k * 7) % PAIRS.length][0], cpu: PAIRS[(k * 7) % PAIRS.length][1], seed: S0 * 1000 + k * 37 + 11, secs: 120, rounds: 3 }));
  const all = (await runBundled<HabitJob, Down[]>('tools/probe/downsJob.ts', jobs)).flat();
  for (const me of [1, 0]) {
    const l = all.filter((d) => d.me === me), top = (f: (d: Down) => string): string => { const m = new Map<string, number>(); for (const d of l) m.set(f(d), (m.get(f(d)) ?? 0) + 1); return [...m].sort((p, q) => q[1] - p[1]).slice(0, 9).map(([k, v]) => `${k} ${v}`).join(', '); };
    console.log(`level ${level} ${habit.padEnd(9)} ${me ? 'person  ' : 'computer'} went down ${l.length} times in ${N} fights, ${l.filter((d) => d.stun).length} already hurt, breath ${(l.reduce((x, d) => x + d.stamina, 0) / Math.max(1, l.length)).toFixed(2)}\n     doing: ${top((d) => d.doing)}\n     hit by: ${top((d) => d.by)}`);
  }
}
