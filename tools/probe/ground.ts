/**
 * The floor in numbers: how often shots, takedowns, passes, sweeps, get-ups and submissions work, how long men stay down and what lands there.
 *   npx tsx tools/probe/ground.ts [--level 1,2,3] [--who masher,normal,shooter,taught,computer] [--n 20] [--seed 1] [--secs 300] [--rounds 3] [--each]
 * --each: every move and submission on a line of its own. The man is always red. Percentages are of attempts.
 */
import { ROSTER, fightersIn } from '../../src/data/roster';
import { Move, Pos, Sub } from '../../src/shared/ids';
import { EDGES } from '../../src/sim/grapple/graph';
import { runBundled } from '../../tests/bundled/run';
import type { GroundJob, GroundReport } from './groundJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '20'), S = +opt('seed', '1');
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const)));
const M = Move, between = (x: number, l: number, h: number): boolean => x >= l && x <= h;
const KINDS: [string, (m: number) => boolean][] = [
  ['takedown', (m) => between(m, M.FinishDouble, M.Foot_Sweep)], ['pass / advance', (m) => [M.PassToHalf, M.PassToSide, M.PassToMount, M.ToNorthSouth, M.ToKneeOnBelly, M.ToMount, M.TakeBack].includes(m)],
  ['sweep', (m) => [M.BridgeAndRoll, M.ScissorSweep, M.HipBumpSweep, M.ButterflySweep].includes(m)], ['guard back', (m) => m === M.RecoverGuard || m === M.RecoverHalf],
  ['get-up', (m) => [M.WallWalk, M.TechnicalStandup, M.StandFromTurtle, M.UnderhookGetUp, M.SitOut, M.GranbyRoll].includes(m)], ['off his back', (m) => m === M.ShakeOffBack || m === M.TurnInFromBack],
];
void EDGES; void Pos; void ROSTER;
const pc = (x: number, n: number): string => (n ? `${Math.round((100 * x) / n)}%` : '-').padStart(4), f1 = (x: number): string => x.toFixed(1), mid = (l: number[], q: number): number => { const m = [...l].sort((x, y) => x - y); return m.length ? m[Math.min(m.length - 1, Math.floor(q * m.length))] : 0; };
for (const level of opt('level', '1,2,3').split(',').map(Number)) for (const who of opt('who', 'masher,normal,shooter,taught,computer').split(',')) {
  const jobs: GroundJob[] = []; for (let k = 0; k < N; k++) { const [man, cpu] = PAIRS[(k * 7) % PAIRS.length]; jobs.push({ man, cpu, who, level, seed: S * 10007 + k * 131, rounds: +opt('rounds', '3'), secs: +opt('secs', '300') }); }
  const out = await runBundled<GroundJob, GroundReport>('tools/probe/groundJob.ts', jobs), sp = out.flatMap((o) => o.spells), mins = out.reduce((x, o) => x + o.secs, 0) / 60, down = sp.reduce((x, o) => x + o.secs, 0) / 60, sum = (k: 'topLanded' | 'topThrown' | 'lowLanded' | 'lowThrown'): number => sp.reduce((x, o) => x + o[k], 0);
  const how: Record<string, number> = {}; for (const o of sp) how[o.how] = (how[o.how] ?? 0) + 1;
  console.log(`\nlevel ${level}, ${who}: ${N} fights, ${f1(mins / N)} min each, he won ${pc(out.filter((o) => o.winner === 0).length, N).trim()} | on the floor ${pc(down, mins).trim()} of the time, ${f1(sp.length / N)} times a fight, each ${f1(mid(sp.map((o) => o.secs), 0.5))} s (one in ten over ${Math.round(mid(sp.map((o) => o.secs), 0.9))} s), he on top at first ${pc(sp.filter((o) => o.top === 0).length, sp.length).trim()}`);
  console.log(`  per minute down: top throws ${f1(sum('topThrown') / down)} lands ${f1(sum('topLanded') / down)}, below throws ${f1(sum('lowThrown') / down)} lands ${f1(sum('lowLanded') / down)} | ended: ${Object.entries(how).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${pc(v, sp.length).trim()}`).join(', ')}`);
  const br = out.flatMap((o) => o.breaks), hu = out.flatMap((o) => o.hurt), tank = [0, 1, 2, 3, 4].map((k) => out.reduce((x, o) => x + o.tank[k], 0) / 60), at = (k: number, w: number): string => { const n = hu.filter((h) => h[2] === w && Math.min(4, Math.floor(h[1] * 5)) === k).length; return f1(n / Math.max(0.5, tank[k]) * 10); };
  console.log(`  guard broken a fight: his ${f1(br.filter((b) => b[0] === 0).length / N)} (floor ${f1(br.filter((b) => b[0] === 0 && b[1]).length / N)}), CPU's ${f1(br.filter((b) => b[0] === 1).length / N)} (floor ${f1(br.filter((b) => b[0] === 1 && b[1]).length / N)}) | ended by blows ${pc(out.filter((o) => o.finish === 1 || o.finish === 2).length, N).trim()} submission ${pc(out.filter((o) => o.finish === 3 || o.finish === 4).length, N).trim()} | tank 0-20,20-40..: share of time ${tank.map((t) => pc(t, tank.reduce((x, y) => x + y, 0)).trim()).join(' ')}; per 10 min: rocked ${[0, 1, 2, 3, 4].map((k) => at(k, 0)).join(' ')}, down ${[0, 1, 2, 3, 4].map((k) => at(k, 1)).join(' ')}, out ${[0, 1, 2, 3, 4].map((k) => at(k, 2)).join(' ')}`);
  const line = (w: number): string => { const m = out.flatMap((o) => o.moves).filter((x) => x[0] === w), sh = out.flatMap((o) => o.shots).filter((x) => x[0] === w), su = out.flatMap((o) => o.subs).filter((x) => x[0] === w);
    return [`shot to top ${pc(sh.filter((x) => x[2]).length, sh.length)} of ${f1(sh.length / N)}`, ...KINDS.map(([n, is]) => { const l = m.filter((x) => is(x[1])), st = l.filter((x) => x[2] === 0).length; return `${n} ${pc(l.filter((x) => x[2] === 1).length, st)} of ${f1(st / N)}`; }), `submission ${pc(su.filter((x) => x[2] === 3).length, su.filter((x) => x[2] === 0).length)} of ${f1(su.filter((x) => x[2] === 0).length / N)}`].join(' | '); };
  console.log(`  he:  ${line(0)}\n  CPU: ${line(1)}`);
  if (a.includes('--each')) for (const w of [0, 1]) {
    const m = out.flatMap((o) => o.moves).filter((x) => x[0] === w), ids = [...new Set(m.map((x) => x[1]))].sort((x, y) => x - y), su = out.flatMap((o) => o.subs).filter((x) => x[0] === w), sid = [...new Set(su.map((x) => x[1]))].sort((x, y) => x - y);
    console.log(`  ${w ? 'CPU' : 'he '} moves: ${ids.map((id) => { const l = m.filter((x) => x[1] === id), st = l.filter((x) => x[2] === 0).length; return `${Move[id]} ${l.filter((x) => x[2] === 1).length}/${st}`; }).join('  ')}\n      submissions (tried, locked or tighter, finished): ${sid.map((id) => { const l = su.filter((x) => x[1] === id), n = (o: number): number => l.filter((x) => x[2] === o).length; return `${Sub[id]} ${n(0)},${n(1)},${n(3)}`; }).join('  ')}`);
  }
}
