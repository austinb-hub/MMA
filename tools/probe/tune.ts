/**
 * Hill-climbs fighter attributes and CPU style toward even win rates and believable finish rates, one division at a time.
 *   npx tsx tools/probe/tune.ts --wc=0 --iters=60 --n=8 [--seed=0] [--start='valadao.chin:66,...']
 * Prints every improvement as a --attr string for tools/balance.ts. The objective is measured on fixed seeds, so always
 * confirm a result with tools/balance.ts on its own seeds before writing it into the roster.
 */
import { ROSTER, fightersIn } from '../../src/data/roster';
import { Finish } from '../../src/shared/ids';
import { createCpu } from '../../src/sim/ai';
import { fight, last, tally, type Tally } from '../balance';
import type { Bot } from '../balance-bots';
const arg = (k: string, d: string): string => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const wc = +arg('wc', '0'), iters = +arg('iters', '40'), n = +arg('n', '8'), seed0 = +arg('seed', '0'), ids = fightersIn(wc);
const cpu = (seed: number): Bot => { let c: ReturnType<typeof createCpu> | null = null; return (s, me) => (c ??= createCpu(me as 0 | 1, 2, seed)).think(s); };
const KNOBS: [string, number, number, number][] = [ // field, step, lowest, highest relative to where the roster starts
  ['chin', 3, -10, 10], ['blocking', 3, -10, 10], ['headMovement', 3, -10, 10], ['handPower', 3, -8, 8], ['accuracy', 3, -8, 8], ['handSpeed', 3, -6, 6], ['kickPower', 3, -8, 8], ['footwork', 3, -8, 8], ['bodyToughness', 3, -8, 8], ['legToughness', 3, -8, 8], ['takedownDefense', 4, -12, 12], ['getUps', 4, -12, 12], ['cardio', 3, -8, 8], ['takedowns', 3, -8, 8], ['submissions', 3, -6, 3], ['topControl', 3, -8, 8], ['guardWork', 3, -8, 8],
  ['takedownBias', 0.08, -0.25, 0.3], ['clinchBias', 0.08, -0.25, 0.3], ['aggression', 0.06, -0.2, 0.2],
];
const field = (id: number, f: string): Record<string, number> => (f in ROSTER[id].attr ? ROSTER[id].attr : ROSTER[id].style) as unknown as Record<string, number>;
for (const kv of arg('start', '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'), [id, f] = k.split('.'), i = ROSTER.findIndex((x) => x.id === id); if (ids.includes(i)) field(i, f)[f] = Number(v); }
const base = new Map<string, number>(); for (const id of ids) for (const [f] of KNOBS) base.set(`${id}.${f}`, field(id, f)[f]);
const orig = new Map(base); for (const kv of arg('origin', '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'), [id, f] = k.split('.'), i = ROSTER.findIndex((x) => x.id === id); if (ids.includes(i)) orig.set(`${i}.${f}`, Number(v)); }
const TARGET = wc === 0 ? { ko: 0.36, sub: 0.15 } : { ko: 0.46, sub: 0.13 };
function score(): { v: number; text: string } {
  const t: Tally = tally(), wins = ids.map(() => 0), played = ids.map(() => 0); let subs = 0, kos = 0;
  for (let i = 0; i < ids.length; i++) for (let j = 0; j < ids.length; j++) if (i !== j) for (let k = 0; k < n; k++) {
    const seed = (k + seed0 * 100) * 7919 + i * 131 + j * 17 + 1, r = fight(ids[i], ids[j], cpu(seed), cpu(seed + 5), seed, t);
    played[i]++; played[j]++; if (r === 0) wins[i]++; else if (r === 1) wins[j]++; else { wins[i] += 0.5; wins[j] += 0.5; }
    if (last.finish === Finish.KO || last.finish === Finish.TKO) kos++; else if (last.finish === Finish.Submission || last.finish === Finish.TechnicalSubmission) subs++;
  }
  const w = wins.map((x, i) => x / played[i]), ko = kos / t.fights, sub = subs / t.fights;
  const v = w.reduce((a, x) => a + (x - 0.5) * (x - 0.5) * 4, 0) + 1.5 * (ko - TARGET.ko) ** 2 * 4 + 1.5 * (sub - TARGET.sub) ** 2 * 4 + 0.3 * 4 * Math.max(0, t.kd / t.fights - 0.85) ** 2;
  return { v, text: `wins ${w.map((x) => (x * 100).toFixed(0)).join('/')}  ko ${(ko * 100).toFixed(0)} sub ${(sub * 100).toFixed(0)} kd ${(t.kd / t.fights).toFixed(2)}` };
}
const dump = (): string => [...base].filter(([k, v]) => v !== orig.get(k)).map(([k, v]) => { const [id, f] = k.split('.'); return `${ROSTER[+id].id}.${f}:${+v.toFixed(2)}`; }).join(',');
let rs = 12345 + wc * 77 + seed0; const rnd = (): number => (rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0) / 4294967296;
let best = score(); console.log(`start ${best.v.toFixed(3)}  ${best.text}`);
for (let it = 0; it < iters; it++) {
  const moves: [number, string, number][] = [], m = 1 + Math.floor(rnd() * 3);
  for (let q = 0; q < m; q++) { const id = ids[Math.floor(rnd() * ids.length)], [f, st, lo, hi] = KNOBS[Math.floor(rnd() * KNOBS.length)], o = orig.get(`${id}.${f}`)!, cur = field(id, f)[f], nv = Math.min(o + hi, Math.max(o + lo, cur + (rnd() < 0.5 ? -1 : 1) * st * (rnd() < 0.3 ? 2 : 1))); if (nv !== cur && nv >= 0) moves.push([id, f, cur]), field(id, f)[f] = nv; }
  if (!moves.length) continue;
  const s = score();
  if (s.v < best.v) { best = s; for (const [id, f] of moves) base.set(`${id}.${f}`, field(id, f)[f]); console.log(`${it} ${s.v.toFixed(3)}  ${s.text}\n   --attr=${dump()}`); }
  else for (const [id, f, cur] of moves.reverse()) field(id, f)[f] = cur;
}
console.log(`final ${best.v.toFixed(3)} ${best.text}\n--attr=${dump()}`);
