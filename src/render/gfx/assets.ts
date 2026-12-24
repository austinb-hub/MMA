/** Unpacks everything tools/assets baked; download.ts fetches it. One shared topology, so a fighter is 160 KB of shape plus two textures. */
import * as THREE from 'three';
import { weldSkin } from '../anim/solid';
import { codeOf } from '../../data/presets';
import type { Person } from '../../data/crew';
import type { CustomSpec } from '../../shared/custom';
import { type RawBodies, type RawBody, Rig } from '../body/rig';
import { ClipLibrary } from '../anim/clips';
import { fetchAsset } from './download';
import { isLite } from './lite';

export const REFEREE = 'referee';
export interface KitMeta { kv: number; kt: number; ev: number; et: number; hv: number; ht: number; drop: number; /** single hairs */ sn: number; /** heights of waist, hem and fork of the shorts, 0 without */ shorts: [number, number, number] }
export interface FighterAssets {
  id: string; rig: Rig; /** points of the skin */ points: number; body: THREE.BufferGeometry; kit: THREE.BufferGeometry; eyes: THREE.BufferGeometry; hair: THREE.BufferGeometry | null;
  albedo: THREE.Texture; relief: THREE.Texture; masks: THREE.Texture; kitMap: THREE.Texture;
  /** Skin vertex each hair vertex grows from. */ roots: Uint16Array | null;
  /** Single hairs over the shells: beard, brows, lashes, the edge of a haircut, a chest. One instance each. */ strands: THREE.InstancedBufferGeometry; strandRoots: Uint16Array; /** waist, hem, fork, metres */ shorts: [number, number, number];
  /** Made in the creator: his numbers. His pictures are then painted by the graphics card (`dress` in own.ts). */ spec?: CustomSpec; /** clothed, and in which colour */ who?: Person; team?: number; iris?: readonly [number, number, number]; lids?: number; /** gives the painted pictures back */ release?(): void;
}
const url = (p: string): string => `${import.meta.env.BASE_URL}assets/${p}`;

class Reader { o = 0; constructor(readonly b: ArrayBuffer) {}
  private cut(n: number): ArrayBuffer { const r = this.b.slice(this.o, this.o + n); this.o += n; return r; }
  f32(n: number): Float32Array { return new Float32Array(this.cut(n * 4)); } u32(n: number): Uint32Array { return new Uint32Array(this.cut(n * 4)); }
  u16(n: number): Uint16Array { return new Uint16Array(this.cut(n * 2)); } u8(n: number): Uint8Array { return new Uint8Array(this.cut(n)); } i8(n: number): Int8Array { return new Int8Array(this.cut(n)); } i16(n: number): Int16Array { return new Int16Array(this.cut(n * 2)); } }

export interface Shared { raw: RawBodies; index: Uint16Array; of: Uint16Array; uv: Uint16Array; bi: Uint8Array; bw: Uint8Array; kit: Record<string, KitMeta>; clips: ClipLibrary; detail: THREE.Texture }
export const bin = async (p: string): Promise<ArrayBuffer> => (await fetchAsset(url(p), p)).buffer as ArrayBuffer;
export const json = async <T>(p: string): Promise<T> => JSON.parse(new TextDecoder().decode(await fetchAsset(url(p), p))) as T;
let shared: Promise<Shared> | undefined;
const cache = new Map<string, Promise<FighterAssets>>();

