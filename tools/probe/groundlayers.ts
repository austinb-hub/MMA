/**
 * Which layer does the damage on the ground? Every transition, measured after each layer of a tick: the pair pose as planned (plan), after joint limits and
 * muscles (muscle), after bodies are parted (flesh), as drawn (drawn).   npx tsx tools/probe/groundlayers.ts [--pairs 2-3,0-1] [--only text] [--worst 12] [--kind moves]
 * Share of ticks and p95/max in cm: floor (anything under the canvas), torso (trunk in trunk), limb (limb in trunk), cross (limb in limb), hop (hand or foot in a tick), hip (hips in a tick).
 */
import { Rig2, cases, pairsOf } from '../grapple-audit';
import { closest, segSeg } from '../../src/render/anim/collide';
import { Pos } from '../../src/shared/ids';
import { POSITIONS } from '../../src/sim/grapple/graph';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, only = opt('only', ''), W = +opt('worst', '12'), hit = closest();
const K = ['floor', 'torso', 'limb', 'cross', 'hop', 'hip'] as const, LIM = { floor: 4, torso: 5, limb: 5, cross: 5, hop: 14, hip: 6 } as const, ST = ['plan', 'muscle', 'flesh', 'drawn'], out: Record<string, number[]> = {}, bad = new Map<string, Record<string, number>>(); let ticks = 0;
for (const [x, y] of pairsOf(opt('pairs', '2-3'))) {
  const r = new Rig2(x, y), an = r.an as any, F = r.an.f as any[]; let name = '', on = false; const was: Record<string, number[][]> = {};
  const look = (st: string): void => {
    if (!on || !r.s) return; const S = F.map((f) => f.solver), g = r.s.grapple; if (!g.pos || (POSITIONS[g.pos].standing && (!g.move || (g.to !== Pos.None && POSITIONS[g.to].standing)))) return; for (const s of S) s.caps.update(); const v: Record<string, number> = { floor: 0, torso: 0, limb: 0, cross: 0, hop: 0, hip: 0 };
    for (const s of S) for (const c of s.caps.all) v.floor = Math.max(v.floor, c.r - Math.min(c.a[1], c.b[1]));
    const T = S.map((s) => s.caps.torso.filter((c: any) => c.name !== 'neck')), L = S.map((s) => [...s.caps.legs, ...s.caps.arms]), over = (p: any[], q: any[]): number => { let m = 0; for (const i of p) for (const j of q) { segSeg(hit, i.a, i.b, j.a, j.b); m = Math.max(m, i.r + j.r - hit.d); } return m; };
    v.torso = over(T[0], T[1]); v.limb = Math.max(over(L[0], T[1]), over(L[1], T[0])); v.cross = over(L[0], L[1]);
    const pts = S.flatMap((s) => ['handL', 'handR', 'footL', 'footR', 'hips'].map((b) => Array.from(s.pose.P[s.rig.id[b]] as Float64Array))), w = was[st]; if (w) pts.forEach((p, i) => { const d = Math.hypot(p[0] - w[i][0], p[1] - w[i][1], p[2] - w[i][2]); if (i % 5 === 4) v.hip = Math.max(v.hip, d); else v.hop = Math.max(v.hop, d); }); was[st] = pts;
    for (const k of K) { (out[`${st} ${k}`] ??= []).push(v[k] * 100); if (st === 'drawn' || st === 'plan') { const key = `${st} ${k} ${name}`; let b = bad.get(key); if (!b) bad.set(key, (b = { n: 0, w: 0 })); if (v[k] * 100 > LIM[k]) b.n++; b.w = Math.max(b.w, v[k] * 100); } } if (st === 'drawn') ticks++;
  };
  const weigh = an.weigh.bind(an); an.weigh = (c: unknown, held: boolean, cut: unknown): void => { if (held) look('plan'); weigh(c, held, cut); if (held) look('drawn'); }; const part = an.flesh.part.bind(an.flesh); an.flesh.part = (...q: unknown[]): void => { look('muscle'); part(...q); look('flesh'); };
  for (const c of cases(opt('kind', 'moves'))) { if (!/ s0/.test(c.name) || (only && !new RegExp(only).test(c.name))) continue; name = c.name.replace(/ s\d+/, ''); on = false; const tick = r.tick.bind(r); (r as any).tick = (i: any, m = true, t = ''): void => { on = m; if (!m) for (const k of ST) delete was[k]; tick(i, false, t); }; c.run(r); (r as any).tick = tick; }
}
const q = (v: number[], p: number): number => { const s = [...v].sort((m, n) => m - n); return s[Math.floor(p * (s.length - 1))] ?? 0; };
console.log(`${ticks} ticks`); console.log(''.padEnd(8), K.map((k) => `${k} >${LIM[k]}`.padStart(11) + '  p95   max').join('')); for (const st of ST) console.log(st.padEnd(8), K.map((k) => { const v = out[`${st} ${k}`] ?? []; return `${((100 * v.filter((x) => x > LIM[k]).length) / Math.max(1, v.length)).toFixed(1)}%`.padStart(11) + q(v, 0.95).toFixed(1).padStart(6) + q(v, 1).toFixed(0).padStart(6); }).join(''));
for (const k of K) for (const st of ['drawn', 'plan']) { console.log(`\n${k} (${st})`); [...bad].filter(([n]) => n.startsWith(`${st} ${k} `)).sort((p, z) => z[1].n - p[1].n || z[1].w - p[1].w).slice(0, W).forEach(([n, b]) => console.log(`  ${String(b.n).padStart(5)} ticks, worst ${b.w.toFixed(0).padStart(3)}  ${n.slice(st.length + k.length + 2)}`)); }
