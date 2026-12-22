/** Unpacks everything tools/assets baked; download.ts fetches it. One shared topology, so a fighter is 160 KB of shape plus two textures. */
import * as THREE from 'three';
import { ROSTER } from '../../data/roster';
import { type RawBodies, Rig } from '../body/rig';
import { ClipLibrary } from '../anim/clips';
import { fetchAsset } from './download';

export const REFEREE = 'referee';
export interface KitMeta { kv: number; kt: number; ev: number; et: number; hv: number; ht: number; drop: number; /** single hairs */ sn: number; /** heights of waist, hem and fork of the shorts, 0 without */ shorts: [number, number, number] }
export interface FighterAssets {
  id: string; rig: Rig; body: THREE.BufferGeometry; kit: THREE.BufferGeometry; eyes: THREE.BufferGeometry; hair: THREE.BufferGeometry | null;
  albedo: THREE.Texture; relief: THREE.Texture; masks: THREE.Texture; kitMap: THREE.Texture;
  /** Skin vertex each hair vertex grows from. */ roots: Uint16Array | null;
  /** Single hairs over the shells: beard, brows, lashes, the edge of a haircut, a chest. One instance each. */ strands: THREE.InstancedBufferGeometry; strandRoots: Uint16Array; /** waist, hem, fork, metres */ shorts: [number, number, number];
}
const url = (p: string): string => `${import.meta.env.BASE_URL}assets/${p}`;

class Reader { o = 0; constructor(readonly b: ArrayBuffer) {}
  private cut(n: number): ArrayBuffer { const r = this.b.slice(this.o, this.o + n); this.o += n; return r; }
  f32(n: number): Float32Array { return new Float32Array(this.cut(n * 4)); } u32(n: number): Uint32Array { return new Uint32Array(this.cut(n * 4)); }
  u16(n: number): Uint16Array { return new Uint16Array(this.cut(n * 2)); } u8(n: number): Uint8Array { return new Uint8Array(this.cut(n)); } i8(n: number): Int8Array { return new Int8Array(this.cut(n)); } i16(n: number): Int16Array { return new Int16Array(this.cut(n * 2)); } }

interface Shared { raw: RawBodies; index: Uint16Array; of: Uint16Array; uv: Uint16Array; bi: Uint8Array; bw: Uint8Array; kit: Record<string, KitMeta>; clips: ClipLibrary; detail: THREE.Texture }
const bin = async (p: string): Promise<ArrayBuffer> => (await fetchAsset(url(p), p)).buffer as ArrayBuffer;
const json = async <T>(p: string): Promise<T> => JSON.parse(new TextDecoder().decode(await fetchAsset(url(p), p))) as T;
let shared: Promise<Shared> | undefined;
const cache = new Map<string, Promise<FighterAssets>>();