export async function texture(p: string, srgb: boolean, repeat = false): Promise<THREE.Texture> {
  // ImageBitmap decodes off the main thread
  const blob = new Blob([(await fetchAsset(url(p), p)) as BlobPart], { type: 'image/webp' });
  // Older Firefox and Safari know createImageBitmap but not its options; there the picture is taken as the browser gives it.
  const img = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }).catch(() => createImageBitmap(blob)), t = new THREE.Texture(img);
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
export function loadShared(): Promise<Shared> {
  if (shared) return shared;
  const p = (shared = (async () => {
  const [raw, sh, kit, clips, detail] = await Promise.all([json<RawBodies>('bodies/bodies.json'), bin('bodies/shared.bin'), json<Record<string, KitMeta>>('kit/kit.json'), json<ConstructorParameters<typeof ClipLibrary>[0]>('motion/clips.json'), texture('skin/detail_n.webp', false, true)]);
  const r = new Reader(sh); return { raw, index: r.u16(raw.tris * 3), of: r.u16(raw.verts), uv: r.u16(raw.verts * 2), bi: r.u8(raw.verts * 4), bw: r.u8(raw.verts * 4), kit, clips: new ClipLibrary(clips), detail };
  })());
  // A failed download must not be remembered, or trying again could never work.
  p.catch(() => { if (shared === p) shared = undefined; });
  return p;
}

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
/** Direction of rising u along the skin per vertex, smoothed over the mesh, w = side of rising v. Relief lit from per-triangle derivatives shows every triangle where skin is squeezed. */
function tangents(pos: Float32Array, nor: Float32Array, uv: Uint16Array, index: ArrayLike<number>): Float32Array {
  const V = pos.length / 3, tu = new Float32Array(V * 3), tv = new Float32Array(V * 3), out = new Float32Array(V * 4);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], s = Math.sign(u1 * v2 - u2 * v1);
    for (let k = 0; k < 3; k++) { const e1 = pos[b * 3 + k] - pos[a * 3 + k], e2 = pos[c * 3 + k] - pos[a * 3 + k], x = (e1 * v2 - e2 * v1) * s, y = (e2 * u1 - e1 * u2) * s; for (const q of [a, b, c]) { tu[q * 3 + k] += x; tv[q * 3 + k] += y; } }
  }
  for (let i = 0; i < V; i++) {
    const o = i * 3, nx = nor[o], ny = nor[o + 1], nz = nor[o + 2], d = tu[o] * nx + tu[o + 1] * ny + tu[o + 2] * nz, x = tu[o] - nx * d, y = tu[o + 1] - ny * d, z = tu[o + 2] - nz * d, l = Math.hypot(x, y, z) || 1;
    out[i * 4] = x / l; out[i * 4 + 1] = y / l; out[i * 4 + 2] = z / l; out[i * 4 + 3] = (ny * z - nz * y) * tv[o] + (nz * x - nx * z) * tv[o + 1] + (nx * y - ny * x) * tv[o + 2] < 0 ? -1 : 1;
  } return out;
}
/**
 * How often the pore texture repeats, per piece of the atlas, so that one tile covers 48 mm of skin everywhere: the pieces are
 * drawn at very different scales, and pores three times too big on a forearm are what made it look like orange peel.
 */
