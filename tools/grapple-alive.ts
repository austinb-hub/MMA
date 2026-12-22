/**
 * Does a held position look alive? Ten seconds of every hold with nobody pressing anything: how fast hips, head, hands and feet
 * move, how far they get from their average place, the longest stretch in which nothing moves faster than 3 cm/s, and how alike
 * any two seconds are (1 = a loop).   npx tsx tools/grapple-alive.ts [pair 2-0] [stamina 1]
 */
import { Rig2 } from './grapple-audit';
import { placeInPosition } from '../src/sim/grapple';
import { POSITIONS } from '../src/sim/grapple/graph';
import { Pos } from '../src/shared/ids';
const [a, b] = (process.argv[2] ?? '2-0').split('-').map(Number), stamina = +(process.argv[3] ?? 1), r = new Rig2(a, b), I = { b: 0, mx: 0, mz: 0 }, J = ['hips', 'head', 'handL', 'handR', 'footL', 'footR'], all: number[][] = [];
console.log('position            who   speed cm/s: ' + J.join(' ') + '   range cm (p95 from the mean)      still s  alike');
for (const p of POSITIONS) {
  if (!p.id || p.limit) continue; r.s = r.fresh(1); placeInPosition(r.s, p.id as Pos, 0, { side: 0 }); r.an.f.forEach((f) => { f.reset(); f.solver.forget(); }); const T: number[][][] = [[], []];
  for (let t = 0; t < 640; t++) { r.s.grapple.stall = 0; r.s.grapple.clinchT = 0; for (const f of r.s.fighters) f.staminaMax = 1; r.tick([I, I], false); for (const f of r.s.fighters) f.stamina = stamina; if (t >= 40) for (const i of [0, 1]) { const P = r.an.pose(i); T[i].push(J.flatMap((j) => [...P.P[P.rig.id[j]]])); } }
  for (const i of [0, 1]) {
    const X = T[i], n = X.length, sp: number[] = [], rg: number[] = []; let still = 0, run = 0;
    for (let j = 0; j < J.length; j++) { let s = 0; for (let t = 1; t < n; t++) s += Math.hypot(...[0, 1, 2].map((k) => X[t][j * 3 + k] - X[t - 1][j * 3 + k])); sp.push((s / (n - 1)) * 6000); const m = [0, 1, 2].map((k) => X.reduce((q, x) => q + x[j * 3 + k], 0) / n), d = X.map((x) => Math.hypot(...[0, 1, 2].map((k) => x[j * 3 + k] - m[k]))).sort((x, y) => x - y); rg.push(d[Math.floor(n * 0.95)] * 100); }
    for (let t = 1; t < n; t++) { let v = 0; for (let j = 0; j < J.length; j++) v = Math.max(v, Math.hypot(...[0, 1, 2].map((k) => X[t][j * 3 + k] - X[t - 1][j * 3 + k])) * 60); run = v < 0.03 ? run + 1 : 0; still = Math.max(still, run); }
    let alike = 0, cnt = 0; for (let u = 0; u + 60 <= n; u += 60) for (let w = u + 60; w + 60 <= n; w += 60) { let c = 0, x2 = 0, y2 = 0; for (let k = 0; k < J.length * 3; k++) { const mx = X.slice(u, u + 60).reduce((q, x) => q + x[k], 0) / 60, my = X.slice(w, w + 60).reduce((q, x) => q + x[k], 0) / 60; for (let t = 0; t < 60; t++) { const x = X[u + t][k] - mx, y = X[w + t][k] - my; c += x * y; x2 += x * x; y2 += y * y; } } alike = Math.max(alike, c / Math.sqrt(x2 * y2 || 1)); cnt++; } void cnt;
    all.push([...sp, ...rg, still / 60, alike]); console.log(Pos[p.id].padEnd(18), i ? 'bot' : 'top', sp.map((x) => x.toFixed(0).padStart(5)).join(''), '  |', rg.map((x) => x.toFixed(0).padStart(4)).join(''), '  |', (still / 60).toFixed(1), alike.toFixed(2));
  }
}
const m = all[0].map((_, k) => all.reduce((q, x) => q + x[k], 0) / all.length); console.log('MEAN speed', m.slice(0, 6).map((x) => x.toFixed(1)).join(' '), ' range', m.slice(6, 12).map((x) => x.toFixed(1)).join(' '), ' still', m[12].toFixed(2), 'alike', m[13].toFixed(2));
