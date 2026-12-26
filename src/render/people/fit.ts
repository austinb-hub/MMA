/**
 * His body in our terms. The people of the package and our own rig stand on the same MakeHuman skeleton in the same resting pose, so his joints can simply be our joints: the solvers
 * pose him exactly as they pose anybody, and a fist lands where it is sent. What moves, presses and is measured is still our own closed skin of 13,380 points ("points"), pulled onto his:
 * every point knows its place on one of his triangles, every corner of his meshes knows the three points round it. No DOM and no WebGL in here.
 */
import * as THREE from 'three';
import type { Person } from '../../../vendor/mmanager-people/people.js';
import type { BaseSkin } from './body';
import { Rig, type RawBody } from '../body/rig';
import { weldSkin } from '../anim/solid';

/** Our bone for each of his. Ours has more: `spine1` and `upper` have no counterpart, delt and glute turn half way. */
export const BONE: Readonly<Record<string, string>> = ((): Record<string, string> => {
  const o: Record<string, string> = { hips: 'hips', spine: 'spine2', spine2: 'spine3', chest: 'chest', neck: 'neck', head: 'head', jaw: 'jaw', eye_l: 'eyeL', eye_r: 'eyeR' };
  for (const [s, S] of [['l', 'L'], ['r', 'R']]) { Object.assign(o, { ['clav_' + s]: 'clav' + S, ['uarm_' + s]: 'uarm' + S, ['uarm2_' + s]: 'uarmT' + S, ['farm_' + s]: 'farm' + S, ['farm2_' + s]: 'farmT' + S, ['hand_' + s]: 'hand' + S, ['thigh_' + s]: 'thigh' + S, ['shin_' + s]: 'shin' + S, ['foot_' + s]: 'foot' + S, ['toes_' + s]: 'toe' + S }); ['thumb', 'index', 'middle', 'ring', 'pinky'].forEach((f, i) => { for (const k of [1, 2, 3]) o[`${f}${k}_${s}`] = `f${i + 1}${k}${S}`; }); }
  return o;
})();
/**
 * How a hip folds. The package leaves the front of the pelvis stiff to a hand's breadth below the joint, so a raised thigh broke in the middle of itself. Here the fold runs where the groin
 * does: through the joint, low at the crotch, high at the hip bone, lower behind, where the buttock stretches over it. What lies in it is shared by pelvis, glute (which turns half way) and
 * thigh, so nothing collapses. `x, y, z`: a place on him at rest; returns how much of it goes with this thigh, 0..1. Lengths are for a thigh of 43.6 cm and grow with his.
 */