function poreScale(pos: Float32Array, uv: Uint16Array, index: ArrayLike<number>): Float32Array {
  const V = pos.length / 3, up = Int32Array.from({ length: V }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let t = 0; t < index.length; t += 3) { const a = find(index[t]); up[find(index[t + 1])] = a; up[find(index[t + 2])] = find(a); }
  const A = new Float64Array(V), U = new Float64Array(V); for (let t = 0; t < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2], x1 = pos[b * 3] - pos[a * 3], y1 = pos[b * 3 + 1] - pos[a * 3 + 1], z1 = pos[b * 3 + 2] - pos[a * 3 + 2], x2 = pos[c * 3] - pos[a * 3], y2 = pos[c * 3 + 1] - pos[a * 3 + 1], z2 = pos[c * 3 + 2] - pos[a * 3 + 2], r = find(a);
    A[r] += Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2); U[r] += Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1])) / 65535 / 65535;
  } const o = new Float32Array(V); for (let i = 0; i < V; i++) { const r = find(i); o[i] = Math.round(Math.sqrt(A[r] / Math.max(1e-12, U[r])) / 0.048); } return o;
}
/** Which edges of the shared mesh get a point in the middle: those along which the skin curves so much that a straight line shows as a corner in the outline. The same for every man, so that sliders can move him without changing his mesh. */
interface Finer { edges: Uint16Array; /** for every triangle of the mesh, the new point on each side of it, or -1 */ mid: Int32Array }
let finer: Finer | null = null;
function finerOf(S: Shared, pos: Float32Array, nor: Float32Array): Finer {
  if (finer) return finer; const V = S.raw.verts, I = S.index, mid = new Int32Array(I.length).fill(-1), at = new Map<number, number>(), edges: number[] = [];
  for (let t = 0; t < I.length; t++) { const a = I[t], b = I[t - (t % 3) + ((t + 1) % 3)], k = Math.min(a, b) * 65536 + Math.max(a, b); let m = at.get(k); if (m === undefined) { const d = [0, 1, 2].map((c) => pos[b * 3 + c] - pos[a * 3 + c]), bend = Math.abs(d[0] * (nor[a * 3] - nor[b * 3]) + d[1] * (nor[a * 3 + 1] - nor[b * 3 + 1]) + d[2] * (nor[a * 3 + 2] - nor[b * 3 + 2])) / 8; m = bend > 0.00045 ? V + edges.length / 2 : -1; if (m >= 0) edges.push(Math.min(a, b), Math.max(a, b)); at.set(k, m); } mid[t] = m; }
  return (finer = { edges: Uint16Array.from(edges), mid });
}
/** The skin with those points put in, each lifted onto the curve its two neighbours describe. The points of the plain mesh stay where they are and come first. */
function refine(g: THREE.BufferGeometry, F: Finer, keepTri: (t: number) => boolean, S: Shared, flat: (v: number) => boolean): void {
  const V = S.raw.verts, n = F.edges.length / 2, E = F.edges; if (V + n > 65535) return; const P0 = g.attributes.position.array, N0 = g.attributes.normal.array;
  for (const name in g.attributes) {
    const A = g.attributes[name] as THREE.BufferAttribute, c = A.itemSize, old = A.array, o = new (old.constructor as new (n: number) => Float32Array)((V + n) * c); o.set(old as Float32Array); if (name === 'skI') continue;
    if (name === 'skW') { // at most four bones for the point between two, the strongest of both
      const B = g.attributes.skI.array, bo = new Uint8Array((V + n) * 4); bo.set(B as Uint8Array); for (let e = 0; e < n; e++) { const w = new Map<number, number>(); for (const v of [E[e * 2], E[e * 2 + 1]]) for (let k = 0; k < 4; k++) if (old[v * 4 + k]) w.set(B[v * 4 + k], (w.get(B[v * 4 + k]) ?? 0) + old[v * 4 + k]); const top = [...w].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0); let left = 255; top.forEach(([b, x], k) => { const q = k ? Math.round((x / sum) * 255) : 0; if (k) { bo[(V + e) * 4 + k] = b; o[(V + e) * 4 + k] = q; left -= q; } }); bo[(V + e) * 4] = top[0][0]; o[(V + e) * 4] = left; }
      g.setAttribute('skI', attr(bo, 4));
    } else for (let e = 0; e < n; e++) for (let k = 0; k < c; k++) { const a = old[E[e * 2] * c + k], b = old[E[e * 2 + 1] * c + k]; o[(V + e) * c + k] = name === 'aPt' ? 0 : A.normalized || name !== 'aTan' || k < 3 ? (a + b) / 2 : a; }
    if (name === 'position') for (let e = 0; e < n; e++) { if (flat(E[e * 2]) && flat(E[e * 2 + 1])) continue; /* hair stands on the plain mesh: skin lifted there would hide its roots */ const a = E[e * 2] * 3, b = E[e * 2 + 1] * 3, h = [0, 1, 2].map((k) => (P0[b + k] - P0[a + k]) / 2), da = h[0] * N0[a] + h[1] * N0[a + 1] + h[2] * N0[a + 2], db = -(h[0] * N0[b] + h[1] * N0[b + 1] + h[2] * N0[b + 2]); for (let k = 0; k < 3; k++) o[(V + e) * 3 + k] -= 0.36 * (da * N0[a + k] + db * N0[b + k]); }
    else if (name === 'normal') for (let e = V; e < V + n; e++) { const l = Math.hypot(o[e * 3], o[e * 3 + 1], o[e * 3 + 2]) || 1; for (let k = 0; k < 3; k++) o[e * 3 + k] /= l; }
    g.setAttribute(name, attr(o, c, A.normalized));
  }
  const pt = new Uint16Array((V + n) * 2); for (let i = 0; i < V; i++) pt[i * 2] = S.of[i]; for (let e = 0; e < n; e++) { pt[(V + e) * 2] = S.of[E[e * 2]]; pt[(V + e) * 2 + 1] = S.of[E[e * 2 + 1]] + 1; } g.setAttribute('aPt', attr(pt, 2));
  const out: number[] = [], I = S.index; for (let t = 0; t < I.length; t += 3) { if (!keepTri(t / 3)) continue; const p = [I[t], I[t + 1], I[t + 2]], m = [F.mid[t], F.mid[t + 1], F.mid[t + 2]], k = m.filter((x) => x >= 0).length;
    if (!k) out.push(...p); else if (k === 3) out.push(p[0], m[0], m[2], m[0], p[1], m[1], m[2], m[1], p[2], m[0], m[1], m[2]);
    else if (k === 1) { const s = m.findIndex((x) => x >= 0), a = p[s], b = p[(s + 1) % 3], c = p[(s + 2) % 3]; out.push(a, m[s], c, m[s], b, c); }
    else { const s = m.findIndex((x) => x < 0), a = p[s], b = p[(s + 1) % 3], c = p[(s + 2) % 3], x = m[(s + 1) % 3], y = m[(s + 2) % 3]; out.push(x, c, y, a, b, x, a, x, y); } }
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from(out), 1));
}
const attr = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.BufferAttribute => new THREE.BufferAttribute(a as unknown as Float32Array, n, norm);
const bones = (g: THREE.BufferGeometry, bi: Uint8Array, bw: Uint8Array): void => { g.setAttribute('skI', attr(bi, 4)); g.setAttribute('skW', attr(bw, 4, true)); };
const big = new THREE.Sphere(new THREE.Vector3(), 50);

