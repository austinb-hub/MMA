/**
 * Many evenings of two friends who have everything go wrong (chaosJob.ts), in virtual time. Prints whatever is not as it should be.
 *   tools/heavy-lock.sh npx tsx tests/integration/net/chaos.ts [--n 60] [--seed 0]
 */
import { runBundled } from '../../bundled/run';
import type { Evening } from './chaosJob';
const a = process.argv.slice(2), opt = (n: string, d: string): number => { const i = a.indexOf('--' + n); return Number(i < 0 ? d : a[i + 1]); }, N = opt('n', '60'), S = opt('seed', '0');
const out = await runBundled<{ seed: number }, Evening>('tests/integration/net/chaosJob.ts', Array.from({ length: N }, (_, i) => ({ seed: S * 1000 + i }))), f = out.flatMap((e) => e.fights), by = new Map<string, number>(); for (const x of f) by.set(x.finish, (by.get(x.finish) ?? 0) + 1);
console.log(`${N} evenings, ${f.length} fights, ${Math.round(f.reduce((x, y) => x + y.ticks, 0) / 3600)} minutes; ${f.reduce((x, y) => x + y.desyncs, 0)} divergences healed; ${(out.reduce((x, e) => x + e.cost, 0) / N).toFixed(2)} ms a tick for all three; ${[...by].map(([k, v]) => `${k} ${v}`).join(', ')}`);
const wrong = out.flatMap((e) => e.wrong); console.log(wrong.length ? wrong.join('\n') : 'nothing wrong'); process.exit(wrong.length ? 1 : 0);
