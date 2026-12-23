/**
 * Who wins? One line per habit, hand and level, nothing else. For before and after a change of the rules.
 *   npx tsx tools/probe/wins.ts --habit mixer,forward --hand expert --level 2,3 [--n 100] [--seed 1] [--secs 120]
 */
import { fightersIn } from '../../src/data/roster';
import { runBundled } from '../../tests/bundled/run';
import type { WinsJob, WinsReport } from './winsJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '100'), S = +opt('seed', '1');
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const)));
for (const hand of opt('hand', 'expert').split(',')) for (const level of opt('level', '2').split(',').map(Number)) for (const habit of opt('habit', 'mixer').split(',')) {
  const jobs: WinsJob[] = Array.from({ length: N }, (_, k) => ({ habit, hand, level, me: PAIRS[(k * 7) % PAIRS.length][0], cpu: PAIRS[(k * 7) % PAIRS.length][1], seed: S * 10007 + k * 131, secs: +opt('secs', '120') }));
  const r = await runBundled<WinsJob, WinsReport>('tools/probe/winsJob.ts', jobs), sum = (f: (x: WinsReport) => number): number => r.reduce((x, y) => x + f(y), 0), mins = sum((x) => x.secs) / 60;
  console.log(`level ${level} ${hand.padEnd(7)} ${habit.padEnd(10)} won ${String(Math.round((100 * sum((x) => x.won)) / N)).padStart(3)}% (+-${Math.round(100 / Math.sqrt(N))})  ${(mins / N).toFixed(1)} min  a minute: throws ${(sum((x) => x.thrown) / mins).toFixed(1)} lands ${(sum((x) => x.landed) / mins).toFixed(1)} takes ${(sum((x) => x.taken) / mins).toFixed(1)}  lost his rhythm ${(sum((x) => x.lost) / mins).toFixed(1)}, CPU ${(sum((x) => x.cpuLost) / mins).toFixed(1)}  shots: his ${sum((x) => x.in[0])}/${sum((x) => x.shot[0])}, CPU ${sum((x) => x.in[1])}/${sum((x) => x.shot[1])}`);
}