/** What makes one man, unpacked from his files or built from his numbers (own.ts), before it becomes geometry. Lengths in metres. */
export interface Parts {
  rb: RawBody; /** per skin point: place, six expressions, fold of the raised armpit and its normals */ pos: Float32Array; face: Int8Array; lift: Int8Array; liftN: Int8Array;
  kit: { v: Float32Array; uv: Float32Array; bi: Uint8Array; bw: Uint8Array; mat: Uint8Array; tri: ArrayLike<number> & ArrayBufferView; n?: Float32Array };
  eyes: { v: Float32Array; uv: Float32Array; tri: Uint32Array; right: ArrayLike<number> };
  hair: { v: Float32Array; n: Float32Array; uv: Float32Array; /** length, kind, place in the atlas */ len: Float32Array; bi: Uint8Array; bw: Uint8Array; tri: Uint32Array; /** drawn skin vertex each grows from, when known */ roots?: Uint16Array } | null;
  /** quads of skin that cloth always covers, one bit each */ drop: Uint8Array;
  strands: { n: number; root: Uint16Array; off: Int16Array; dir: Int8Array; how: Uint8Array; kind: Uint8Array }; shorts: [number, number, number];
}
type Pictures = Pick<FighterAssets, 'albedo' | 'masks' | 'relief' | 'kitMap'>;
const MOODS = ['mLid', 'mBrow', 'mLip', 'mPain', 'mRaise', 'mBlow'];
const four = (a: Int8Array, S: Shared, V: number, stride: number, at: number): Int8Array => { const o = new Int8Array(V * 4); for (let i = 0; i < V; i++) { const s = S.of[i] * stride + at; o[i * 4] = a[s]; o[i * 4 + 1] = a[s + 1]; o[i * 4 + 2] = a[s + 2]; } return o; };
/** The point of the skin nearest to each of `v`. */
function nearSkin(skin: ArrayLike<number>, n: number, v: ArrayLike<number>): Uint16Array {
  const C = 0.03, at = new Map<number, number[]>(), key = (x: number, y: number, z: number): number => (x + 200) * 160000 + (y + 200) * 400 + z + 200, f = (x: number): number => Math.floor(x / C); for (let i = 0; i < n; i++) { const k = key(f(skin[i * 3]), f(skin[i * 3 + 1]), f(skin[i * 3 + 2])), l = at.get(k); if (l) l.push(i); else at.set(k, [i]); }
  const o = new Uint16Array(v.length / 3); for (let i = 0; i < o.length; i++) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; let best = 1e9; for (let R = 1; R < 6 && best > (R - 1) * (R - 1) * C * C; R++) for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) for (let c = -R; c <= R; c++) { if (R > 1 && Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) < R) continue; for (const p of at.get(key(f(x) + a, f(y) + b, f(z) + c)) ?? []) { const d = (skin[p * 3] - x) ** 2 + (skin[p * 3 + 1] - y) ** 2 + (skin[p * 3 + 2] - z) ** 2; if (d < best) { best = d; o[i] = p; } } } } return o;
}
/** How often the pores repeat depends on how the atlas is cut, hardly on the man. Worked out once and kept. */
let pores: Float32Array | null = null;

