/** The search for clean ways (tools/grapple-ways.ts), as something several processors can share out among them. */
import type { Rig } from '../../src/render/body/rig';
import { Loom, type Via } from '../../src/render/anim/grapple/track';
import { type Movement, movements } from '../../src/render/anim/grapple/mats';
import { WAYS } from '../../src/render/anim/grapple/ways';
export interface Job { way: string; v: Via[]; tries: number; good: number; seed: number; ms: number }
export interface Done { way: string; v: Via[]; from: number; to: number }
export const waysOf = (): Map<string, Movement[]> => { const o = new Map<string, Movement[]>(); for (const m of movements()) { let l = o.get(m.way); if (!l) o.set(m.way, (l = [])); l.push(m); } return o; };
export const known = (w: string): Via[] => (WAYS[w] ?? []).map((v) => [...v] as unknown as Via);
export class Search {
  private readonly looms: Loom[]; private readonly ways = waysOf(); private seed = 1;
  constructor(rig: (n: number) => Rig, pairs: [number, number][] = [[2, 3], [5, 6]]) { this.looms = pairs.map(([a, b]) => new Loom(rig(a), rig(b))); }
  private rnd(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; }
  cost(way: string, v: readonly Via[], cap = 1e9, rounds = 64): { c: number; hot: [number, number, number, number][] } {
    const l = this.ways.get(way) ?? []; let sum = 0, top = 0; const hot: [number, number, number, number][] = [], n = this.looms.length;
    for (let k = 0; k < n; k++) { const m = l[k % l.length], L = this.looms[k]; L.lay(m, v, rounds); const c = L.w.cost(); sum += c; top = Math.max(top, c); for (const h of L.w.hot()) hot.push([h[0], h[1] === m.top ? 0 : 1, h[2], h[3]]); if ((sum / n + top) / 2 > cap) return { c: 1e9, hot }; }
    return { c: (sum / n + top) / 2 + v.length * 2, hot };
  }
  run(j: Job): Done {
    this.seed = (j.seed * 7919 + 7) >>> 0; const rnd = (): number => this.rnd(), first = this.cost(j.way, j.v), end = Date.now() + j.ms; let best = first.c, v = j.v.slice(), hot = first.hot;
    for (let t = 0, dry = 0; t < j.tries && best > j.good && dry < j.tries * 0.6 && Date.now() < end; t++, dry++) {
      const w = v.slice(), r = rnd(), dir = (): [number, number, number] => { const x = rnd() * 2 - 1, y = rnd() * 1.3 - 0.35, z = rnd() * 2 - 1, k = 1 / (Math.hypot(x, y, z) || 1); return [x * k, y * k, z * k]; }, q2 = (x: number): number => Math.round(x * 100) / 100;
      if (w.length && r < 0.45) { const i = Math.floor(rnd() * w.length), [who, p, at, wide, x, y, z] = w[i]; if (r < 0.06) w.splice(i, 1); else { const s = p > 3 ? 0.06 : 0.13; w[i] = [who, p, q2(Math.max(0.05, Math.min(0.95, at + (rnd() - 0.5) * 0.2))), q2(Math.max(0.12, Math.min(0.5, wide * (0.7 + rnd() * 0.7)))), q2(x + (rnd() - 0.5) * 2 * s), q2(y + (rnd() - 0.5) * 2 * s), q2(z + (rnd() - 0.5) * 2 * s)]; } }
      else if (w.length < 6) { let pick = rnd() * hot.reduce((s, h) => s + h[3], 0), h = hot[0]; for (const k of hot) { pick -= k[3]; if (pick <= 0) { h = k; break; } } if (!h) break; const p = h[2] < 0 ? 4 : h[2], d = dir(), far = p > 3 ? 0.05 + rnd() * 0.14 : 0.12 + rnd() * 0.33; w.push([h[1], p, q2(Math.max(0.05, Math.min(0.95, h[0] + (rnd() - 0.5) * 0.24))), q2(0.15 + rnd() * 0.25), q2(d[0] * far), q2(d[1] * far), q2(d[2] * far)]); } else continue;
      const c = this.cost(j.way, w, best); if (c.c < best - 0.5) { best = c.c; v = w; hot = c.hot; dry = 0; }
    }
    // it has to hold when everything is settled in full
    if (best < first.c && this.cost(j.way, v, 1e9, 110).c > this.cost(j.way, j.v, 1e9, 110).c) return { way: j.way, v: j.v, from: first.c, to: first.c }; return { way: j.way, v, from: first.c, to: best };
  }
}
