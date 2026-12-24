/**
 * A fighter somebody made, ready to be drawn like any other: same number of meshes, same materials, same cost per frame.
 * Body and joints come from render/body/shape.ts. What he wears was fitted to one base body by tools/assets/creator.py;
 * here every point of it follows the skin beneath it to wherever this man's skin is. Hair grows out of skin points and
 * needs nothing but their places. His pictures are mixed from layers in `ownPaint.ts` when a renderer takes him in.
 *
 * Loaded only when somebody who was made is about to be seen.
 */
import * as THREE from 'three';
import { decodeCustom, type CustomSpec } from '../../shared/custom';
import { EYES } from '../../shared/customBuild';
import { NORMAL_M, ShapeKit, type ShapeHead, type Shaped } from '../body/shape';
import { type FighterAssets, type Parts, type Shared, assemble, bin, fitShirt, insideLegs, json, loadShared, raw, texture } from './assets';
import { type Paint, healed, paintMan } from './ownPaint';
import { isLite } from './lite';
import { typeface } from './ownCloth';
import type { Person } from '../../data/crew';
import { gunzip } from './unpack';
import { Rig } from '../body/rig';

type Slice = [kind: 'u8' | 'i8' | 'u16' | 'i16' | 'u32' | 'f32', at: number, n: number];
interface Part { lo: number[]; hi: number[]; pos: Slice; uv: Slice; bi: Slice; bw: Slice; mat: Slice; tri: Slice; skip?: Slice; span?: [number, number, number]; hem?: number }
interface HairFile { n: number; root: Slice; off: Slice; dir: Slice; how: Slice; kind: Slice }
interface Growth { shell: { n?: number; at?: Slice; len?: Slice; kind?: number }; strands: HairFile }
export interface Index { crew: { parts: Record<string, Part> }; kit: { parts: Record<string, Part>; marks: { mouth: number[]; chin: number[]; ear: number[]; mouthW: number } }; hair: { hair: Record<string, Growth>; beard: Record<string, Growth>; brow: Record<string, HairFile>; body: HairFile } }
const KIND = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array, i16: Int16Array, u32: Uint32Array, f32: Float32Array };
const cut = <T extends ArrayBufferView>(b: ArrayBuffer, s: Slice): T => new KIND[s[0]](b, s[1], s[2]) as unknown as T;

/** One garment on the base body, and for each of its points the skin it goes with. */
export interface Garment { v: Float32Array; uv: Float32Array; bi: Uint8Array; bw: Uint8Array; mat: Uint8Array; tri: Uint16Array; skip: Uint8Array | null; near: Uint16Array; share: Float32Array; k: number; part: Part; /** how far off the nearest skin it lies on the base man, and how strictly it keeps to that */ off: Float32Array; hold: number }
export interface Kitbag { S: Shared; shape: ShapeKit; index: Index; base: Float32Array; garments: { get(name: string): Garment | undefined }; layers: Record<'a' | 'f' | 'g' | 'h' | 'i' | 'n' | 'o' | 'ink', THREE.Texture>; /** folds and lettering of the crew's clothes */ crewSheet?: ImageBitmap }