export function assemble(S: Shared, id: string, p: Parts, tex: Pictures, keepPores = false): FighterAssets {
  const V = S.raw.verts, rb = p.rb, pos = new Float32Array(V * 3), lift = four(p.lift, S, V, 3, 0), liftN = four(p.liftN, S, V, 3, 0), face = MOODS.map((_, e) => four(p.face, S, V, 18, e * 3)); for (let i = 0; i < V; i++) { const s = S.of[i] * 3; pos[i * 3] = p.pos[s]; pos[i * 3 + 1] = p.pos[s + 1]; pos[i * 3 + 2] = p.pos[s + 2]; }
  let gone = 0; const quads = raw(S), drop = p.drop; for (let f = 0; f < quads; f++) if (drop[f >> 3] & (128 >> (f & 7))) gone++; const keep = new Uint16Array((quads - gone) * 6); let o = 0;
  for (let f = 0; f < quads; f++) if (!(drop[f >> 3] & (128 >> (f & 7)))) for (const t of [f * 2, f * 2 + 1]) for (let c = 0; c < 3; c++) keep[o++] = S.index[t * 3 + c];
  const body = new THREE.BufferGeometry(); body.setAttribute('position', attr(pos, 3)); const nor = weldedNormals(pos, S.index, S.of), skinN = p.hair?.roots ? nor.slice() : nor; tuck(pos, nor, S, p.shorts); body.setAttribute('normal', attr(nor, 3)); const tan = tangents(pos, nor, S.uv, S.index), rep = keepPores ? (pores ??= poreScale(pos, S.uv, S.index)) : poreScale(pos, S.uv, S.index); for (let i = 0; i < V; i++) tan[i * 4 + 3] *= rep[i]; /* the sign is the side, the size is how often pores repeat */ body.setAttribute('aTan', attr(tan, 4)); body.setAttribute('uv', attr(S.uv, 2, true)); body.setAttribute('mLift', attr(lift, 4, true)); body.setAttribute('mLiftN', attr(liftN, 4, true)); bones(body, S.bi, S.bw); MOODS.forEach((n, i) => body.setAttribute(n, attr(face[i], 4, true))); body.setIndex(new THREE.BufferAttribute(keep, 1)); body.boundingSphere = big;
  const { n: sn, root: sr, off: so, dir: sd, how: sh, kind: sk } = p.strands, iRoot = new Float32Array(sn * 4), iDir = new Float32Array(sn * 4), iHow = new Float32Array(sn * 4), iN = new Float32Array(sn * 3), sbi = new Uint8Array(sn * 4), sbw = new Uint8Array(sn * 4), strands = new THREE.InstancedBufferGeometry();
  for (let i = 0; i < sn; i++) { const v = sr[i]; for (let c = 0; c < 3; c++) { iRoot[i * 4 + c] = pos[v * 3 + c] + (so[i * 3 + c] / 32767) * 0.02; iDir[i * 4 + c] = sd[i * 3 + c] / 127; iN[i * 3 + c] = nor[v * 3 + c]; } iRoot[i * 4 + 3] = (sh[i * 4] / 255) * 0.05; iDir[i * 4 + 3] = (sh[i * 4 + 3] / 255) * 1.6; iHow[i * 4] = (sh[i * 4 + 1] / 255) * 0.0004; iHow[i * 4 + 1] = (sh[i * 4 + 2] / 255) * 1.2; iHow[i * 4 + 2] = sk[i]; iHow[i * 4 + 3] = ((i * 0.618034) % 1); for (let c = 0; c < 4; c++) { sbi[i * 4 + c] = S.bi[v * 4 + c]; sbw[i * 4 + c] = S.bw[v * 4 + c]; } }
  const inst = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(a as unknown as Float32Array, n, norm); strands.setAttribute('position', attr(new Float32Array([-1, 0, 0, 1, 0, 0, -0.8, 0.5, 0, 0.8, 0.5, 0, 0, 1, 0]), 3)); strands.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]); strands.setAttribute('normal', inst(iN, 3)); strands.setAttribute('iRoot', inst(iRoot, 4)); strands.setAttribute('iDir', inst(iDir, 4)); strands.setAttribute('iHow', inst(iHow, 4)); strands.setAttribute('skI', inst(sbi, 4)); strands.setAttribute('skW', inst(sbw, 4, true));
  MOODS.forEach((n, e) => { const o = new Int8Array(sn * 4); for (let i = 0; i < sn; i++) for (let c = 0; c < 3; c++) o[i * 4 + c] = face[e][sr[i] * 4 + c]; strands.setAttribute(n, inst(o, 4, true)); }); strands.instanceCount = sn; strands.boundingSphere = big;
  let hair: THREE.BufferGeometry | null = null, roots: Uint16Array | null = null; const H = p.hair;
  if (H) {
    const hv = H.v.length / 3; hair = new THREE.InstancedBufferGeometry(); roots = H.roots ?? null;
    if (roots) for (let i = 0; i < hv; i++) for (let c = 0; c < 3; c++) { H.v[i * 3 + c] = pos[roots[i] * 3 + c]; H.n[i * 3 + c] = skinN[roots[i] * 3 + c]; }
    else { // hair grows out of skin vertices: knowing which, whiskers can follow the lips and a swelling
      const at = new Map<number, number>(); for (let i = 0; i < V; i++) at.set(S.uv[i * 2] * 65536 + S.uv[i * 2 + 1], i); roots = new Uint16Array(hv); for (let i = 0; i < hv; i++) { const u = Math.round(H.len[i * 4 + 2] * 65535), v = Math.round(H.len[i * 4 + 3] * 65535); let r: number | undefined; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if ((r = at.get((u + a) * 65536 + v + b)) !== undefined) break; /* one side was rounded from a shorter number */ if (r === undefined) throw new Error(`${id}: hair ${i} grows from no skin`); roots[i] = r; }
    }
    hair.setAttribute('position', attr(H.v, 3)); hair.setAttribute('normal', attr(H.n, 3)); hair.setAttribute('uv', attr(H.uv, 2)); hair.setAttribute('hairLen', attr(H.len, 4)); bones(hair, H.bi, H.bw); hair.setIndex(new THREE.BufferAttribute(H.tri, 1)); hair.boundingSphere = big;
    MOODS.forEach((n, e) => { const o = new Int8Array(hv * 4); for (let i = 0; i < hv; i++) for (let c = 0; c < 3; c++) o[i * 4 + c] = face[e][roots![i] * 4 + c]; hair!.setAttribute(n, attr(o, 4, true)); });
  }
  const K = p.kit, kn = K.v.length / 3, km = K.mat, kin = S.raw.bones.map((q) => (/^(hand|f\d\d)L$|^farmT?L$/.test(q.name) ? 1 : /^(hand|f\d\d)R$|^farmT?R$/.test(q.name) ? 2 : /^(shin|foot|toe)/.test(q.name) ? 4 : 3)); for (let i = 0; i < kn; i++) km[i * 4 + 3] += kin[K.bi[i * 4]] * 50; // which garment this is: left glove, right glove, shorts, sleeve; the rest under fifty is how loosely it hangs
  const kit = new THREE.BufferGeometry(); kit.setAttribute('position', attr(K.v, 3)); kit.setAttribute('normal', attr(K.n ?? weldedNormals(K.v, K.tri, weld(K.v)), 3)); kit.setAttribute('uv', attr(K.uv, 2)); kit.setAttribute('mat2p', attr(km, 4, true)); bones(kit, K.bi, K.bw); kit.setIndex(new THREE.BufferAttribute(K.tri as Uint32Array, 1)); kit.boundingSphere = big;
  const E = p.eyes, en = E.v.length / 3, eyes = new THREE.BufferGeometry(), rig = new Rig(S.raw, rb), skinOf = p.pos, eb = new Uint8Array(en * 4), ew = new Uint8Array(en * 4); for (let i = 0; i < en; i++) { eb[i * 4] = rig.id[E.right[i] ? 'eyeR' : 'eyeL']; ew[i * 4] = 255; }
  eyes.setAttribute('position', attr(E.v, 3)); eyes.setAttribute('normal', attr(weldedNormals(E.v, E.tri), 3)); eyes.setAttribute('uv', attr(E.uv, 2)); bones(eyes, eb, ew); eyes.setIndex(new THREE.BufferAttribute(E.tri, 1)); eyes.boundingSphere = big;
  // every corner of every mesh knows which point of the skin it goes with: that is how it hears where the other man presses (anim/dent.ts)
  const pt = (n: number, of: (i: number) => number): Uint16Array => Uint16Array.from({ length: n }, (_, i) => of(i)), NP = S.raw.positions, thick = new Float32Array(NP), worn = nearSkin(skinOf, NP, K.v); body.setAttribute('aPt', attr(pt(V, (i) => S.of[i]), 1)); kit.setAttribute('aPt', attr(worn, 1)); if (hair) hair.setAttribute('aPt', attr(pt(roots!.length, (i) => S.of[roots![i]]), 1)); strands.setAttribute('aPt', inst(pt(sn, (i) => S.of[sr[i]]), 1));
  const hairy = new Set(roots ?? []); if (!isLite()) refine(body, finerOf(S, pos, nor), (t) => !(drop[(t >> 1) >> 3] & (128 >> ((t >> 1) & 7))), S, (v) => hairy.has(v));
  { const ball = [0, 1].map((side) => { const c = [0, 0, 0]; let n = 0; for (let i = 0; i < en; i++) if (!!E.right[i] === !!side) { n++; for (let k = 0; k < 3; k++) c[k] += E.v[i * 3 + k]; } return nearSkin(skinOf, NP, Float32Array.from(c, (q) => q / Math.max(1, n)))[0]; }); eyes.setAttribute('aPt', attr(pt(en, (i) => ball[E.right[i] ? 1 : 0]), 1)); }
  for (let i = 0; i < kn; i++) { const v = worn[i], d = Math.hypot(K.v[i * 3] - skinOf[v * 3], K.v[i * 3 + 1] - skinOf[v * 3 + 1], K.v[i * 3 + 2] - skinOf[v * 3 + 2]), glove = kin[K.bi[i * 4]] < 3; if (km[i * 4 + 2] < 128) thick[v] = Math.max(thick[v], Math.min(d, glove ? 0.022 : 0.01)); }
  rig.skin = () => ({ pos: skinOf, ...weldSkin(S), thick });
  return { id, rig, points: NP, body, kit, eyes, hair, roots, strands, strandRoots: sr, shorts: p.shorts, ...tex };
}
/** The inside of each leg borrows a strip 18 wide from the front of the left one, letters and all, and the right leg then has the left one's colour. The plain cloth next to it, on its own side, is what is really there. */
export function insideLegs(v: Float32Array, uv: Float32Array, tri: Uint16Array | Uint32Array): void {
  const inner = new Set<number>(), U = (p: number): number => uv[p * 2] * 1024; for (let t = 0; t < tri.length; t += 3) { const a = U(tri[t]), b = U(tri[t + 1]), c = U(tri[t + 2]), lo = Math.min(a, b, c), hi = Math.max(a, b, c); if (lo > 195.5 && hi < 214.5 && hi - lo < 3) inner.add(tri[t]).add(tri[t + 1]).add(tri[t + 2]); }
  for (const p of inner) uv[p * 2] = (160 + (v[p * 3] < 0 ? -1 : 1) * (U(p) - 188)) / 1024;
}
export function loadFighter(id: string): Promise<FighterAssets> {
  let p = cache.get(id); if (p) return p;
  p = (async () => {
    const [S, b, k, albedo, masks, relief, kitMap] = await Promise.all([loadShared(), bin(`bodies/${id}.bin`), bin(`kit/${id}.bin`), texture(`skin/${id}_a.webp`, true), texture(`skin/${id}_m.webp`, false), texture(`skin/${id}_n.webp`, false), texture(`kit/${id}_k.webp`, true)]);
    const rb = S.raw.bodies[id], NP = S.raw.positions, r = new Reader(b), q = r.u16(NP * 3), face = r.i8(NP * 18), lift = r.i8(NP * 3), liftN = r.i8(NP * 3), pos = new Float32Array(NP * 3); for (let i = 0; i < NP * 3; i++) pos[i] = rb.lo[i % 3] + (q[i] / 65535) * (rb.hi[i % 3] - rb.lo[i % 3]);
    const M = S.kit[id], R = new Reader(k), kit = { v: R.f32(M.kv * 3), uv: R.f32(M.kv * 2), bi: R.u8(M.kv * 4), bw: R.u8(M.kv * 4), mat: R.u8(M.kv * 4), tri: R.u32(M.kt * 3) }, eyes = { v: R.f32(M.ev * 3), uv: R.f32(M.ev * 2), tri: R.u32(M.et * 3), right: R.u32(M.ev) };
    if (id === 'referee') fitShirt(kit, pos, S, new Rig(S.raw, rb)); else insideLegs(kit.v, kit.uv, kit.tri); const hair = M.hv ? { v: R.f32(M.hv * 3), n: R.f32(M.hv * 3), uv: R.f32(M.hv * 2), len: R.f32(M.hv * 4), bi: R.u8(M.hv * 4), bw: R.u8(M.hv * 4), tri: R.u32(M.ht * 3) } : null, drop = R.u8(Math.ceil(raw(S) / 8)), sn = M.sn, strands = { n: sn, root: R.u16(sn), off: R.i16(sn * 3), dir: R.i8(sn * 3), how: R.u8(sn * 4), kind: R.u8(sn) };
    return assemble(S, id, { rb, pos, face, lift, liftN, kit, eyes, hair, drop, strands, shorts: M.shorts }, { albedo, masks, relief, kitMap });
  })();
  cache.set(id, p); p.catch(() => cache.delete(id)); return p;
}
/** Anybody who stands in ROSTER, built from his numbers; the parts for that are fetched the first time. */
export const loadMan = async (i: number): Promise<FighterAssets> => (await import('./own')).loadOwn(codeOf(i));
/**
 * The referee's shirt was cut with his arms held out. When they hang, dual quaternions blow the shoulder up like a balloon, so its cap is taken in
 * beforehand; and what the shirt covers of shoulders and neck lies deeper, or it comes through beside the collar.
 */