export const GROIN = { at: -0.05, slope: 0.5, /** on the outside it runs down again: what lies over the hip bone stays with the hip when the leg goes out */ out: -0.4, front: 0.15, back: 0.125, behind: 0.03, /** and is that much wider there */ wide: 0.03 };
export function hipFold(x: number, y: number, z: number, hip: ArrayLike<number>, thigh: number, e: number): number {
  const k = 0.436 / thigh, X = Math.max(-0.12, Math.min(0.1, (x - hip[0]) * e * k)), Y = (y - hip[1]) * k, Z = (z - hip[2]) * k, b = ease(0.03, -0.07, Z), c = GROIN.at + (X > 0 ? GROIN.out : GROIN.slope) * X * (1 - 0.6 * b) - GROIN.behind * b, w = GROIN.front + (GROIN.back - GROIN.front) * b + GROIN.wide * ease(0, 0.1, X); return ease(c + w, c - w, Y);
}
const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** One of his corners in our bones: his own weights, his chest shared between our chest and the bone above it by height. The second halves of thigh and shin go with the first. */
export function ourWeights(mesh: THREE.SkinnedMesh, rest: ArrayLike<number>, id: Record<string, number>): (i: number, x: number, y: number, z: number, o: Map<number, number>) => void {
  const legs = (['L', 'R'] as const).map((s) => { const h = id['thigh' + s] * 3, n = id['shin' + s] * 3; return { thigh: id['thigh' + s], glute: id['glute' + s], hip: [rest[h], rest[h + 1], rest[h + 2]], len: Math.hypot(rest[h] - rest[n], rest[h + 1] - rest[n + 1], rest[h + 2] - rest[n + 2]), e: s === 'L' ? 1 : -1 }; }), top = legs[0].hip[1] + legs[0].len * 0.4;
  const his = mesh.skeleton.bones.map((b) => id[BONE[b.name] ?? BONE[b.name.replace('2_', '_')] ?? 'hips']), I = mesh.geometry.attributes.skinIndex.array, W = mesh.geometry.attributes.skinWeight, lo = rest[id.chest * 3 + 1], hi = rest[id.upper * 3 + 1];
  return (i, x, y, z, o) => { o.clear(); for (let c = 0; c < 4; c++) { const w = W.getComponent(i, c); if (!(w > 0)) continue; const b = his[I[i * 4 + c]]; if (b !== id.chest) { o.set(b, (o.get(b) ?? 0) + w); continue; } const t = Math.max(0, Math.min(1, (y - lo) / (hi - lo) / 1.3 + 0.1)), k = t * t * (3 - 2 * t); o.set(id.chest, (o.get(id.chest) ?? 0) + w * (1 - k)); o.set(id.upper, (o.get(id.upper) ?? 0) + w * k); }
    if (y > top) return; let all = o.get(id.hips) ?? 0; for (const l of legs) all += o.get(l.thigh) ?? 0; if (all < 0.01) return;
    o.delete(id.hips); for (const l of legs) o.delete(l.thigh); let stay = 0; const put = (b: number, w: number): void => { if (w > 0.004) o.set(b, (o.get(b) ?? 0) + w); };
    for (const l of legs) { const mine = all * ease(-0.03, 0.03, x * l.e); if (mine <= 0) continue; const t = hipFold(x, y, z, l.hip, l.len, l.e); stay += mine * (1 - t) * (1 - t); put(l.glute, mine * 2 * t * (1 - t)); put(l.thigh, mine * t * t); } put(id.hips, stay); };
}
/** The four strongest, as bytes that add up to 255. */
export function four(sum: Map<number, number>, bi: Uint8Array, bw: Uint8Array, i: number): void { const top = [...sum].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4), all = top.reduce((s, x) => s + x[1], 0) || 1; let left = 255; for (let c = 0; c < 4; c++) { bi[i * 4 + c] = top[c]?.[0] ?? 0; const q = c && top[c] ? Math.round((top[c][1] / all) * 255) : 0; bw[i * 4 + c] = q; left -= q; } bw[i * 4] = left; }
/** Whose skin is his skin (and not what he wears, or a second layer of it). */
const BARE = /^skin/;
/** One mesh of his, standing in his resting pose at his own size. */
export interface Layer { mesh: THREE.SkinnedMesh; name: string; pos: Float32Array; nor: Float32Array; /** the three points round each corner, their shares, and the triangle of ours they are the corners of */ at: Uint16Array; part: Float32Array; tri: Uint32Array }
export interface Fitted { rig: Rig; body: RawBody; /** our points on his skin */ pos: Float32Array; nor: Float32Array; layers: Layer[]; /** from the pose his files stand in to his own size: what every bone does to it */ carry: Record<string, THREE.Matrix4>; kg: number }

