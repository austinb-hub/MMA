/**
 * Is anybody the creator can make better than the men the game comes with?
 *   npx tsx tools/probe/custom.ts class            every class: how its four do against each other
 *   npx tsx tools/probe/custom.ts worth [--n 3000] what twenty points of each skill, and longer arms, are worth: men who differ in everything, and a fit through all their fights
 *   npx tsx tools/probe/custom.ts extremes [--only kicks,wrestling] [--each]  builds that put everything into one thing, on bodies to match, against the men of their class
 *   npx tsx tools/probe/custom.ts styles           what somebody gets who picks a style and lets it spend the points
 *   npx tsx tools/probe/custom.ts search           random builds; the best of a short test are tested again
 * All take [--n fights per pairing] [--level 2] [--seed 0] [--wc 0..4].
 */
import { ROSTER, fightersIn } from '../../src/data/roster';
import { presetOf } from '../../src/data/presets';
import { CLASS_ORDER, LIMIT, RANGE, encodeCustom, fatRange, freshSpec, weightRange, type CustomSpec } from '../../src/shared/custom';
import { SKILLS, STYLES, budgetOf, checkCustom, costOf, spendFor, spentOf, usual, type Skill, type Style } from '../../src/shared/customBuild';
import { WeightClass } from '../../src/shared/ids';
import { runBundled } from '../../tests/bundled/run';
import type { CustomJob } from './customJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf(`--${n}`); return i < 0 ? d : a[i + 1]; }, mode = a[0], level = +opt('level', '2'), S0 = +opt('seed', '0'), classes = opt('wc', '') ? opt('wc', '').split(',').map(Number) as WeightClass[] : [...CLASS_ORDER], name = (c: WeightClass): string => ['LW', 'HW', 'WW', 'MW', 'LHW'][c];
type Side = number | string; const fight = (jobs: CustomJob[]): Promise<{ winner: number; finish: number }[]> => runBundled('tools/probe/customJob.ts', jobs);
/** Share of fights each `man` wins against `them`, both corners, a draw counting half. */
async function rate(men: Side[], them: (i: number) => Side[], n: number, seed = 0): Promise<number[]> {
  const jobs: CustomJob[] = [], who: number[] = []; men.forEach((m, i) => them(i).forEach((t, j) => { if (t !== m) for (let k = 0; k < n; k++) { jobs.push({ f: k % 2 ? [t, m] : [m, t], seed: (S0 + seed) * 100003 + k * 7919 + i * 131 + j * 17 + 7, level }); who.push(i); } }));
  const out = await fight(jobs), won = men.map(() => 0), of = men.map(() => 0); out.forEach((r, q) => { const i = who[q], side = jobs[q].f[0] === men[i] ? 0 : 1; of[i]++; won[i] += r.winner < 0 ? 0.5 : r.winner === side ? 1 : 0; }); return won.map((w, i) => w / of[i]);
}
const pc = (v: number): string => `${(100 * v).toFixed(0)}`.padStart(3);
/** A body: how much taller than usual, longer arms, share of the way from the least to the most fat, and how much of the limit he uses. */
interface Bodily { tall: number; ape: number; fat: number; full: number; legs: number }
export function make(c: WeightClass, b: Bodily, style: Partial<CustomSpec>, pts: Style['pts'], rest = 40): CustomSpec {
  const i = CLASS_ORDER.indexOf(c), low = i ? LIMIT[CLASS_ORDER[i - 1]] + 1 : RANGE.weight[0]; let h = Math.round(usual(c) + b.tall); while (weightRange(h)[1] < low) h++; while (weightRange(h)[0] > LIMIT[c]) h--;
  const [w0, w1] = weightRange(h), weight = Math.round(Math.max(low, w0) + (Math.min(LIMIT[c], w1) - Math.max(low, w0)) * b.full), [f0, f1] = fatRange(h, weight), s: CustomSpec = { ...freshSpec(), ...style, height: h, ape: b.ape, legs: b.legs, weight, fat: Math.round(f0 + (f1 - f0) * b.fat) };
  return { ...s, ...spendFor(s, { ...STYLES[6], pts: Object.fromEntries(SKILLS.map((k) => [k, pts[k] ?? rest])) }) };
}
const all = (v: number, ...k: Skill[]): Style['pts'] => Object.fromEntries(k.map((x) => [x, v])), long: Bodily = { tall: 6, ape: 14, fat: 0.1, full: 1, legs: 575 }, stout: Bodily = { tall: -7, ape: 0, fat: 0.1, full: 1, legs: 540 }, plain: Bodily = { tall: 0, ape: 4, fat: 0.15, full: 1, legs: 555 }, giant: Bodily = { tall: 12, ape: 16, fat: 0, full: 1, legs: 585 };
const box = STYLES[1].s as Partial<CustomSpec>, wait = STYLES[4].s as Partial<CustomSpec>, wrestle = STYLES[2].s as Partial<CustomSpec>, kick = STYLES[11].s as Partial<CustomSpec>, choke = STYLES[3].s as Partial<CustomSpec>;
const EXTREMES: readonly [string, Bodily, Partial<CustomSpec>, Style['pts'], number][] = [
  ['Hands only, long arms', long, wait, all(98, 'handSpeed', 'handPower', 'accuracy', 'footwork', 'takedownDefense', 'getUps'), 40], ['Hands only, short and wide', stout, box, all(98, 'handSpeed', 'handPower', 'accuracy', 'chin', 'takedownDefense'), 40],
  ['Longest reach there is', giant, wait, all(92, 'handSpeed', 'accuracy', 'footwork', 'takedownDefense', 'headMovement'), 45], ['Cannot be hurt', stout, box, all(98, 'chin', 'bodyToughness', 'legToughness', 'recovery', 'cardio'), 55], ['Never tires, never stops', plain, box, all(98, 'cardio', 'recovery', 'handSpeed', 'accuracy'), 55],
  ['Wrestling and nothing else', stout, wrestle, all(98, 'takedowns', 'topControl', 'strength', 'explosiveness', 'gnp'), 40], ['Choke artist', long, choke, all(98, 'takedowns', 'submissions', 'topControl', 'guardWork'), 40], ['Kicks only', long, kick, all(98, 'kickPower', 'kickSpeed', 'accuracy', 'balance', 'takedownDefense'), 40],
  ['One punch and a chin', plain, STYLES[8].s as Partial<CustomSpec>, all(99, 'handPower', 'chin', 'accuracy', 'takedownDefense'), 35], ['Cannot be found', plain, wait, all(98, 'headMovement', 'footwork', 'blocking', 'handSpeed', 'takedownDefense'), 45], ['Everything the same', plain, STYLES[6].s as Partial<CustomSpec>, {}, 60], ['Muscle to the limit', { ...stout, fat: 0 }, STYLES[8].s as Partial<CustomSpec>, all(90, 'handPower', 'kickPower', 'chin', 'takedownDefense', 'cardio'), 50],
];
const hoist = (o: CustomSpec): string => { const w = checkCustom(o); if (w) throw new Error(`${w} ${budgetOf(o)} ${spentOf(o)}`); return encodeCustom(o); };
const t0 = Date.now();
if (mode === 'table') { // what everybody costs under other price lists, next to what he has won
  const W = Object.fromEntries(SKILLS.map((k) => [k, costOf(k, 100) / costOf('strength', 100) * 1.25])) as Record<Skill, number>, lad = (f: (v: number) => number) => (s: CustomSpec): number => SKILLS.reduce((o, k) => { let c = 0; for (let v = 20; v < s[k]; v++) c += f(v); return o + c * W[k]; }, 0);
  const lists: [string, (v: number) => number][] = [['now', (v) => (v < 55 ? 1 : v < 65 ? 2 : v < 72 ? 3 : v < 78 ? 4 : v < 84 ? 6 : v < 90 ? 9 : 14) / 2], ['flat', () => 1], ['soft', (v) => (v < 60 ? 0.8 : v < 75 ? 1 : v < 85 ? 1.2 : v < 92 ? 1.5 : 2)], ['mid', (v) => (v < 60 ? 0.6 : v < 75 ? 1 : v < 85 ? 1.5 : v < 92 ? 2 : 3)]];
  const won = [[50, 30, 65, 53], [], [], [], []]; for (const c of [0, 1] as WeightClass[]) { const men: [string, CustomSpec][] = [...fightersIn(c).map((i) => [ROSTER[i].last, presetOf(i)] as [string, CustomSpec]), ...EXTREMES.map(([n, b, st, pts, rest]) => [n, make(c, b, st, pts, rest)] as [string, CustomSpec])]; console.log(name(c), lists.map((l) => l[0]).join('  ')); for (const [n, s] of men) console.log(lists.map(([, f]) => String(Math.round(lad(f)(s))).padStart(6)).join(''), ` cardio ${s.cardio}`, n); } void won;
}
if (mode === 'class') for (const c of classes) { const ids = fightersIn(c), r = await rate(ids, () => ids, +opt('n', '40')); console.log(name(c).padEnd(4), ids.map((i, k) => `${ROSTER[i].last} ${pc(r[k])}`).join('  ')); }
else if (mode === 'worth') for (const c of classes) {
  // Everybody different in everything at once: each fight says a little about every skill, which takes twenty times fewer fights than one skill at a time.
  let x = S0 * 977 + 13 + c; const rnd = (): number => { x = (Math.imul(x, 48271) >>> 0) % 0x7fffffff; return x / 0x7fffffff; }, N = +opt('n', '3000'), /* many men, each seldom: with few, what is odd about one of them looks like a skill */ M = Math.max(160, Math.round(N / 2)), names = [...SKILLS, 'reach, 10 cm', 'height, 10 cm', 'fat, 5 %'], K = names.length, code: string[] = [], row: number[][] = [];
  while (code.length < M) { const arch = Math.floor(rnd() * STYLES.length), b: Bodily = { tall: -7 + rnd() * 14, ape: Math.round(-4 + rnd() * 17), fat: rnd() * 0.6, full: 1, legs: 555 }, s = make(c, b, STYLES[arch].s as Partial<CustomSpec>, {}), on = SKILLS.map(() => (rnd() < 0.5 ? 0 : 1)); SKILLS.forEach((k, i) => { s[k] = on[i] ? 85 : 65; }); code.push(encodeCustom(s)); row.push([...on, s.ape / 10, s.height / 10, s.fat / 5]); }
  const jobs: CustomJob[] = [], pair: [number, number][] = []; for (let i = 0; i < N; i++) { const p = Math.floor(rnd() * M); let q = Math.floor(rnd() * M); if (q === p) q = (q + 1) % M; pair.push([p, q]); jobs.push({ f: [code[p], code[q]], seed: i * 7919 + S0 * 31 + 5, level }); }
  const out = await fight(jobs), A = Array.from({ length: K + 1 }, () => new Array<number>(K + 2).fill(0)); out.forEach((r, i) => { const v = [...row[pair[i][0]].map((u, k) => u - row[pair[i][1]][k]), 1], y = r.winner < 0 ? 0.5 : r.winner === 0 ? 1 : 0; for (let g = 0; g <= K; g++) { for (let h = 0; h <= K; h++) A[g][h] += v[g] * v[h]; A[g][K + 1] += v[g] * y; } });
  for (let g = 0; g <= K; g++) { A[g][g] += 1e-6; for (let h = 0; h <= K; h++) if (h !== g) { const m = A[h][g] / A[g][g]; for (let j = g; j <= K + 1; j++) A[h][j] -= m * A[g][j]; } } const w = A.map((r, g) => r[K + 1] / r[g]), mean = SKILLS.reduce((o, _, i) => o + w[i], 0) / SKILLS.length;
  console.log(name(c), `${N} fights; twenty points of a skill, in per cent of fights won (mean ${pc(mean)}, +-${(100 * Math.sqrt(0.25 / (N * 0.5))).toFixed(1)}), and as a share of the mean`); names.map((k, i) => [k, w[i]] as const).sort((p, q) => q[1] - p[1]).forEach(([k, v]) => console.log(`  ${k.padEnd(18)} ${(100 * v).toFixed(1).padStart(5)}  ${(v / mean).toFixed(2)}`));
} else if (mode === 'extremes') for (const c of classes) { const EX = EXTREMES.filter(([n]) => opt('only', '').split(',').some((o) => n.toLowerCase().includes(o))), men = EX.map(([, b, st, pts, rest]) => hoist(make(c, b, st, pts, rest))), ids = fightersIn(c), r = await rate(men, () => ids, +opt('n', '30')), each = a.includes('--each') ? await Promise.all(men.map(() => [])).then(async () => { const o: number[][] = []; for (const m of men) { const l: number[] = []; for (const q of ids) l.push((await rate([m], () => [q], +opt('n', '30'), 3))[0]); o.push(l); } return o; }) : []; console.log(name(c)); EX.forEach(([n], i) => console.log(`  ${pc(r[i])}  ${n}${a.includes('--each') ? `   against each ${ids.map((q, k) => `${ROSTER[q].last.slice(0, 7)} ${pc(each[i][k])}`).join(' ')}` : ''}`)); }
else if (mode === 'styles') for (const c of classes) { const men = STYLES.map((q, arch) => { const s: CustomSpec = { ...freshSpec(), arch, moves: q.like, ...q.s, height: usual(c), weight: LIMIT[c] === 1202 ? 1110 : LIMIT[c], fat: 12 }; return hoist({ ...s, ...spendFor(s) }); }), ids = fightersIn(c), r = await rate(men, () => ids, +opt('n', '20')); console.log(name(c)); STYLES.forEach((q, i) => console.log(`  ${pc(r[i])}  ${q.name}`)); }
else if (mode === 'search') for (const c of classes) {
  let x = S0 * 977 + 13; const rnd = (): number => { x = (Math.imul(x, 48271) >>> 0) % 0x7fffffff; return x / 0x7fffffff; }, N = +opt('m', '60'), ids = fightersIn(c), men: string[] = [], about: string[] = [];
  while (men.length < N) { const arch = Math.floor(rnd() * STYLES.length), b: Bodily = { tall: -10 + rnd() * 22, ape: Math.round(-4 + rnd() * 20), fat: rnd() * 0.5, full: rnd() < 0.7 ? 1 : rnd(), legs: Math.round(530 + rnd() * 50) }, peak = 78 + rnd() * 21, k = 3 + Math.floor(rnd() * 7), pick = [...SKILLS].map((q) => [rnd() + (STYLES[arch].pts[q] ? 0.35 : 0), q] as const).sort((p, q) => q[0] - p[0]).slice(0, k).map((p) => p[1]), s = make(c, b, STYLES[arch].s as Partial<CustomSpec>, all(peak, ...pick), 30 + rnd() * 35); if (checkCustom(s)) continue; men.push(encodeCustom(s)); about.push(`${STYLES[arch].name}, ${s.height}+${s.ape} cm ${s.weight / 10} kg ${s.fat}%: ${SKILLS.map((q) => [s[q], q] as const).sort((p, q) => q[0] - p[0]).slice(0, 8).map(([v, q]) => `${q} ${v}`).join(' ')}`); }
  const n = +opt('n', '6'), r = await rate(men, () => ids, n), best = r.map((v, i) => [v, i] as const).sort((p, q) => q[0] - p[0]).slice(0, 6), again = await rate(best.map(([, i]) => men[i]), () => ids, +opt('n2', '40'), 1), mean = r.reduce((p, q) => p + q, 0) / r.length;
  console.log(name(c), `${N} random builds, mean ${pc(mean)}; the best six again`); best.forEach(([v, i], k) => console.log(`  ${pc(v)} then ${pc(again[k])}  ${about[i]}`));
}
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(0);
