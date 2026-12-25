/**
 * Our cloth on somebody else's body. Shorts and supports were cut for the base man; every point of them knows the skin under it, goes where that skin is on this man, and is held off it.
 */
import * as THREE from 'three';
import type { CustomSpec } from '../../shared/custom';
import { NORMAL_M, type BaseSkin } from './body';
import type { Fitted } from './fit';

type Slice = [kind: 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'f32', at: number, n: number];
export interface Part { lo: number[]; hi: number[]; pos: Slice; uv: Slice; bi: Slice; bw: Slice; mat: Slice; tri: Slice; skip?: Slice; span?: [number, number, number]; hem?: number }
const KIND = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
const cut = <T extends ArrayBufferView>(b: ArrayBuffer, s: Slice): T => new KIND[s[0]](b, s[1], s[2]) as unknown as T;

/** One garment on the base body, and for each of its points the skin it goes with. */
export interface Garment { v: Float32Array; uv: Float32Array; bi: Uint8Array; bw: Uint8Array; mat: Uint8Array; tri: Uint16Array; skip: Uint8Array | null; near: Uint16Array; share: Float32Array; k: number; part: Part; /** how far off the nearest skin it lies on the base man, and how strictly it keeps to that */ off: Float32Array; hold: number }
/** Index of the first vertex at each position. */
function weld(p: Float32Array): Uint32Array { const m = new Map<string, number>(), o = new Uint32Array(p.length / 3); for (let i = 0; i < o.length; i++) { const k = `${Math.round(p[i * 3] * 2e4)},${Math.round(p[i * 3 + 1] * 2e4)},${Math.round(p[i * 3 + 2] * 2e4)}`, h = m.get(k); if (h === undefined) m.set(k, i); o[i] = h ?? i; } return o; }
/** Area-weighted normals over welded positions, so texture seams do not show in the lighting. */
export function weldedNormals(pos: Float32Array, index: ArrayLike<number>, of?: ArrayLike<number>): Float32Array {
  const n = new Float32Array(pos.length), at = of ? (i: number): number => of[i] : (i: number): number => i, acc = new Float32Array(pos.length);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3, ax = pos[b] - pos[a], ay = pos[b + 1] - pos[a + 1], az = pos[b + 2] - pos[a + 2], bx = pos[c] - pos[a], by = pos[c + 1] - pos[a + 1], bz = pos[c + 2] - pos[a + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    for (const v of [index[t], index[t + 1], index[t + 2]]) { const k = at(v) * 3; acc[k] += x; acc[k + 1] += y; acc[k + 2] += z; }
  }
  for (let i = 0; i < pos.length / 3; i++) { const k = at(i) * 3, l = Math.hypot(acc[k], acc[k + 1], acc[k + 2]) || 1; n[i * 3] = acc[k] / l; n[i * 3 + 1] = acc[k + 1] / l; n[i * 3 + 2] = acc[k + 2] / l; } return n;
}
/** The point of the skin nearest to each of `v`. */
function nearSkin(skin: ArrayLike<number>, n: number, v: ArrayLike<number>): Uint16Array {
  const C = 0.03, at = new Map<number, number[]>(), key = (x: number, y: number, z: number): number => (x + 200) * 160000 + (y + 200) * 400 + z + 200, f = (x: number): number => Math.floor(x / C); for (let i = 0; i < n; i++) { const k = key(f(skin[i * 3]), f(skin[i * 3 + 1]), f(skin[i * 3 + 2])), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
  const o = new Uint16Array(v.length / 3); for (let i = 0; i < o.length; i++) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; let best = 1e9; for (let R = 1; R < 6 && best > (R - 1) * (R - 1) * C * C; R++) for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) { if (R > 1 && Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < R) continue; for (const p of at.get(key(f(x) + a, f(y) + b, f(z) + c)) ?? []) { const d = (skin[p * 3] - x) ** 2 + (skin[p * 3 + 1] - y) ** 2 + (skin[p * 3 + 2] - z) ** 2; if (d < best) { best = d; o[i] = p; } } } } return o;
}
/** The inside of each leg borrows a strip 18 wide from the front of the left one, letters and all, and the right leg then has the left one's colour. The plain cloth next to it, on its own side, is what is really there. */
export function insideLegs(v: Float32Array, uv: Float32Array, tri: Uint16Array | Uint32Array): void {
  const inner = new Set<number>(), U = (p: number): number => uv[p * 2] * 1024; for (let t = 0; t < tri.length; t += 3) { const a = U(tri[t]), b = U(tri[t + 1]), c = U(tri[t + 2]), lo = Math.min(a, b, c), hi = Math.max(a, b, c); if (lo > 195.5 && hi < 214.5 && hi - lo < 3) inner.add(tri[t]).add(tri[t + 1]).add(tri[t + 2]); }
  for (const p of inner) uv[p * 2] = (160 + (v[p * 3] < 0 ? -1 : 1) * (U(p) - 188)) / 1024;
}
/** Finds the skin under every point of a garment, once. Tight things go with the few nearest points, loose cloth with a wider patch, and nothing goes with the other leg. */
export function sew(name: string, part: Part, b: ArrayBuffer, shape: BaseSkin, base: Float32Array): Garment {
  const q = cut<Uint16Array>(b, part.pos), n = q.length / 3, v = Float32Array.from(q, (x, i) => part.lo[i % 3] + (x / 65535) * (part.hi[i % 3] - part.lo[i % 3])), dressy = false, loose = dressy || (name.startsWith('shorts') && name !== 'shorts2'), k = loose || name.startsWith('shorts') ? 12 : 5, soft = loose ? 0.014 : 0.004, near = new Uint16Array(n * k), share = new Float32Array(n * k);
  const only = name === 'mouth' ? shape.share(['head', 'jaw']) : name.startsWith('bun') ? shape.share(['head']) : name === 'shoes' ? shape.share(['shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR']) : name === 'shirt' ? shape.share(['hips', 'spine1', 'spine2', 'spine3', 'chest', 'upper', 'neck', 'clavL', 'clavR', 'deltL', 'deltR', 'uarmL', 'uarmR', 'uarmTL', 'uarmTR']) : name === 'trousers' || name.startsWith('shorts') ? shape.share(['hips', 'spine1', 'spine2', 'spine3', 'gluteL', 'gluteR', 'thighL', 'thighR', 'shinL', 'shinR']) : null;
  const cell = 0.04, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number): number => (Math.floor(x / cell) + 60) * 40000 + (Math.floor(y / cell) + 5) * 200 + Math.floor(z / cell) + 60; for (let i = 0; i < base.length / 3; i++) { if (only && only[i] < 0.5) continue; const c = key(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]), l = grid.get(c); if (l) l.push(i); else grid.set(c, [i]); }
  // the k nearest so far, nearest first: hands have hundreds of points to a cell, too many to sort them all for every point of a glove
  const bd = new Float64Array(k), bp = new Int32Array(k);
  for (let i = 0; i < n; i++) {
    const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; let have = 0;
    for (let r = 1, seen = 0; r < 5 && seen < k; r++) {
      have = seen = 0; for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) for (let d = -r; d <= r; d++) {
        const l = grid.get(key(x + a * cell, y + c * cell, z + d * cell)); if (!l) continue;
        for (const p of l) {
          const bx = base[p * 3]; if ((x > 0.012 || x < -0.012) && bx * x < 0) continue; seen++; const dx = bx - x, dy = base[p * 3 + 1] - y, dz = base[p * 3 + 2] - z, q = dx * dx + dy * dy + dz * dz; if (have === k && q >= bd[k - 1]) continue;
          let j = have < k ? have++ : k - 1; while (j > 0 && bd[j - 1] > q) { bd[j] = bd[j - 1]; bp[j] = bp[j - 1]; j--; } bd[j] = q; bp[j] = p;
        }
      }
    }
    let sum = 0; for (let j = 0; j < k; j++) { const m = Math.min(j, have - 1), p = have ? bp[m] : 0, w = j < have ? 1 / (Math.sqrt(bd[m]) + soft) ** 2 : 0; near[i * k + j] = p; share[i * k + j] = w; sum += w; } for (let j = 0; j < k; j++) share[i * k + j] /= sum || 1;
  }
  const nb = (outward ??= shape.normals(base)), off = new Float32Array(n), hold = loose ? 0.45 : name === 'mouth' || name.startsWith('bun') ? 0 : 1; for (let i = 0; i < n; i++) { const p = near[i * k] * 3; off[i] = (v[i * 3] - base[p]) * nb[p] + (v[i * 3 + 1] - base[p + 1]) * nb[p + 1] + (v[i * 3 + 2] - base[p + 2]) * nb[p + 2]; }
  return unwrap({ off, hold, v, uv: Float32Array.from(cut<Uint16Array>(b, part.uv), (x) => x / 32768), bi: cut(b, part.bi), bw: cut(b, part.bw), mat: cut(b, part.mat), tri: cut(b, part.tri), skip: part.skip ? cut(b, part.skip) : null, near, share, k, part });
}
/** The print goes once round him, and the last column of the front panel lies just left of where it begins: in the file, a number that went round below zero. Those faces get points of their own on the copy that hangs over the right edge of the print (`drawCloth`). */
function unwrap(g: Garment): Garment {
  const ONCE = 640 / 1024, low = (p: number): boolean => g.uv[p * 2] > 1.5, tri = g.tri.slice(), from: number[] = [], to = new Map<number, number>(), n = g.v.length / 3;
  for (let t = 0; t < tri.length; t += 3) if (low(tri[t]) || low(tri[t + 1]) || low(tri[t + 2])) for (let c = 0; c < 3; c++) { const p = g.tri[t + c]; let q = to.get(p); if (q === undefined) { q = n + from.length; to.set(p, q); from.push(p); } tri[t + c] = q; }
  if (g.part.hem !== undefined) insideLegs(g.v, g.uv, g.tri);
  if (!from.length) return g; const more = <T extends Float32Array | Uint8Array | Uint16Array>(a: T, k: number): T => { const o = new (a.constructor as new (n: number) => T)(a.length + from.length * k); o.set(a); from.forEach((p, i) => { for (let c = 0; c < k; c++) o[a.length + i * k + c] = a[p * k + c]; }); return o; };
  const uv = more(g.uv, 2); for (let i = 0; i < from.length; i++) uv[(n + i) * 2] += low(from[i]) ? ONCE - 2 : ONCE;
  return { ...g, tri, uv, v: more(g.v, 3), bi: more(g.bi, 4), bw: more(g.bw, 4), mat: more(g.mat, 4), near: more(g.near, g.k), share: more(g.share, g.k), off: more(g.off, 1) };
}
/** The garment on this man: moved with a blur of the skin beneath it, then lifted off that skin again wherever the blur has let it sink in. What is meant to fit like a skin keeps its distance exactly. */
export function wear(g: Garment, base: Float32Array, m: Pick<Fitted, 'pos' | 'nor'>, k: number): Float32Array {
  const o = new Float32Array(g.v.length), B = base, P = m.pos, N = m.nor; for (let i = 0; i < o.length / 3; i++) for (let c = 0; c < 3; c++) { let d = 0; for (let j = 0; j < g.k; j++) { const p = g.near[i * g.k + j] * 3 + c; d += g.share[i * g.k + j] * (P[p] - B[p] * k); } o[i * 3 + c] = g.v[i * 3 + c] * k + d; }
  if (g.hold) for (let i = 0; i < o.length / 3; i++) { const p = g.near[i * g.k] * 3, now = (o[i * 3] - P[p]) * N[p] + (o[i * 3 + 1] - P[p + 1]) * N[p + 1] + (o[i * 3 + 2] - P[p + 2]) * N[p + 2], lack = g.off[i] * (g.hold < 1 ? g.hold : 1) - now; if (lack > 0 || g.hold === 1) for (let c = 0; c < 3; c++) o[i * 3 + c] += N[p + c] * lack; }
  return o;
}