/** Finds the nearest place on a set of triangles. */
class Near {
  private readonly grid = new Map<number, number[]>(); /** of each triangle: middle, reach, which way it looks */ private readonly tri: Float32Array; private readonly asked: Int32Array; private asks = 0;
  constructor(private readonly p: Float32Array, private readonly t: ArrayLike<number>, private readonly cell = 0.012) {
    const c = this.cell, n = t.length / 3, G = (this.tri = new Float32Array(n * 7)); this.asked = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const a = t[i * 3] * 3, b = t[i * 3 + 1] * 3, d = t[i * 3 + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, m = Math.hypot(x, y, z) || 1, o = i * 7; let r = 0;
      for (let k = 0; k < 3; k++) G[o + k] = (p[a + k] + p[b + k] + p[d + k]) / 3; for (const q of [a, b, d]) r = Math.max(r, Math.hypot(p[q] - G[o], p[q + 1] - G[o + 1], p[q + 2] - G[o + 2])); G[o + 3] = r; G[o + 4] = x / m; G[o + 5] = y / m; G[o + 6] = z / m;
      const lo = [0, 1, 2].map((k) => Math.floor(Math.min(p[a + k], p[b + k], p[d + k]) / c)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(p[a + k], p[b + k], p[d + k]) / c)); for (let X = lo[0]; X <= hi[0]; X++) for (let Y = lo[1]; Y <= hi[1]; Y++) for (let Z = lo[2]; Z <= hi[2]; Z++) { const q = (X + 512) * 1048576 + (Y + 512) * 1024 + Z + 512, l = this.grid.get(q); if (l) l.push(i); else this.grid.set(q, [i]); }
    }
  }
  /** triangle (its first index), and shares of its corners */ readonly hit = { t: -1, a: 0, b: 0, c: 0, d: 9 };
  /** `n`: which way the place looks; triangles that look elsewhere do not count. */
  find(x: number, y: number, z: number, nx: number, ny: number, nz: number, most: number, face: number): boolean {
    const H = this.hit, c = this.cell, X = Math.floor(x / c), Y = Math.floor(y / c), Z = Math.floor(z / c), rings = Math.ceil(most / c), me = ++this.asks, G = this.tri; H.t = -1; H.d = most;
    for (let R = 0; R <= rings && (R - 1) * c < H.d; R++) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const step = Math.max(Math.abs(i), Math.abs(j)) === R ? 1 : R * 2; for (let k = -R; k <= R; k += step) {
      const l = this.grid.get((X + i + 512) * 1048576 + (Y + j + 512) * 1024 + Z + k + 512); if (!l) continue;
      for (let q = 0; q < l.length; q++) { const t = l[q], o = t * 7; if (this.asked[t] === me) continue; this.asked[t] = me; if (G[o + 4] * nx + G[o + 5] * ny + G[o + 6] * nz < face) continue; const w = H.d + G[o + 3], dx = x - G[o], dy = y - G[o + 1], dz = z - G[o + 2]; if (dx * dx + dy * dy + dz * dz < w * w) this.look(t * 3, x, y, z); }
    } } return H.t >= 0;
  }
  private look(t: number, x: number, y: number, z: number): void {
    const P = this.p, T = this.t, H = this.hit, a = T[t] * 3, b = T[t + 1] * 3, d = T[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], wx = x - P[a], wy = y - P[a + 1], wz = z - P[a + 2], uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, D = uu * vv - uv * uv; if (D < 1e-20) return; let s = (vv * wu - uv * wv) / D, q = (uu * wv - uv * wu) / D;
    if (s < 0 || q < 0 || s + q > 1) { // nearest edge
      const e1 = Math.max(0, Math.min(1, wu / uu)), e2 = Math.max(0, Math.min(1, wv / vv)), ee = uu - 2 * uv + vv, e3 = Math.max(0, Math.min(1, (wv - wu + uu - uv) / ee)), W = wx * wx + wy * wy + wz * wz, d1 = W - 2 * e1 * wu + e1 * e1 * uu, d2 = W - 2 * e2 * wv + e2 * e2 * vv, r = 1 - e3, d3 = W - 2 * (r * wu + e3 * wv) + r * r * uu + 2 * r * e3 * uv + e3 * e3 * vv; if (d1 <= d2 && d1 <= d3) { s = e1; q = 0; } else if (d2 <= d3) { s = 0; q = e2; } else { s = r; q = e3; }
    }
    const px = s * ux + q * vx - wx, py = s * uy + q * vy - wy, pz = s * uz + q * vz - wz, f = Math.sqrt(px * px + py * py + pz * pz); if (f < H.d) { H.d = f; H.t = t; H.a = 1 - s - q; H.b = s; H.c = q; }
  }
}

