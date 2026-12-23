/**
 * Finds the way two bodies take past each other. A movement laid out straight from key to key sometimes takes a leg through another leg: no amount of settling gets
 * it out again, it has to go round. This tries detours (track.ts, Via) for every movement that is not clean, keeps what helps for every couple it is tried on, and
 * writes them to src/render/anim/grapple/ways.ts.
 *   npx tsx tools/grapple-ways.ts [--only text] [--tries 60] [--good 25] [--part 0/2] [--minutes 30]     list only: --tries 0
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { nodeRig } from '../src/render/body/loadNode';
import { Loom, type Via } from '../src/render/anim/grapple/track';
import { type Movement, movements } from '../src/render/anim/grapple/mats';
import { Move, Pos, Sub } from '../src/shared/ids';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, only = opt('only', ''), TRIES = +opt('tries', '60'), GOOD = +opt('good', '25'), [part, parts] = opt('part', '0/1').split('/').map(Number), QUICK = +opt('rounds', '64'), until = Date.now() + +opt('minutes', '600') * 60000, OUT = opt('out', '/tmp/ways.json');
const file = new URL('../src/render/anim/grapple/ways.ts', import.meta.url), known: Record<string, Via[]> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}; for (const m of readFileSync(file, 'utf8').matchAll(/^ {2}'([^']+)': (\[.*\]),$/gm)) known[m[1]] ??= JSON.parse(m[2]);
/** Fighters with different builds: everybody who comes later lies between them. */ const looms = [[2, 3], [5, 6]].map(([x, y]) => new Loom(nodeRig(x), nodeRig(y)));
export const label = (w: string): string => { const [k, b, c, d, e] = w.slice(1).split(':'); return w[0] === 'm' ? `${Pos[+k]}>${Move[+b]}>${Pos[+c]} ${d === '0' ? 'top' : 'bot'} ${e}` : w[0] === 's' ? `${Sub[+k]}@${Pos[+b]} ${c}` : `up ${Pos[+k]}`; };
const ways = new Map<string, Movement[]>(); for (const m of movements()) { let l = ways.get(m.way); if (!l) ways.set(m.way, (l = [])); l.push(m); }
let seed = 7; const rnd = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
/** Each couple one way round, so that who is on top differs in build. Worst counts as much as all of them together. `cap`: no better than what there is already. */
function cost(l: Movement[], v: readonly Via[], cap = 1e9, rounds = QUICK): { c: number; hot: [number, number, number, number][] } { let sum = 0, top = 0, k = 0; const hot: [number, number, number, number][] = [], n = Math.min(l.length, looms.length) || 1; for (const m of l) { const L = looms[k++ % looms.length]; L.lay(m, v, rounds); const c = L.w.cost(); sum += c; top = Math.max(top, c); for (const h of L.w.hot()) hot.push([h[0], (h[1] === m.top ? 0 : 1), h[2], h[3]]); if ((sum / n + top) / 2 > cap) return { c: 1e9, hot }; } return { c: (sum / n + top) / 2 + v.length * 2, hot }; }
const save = (): void => writeFileSync(OUT, JSON.stringify(known)); let before = 0, after = 0, n = 0; const all = [...ways].filter(([w], i) => i % parts === part && (!only || new RegExp(only).test(label(w))));
const first = all.map(([w, l]) => ({ w, l, ...cost(l, known[w] ?? []) })).sort((p, q) => q.c - p.c); for (const f of first) before += f.c; if (!TRIES) for (const f of first.slice(0, +opt('top', '60'))) console.log(f.c.toFixed(0).padStart(6), label(f.w), JSON.stringify(known[f.w] ?? [])); console.log(`${first.length} movements, all together ${before.toFixed(0)}, over ${GOOD}: ${first.filter((f) => f.c > GOOD).length}`);
if (TRIES) for (const f of first) {
  let best = f.c, v = (known[f.w] ?? []).slice(), hot = f.hot; const from = best; if (best > GOOD && Date.now() < until) for (let t = 0, dry = 0; t < TRIES && best > GOOD && dry < TRIES * 0.6 && Date.now() < until; t++, dry++) {
    const w = v.slice(), r = rnd(), dir = (): [number, number, number] => { const x = rnd() * 2 - 1, y = rnd() * 1.3 - 0.35, z = rnd() * 2 - 1, k = 1 / (Math.hypot(x, y, z) || 1); return [x * k, y * k, z * k]; }, q2 = (x: number): number => Math.round(x * 100) / 100;
    if (w.length && r < 0.45) { const i = Math.floor(rnd() * w.length), [who, p, at, wide, x, y, z] = w[i]; if (r < 0.06) w.splice(i, 1); else { const s = p > 3 ? 0.06 : 0.13; w[i] = [who, p, q2(Math.max(0.05, Math.min(0.95, at + (rnd() - 0.5) * 0.2))), q2(Math.max(0.12, Math.min(0.5, wide * (0.7 + rnd() * 0.7)))), q2(x + (rnd() - 0.5) * 2 * s), q2(y + (rnd() - 0.5) * 2 * s), q2(z + (rnd() - 0.5) * 2 * s)]; } }
    else if (w.length < 6) { // where it hurts: one of the two that are in each other there
      let pick = rnd() * hot.reduce((s, h) => s + h[3], 0), h = hot[0]; for (const k of hot) { pick -= k[3]; if (pick <= 0) { h = k; break; } } if (!h) break; const p = h[2] < 0 ? 4 : h[2], d = dir(), far = p > 3 ? 0.05 + rnd() * 0.14 : 0.12 + rnd() * 0.33; w.push([h[1], p, q2(Math.max(0.05, Math.min(0.95, h[0] + (rnd() - 0.5) * 0.24))), q2(0.15 + rnd() * 0.25), q2(d[0] * far), q2(d[1] * far), q2(d[2] * far)]); } else continue;
    const c = cost(f.l, w, best); if (c.c < best - 0.5) { best = c.c; v = w; hot = c.hot; dry = 0; }
  }
  if (best < from && cost(f.l, v, 1e9, 110).c > cost(f.l, known[f.w] ?? [], 1e9, 110).c) best = from; // it has to hold when everything is settled in full
  after += best; n++; if (best < from) { known[f.w] = v; save(); console.log(`${n}/${first.length} ${from.toFixed(0)} -> ${best.toFixed(0)}  ${label(f.w)}  ${v.length}`); }
}
if (TRIES) console.log(`all together ${before.toFixed(0)} -> ${after.toFixed(0)}`);
if (a.includes('--write')) { const w = Object.keys(known).filter((k) => known[k].length && ways.has(k)).sort(); writeFileSync(file, `/** Detours of hands, feet and hips that let two bodies past each other, by movement (mats.ts). Found by tools/grapple-ways.ts: do not write here by hand. */\nimport type { Via } from './track';\nexport const WAYS: Readonly<Record<string, readonly Via[]>> = {\n${w.map((k) => `  '${k}': ${JSON.stringify(known[k])},`).join('\n')}\n};\n`); console.log('wrote', w.length); }
