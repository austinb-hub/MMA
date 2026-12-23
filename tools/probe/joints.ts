/**
 * Does every joint bend the way a human one does? Reads the drawn body, after all layers, as anatomical angles and holds them against
 * the ranges in src/render/anim/anatomy.ts.
 *   npx tsx tools/probe/joints.ts [strikes,cpu,...|all] [--who 0,4] [--worst 3] [--only text] [--few 1] [--json out.json] [--fast 1]
 * Per joint: 1st, 50th and 99th percentile, share of body ticks outside the range (by more than a degree), worst excess, and the moments,
 * with the layer in which it first went wrong: solve (technique and solver), seam (inertia), mass (live.ts), limit (what is left at the end).
 */
import { writeFileSync } from 'node:fs';
import { ROSTER } from '../../src/data/roster';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import type { FighterAnim } from '../../src/render/anim/fighter';
import type { BodySolver } from '../../src/render/anim/solver';
import { KINDS, type Kind, cases, describeMan } from './jointCases';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const kinds = !a[0] || a[0].startsWith('--') || a[0] === 'all' ? KINDS : (a[0].split(',') as Kind[]), who = opt('who', ROSTER.map((_, i) => i).join()).split(',').map(Number), W = +opt('worst', '3'), only = opt('only', ''), few = opt('few', '0') === '1';
const v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS), books = new WeakMap<BodySolver, Anatomy>(), book = (S: BodySolver): Anatomy => { let k = books.get(S); if (!k) books.set(S, (k = new Anatomy(S.rig))); return k; };
const excess = (S: BodySolver, forced: number, o: Float64Array): void => { read(S, book(S), v); bounds(v, forced, lo, hi); for (let c = 0; c < CHANNELS; c++) o[c] = Math.max(0, v[c] - hi[c], lo[c] - v[c]); };
const STAGES = ['solve', 'seam', 'mass', 'steady', 'limit']; interface Tap { e: Float64Array[]; n: number[] } const taps = new WeakMap<FighterAnim, Tap>(); let clock = 0;
function tap(f: FighterAnim): Tap {
  let t = taps.get(f); if (t) return t; t = { e: STAGES.map(() => new Float64Array(CHANNELS)), n: STAGES.map(() => -1) }; taps.set(f, t); const T = t, wrap = (o: object, m: string, st: number, before = false): void => { const q = o as Record<string, (...x: unknown[]) => unknown>, was = q[m].bind(o); q[m] = (...x) => { if (before) { excess(f.solver, FORCED(f), T.e[st]); T.n[st] = clock; } const r = was(...x); if (!before) { excess(f.solver, FORCED(f), T.e[st]); T.n[st] = clock; } return r; }; };
  wrap(f, 'finish', 0, true); wrap(f, 'finish', 1); wrap(f.live, 'dress', 2); wrap(f.live, 'steady', 3); return t;
}
const FORCED = (f: FighterAnim): number => (f.grounded ? 1 : 0);
interface Bad { x: number; v: number; where: string; stage: string }
const val: number[][] = Array.from({ length: CHANNELS }, () => []), out = new Float64Array(CHANNELS), worst: Bad[] = Array.from({ length: CHANNELS }, () => ({ x: 0, v: 0, where: '', stage: '' })), tops: Map<string, Bad>[] = Array.from({ length: CHANNELS }, () => new Map()), table: Record<string, { ticks: number; out: number[]; worst: number[]; any: number }> = {}; let ticks = 0; const e = new Float64Array(CHANNELS);
for (const kind of kinds) { const t0 = Date.now(), T = (table[kind] = { ticks: 0, out: new Array<number>(CHANNELS).fill(0), worst: new Array<number>(CHANNELS).fill(0), any: 0 }); let n = 0;
  for (const c of cases(kind, who, few)) { if (only && !c.name.includes(only)) continue; n++; let k = 0; clock++;
    c.run((f) => { const men = f.ref ? [-1] : [0, 1]; k++; for (const i of men) { if (i === 1 && (kind === 'strikes' || kind === 'defence' || kind === 'reactions') ) continue; const S = i < 0 ? f.ref!.solver : f.an.f[i].solver, forced = i < 0 ? 0 : FORCED(f.an.f[i]); excess(S, forced, e); ticks++; T.ticks++; let any = false;
      const tp = i < 0 ? null : taps.get(f.an.f[i]); for (let q = 0; q < CHANNELS; q++) { if ((ticks & 3) === 0) val[q].push(v[q]); if (e[q] <= 1) continue; any = true; out[q]++; T.out[q]++; if (e[q] > T.worst[q]) T.worst[q] = e[q]; const key = `${kind} ${c.name}`, m = tops[q].get(key); if (m && m.x >= e[q]) continue; let st = 'limit'; if (tp) for (let z = 0; z < 4; z++) if (tp.n[z] === clock && tp.e[z][q] > 1) { st = STAGES[z]; break; }
        const b = { x: e[q], v: v[q], stage: st, where: `${i < 0 ? 'referee' : ROSTER[c.pair[i]].last} ${key} (${c.pair.join('-')}, man ${i}) ${f.what} frame ${k} ${i < 0 ? '' : describeMan(f.s, i)}` }; tops[q].set(key, b); if (b.x > worst[q].x) worst[q] = b; } if (any) T.any++; }
      if (!f.ref) for (const g of f.an.f) tap(g); clock++; });
  } console.error(`${kind}: ${n} cases, ${T.ticks} body ticks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
const pct = (x: number[], q: number): number => { const s = Float64Array.from(x).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; }, N = (x: number, d = 0): string => x.toFixed(d).padStart(6);
console.log(`${ticks} body ticks. Degrees.\n${''.padEnd(19)}   p1    p50    p99   out %  worst by`);
const pairUp = new Map<string, number[]>(); for (let c = 0; c < CHANNELS; c++) { const k = nameOf(c).replace(/ [LR]$/, ''); (pairUp.get(k) ?? pairUp.set(k, []).get(k)!).push(c); }
for (const [k, cs] of pairUp) { const all = cs.flatMap((c) => val[c]), o = (100 * cs.reduce((x, c) => x + out[c], 0)) / (ticks * cs.length), w = cs.map((c) => worst[c]).sort((x, y) => y.x - x.x); console.log(`${k.padEnd(18)}${N(pct(all, 0.01))} ${N(pct(all, 0.5))} ${N(pct(all, 0.99))}  ${N(o, 2)}  ${N(w[0].x)}   ${kinds.map((d) => { const t = table[d]; const p = (100 * cs.reduce((x, c) => x + t.out[c], 0)) / (Math.max(1, t.ticks) * cs.length), m = Math.max(...cs.map((c) => t.worst[c])); return m > 1 ? `${d} ${p.toFixed(1)}%/${m.toFixed(0)}` : ''; }).filter(Boolean).join('  ')}`); if (W) for (const b of cs.flatMap((c) => [...tops[c].values()]).sort((x, y) => y.x - x.x).slice(0, W)) console.log(`      ${b.x.toFixed(0).padStart(4)} over (${b.v.toFixed(0)}) [${b.stage}] ${b.where}`); }
console.log('\nbody ticks with any joint outside: ' + kinds.map((k) => `${k} ${((100 * table[k].any) / Math.max(1, table[k].ticks)).toFixed(1)}%`).join('  '));
if (opt('json', '')) writeFileSync(opt('json', ''), JSON.stringify({ table, names: Array.from({ length: CHANNELS }, (_, c) => nameOf(c)) }));
