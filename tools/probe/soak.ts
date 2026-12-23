/**
 * Fights of every length between every kind of player, in bodies up to the most unequal the creator allows, with everything that must
 * always be true checked on every tick: numbers, places, clock, replays, cards, endings.
 *   tools/heavy-lock.sh npx tsx tools/probe/soak.ts [--n 600] [--seed 1]
 */
import { fightersIn } from '../../src/data/roster';
import { encodeCustom } from '../../src/shared/custom';
import { runBundled } from '../../tests/bundled/run';
import { giant, small } from './bodies';
import type { SoakJob, SoakReport } from './soakJob';
const a = process.argv.slice(2), opt = (n: string, d: number): number => { const i = a.indexOf('--' + n); return i < 0 ? d : Number(a[i + 1]); }, N = opt('n', 600); let x = opt('seed', 1) * 7919 + 17; const r = (n: number): number => { x = (Math.imul(x, 48271) >>> 0) % 0x7fffffff; return x % n; };
const odd = [0, 1, 2, 3, 4].map((c) => [encodeCustom(giant(c)), encodeCustom(small(c))]);
const jobs: SoakJob[] = Array.from({ length: N }, (_, i) => { const c = r(5), who = (k: number): number | string => (r(3) ? fightersIn(c)[(r(4) + k) % 4] : odd[c][r(2)]); return { f: [who(0), who(1)], seed: i * 97 + x % 1000, rounds: [1, 3, 3, 5][r(4)], secs: [10, 60, 120, 180, 300][r(5)], intro: r(4) === 0, hands: [r(9), r(9)] }; });
const out = await runBundled<SoakJob, SoakReport>('tools/probe/soakJob.ts', jobs), by = new Map<string, number>(); for (const o of out) by.set(o.finish, (by.get(o.finish) ?? 0) + 1);
console.log(`${N} fights, ${Math.round(out.reduce((q, o) => q + o.minutes, 0))} minutes. ${[...by].sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${v}`).join(', ')}. ${(out.reduce((q, o) => q + o.us * o.ticks, 0) / out.reduce((q, o) => q + o.ticks, 0)).toFixed(1)} microseconds a tick. Longest hold ${Math.max(...out.map((o) => o.heldLong)).toFixed(0)} s`);
if (a.includes('--holds')) out.map((o, i) => [o.heldLong, i] as const).sort((p, q) => q[0] - p[0]).slice(0, 12).forEach(([h, i]) => console.log(`  held ${h.toFixed(0)} s: hands ${jobs[i].hands}, ${out[i].finish}, ${jobs[i].f.map((f) => (typeof f === 'number' ? f : 'own'))}`));
const wrong = out.flatMap((o) => o.wrong); console.log(wrong.length ? `${wrong.length} wrong\n${wrong.slice(0, 25).join('\n')}` : 'nothing wrong'); process.exit(wrong.length ? 1 : 0);