let bag: Promise<Kitbag> | null = null;
export function loadKitbag(): Promise<Kitbag> {
  if (bag) return bag;
  const p = (bag = (async () => {
    const [S, head, index, shape, kit, a, f, g, h, i, n, o, ink] = await Promise.all([loadShared(), json<ShapeHead>('creator/shape.json'), json<Index>('creator/creator.json'), bin('creator/shape.hkz').then((b) => gunzip(new Uint8Array(b))), bin('creator/kit.hkz').then((b) => gunzip(new Uint8Array(b))), ...['skin_a', 'skin_f', 'skin_g', 'skin_h', 'skin_i', 'skin_n', 'skin_o', 'ink'].map((x) => texture(`creator/${x}.webp`, false))] as const) as [Shared, ShapeHead, Index, ArrayBuffer, ArrayBuffer, ...THREE.Texture[]];
    const body = new ShapeKit(head, shape, S), base = body.rest; for (const t of [a, f, g, h, i, n, o, ink]) { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; }
    return { S, shape: body, index, base, garments: rack(index, (name, part) => sew(name, part, kit, body, base)), layers: { a, f, g, h, i, n, o, ink } };
  })()); p.catch(() => { if (bag === p) bag = null; }); return p;
}
/** Which way the skin of the base man faces. Every garment asks. */ let outward: Float32Array | null = null;
/** Finding the skin under a garment takes a while, so each is fitted when somebody puts it on for the first time. */
function rack(index: Index, fit: (name: string, part: Part) => Garment): Kitbag['garments'] { const done = new Map<string, Garment>(); return { get(name) { const p = index.kit.parts[name]; let g = done.get(name); if (!g && p) done.set(name, (g = fit(name, p))); return g; } }; }
/** Finds the skin under every point of a garment, once. Tight things go with the few nearest points, loose cloth with a wider patch, and nothing goes with the other leg. */
export function sew(name: string, part: Part, b: ArrayBuffer, shape: ShapeKit, base: Float32Array): Garment {
  const q = cut<Uint16Array>(b, part.pos), n = q.length / 3, v = Float32Array.from(q, (x, i) => part.lo[i % 3] + (x / 65535) * (part.hi[i % 3] - part.lo[i % 3])), dressy = name === 'shirt' || name === 'trousers', loose = dressy || (name.startsWith('shorts') && name !== 'shorts2'), k = loose || name.startsWith('shorts') ? 12 : 5, soft = loose ? 0.014 : 0.004, near = new Uint16Array(n * k), share = new Float32Array(n * k);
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
export function wear(g: Garment, b: Kitbag, m: Shaped, k: number): Float32Array {
  const o = new Float32Array(g.v.length), B = b.base, P = m.pos, N = m.nor; for (let i = 0; i < o.length / 3; i++) for (let c = 0; c < 3; c++) { let d = 0; for (let j = 0; j < g.k; j++) { const p = g.near[i * g.k + j] * 3 + c; d += g.share[i * g.k + j] * (P[p] - B[p] * k); } o[i * 3 + c] = g.v[i * 3 + c] * k + d; }
  if (g.hold) for (let i = 0; i < o.length / 3; i++) { const p = g.near[i * g.k] * 3, now = (o[i * 3] - P[p]) * N[p] + (o[i * 3 + 1] - P[p + 1]) * N[p + 1] + (o[i * 3 + 2] - P[p + 2]) * N[p + 2], lack = g.off[i] * (g.hold < 1 ? g.hold : 1) - now; if (lack > 0 || g.hold === 1) for (let c = 0; c < 3; c++) o[i * 3 + c] += N[p + c] * lack; }
  return o;
}

const files = new Map<string, Promise<ArrayBuffer>>(), masks = new Map<string, Promise<THREE.Texture>>();
const file = (p: string): Promise<ArrayBuffer> => { let f = files.get(p); if (!f) { files.set(p, (f = bin(`creator/${p}.bin`))); f.catch(() => files.delete(p)); } return f; };
const mask = (p: string): Promise<THREE.Texture> => { let f = masks.get(p); if (!f) { masks.set(p, (f = texture(`creator/${p}.webp`, false).then((t) => { t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; }))); f.catch(() => masks.delete(p)); } return f; };
/** What grows on him, fetched by style: nobody waits for sixteen haircuts to see one. */
export interface Grown { hair: ArrayBuffer | null; beard: ArrayBuffer | null; brow: ArrayBuffer; fur: ArrayBuffer | null; on: { hair: THREE.Texture; beard: THREE.Texture; stubble: THREE.Texture; brow: THREE.Texture } }
export async function loadGrown(s: CustomSpec, x: Index): Promise<Grown> {
  const has = (g: Growth): boolean => !!g.shell.at || g.strands.n > 0, [hair, beard, brow, fur, a, b, c, d] = await Promise.all([has(x.hair.hair[s.hair]) ? file(`hair${s.hair}`) : null, has(x.hair.beard[s.beard]) ? file(`beard${s.beard}`) : null, file(`brow${s.brows}`), s.hairy > 4 ? file('bodyhair') : null, mask(`hair${s.hair}`), mask(`beard${s.beard || 1}`), mask('beard1'), mask(`brow${s.brows}`)]);
  return { hair, beard, brow, fur, on: { hair: a, beard: b, stubble: c, brow: d } };
}

/** Two eyeballs. uv: disc coordinates round the pupil, so the shader can draw iris and wet edge. As in tools/assets/kit.py. */
function eyeballs(m: Shaped): Parts['eyes'] {
  const v: number[] = [], uv: number[] = [], t: number[] = [], right: number[] = [], N = 20, R = 9;
  (['L', 'R'] as const).forEach((s, k) => { const { c, r } = m.body.eye[s], o = v.length / 3; v.push(c[0], c[1], c[2] + r * 1.06); uv.push(0, 0); right.push(k);
    for (let i = 1; i <= R; i++) { const a = (i / R) * 1.75, bulge = 1 + 0.06 * Math.exp(-((a / 0.5) ** 4)); for (let j = 0; j < N; j++) { const h = (j / N) * 2 * Math.PI; v.push(c[0] + r * bulge * Math.sin(a) * Math.cos(h), c[1] + r * bulge * Math.sin(a) * Math.sin(h), c[2] + r * bulge * Math.cos(a)); uv.push(a * Math.cos(h), a * Math.sin(h)); right.push(k); } }
    for (let j = 0; j < N; j++) t.push(o, o + 1 + j, o + 1 + ((j + 1) % N)); for (let i = 0; i < R - 1; i++) for (let j = 0; j < N; j++) { const a = o + 1 + i * N + j, b = o + 1 + i * N + ((j + 1) % N), c2 = a + N, d = b + N; t.push(a, c2, b, b, c2, d); } });
  return { v: Float32Array.from(v), uv: Float32Array.from(uv), tri: Uint32Array.from(t), right };
}
/** Hair and beard as one coat: where both grow the longer one shows. */
function coat(s: CustomSpec, b: Kitbag, g: Grown): Parts['hair'] {
  const NP = b.S.raw.positions, len = new Float32Array(NP), kind = new Uint8Array(NP), lay = (f: ArrayBuffer | null, G: Growth): void => { if (!f || !G.shell.at) return; const at = cut<Uint16Array>(f, G.shell.at), l = cut<Uint16Array>(f, G.shell.len!); for (let i = 0; i < at.length; i++) { const v = (l[i] / 65535) * 0.05; if (v > len[at[i]] || (G.shell.kind === 5 && len[at[i]] < 0.0035)) { len[at[i]] = Math.max(v, len[at[i]]); kind[at[i]] = G.shell.kind!; } } };
  lay(g.hair, b.index.hair.hair[s.hair]); lay(g.beard, b.index.hair.beard[s.beard]);
  { // towards its edge every cut gets shorter: ending at full length all at once it looks like a cap
    const I = b.S.index, O = b.S.of, ring = new Uint8Array(NP).fill(20); for (let i = 0; i < NP; i++) if (len[i] < 0.0004) ring[i] = 0; for (let k = 0; k < 9; k++) for (let t = 0; t < I.length; t += 3) { const a = O[I[t]], c = O[I[t + 1]], d = O[I[t + 2]], m = Math.min(ring[a], ring[c], ring[d]) + 1; if (ring[a] > m) ring[a] = m; if (ring[c] > m) ring[c] = m; if (ring[d] > m) ring[d] = m; }
    for (let i = 0; i < NP; i++) if (kind[i] !== 3 && kind[i] !== 4) len[i] = Math.min(len[i], kind[i] === 5 ? 0.0012 + ring[i] * 0.0016 : 0.0018 + ring[i] * 0.0020); }
  const S = b.S, V = S.raw.verts, at = new Int32Array(V).fill(-1), roots: number[] = [], tri: number[] = [];
  for (let q = 0; q < S.index.length; q += 6) { let top = 0; for (let c = 0; c < 6; c++) top = Math.max(top, len[S.of[S.index[q + c]]]); if (top <= 0.0003) continue; for (let c = 0; c < 6; c++) { const v = S.index[q + c]; if (at[v] < 0) { at[v] = roots.length; roots.push(v); } tri.push(at[v]); } }
  if (!roots.length) return null; const n = roots.length, uv = new Float32Array(n * 2), l4 = new Float32Array(n * 4), bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4), B = b.base, J = b.shape.head.p0[b.shape.id.head]; let top = 0; for (let i = 1; i < B.length; i += 3) top = Math.max(top, B[i]); const cx = [0, top - 0.098, J[2] + 0.012];
  // metres-ish over the scalp, the same distance everywhere from the crown; braids run in rows; a beard is wrapped round the jaw. Measured on the base head, so strands keep their size.
  roots.forEach((v, i) => { const p = S.of[v], x = B[p * 3] - cx[0], y = B[p * 3 + 1] - cx[1], z = B[p * 3 + 2] - cx[2], k = kind[p]; if (k === 5) { uv[i * 2] = Math.atan2(x, Math.max(z, -0.06)) * 0.08; uv[i * 2 + 1] = y; } else if (k === 3 || k === 4) { uv[i * 2] = Math.atan2(x, Math.max(y + 0.045, 0.004)) / 0.215; uv[i * 2 + 1] = z - y * 0.4; } else { const e = Math.acos(Math.max(-1, Math.min(1, y / Math.hypot(x, y, z)))), a = Math.atan2(x, z); uv[i * 2] = e * Math.sin(a) * 0.1; uv[i * 2 + 1] = e * Math.cos(a) * 0.1; }
    l4[i * 4] = len[p]; l4[i * 4 + 1] = k; l4[i * 4 + 2] = S.uv[v * 2] / 65535; l4[i * 4 + 3] = S.uv[v * 2 + 1] / 65535; for (let c = 0; c < 4; c++) { bi[i * 4 + c] = S.bi[v * 4 + c]; bw[i * 4 + c] = S.bw[v * 4 + c]; } });
  return { v: new Float32Array(n * 3), n: new Float32Array(n * 3), uv, len: l4, bi, bw, tri: Uint32Array.from(tri), roots: Uint16Array.from(roots) };
}
function threads(s: CustomSpec, b: Kitbag, g: Grown): Parts['strands'] {
  const x = b.index.hair, from: [ArrayBuffer | null, HairFile, number][] = [[g.hair, x.hair[s.hair].strands, 1], [g.beard, x.beard[s.beard].strands, 1], [g.brow, x.brow[s.brows], 1], [g.fur, x.body, s.hairy / 100]], runs = from.filter(([f, h]) => f && h.n).map(([f, h, k]) => ({ n: Math.round(h.n * k), root: cut<Uint16Array>(f!, h.root), off: cut<Int16Array>(f!, h.off), dir: cut<Int8Array>(f!, h.dir), how: cut<Uint8Array>(f!, h.how), kind: cut<Uint8Array>(f!, h.kind) })), n = runs.reduce((a, r) => a + r.n, 0), o = { n, root: new Uint16Array(n), off: new Int16Array(n * 3), dir: new Int8Array(n * 3), how: new Uint8Array(n * 4), kind: new Uint8Array(n) };
  // Dealt out like cards: whatever share of them is drawn from far away is a thinner head of the same hair.
  const at = runs.map(() => 0); for (let i = 0; i < n; i++) { let k = 0, low = 2; runs.forEach((r, j) => { const u = r.n ? at[j] / r.n : 2; if (at[j] < r.n && u < low) { low = u; k = j; } }); const r = runs[k], q = at[k]++; o.root[i] = r.root[q]; o.kind[i] = r.kind[q]; for (let c = 0; c < 3; c++) { o.off[i * 3 + c] = r.off[q * 3 + c]; o.dir[i * 3 + c] = r.dir[q * 3 + c]; } for (let c = 0; c < 4; c++) o.how[i * 4 + c] = r.how[q * 4 + c]; }
  // nothing grows on a scar through an eyebrow
  const B = b.base; healed(b).slice(0, 2).forEach(([p, e], k) => { if (!((s.scars >> k) & 1)) return; for (let i = 0; i < n; i++) { if (o.kind[i] !== 2) continue; const v = b.S.of[o.root[i]] * 3, x = B[v] + (o.off[i * 3] / 32767) * 0.02, y = B[v + 1] + (o.off[i * 3 + 1] / 32767) * 0.02, dx = e[0] - p[0], dy = e[1] - p[1], t = Math.max(-0.4, Math.min(1.4, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy))); if (Math.hypot(x - p[0] - dx * t, y - p[1] - dy * t) < 0.0026) o.how[i * 4] = 0; } });
  return o;
}
/** Which garments he has on. */
export function wardrobe(s: CustomSpec, who?: Person): string[] { return [...(who ? ['shirt', 'trousers', 'shoes'] : [`gloves`, `shorts${s.shorts}`]), ...(s.knees & 1 ? ['kneeL'] : []), ...(s.knees & 2 ? ['kneeR'] : []), ...(s.ankles & 1 ? ['ankleL'] : []), ...(s.ankles & 2 ? ['ankleR'] : []), 'mouth', ...(s.hair === 12 ? ['bun0'] : s.hair === 11 ? ['bun1'] : [])]; }