/** Which way the skin of the base man faces. Every garment asks. */ let outward: Float32Array | null = null;
/** Which garments he has on. */
export const wardrobe = (s: CustomSpec): string[] => [`shorts${s.shorts}`, ...(s.knees & 1 ? ['kneeL'] : []), ...(s.knees & 2 ? ['kneeR'] : []), ...(s.ankles & 1 ? ['ankleL'] : []), ...(s.ankles & 2 ? ['ankleR'] : [])];
/** All of our cloth in one box; each piece is fitted to the skin when somebody wears it for the first time, because that takes a while. */
export class Rack {
  private readonly done = new Map<string, Garment>();
  constructor(readonly parts: Record<string, Part>, private readonly bin: ArrayBuffer, readonly base: BaseSkin) {}
  get(name: string): Garment { let g = this.done.get(name); if (!g) this.done.set(name, (g = sew(name, this.parts[name], this.bin, this.base, this.base.rest))); return g; }
}
const attr = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.BufferAttribute => new THREE.BufferAttribute(a as unknown as Float32Array, n, norm);
/** What he wears as one mesh. Tells the rig how much thicker than skin he is dressed. */
export function dress(rack: Rack, f: Fitted, s: CustomSpec): { kit: THREE.BufferGeometry; shorts: [number, number, number]; /** 0..1 for each point of our skin: how far under a sleeve or support it lies */ under: Float32Array } {
  const base = rack.base, S = base.S, k = f.rig.height / NORMAL_M, on = wardrobe(s).map((n) => rack.get(n)), nv = on.reduce((a, g) => a + g.v.length / 3, 0), nt = on.reduce((a, g) => a + g.tri.length, 0), v = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), bi = new Uint8Array(nv * 4), bw = new Uint8Array(nv * 4), mat = new Uint8Array(nv * 4), tri = new Uint32Array(nt), span: [number, number, number] = [0, 0, 0]; let o = 0, t = 0;
  for (const g of on) {
    const w = wear(g, base.rest, f, k), n = w.length / 3; v.set(w, o * 3); uv.set(g.uv, o * 2); bi.set(g.bi, o * 4); bw.set(g.bw, o * 4); mat.set(g.mat, o * 4); for (let i = 0; i < g.tri.length; i++) tri[t + i] = g.tri[i] + o;
    // waist, hem and fork have moved with the cloth
    if (g.part.span) g.part.span.forEach((y0, q) => { let a = 0, c = 0; for (let i = 0; i < n; i++) if (Math.abs(g.v[i * 3 + 1] - y0) < 0.004) { a += w[i * 3 + 1]; c++; } span[q] = c ? a / c : y0 * k; }); o += n; t += g.tri.length;
  }
  // skin under sleeves and supports; towards an opening it comes up again
  const NP = base.np, under = new Float32Array(NP); for (const g of on) if (!g.part.span && g.skip) { for (let i = 0; i < NP; i++) if (g.skip[i >> 3] & (128 >> (i & 7))) under[i] = 1; } if (on.length > 1) { const T = base.S.index, of = base.S.of; for (let r = 0; r < 2; r++) { const was = under.slice(); for (let t = 0; t < T.length; t += 3) { const p = [of[T[t]], of[T[t + 1]], of[T[t + 2]]], m = Math.max(was[p[0]], was[p[1]], was[p[2]]); for (const q of p) under[q] = Math.max(under[q], m * 0.55); } } }
  const kin = S.raw.bones.map((q) => (/^(hand|f\d\d)L$|^farmT?L$/.test(q.name) ? 1 : /^(hand|f\d\d)R$|^farmT?R$/.test(q.name) ? 2 : /^(shin|foot|toe)/.test(q.name) ? 4 : 3)); for (let i = 0; i < nv; i++) mat[i * 4 + 3] += kin[bi[i * 4]] * 50; // which garment this is; the rest under fifty is how loosely it hangs
  const worn = nearSkin(f.pos, NP, v), at = new Float32Array(nv * 4), thick = new Float32Array(NP); for (let i = 0; i < nv; i++) { const p = worn[i]; at[i * 4] = at[i * 4 + 1] = at[i * 4 + 2] = p; at[i * 4 + 3] = 255; thick[p] = Math.max(thick[p], Math.min(0.01, Math.hypot(v[i * 3] - f.pos[p * 3], v[i * 3 + 1] - f.pos[p * 3 + 1], v[i * 3 + 2] - f.pos[p * 3 + 2]))); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', attr(v, 3)); g.setAttribute('normal', attr(weldedNormals(v, tri, weld(v)), 3)); g.setAttribute('uv', attr(uv, 2)); g.setAttribute('mat2p', attr(mat, 4, true)); g.setAttribute('skI', attr(bi, 4)); g.setAttribute('skW', attr(bw, 4, true)); g.setAttribute('aPt', attr(at, 4)); g.setIndex(new THREE.BufferAttribute(tri, 1));
  // leather stands off his hands
  for (const l of f.layers) if (l.name === 'gloves') for (let i = 0; i < l.pos.length / 3; i++) { let d = 0; for (let c = 0; c < 3; c++) { let on = 0; for (let q = 0; q < 3; q++) on += f.pos[l.at[i * 3 + q] * 3 + c] * l.part[i * 3 + q]; d += (l.pos[i * 3 + c] - on) ** 2; } d = Math.min(0.022, Math.sqrt(d)); for (let q = 0; q < 3; q++) if (l.part[i * 3 + q] > 0.3) { const p = l.at[i * 3 + q]; thick[p] = Math.max(thick[p], d); } }
  const skin = f.rig.skin!; f.rig.skin = () => ({ ...skin(), thick }); return { kit: g, shorts: span, under };
}