export function fitShirt(kit: { v: Float32Array; bi: Uint8Array; bw: Uint8Array }, skin: Float32Array, S: Shared, rig: Rig): void {
  const step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, J = (n: string): number[] => [0, 1, 2].map((c) => rig.rest[rig.id[n] * 3 + c]), neck = J('neck'), sh = [J('uarmL'), J('uarmR')], el = [J('farmL'), J('farmR')];
  for (let i = 0; i < kit.v.length / 3; i++) {
    const p = [kit.v[i * 3], kit.v[i * 3 + 1], kit.v[i * 3 + 2]], s = p[0] > 0 ? 0 : 1, a = sh[s], d = [0, 1, 2].map((c) => el[s][c] - a[c]), L = Math.hypot(d[0], d[1], d[2]), t = [0, 1, 2].reduce((m, c) => m + ((p[c] - a[c]) * d[c]) / L, 0); if (p[1] < a[1] - 0.32 || t > L * 0.95) continue;
    const q = [0, 1, 2].map((c) => p[c] - a[c] - (d[c] / L) * t), far = Math.hypot(q[0], q[1], q[2]), w = step(-0.075, 0.0, t) * (1 - 0.45 * step(0.09, 0.22, t)) * step(0.17, 0.12, far); if (w <= 0) continue; for (let c = 0; c < 3; c++) kit.v[i * 3 + c] -= q[c] * 0.2 * w;
  }
  const own = S.raw.bones.map((b) => /^(upper|chest|clav|uarm|spine)/.test(b.name)), seen = new Uint8Array(skin.length / 3); // towards the middle of him
  for (let v = 0; v < S.raw.verts; v++) { const i = S.of[v]; if (seen[i]) continue; seen[i] = 1; let w = 0; for (let c = 0; c < 4; c++) if (own[S.bi[v * 4 + c]]) w += S.bw[v * 4 + c] / 255; const x = skin[i * 3], y = skin[i * 3 + 1], z = skin[i * 3 + 2] - neck[2] + 0.01, k = 0.02 * Math.min(1, w * 1.6) * step(neck[1] + 0.05, neck[1] + 0.015, y) * step(neck[1] - 0.35, neck[1] - 0.2, y), l = Math.hypot(x, z) || 1; if (k > 0) { skin[i * 3] -= (x / l) * k * 0.6; skin[i * 3 + 2] -= (z / l) * k * 0.6; skin[i * 3 + 1] -= k; } }
}
/** Skin under the shorts lies 14 mm deeper than it is, right up to each edge, where the band presses into him: what the cloth hides cannot come through it when a hip folds. */
function tuck(pos: Float32Array, nor: Float32Array, S: Shared, [waist, hem]: readonly number[]): void {
  if (!waist) return; const own = S.raw.bones.map((b) => /^(hips|spine|glute|thigh|shin)/.test(b.name)), step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < S.raw.verts; i++) { let w = 0; for (let c = 0; c < 4; c++) if (own[S.bi[i * 4 + c]]) w += S.bw[i * 4 + c] / 255; const y = pos[i * 3 + 1], k = 0.014 * w * step(hem - 0.004, hem + 0.006, y) * step(waist + 0.007, waist - 0.004, y); if (k > 0) for (let c = 0; c < 3; c++) pos[i * 3 + c] -= nor[i * 3 + c] * k; }
}
export const raw = (S: Shared): number => S.raw.tris / 2;