const blank = new THREE.Texture();
/** Everything but his pictures. Quick enough to follow a slider. */
export function buildOwn(b: Kitbag, s: CustomSpec, grown: Grown, id: string, who?: Person): FighterAssets {
  const m = b.shape.build(s), k = s.height / 100 / NORMAL_M, on = wardrobe(s, who).map((n) => b.garments.get(n)!), nv = on.reduce((a, g) => a + g.v.length / 3, 0), nt = on.reduce((a, g) => a + g.tri.length, 0), kit = { v: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), bi: new Uint8Array(nv * 4), bw: new Uint8Array(nv * 4), mat: new Uint8Array(nv * 4), tri: new Uint32Array(nt) }, NP = b.S.raw.positions, hidden = new Uint8Array(NP), span: [number, number, number] = [0, 0, 0]; let o = 0, t = 0;
  for (const g of on) {
    const v = wear(g, b, m, k), n = v.length / 3; kit.v.set(v, o * 3); kit.uv.set(g.uv, o * 2); kit.bi.set(g.bi, o * 4); kit.bw.set(g.bw, o * 4); kit.mat.set(g.mat, o * 4); for (let i = 0; i < g.tri.length; i++) kit.tri[t + i] = g.tri[i] + o; if (g.skip) for (let i = 0; i < NP; i++) if (g.skip[i >> 3] & (128 >> (i & 7))) hidden[i] = 1;
    // waist, hem and fork have moved with the cloth
    if (g.part.span) g.part.span.forEach((y0, q) => { let a = 0, c = 0; for (let i = 0; i < n; i++) if (Math.abs(g.v[i * 3 + 1] - y0) < 0.004) { a += v[i * 3 + 1]; c++; } span[q] = c ? a / c : y0 * k; }); o += n; t += g.tri.length;
  }
  if (who) fitShirt(kit, m.pos.slice(), b.S, new Rig(b.S.raw, m.body));
  const quads = raw(b.S), drop = new Uint8Array(Math.ceil(quads / 8)); for (let q = 0; q < quads; q++) { let all = 1; for (const c of [0, 1, 2, 5]) all &= hidden[b.S.of[b.S.index[q * 6 + c]]]; if (all) drop[q >> 3] |= 128 >> (q & 7); }
  const a = assemble(b.S, id, { plain: !!who && !who.letters, rb: m.body, pos: m.pos, face: m.face, lift: m.lift, liftN: m.liftN, kit, eyes: eyeballs(m), hair: coat(s, b, grown), drop, strands: threads(s, b, grown), shorts: span }, { albedo: blank, masks: blank, relief: blank, kitMap: blank }, true), [, r, g, bl] = EYES[s.eyes];
  return { ...a, spec: s, who, iris: [r, g, bl], lids: 0.12 + 0.05 * Math.max(0, -s.eyeopen / 100) };
}
const cache = new Map<string, Promise<FighterAssets>>();
export function loadOwn(code: string): Promise<FighterAssets> {
  const old = cache.get(code); if (old) return old; const s = decodeCustom(code); if (typeof s === 'string') return Promise.reject(new Error(s));
  const p = loadKitbag().then(async (b) => buildOwn(b, s, await loadGrown(s, b.index), code)); if (cache.size > 7) cache.delete(cache.keys().next().value!); cache.set(code, p); p.catch(() => cache.delete(code)); return p;
}
/** His pictures, painted by this card. They belong to the mesh that gets them and go when it goes. */
export async function dress(gl: THREE.WebGLRenderer, a: FighterAssets): Promise<FighterAssets> { const s = a.spec!, [b] = await Promise.all([loadKitbag(), typeface(s)]), p = paintMan(gl, b, s, await loadGrown(s, b.index), isLite() || (a.who && !a.who.letters) ? 1024 : 2048, a.who, a.team); await p.made; return { ...a, ...pictures(p), release: () => p.dispose() }; }
export const pictures = (p: Paint): Pick<FighterAssets, 'albedo' | 'masks' | 'relief' | 'kitMap'> => ({ albedo: p.albedo, masks: p.masks, relief: p.relief, kitMap: p.kitMap });


/** The clothes of the people round the fight: a bag of their own, fetched with the first of them. */
let closet: Promise<{ sheet: ImageBitmap }> | null = null;
function openCloset(b: Kitbag): Promise<{ sheet: ImageBitmap }> {
  return (closet ??= Promise.all([bin('creator/crew.hkz').then((x) => gunzip(new Uint8Array(x))), texture('creator/crew.webp', false)]).then(([kit, t]) => { const parts = b.index.crew.parts, mine = rack({ kit: { parts } } as unknown as Index, (n, p) => sew(n, p, kit, b.shape, b.base)), old = b.garments; b.garments = { get: (n) => mine.get(n) ?? old.get(n) }; b.crewSheet = t.image as ImageBitmap; return { sheet: t.image as ImageBitmap }; }));
}
/** Somebody of crew.ts. `team` is the colour of the shirt when he has none of his own. */
export async function loadPerson(id: string, who: Person, team = 0x202227): Promise<FighterAssets> { const b = await loadKitbag(); await openCloset(b); return { ...buildOwn(b, who.spec, await loadGrown(who.spec, b.index), id, who), team }; }
