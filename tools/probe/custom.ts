/**
 * Is anybody the creator can make better than the men the game comes with?
 *   npx tsx tools/probe/custom.ts class            every class: how its four do against each other
 *   npx tsx tools/probe/custom.ts skills [--wc 0]  what fifteen points more in one skill are worth, against the same man without them
 *   npx tsx tools/probe/custom.ts extremes         builds that put everything into one thing, on bodies to match, against the men of their class
 *   npx tsx tools/probe/custom.ts search           random builds; the best of a short test are tested again
 * All take [--n fights per pairing] [--level 2] [--seed 0] [--wc 0..4].
 */
import { ROSTER, fightersIn } from '../../src/data/roster';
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
if (mode === 'class') for (const c of classes) { const ids = fightersIn(c), r = await rate(ids, () => ids, +opt('n', '40')); console.log(name(c).padEnd(4), ids.map((i, k) => `${ROSTER[i].last} ${pc(r[k])}`).join('  ')); }
else if (mode === 'skills') for (const c of classes) {
  const base = make(c, plain, { ...(STYLES[6].s as Partial<CustomSpec>), kickb: 40, takedownb: 35, subb: 40, clinchb: 35 }, {}, 60), flat = Object.fromEntries(SKILLS.map((k) => [k, 72])), one = { ...base, ...flat } as CustomSpec, up = SKILLS.map((k) => encodeCustom({ ...one, [k]: 87 })), them = [encodeCustom(one), ...fightersIn(c).slice(0, 4)], n = +opt('n', '40'), r = await rate([encodeCustom(one), ...up], () => them, n), zero = r[0];
  console.log(name(c), `72 in everything against the four: ${pc(zero)}`); SKILLS.map((k, i) => [k, r[i + 1]] as const).sort((x, y) => y[1] - x[1]).forEach(([k, v]) => console.log(`  ${k.padEnd(18)} ${pc(v)}  cost of the 15: ${costOf(k, 87) - costOf(k, 72)}`));
} else if (mode === 'extremes') for (const c of classes) { const men = EXTREMES.map(([, b, st, pts, rest]) => hoist(make(c, b, st, pts, rest))), ids = fightersIn(c), r = await rate(men, () => ids, +opt('n', '30')); console.log(name(c)); EXTREMES.forEach(([n], i) => console.log(`  ${pc(r[i])}  ${n}`)); }
else if (mode === 'search') for (const c of classes) {
  let x = S0 * 977 + 13; const rnd = (): number => { x = (Math.imul(x, 48271) >>> 0) % 0x7fffffff; return x / 0x7fffffff; }, N = +opt('m', '60'), ids = fightersIn(c), men: string[] = [], about: string[] = [];
  while (men.length < N) { const arch = Math.floor(rnd() * STYLES.length), b: Bodily = { tall: -10 + rnd() * 22, ape: Math.round(-4 + rnd() * 20), fat: rnd() * 0.5, full: rnd() < 0.7 ? 1 : rnd(), legs: Math.round(530 + rnd() * 50) }, peak = 78 + rnd() * 21, k = 3 + Math.floor(rnd() * 7), pick = [...SKILLS].map((q) => [rnd() + (STYLES[arch].pts[q] ? 0.35 : 0), q] as const).sort((p, q) => q[0] - p[0]).slice(0, k).map((p) => p[1]), s = make(c, b, STYLES[arch].s as Partial<CustomSpec>, all(peak, ...pick), 30 + rnd() * 35); if (checkCustom(s)) continue; men.push(encodeCustom(s)); about.push(`${STYLES[arch].name}, ${s.height}+${s.ape} cm ${s.weight / 10} kg ${s.fat}%: ${SKILLS.map((q) => [s[q], q] as const).sort((p, q) => q[0] - p[0]).slice(0, 8).map(([v, q]) => `${q} ${v}`).join(' ')}`); }
  const n = +opt('n', '6'), r = await rate(men, () => ids, n), best = r.map((v, i) => [v, i] as const).sort((p, q) => q[0] - p[0]).slice(0, 6), again = await rate(best.map(([, i]) => men[i]), () => ids, +opt('n2', '40'), 1), mean = r.reduce((p, q) => p + q, 0) / r.length;
  console.log(name(c), `${N} random builds, mean ${pc(mean)}; the best six again`); best.forEach(([v, i], k) => console.log(`  ${pc(v)} then ${pc(again[k])}  ${about[i]}`));
}
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(0);