async function texture(p: string, srgb: boolean, repeat = false): Promise<THREE.Texture> {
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
const attr = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.BufferAttribute => new THREE.BufferAttribute(a as unknown as Float32Array, n, norm);
const bones = (g: THREE.BufferGeometry, bi: Uint8Array, bw: Uint8Array): void => { g.setAttribute('skI', attr(bi, 4)); g.setAttribute('skW', attr(bw, 4, true)); };
const big = new THREE.Sphere(new THREE.Vector3(), 50);

export function loadFighter(id: string): Promise<FighterAssets> {
  let p = cache.get(id); if (p) return p;
  p = (async () => {
    const [S, b, k, albedo, masks, relief, kitMap] = await Promise.all([loadShared(), bin(`bodies/${id}.bin`), bin(`kit/${id}.bin`), texture(`skin/${id}_a.webp`, true), texture(`skin/${id}_m.webp`, false), texture(`skin/${id}_n.webp`, false), texture(`kit/${id}_k.webp`, true)]);
    const rb = S.raw.bodies[id], V = S.raw.verts, NP = S.raw.positions, r = new Reader(b), q = r.u16(NP * 3), ex = r.i8(NP * 18), up = r.i8(NP * 3), upN = r.i8(NP * 3), lift = new Int8Array(V * 4), liftN = new Int8Array(V * 4), pos = new Float32Array(V * 3), face = [0, 1, 2, 3, 4, 5].map(() => new Int8Array(V * 4));
    for (let i = 0; i < V; i++) { const s = S.of[i]; for (let c = 0; c < 3; c++) { lift[i * 4 + c] = up[s * 3 + c]; liftN[i * 4 + c] = upN[s * 3 + c]; pos[i * 3 + c] = rb.lo[c] + (q[s * 3 + c] / 65535) * (rb.hi[c] - rb.lo[c]); for (let e = 0; e < 6; e++) face[e][i * 4 + c] = ex[s * 18 + e * 3 + c]; } }
    const M = S.kit[id], R = new Reader(k), kv = R.f32(M.kv * 3), kuv = R.f32(M.kv * 2), kbi = R.u8(M.kv * 4), kbw = R.u8(M.kv * 4), km = R.u8(M.kv * 4), kt = R.u32(M.kt * 3), ev = R.f32(M.ev * 3), euv = R.f32(M.ev * 2), et = R.u32(M.et * 3), es = R.u32(M.ev);
    let hair: THREE.BufferGeometry | null = null, grown: Float32Array | null = null;
    if (M.hv) { const hv = R.f32(M.hv * 3), hn = R.f32(M.hv * 3), hu = R.f32(M.hv * 2), hl = R.f32(M.hv * 4), hi = R.u8(M.hv * 4), hw = R.u8(M.hv * 4), ht = R.u32(M.ht * 3), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', attr(hv, 3)); g.setAttribute('normal', attr(hn, 3)); g.setAttribute('uv', attr(hu, 2)); g.setAttribute('hairLen', attr(hl, 4)); bones(g, hi, hw); g.setIndex(new THREE.BufferAttribute(ht, 1)); g.boundingSphere = big; hair = g; grown = hl; }
    const drop = R.u8(Math.ceil(raw(S) / 8)), quads = raw(S), keep = new Uint16Array((quads - M.drop) * 6); let o = 0;
    for (let f = 0; f < quads; f++) if (!(drop[f >> 3] & (128 >> (f & 7)))) for (const t of [f * 2, f * 2 + 1]) for (let c = 0; c < 3; c++) keep[o++] = S.index[t * 3 + c];
    const body = new THREE.BufferGeometry(); body.setAttribute('position', attr(pos, 3)); const nor = weldedNormals(pos, S.index, S.of); tuck(pos, nor, S, M.shorts); body.setAttribute('normal', attr(nor, 3)); const tan = tangents(pos, nor, S.uv, S.index), rep = poreScale(pos, S.uv, S.index); for (let i = 0; i < V; i++) tan[i * 4 + 3] *= rep[i]; /* the sign is the side, the size is how often pores repeat */ body.setAttribute('aTan', attr(tan, 4)); body.setAttribute('uv', attr(S.uv, 2, true)); body.setAttribute('mLift', attr(lift, 4, true)); body.setAttribute('mLiftN', attr(liftN, 4, true)); bones(body, S.bi, S.bw); ['mLid', 'mBrow', 'mLip', 'mPain', 'mRaise', 'mBlow'].forEach((n, i) => body.setAttribute(n, attr(face[i], 4, true))); body.setIndex(new THREE.BufferAttribute(keep, 1)); body.boundingSphere = big;
    const sn = M.sn, sr = R.u16(sn), so = R.i16(sn * 3), sd = R.i8(sn * 3), sh = R.u8(sn * 4), sk = R.u8(sn), iRoot = new Float32Array(sn * 4), iDir = new Float32Array(sn * 4), iHow = new Float32Array(sn * 4), iN = new Float32Array(sn * 3), sbi = new Uint8Array(sn * 4), sbw = new Uint8Array(sn * 4), strands = new THREE.InstancedBufferGeometry();
    for (let i = 0; i < sn; i++) { const v = sr[i]; for (let c = 0; c < 3; c++) { iRoot[i * 4 + c] = pos[v * 3 + c] + (so[i * 3 + c] / 32767) * 0.02; iDir[i * 4 + c] = sd[i * 3 + c] / 127; iN[i * 3 + c] = nor[v * 3 + c]; } iRoot[i * 4 + 3] = (sh[i * 4] / 255) * 0.05; iDir[i * 4 + 3] = (sh[i * 4 + 3] / 255) * 1.6; iHow[i * 4] = (sh[i * 4 + 1] / 255) * 0.0004; iHow[i * 4 + 1] = (sh[i * 4 + 2] / 255) * 1.2; iHow[i * 4 + 2] = sk[i]; iHow[i * 4 + 3] = ((i * 0.618034) % 1); for (let c = 0; c < 4; c++) { sbi[i * 4 + c] = S.bi[v * 4 + c]; sbw[i * 4 + c] = S.bw[v * 4 + c]; } }
    const inst = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(a as unknown as Float32Array, n, norm); strands.setAttribute('position', attr(new Float32Array([-1, 0, 0, 1, 0, 0, -0.8, 0.5, 0, 0.8, 0.5, 0, 0, 1, 0]), 3)); strands.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]); strands.setAttribute('normal', inst(iN, 3)); strands.setAttribute('iRoot', inst(iRoot, 4)); strands.setAttribute('iDir', inst(iDir, 4)); strands.setAttribute('iHow', inst(iHow, 4)); strands.setAttribute('skI', inst(sbi, 4)); strands.setAttribute('skW', inst(sbw, 4, true));
    ['mLid', 'mBrow', 'mLip', 'mPain', 'mRaise', 'mBlow'].forEach((n, e) => { const o = new Int8Array(sn * 4); for (let i = 0; i < sn; i++) for (let c = 0; c < 3; c++) o[i * 4 + c] = face[e][sr[i] * 4 + c]; strands.setAttribute(n, inst(o, 4, true)); }); strands.instanceCount = sn; strands.boundingSphere = big;
    let roots: Uint16Array | null = null;
    if (hair && grown) { // hair grows out of skin vertices: knowing which, whiskers can follow the lips and a swelling
      const at = new Map<number, number>(); for (let i = 0; i < V; i++) at.set(S.uv[i * 2] * 65536 + S.uv[i * 2 + 1], i); roots = new Uint16Array(M.hv); for (let i = 0; i < M.hv; i++) { const u = Math.round(grown[i * 4 + 2] * 65535), v = Math.round(grown[i * 4 + 3] * 65535); let r: number | undefined; for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if ((r = at.get((u + a) * 65536 + v + b)) !== undefined) break; /* one side was rounded from a shorter number */ if (r === undefined) throw new Error(`${id}: hair ${i} grows from no skin`); roots[i] = r; }
      ['mLid', 'mBrow', 'mLip', 'mPain', 'mRaise', 'mBlow'].forEach((n, e) => { const o = new Int8Array(M.hv * 4); for (let i = 0; i < M.hv; i++) for (let c = 0; c < 3; c++) o[i * 4 + c] = face[e][roots![i] * 4 + c]; hair!.setAttribute(n, attr(o, 4, true)); });
    }
    const kin = S.raw.bones.map((q) => (/^(hand|f\d\d)L$|^farmT?L$/.test(q.name) ? 1 : /^(hand|f\d\d)R$|^farmT?R$/.test(q.name) ? 2 : /^(shin|foot|toe)/.test(q.name) ? 4 : 3)); for (let i = 0; i < M.kv; i++) km[i * 4 + 3] += kin[kbi[i * 4]] * 50; // which garment this is: left glove, right glove, shorts, sleeve; the rest under fifty is how loosely it hangs
    const kit = new THREE.BufferGeometry(); kit.setAttribute('position', attr(kv, 3)); kit.setAttribute('normal', attr(weldedNormals(kv, kt, weld(kv)), 3)); kit.setAttribute('uv', attr(kuv, 2)); kit.setAttribute('mat2p', attr(km, 4, true)); bones(kit, kbi, kbw); kit.setIndex(new THREE.BufferAttribute(kt, 1)); kit.boundingSphere = big;
    const eyes = new THREE.BufferGeometry(), rig = new Rig(S.raw, rb), eb = new Uint8Array(M.ev * 4), ew = new Uint8Array(M.ev * 4); for (let i = 0; i < M.ev; i++) { eb[i * 4] = rig.id[es[i] ? 'eyeR' : 'eyeL']; ew[i * 4] = 255; }
    eyes.setAttribute('position', attr(ev, 3)); eyes.setAttribute('normal', attr(weldedNormals(ev, et), 3)); eyes.setAttribute('uv', attr(euv, 2)); bones(eyes, eb, ew); eyes.setIndex(new THREE.BufferAttribute(et, 1)); eyes.boundingSphere = big;
    return { id, rig, body, kit, eyes, hair, albedo, masks, relief, kitMap, roots, strands, strandRoots: sr, shorts: M.shorts };
  })();
  cache.set(id, p); p.catch(() => cache.delete(id)); return p;
}
/** Skin under the shorts lies 14 mm deeper than it is, right up to each edge, where the band presses into him: what the cloth hides cannot come through it when a hip folds. */
function tuck(pos: Float32Array, nor: Float32Array, S: Shared, [waist, hem]: readonly number[]): void {
  if (!waist) return; const own = S.raw.bones.map((b) => /^(hips|spine|glute|thigh|shin)/.test(b.name)), step = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < S.raw.verts; i++) { let w = 0; for (let c = 0; c < 4; c++) if (own[S.bi[i * 4 + c]]) w += S.bw[i * 4 + c] / 255; const y = pos[i * 3 + 1], k = 0.014 * w * step(hem - 0.004, hem + 0.006, y) * step(waist + 0.007, waist - 0.004, y); if (k > 0) for (let c = 0; c < 3; c++) pos[i * 3 + c] -= nor[i * 3 + c] * k; }
}
const raw = (S: Shared): number => S.raw.tris / 2;
export const rosterId = (i: number): string => ROSTER[i].id;
