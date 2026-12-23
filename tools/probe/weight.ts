/**
 * What a blow, a step, a miss and a push do to two bodies, in numbers. Everything along the line between the two men, away from the one who acts, in centimetres.
 *   root   where the simulation has him        com    centre of mass of the drawn body (segment masses after Winter)
 *   v      fastest the drawn centre of mass goes, m/s, and the tick; still: tick from which it stays under 5 cm/s
 *   npx tsx tools/probe/weight.ts [cross bodyKick ...] [--fighters 0,1] [--trace 1]
 */
import { StrikeId } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import type { Pose } from '../../src/render/anim/solver';
import { CASES, run } from './weightCases';
void StrikeId;
const PART: [string, string, number, number][] = [['hips', 'spine2', 0.142, 0.4], ['spine2', 'upper', 0.355, 0.55], ['head', 'head', 0.081, 0], ['uarmL', 'farmL', 0.028, 0.44], ['uarmR', 'farmR', 0.028, 0.44], ['farmL', 'handL', 0.022, 0.6], ['farmR', 'handR', 0.022, 0.6], ['thighL', 'shinL', 0.1, 0.43], ['thighR', 'shinR', 0.1, 0.43], ['shinL', 'footL', 0.061, 0.5], ['shinR', 'footR', 0.061, 0.5]];
export function com(p: Pose, o: number[] = [0, 0, 0]): number[] { let m = 0; o[0] = o[1] = o[2] = 0; for (const [a, b, w, u] of PART) { const A = p.P[p.rig.id[a]], B = p.P[p.rig.id[b]]; m += w; for (let k = 0; k < 3; k++) o[k] += w * (A[k] + (B[k] - A[k]) * u); } for (let k = 0; k < 3; k++) o[k] /= m; return o; }
const argv = process.argv.slice(2), keys: string[] = [], opt: Record<string, string> = {}; for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else keys.push(argv[i]);
const pairs = (opt.fighters ?? '0,1 6,7').split(' ').map((p) => p.split(',').map(Number) as [number, number]);
const f2 = (x: number): string => x.toFixed(2).padStart(6);
const f1 = (x: number, n = 6): string => x.toFixed(1).padStart(n);
for (const k of keys.length ? keys : Object.keys(CASES)) for (const F of pairs) {
  interface Row { t: number; root: number[]; com: number[][]; head: number[]; hip: number[]; hipY: number[]; chest: number[]; feet: boolean[][]; kind: number[]; bal: number[] } const rows: Row[] = []; let ox = 0, oz = 0, ux = 0, uz = 1, set = false;
  run(k, F, 30, ({ s, an, t }) => { const [a, b] = s.fighters; if (!set) { set = true; ox = a.x; oz = a.z; const l = Math.hypot(b.x - a.x, b.z - a.z); ux = (b.x - a.x) / l; uz = (b.z - a.z) / l; } const on = (x: number, z: number): number => ((x - ox) * ux + (z - oz) * uz) * 100, P = [an.f[0].solver.pose, an.f[1].solver.pose], at = (i: number, n: string): number => { const q = P[i].P[P[i].rig.id[n]]; return on(q[0], q[2]); }; rows.push({ t, root: [on(a.x, a.z), on(b.x, b.z)], com: P.map((p) => { const c = com(p); return [on(c[0], c[2]), c[1] * 100, ((c[0] - ox) * uz - (c[2] - oz) * ux) * 100]; }), head: [0, 1].map((i) => at(i, 'head')), hip: [0, 1].map((i) => at(i, 'hips')), hipY: P.map((p) => p.P[0][1] * 100), chest: [0, 1].map((i) => at(i, 'chest')), feet: [0, 1].map((i) => [0, 1].map((q) => an.f[i].feet.f[q].down)), kind: s.fighters.map((f) => f.action.kind), bal: s.fighters.map((f) => f.balance) }); });
  const z = Math.max(0, rows.findIndex((r) => r.t === 0) - 1), R0 = rows[z]; console.log(`\n${CASES[k].name}   ${ROSTER[F[0]].last} ${ROSTER[F[0]].physique.massKg} kg on ${ROSTER[F[1]].last} ${ROSTER[F[1]].physique.massKg} kg${rows.some((r) => r.t === 0) ? '' : '   NEVER LANDED'}`);
  for (const i of [1, 0]) {
    const at = (n: number): Row => rows[Math.min(rows.length - 1, z + n)], v = rows.map((r, n) => (n ? (r.com[i][0] - rows[n - 1].com[i][0]) * 0.6 : 0)), sp = rows.map((r, n) => (n ? Math.hypot(r.com[i][0] - rows[n - 1].com[i][0], r.com[i][2] - rows[n - 1].com[i][2]) * 0.6 : 0)); let best = z, still = z; for (let n = z; n < Math.min(rows.length, z + 60); n++) { if (Math.abs(v[n]) > Math.abs(v[best])) best = n; if (sp[n] > 0.05) still = n; } let steps = 0; for (let n = z + 1; n < Math.min(rows.length, z + 60); n++) for (const q of [0, 1]) if (rows[n - 1].feet[i][q] && !rows[n].feet[i][q]) steps++;
    const peak = (g: (r: Row) => number): number => { let m = 0; for (let n = z; n < Math.min(rows.length, z + 40); n++) { const d = g(rows[n]) - g(R0); if (Math.abs(d) > Math.abs(m)) m = d; } return m; };
    console.log(`  ${i ? 'other' : 'actor'}  root ${[6, 15, 30, 60, 90].map((n) => f1(at(n).root[i] - R0.root[i])).join('')}  com ${[6, 15, 30, 60, 90].map((n) => f1(at(n).com[i][0] - R0.com[i][0])).join('')}  v before ${v[z].toFixed(2)} most ${v[best].toFixed(2)} @${best - z}  still @${still - z}  steps ${steps}  | most in 40: head${f1(peak((r) => r.head[i]))} chest${f1(peak((r) => r.chest[i]))} hips${f1(peak((r) => r.hip[i]))} height${f1(peak((r) => r.com[i][1]))}  bal ${at(2).bal[i].toFixed(2)}`);
  }
  if (opt.trace) for (let n = Math.max(0, z - 10); n < rows.length; n += +opt.trace) { const r = rows[n]; console.log(`   ${String(r.t).padStart(4)}  ${[0, 1].map((i) => `root${f1(r.root[i] - R0.root[i])} com${f1(r.com[i][0] - R0.com[i][0])}/${f1(r.com[i][1])} head${f1(r.head[i] - R0.head[i])} hip${f1(r.hip[i] - R0.hip[i])} feet ${r.feet[i].map((x) => (x ? '_' : '^')).join('')} k${r.kind[i]} b${r.bal[i].toFixed(2)}`).join('  |  ')}`); }
}