/** How our skin lies on one of his models. Worked out once for a model, which takes about a second, and therefore written down (`contact/lays.bin`, tools/lays.ts). */
interface Lay { /** corners of his skin (all bare meshes in a row) each point lies between, or -1 */ on: Int32Array; share: Float32Array; /** for the points under his clothes: neighbours to go by */ blind: number[]; /** bones and weights of our points on this model */ bi: Uint8Array; bw: Uint8Array; layers: Pick<Layer, 'at' | 'part' | 'tri'>[] }
export class Fitter {
  private readonly tri: Uint32Array; private readonly next: number[][]; private readonly lays = new Map<string, Lay>(); readonly weld: { tri: Uint32Array; bi: Uint8Array; bw: Uint8Array };
  constructor(readonly base: BaseSkin) { this.weld = weldSkin(base.S); this.tri = this.weld.tri; const n = base.np, S = Array.from({ length: n }, () => new Set<number>()); for (let t = 0; t < this.tri.length; t += 3) for (let k = 0; k < 3; k++) { S[this.tri[t + k]].add(this.tri[t + (k + 1) % 3]); S[this.tri[t + k]].add(this.tri[t + (k + 2) % 3]); } this.next = S.map((x) => [...x]);
    // mouth, nostrils and eye sockets, from the rim inwards
    const left = new Set(base.S.raw.skin.inner); this.isInner = new Uint8Array(n); for (const v of left) this.isInner[v] = 1; let edge = [...left].filter((v) => this.next[v].some((q) => !left.has(q))); while (edge.length) { this.inner.push(...edge); for (const v of edge) left.delete(v); edge = [...new Set(edge.flatMap((v) => this.next[v].filter((q) => left.has(q))))]; }
  }
  /** Models that had to be worked out here because nobody had written them down. */ worked = 0;
  /** Everything it knows, as a file: numbers in 8 and 16 bits, each run of them once. Shares are of three and add up to one, so the third is left out. */
  pack(): Uint8Array {
    const runs: Uint8Array[] = [], had = new Map<string, number>(), put = (a: Uint8Array | Uint16Array): number => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength).slice(), k = `${b.length} ${b.reduce((h, v) => (Math.imul(h, 31) + v) | 0, 7)}`; let i = had.get(k); if (i === undefined) { had.set(k, (i = runs.length)); runs.push(b); } return i; }, two = (p: Float32Array, most: number): number[] => Array.from({ length: (p.length / 3) * 2 }, (_, i) => Math.round(p[(i >> 1) * 3 + (i & 1)] * most));
    const head = [...this.lays].map(([key, l]) => ({ key, on: put(Uint16Array.from(l.on, (v) => (v < 0 ? 65535 : v))), share: put(Uint16Array.from(two(l.share, 65535))), bi: put(l.bi), bw: put(l.bw), layers: l.layers.map((x) => ({ tri: put(Uint16Array.from(x.tri, (v) => v / 3)), part: put(Uint8Array.from(two(x.part, 255))) })) }));
    const text = new TextEncoder().encode(JSON.stringify({ lays: head, runs: runs.map((r) => r.length) })), out = new Uint8Array(4 + text.length + runs.reduce((n, r) => n + r.length, 0)); new DataView(out.buffer).setUint32(0, text.length, true); out.set(text, 4); let o = 4 + text.length; for (const r of runs) { out.set(r, o); o += r.length; } return out;
  }
  learn(file: ArrayBuffer): void {
    const n = new DataView(file).getUint32(0, true), { lays, runs } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, n))) as { lays: { key: string; on: number; share: number; bi: number; bw: number; layers: { tri: number; part: number }[] }[]; runs: number[] }; let o = 4 + n; const at = runs.map((r) => { const b = file.slice(o, o + r); o += r; return b; });
    const three = (a: ArrayLike<number>, most: number): Float32Array => { const p = new Float32Array((a.length / 2) * 3); for (let i = 0; i < a.length / 2; i++) { const x = a[i * 2] / most, y = a[i * 2 + 1] / most; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = Math.max(0, 1 - x - y); } return p; };
    for (const l of lays) {
      const on = Int32Array.from(new Uint16Array(at[l.on]), (v) => (v === 65535 ? -1 : v)), share = three(new Uint16Array(at[l.share]), 65535), blind: number[] = []; for (let i = 0; i < on.length / 3; i++) if (on[i * 3] < 0) { blind.push(i); share.fill(0, i * 3, i * 3 + 3); }
      this.lays.set(l.key, { on, share, blind, bi: new Uint8Array(at[l.bi]), bw: new Uint8Array(at[l.bw]), layers: l.layers.map((x) => { const tri = Uint32Array.from(new Uint16Array(at[x.tri]), (v) => v * 3), a = new Uint16Array(tri.length * 3); tri.forEach((t, i) => { for (let q = 0; q < 3; q++) a[i * 3 + q] = this.tri[t + q]; }); return { at: a, part: three(new Uint8Array(at[x.part]), 255), tri }; }) });
    }
  }
  private readonly inner: number[] = []; private readonly isInner: Uint8Array;
  /** Nobody can touch the inside of a head: its skin is drawn across the openings like that of a drum, or a glove that sinks in would be pushed further in, towards the skin of the throat. */
  private close(p: Float32Array): void {
    const set = this.isInner.map((v) => 1 - v); for (let round = 0; round < 40; round++) for (const v of this.inner) { let x = 0, y = 0, z = 0, w = 0; for (const q of this.next[v]) if (set[q]) { x += p[q * 3]; y += p[q * 3 + 1]; z += p[q * 3 + 2]; w++; } if (w) { p[v * 3] = x / w; p[v * 3 + 1] = y / w; p[v * 3 + 2] = z / w; set[v] = 1; } }
  }

  private readonly at = new THREE.Vector3();
  /** One of his meshes as he stands, at his own size. */
  private stand(mesh: THREE.SkinnedMesh): Float32Array {
    const at = this.at, g = mesh.geometry, P = g.attributes.position.array, I = g.attributes.skinIndex.array, W = g.attributes.skinWeight, M = mesh.skeleton.bones.map((b, i) => b.matrixWorld.clone().multiply(mesh.skeleton.boneInverses[i]).elements), n = P.length / 3, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { at.set(0, 0, 0); let sum = 0; for (let c = 0; c < 4; c++) { const w = W.getComponent(i, c); if (!w) continue; const m = M[I[i * 4 + c]], x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; sum += w; at.x += w * (m[0] * x + m[4] * y + m[8] * z + m[12]); at.y += w * (m[1] * x + m[5] * y + m[9] * z + m[13]); at.z += w * (m[2] * x + m[6] * y + m[10] * z + m[14]); } pos[i * 3] = at.x / sum; pos[i * 3 + 1] = at.y / sum; pos[i * 3 + 2] = at.z / sum; } return pos;
  }
  private meshes(p: Person): THREE.SkinnedMesh[] { const o: THREE.SkinnedMesh[] = []; p.group.traverse((m) => { if ((m as THREE.SkinnedMesh).isSkinnedMesh) o.push(m as THREE.SkinnedMesh); }); return o; }
  /** Sole and crown of his skin and shoes, metres. */
  ends(p: Person): [number, number] { let lo = 9, hi = -9; for (const m of this.meshes(p)) { const n = (m.material as THREE.Material).name; if (!BARE.test(n) && !(n === 'cloth')) continue; const q = this.stand(m); for (let i = 1; i < q.length; i += 3) { if (q[i] < lo) lo = q[i]; if (q[i] > hi) hi = q[i]; } } return [lo, hi]; }
  /** Kilos inside his skin. */
  weigh(p: Person): number { const pts = this.pointsOf(p), skins = this.meshes(p).filter((m) => BARE.test((m.material as THREE.Material).name)), lay = this.lays.get(this.keyOf(p)); if (!lay) return this.fit(p).kg; return this.base.kilos(this.over(lay, skins.map((m) => ({ pos: this.stand(m) })), pts)); }
  /** Shapes and hair do not change how his model is cut: one lay for each. */ private keyOf(p: Person): string { return p.person.model + this.meshes(p).filter((m) => (m.material as THREE.Material).name !== 'mane').map((m) => m.geometry.attributes.position.count).join(); }
  /** His joints as ours; the ones he does not have go with their neighbours. */
  private pointsOf(p: Person): Float32Array {
    const S = this.base, id = S.id, base = S.joints, NJ = S.S.raw.bones.length, pts = new Float32Array(base.length), J = (n: string): THREE.Vector3 => new THREE.Vector3().setFromMatrixPosition(p.bones[n].matrixWorld), put = (o: number, v: THREE.Vector3): void => { pts[o * 3] = v.x; pts[o * 3 + 1] = v.y; pts[o * 3 + 2] = v.z; }, B = (n: string | number): THREE.Vector3 => { const o = (typeof n === 'string' ? id[n] : n) * 3; return new THREE.Vector3(base[o], base[o + 1], base[o + 2]); };
    for (const h in BONE) if (p.bones[h]) put(id[BONE[h]], J(h)); const k = p.scene.getWorldScale(this.at).x * (J('head').y - J('hips').y) / (p.scene.scale.x * (B('head').y - B('hips').y)), between = (n: string, a: string, b: string, ha: string, hb: string): void => { const x = B(a), y = B(b), t = (B(n).y - x.y) / (y.y - x.y), v = J(ha).lerp(J(hb), t); v.z += (B(n).z - (x.z + (y.z - x.z) * t)) * k; put(id[n], v); };
    between('spine1', 'hips', 'spine2', 'hips', 'spine'); between('upper', 'chest', 'neck', 'chest', 'neck');
    for (const [s, S1] of [['l', 'L'], ['r', 'R']]) { put(id['delt' + S1], J('uarm_' + s)); put(id['glute' + S1], J('thigh_' + s)); const off = (e: number, bone: string, his: string): void => put(NJ + e, B(NJ + e).sub(B(bone)).multiplyScalar(k).add(J(his))), r = S1 === 'R' ? 1 : 0; put(NJ + r, J('eye_' + s)); off(2 + r, 'f33' + S1, 'middle3_' + s); off(4 + r, 'toe' + S1, 'toes_' + s); }
    return pts;
  }
  private over(lay: Lay, skins: readonly { pos: Float32Array }[], pts: Float32Array): Float32Array { const np = this.base.np, pos = new Float32Array(np * 3), of = this.row(skins); for (let i = 0; i < np; i++) { if (lay.on[i * 3] < 0) continue; for (let c = 0; c < 3; c++) { let v = 0; for (let q = 0; q < 3; q++) v += of[lay.on[i * 3 + q] * 3 + c] * lay.share[i * 3 + q]; pos[i * 3 + c] = v; } } this.fill(lay, pts, pos); this.close(pos); return pos; }
  /** Everything the game wants to know about somebody the package has built. */
  /** Flesh laid on or taken off, metres, everywhere but on head, hands and feet: for builds beyond the ends of the package's sliders. */
  private pad(l: { mesh: THREE.SkinnedMesh; pos: Float32Array; nor: Float32Array }, p: Person, by: number): void {
    const g = l.mesh.geometry, I = g.attributes.skinIndex, W = g.attributes.skinWeight, of = l.mesh.skeleton.bones.map((b) => (/^(head|neck|jaw|eye|hand|thumb|index|middle|ring|pinky|foot|toes)/.test(Object.keys(p.bones).find((k) => p.bones[k] === b) ?? b.name) ? 0 : 1)), n = new THREE.Vector3();
    for (let i = 0; i < I.count; i++) { let k = 0; for (let c = 0; c < 4; c++) k += of[I.getComponent(i, c)] * W.getComponent(i, c); if (k < 0.01) continue; n.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i).normalize(); l.pos[i * 3] += n.x * by * k; l.pos[i * 3 + 1] += n.y * by * k; l.pos[i * 3 + 2] += n.z * by * k; }
  }
  fit(p: Person, pad = 0): Fitted {
    p.group.updateMatrixWorld(true); const S = this.base, NJ = S.S.raw.bones.length, carry: Record<string, THREE.Matrix4> = {}; for (const n in p.bones) carry[n] = p.bones[n].matrixWorld.clone().multiply(p.rest[n].clone().invert());
    const pts = this.pointsOf(p), all = this.meshes(p).map((mesh): Omit<Layer, 'at' | 'part' | 'tri'> => ({ mesh, name: (mesh.material as THREE.Material).name, pos: this.stand(mesh), nor: mesh.geometry.attributes.normal.array as Float32Array })), layers = all.filter((l) => l.name !== 'mane');
    { const e = layers.find((l) => l.name === 'eyes'); let r = 0.012; if (e) { let a = 9, b = -9; for (let i = 0; i < e.pos.length; i += 3) if (e.pos[i] > 0) { a = Math.min(a, e.pos[i]); b = Math.max(b, e.pos[i]); } r = (b - a) / 2; } pts[(NJ + 6) * 3] = pts[(NJ + 6) * 3 + 1] = r; }
    if (pad) for (const l of layers) if (l.name === 'skin' && l.mesh !== p.head) this.pad(l, p, pad); const skins = layers.filter((l) => BARE.test(l.name)), key = this.keyOf(p); let lay = this.lays.get(key); if (!lay) { this.worked++; this.lays.set(key, (lay = this.lay(layers, skins, pts))); }
    // our points on his skin; under his clothes they keep the shape of ours and go with the skin round them
    const pos = this.over(lay, skins, pts), nor = S.normals(pos), body = S.read(pos, pts, nor), rig = new Rig(S.S.raw, body); rig.skin = () => ({ pos, tri: this.tri, bi: lay!.bi, bw: lay!.bw });
    return { rig, body, pos, nor, carry, kg: S.kilos(pos), layers: all.map((l) => { const twin = l.name === 'mane' ? layers.findIndex((x) => x.mesh.geometry === l.mesh.geometry) : layers.indexOf(l); return { ...l, ...lay!.layers[twin] }; }) };
  }
  /** Where one of our points lies on the bare skin of his body: mesh, the three corners round it and their shares. Null under his clothes and on his head. */
  sheet(p: Person): (i: number) => { mesh: THREE.SkinnedMesh; corners: [number, number, number]; share: [number, number, number] } | null {
    const skins = this.meshes(p).filter((m) => BARE.test((m.material as THREE.Material).name)), lay = this.lays.get(this.keyOf(p)); let o = 0; const from = skins.map((m) => { const at = o; o += m.geometry.attributes.position.count; return at; });
    return (i) => { const v = lay ? lay.on[i * 3] : -1; if (v < 0) return null; let m = from.length - 1; while (from[m] > v) m--; if (skins[m] === p.head) return null; const f = from[m], S = lay!.share; return { mesh: skins[m], corners: [v - f, lay!.on[i * 3 + 1] - f, lay!.on[i * 3 + 2] - f], share: [S[i * 3], S[i * 3 + 1], S[i * 3 + 2]] }; };
  }
  private row(l: readonly { pos: Float32Array }[]): Float32Array { const o = new Float32Array(l.reduce((s, x) => s + x.pos.length, 0)); let k = 0; for (const x of l) { o.set(x.pos, k); k += x.pos.length; } return o; }
  /** Our skin about as he stands: every point goes with its bones. */
  private rough(pts: Float32Array): Float32Array { const S = this.base, b = S.rest, J = S.joints, o = new Float32Array(b.length), k = pts[S.id.hips * 3 + 1] / J[S.id.hips * 3 + 1]; for (let i = 0; i < S.np; i++) for (let c = 0; c < 4; c++) { const w = S.bw[i * 4 + c], q = S.bi[i * 4 + c] * 3; if (w) for (let x = 0; x < 3; x++) o[i * 3 + x] += w * (pts[q + x] + (b[i * 3 + x] - J[q + x]) * k); } return o; }
  private fill(lay: Lay, pts: Float32Array, pos: Float32Array): void {
    const r = this.rough(pts), d = new Float32Array(pos.length); for (let i = 0; i < pos.length; i++) d[i] = lay.on[i - (i % 3)] < 0 ? 0 : pos[i] - r[i];
    for (let n = 0; n < 60; n++) for (const i of lay.blind) for (let c = 0; c < 3; c++) { let s = 0; for (const q of this.next[i]) s += d[q * 3 + c]; d[i * 3 + c] = s / this.next[i].length; } for (const i of lay.blind) for (let c = 0; c < 3; c++) pos[i * 3 + c] = r[i * 3 + c] + d[i * 3 + c];
  }
  private lay(layers: readonly Omit<Layer, 'at' | 'part' | 'tri'>[], skins: readonly Omit<Layer, 'at' | 'part' | 'tri'>[], pts: Float32Array): Lay {
    const S = this.base, n = S.np, rough = this.rough(pts), nor = S.normals(rough), his = this.row(skins), tri: number[] = []; let o = 0; for (const l of skins) { const I = l.mesh.geometry.index!.array; for (let i = 0; i < I.length; i++) tri.push(I[i] + o); o += l.pos.length / 3; }
    // where his skin is cut off under gloves and shorts; what is nearest to such an edge has nothing of his under it
    const rim = new Uint8Array(his.length / 3); { const at = new Map<string, number>(), id = Int32Array.from({ length: rim.length }, (_, i) => { const k = `${Math.round(his[i * 3] * 5e3)},${Math.round(his[i * 3 + 1] * 5e3)},${Math.round(his[i * 3 + 2] * 5e3)}`; let v = at.get(k); if (v === undefined) at.set(k, (v = i)); return v; }), edge = new Map<number, number>(); for (let t = 0; t < tri.length; t += 3) for (let c = 0; c < 3; c++) { const a = id[tri[t + c]], b = id[tri[t + (c + 1) % 3]]; if (a === b) continue; const k = Math.min(a, b) * 1e6 + Math.max(a, b); edge.set(k, (edge.get(k) ?? 0) + 1); } const open = new Set<number>(); for (const [k, c] of edge) if (c === 1) { open.add(Math.floor(k / 1e6)); open.add(k % 1e6); } for (let i = 0; i < rim.length; i++) if (open.has(id[i])) rim[i] = 1; }
    const N = new Near(his, tri), on = new Int32Array(n * 3).fill(-1), share = new Float32Array(n * 3), blind: number[] = [], P = rough.slice();
    // twice: the first look says how far his skin stands off about there, the second looks from that far out
    for (let pass = 0; pass < 2; pass++) { blind.length = 0; const d = new Float32Array(n * 3), got = new Uint8Array(n); for (let i = 0; i < n; i++) { let h = N.find(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], 0.022, 0.35) ? N.hit : null; if (h && (h.a < 1e-3 || rim[tri[h.t]]) && (h.b < 1e-3 || rim[tri[h.t + 1]]) && (h.c < 1e-3 || rim[tri[h.t + 2]])) h = null; if (!h) { on.fill(-1, i * 3, i * 3 + 3); continue; } got[i] = 1; [h.a, h.b, h.c].forEach((w, q) => { on[i * 3 + q] = tri[h.t + q]; share[i * 3 + q] = w; for (let c = 0; c < 3; c++) d[i * 3 + c] += his[tri[h.t + q] * 3 + c] * w; }); for (let c = 0; c < 3; c++) d[i * 3 + c] -= rough[i * 3 + c]; } if (pass) break; for (let r = 0; r < 8; r++) { const e = d.slice(); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { let s = got[i] ? d[i * 3 + c] * 2 : 0, w = got[i] ? 2 : 0; for (const q of this.next[i]) if (got[q]) { s += d[q * 3 + c]; w++; } if (w) e[i * 3 + c] = s / w; } d.set(e); for (let i = 0; i < n; i++) if (!got[i] && this.next[i].some((q) => got[q])) got[i] = 1; } for (let i = 0; i < P.length; i++) P[i] = rough[i] + d[i]; }
    const lay: Lay = { on, share, blind, layers: [], bi: this.weld.bi.slice(), bw: this.weld.bw.slice() }, pos = new Float32Array(n * 3), T = this.tri, face = (p: Float32Array, t: number, o: number[]): number => { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; o[0] = uy * vz - uz * vy; o[1] = uz * vx - ux * vz; o[2] = ux * vy - uy * vx; return Math.hypot(o[0], o[1], o[2]) || 1e-12; }, A = [0, 0, 0], C = [0, 0, 0];
    // where that leaves a fold (between toes, round an ear, at the edge of a glove) the points give up their places and go with the skin round them
    for (let round = 0; round < 6; round++) {
      blind.length = 0; for (let i = 0; i < n; i++) if (on[i * 3] < 0) blind.push(i); pos.fill(0); for (let i = 0; i < n; i++) if (on[i * 3] >= 0) for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) pos[i * 3 + c] += his[on[i * 3 + q] * 3 + c] * share[i * 3 + q]; this.fill(lay, pts, pos); if (round === 5) break;
      let bad = 0; for (let t = 0; t < T.length; t += 3) { if (this.isInner[T[t]] || this.isInner[T[t + 1]] || this.isInner[T[t + 2]]) continue; const a = face(pos, t, A), b = face(rough, t, C), k = a / b; if ((A[0] * C[0] + A[1] * C[1] + A[2] * C[2]) / (a * b) > 0.25 && k < 4 && k > 0.15) continue; for (let c = 0; c < 3; c++) for (const v of round ? [T[t + c], ...this.next[T[t + c]]] : [T[t + c]]) if (on[v * 3] >= 0) { on[v * 3] = -1; bad++; } } if (!bad) break;
    }
    // our points bend as his skin does there: each takes the weights of the corner it lies nearest to
    { const from: [(i: number, x: number, y: number, z: number, o: Map<number, number>) => void, number][] = [], sum = new Map<number, number>(); let o = 0; for (const l of skins) { from.push([ourWeights(l.mesh, pts, S.id), o]); o += l.pos.length / 3; } for (let i = 0; i < n; i++) { if (on[i * 3] < 0) continue; let q = 0; for (let c = 1; c < 3; c++) if (share[i * 3 + c] > share[i * 3 + q]) q = c; const v = on[i * 3 + q]; let m = from.length - 1; while (from[m][1] > v) m--; from[m][0](v - from[m][1], his[v * 3], his[v * 3 + 1], his[v * 3 + 2], sum); four(sum, lay.bi, lay.bw, i); } }
    // and the other way round: which of our points each corner of his meshes goes with
    this.close(pos); const M = new Near(pos, this.tri), wide = new Near(pos, this.tri, 0.05); for (const l of layers) { const V = l.pos.length / 3, at = new Uint16Array(V * 3), part = new Float32Array(V * 3), from = new Uint32Array(V); for (let i = 0; i < V; i++) { const x = l.pos[i * 3], y = l.pos[i * 3 + 1], z = l.pos[i * 3 + 2], a = l.nor[i * 3], b = l.nor[i * 3 + 1], c = l.nor[i * 3 + 2]; const near = M.find(x, y, z, a, b, c, 0.022, 0.1) ? M : wide.find(x, y, z, a, b, c, 0.14, -2) ? wide : null; if (!near) throw new Error(`${l.name}: a corner lies nowhere near him`); const h = near.hit; from[i] = h.t; for (let q = 0; q < 3; q++) at[i * 3 + q] = this.tri[h.t + q]; part[i * 3] = h.a; part[i * 3 + 1] = h.b; part[i * 3 + 2] = h.c; } lay.layers.push({ at, part, tri: from }); }
    return lay;
  }
}
