/**
 * Builds the body of a fighter somebody made: skin, skeleton and everything the animation reads from a body, for any
 * setting of the creator. The base man and how each control moves him were worked out by tools/assets/creator.py from the
 * same morphs as the eight; what is measured on a finished body (anchors, collision volumes, places for damage) is
 * measured here on his own skin by the same rules as in tools/assets/bodies.py, not interpolated.
 *
 * Height, reach, leg length and mass are not shapes that are blended in but targets: the skeleton is solved until bones and
 * volume are what the numbers say. No DOM in here: the page, the tests and the probes build the same men.
 */
import { RANGE, fightKg, muscleOf, type CustomSpec } from '../../shared/custom';
import type { RawBodies, RawBody } from './rig';

interface Head { lo: number[]; hi: number[]; points: number; base: number; p0: number[][]; grid: { n: number; at: number; scale: number[]; pscale: number[]; c: number[][] }; lift: [number, number][]; face: [number, number]; morphs: Record<string, [at: number, n: number, scale: number, pscale: number]> }
export type ShapeHead = Head;
interface Morph { /** skin points it moves; null: all */ i: Uint16Array | null; d: Int8Array; s: number; p: Int16Array; ps: number }
/** What every body shares (bodies/shared.bin), in the terms needed here. */
export interface Skin { raw: RawBodies; index: ArrayLike<number>; /** skin point of each drawn vertex */ of: ArrayLike<number>; uv: ArrayLike<number>; bi: ArrayLike<number>; bw: ArrayLike<number> }

/** Sliders that simply are a morph, -100..100 or 0..100. */
export const PLAIN = ['shoulders', 'chest', 'back', 'waist', 'hips', 'neck', 'necklen', 'traps', 'arms', 'forearms', 'thighs', 'calves', 'hands', 'feet', 'headw', 'headh', 'headd', 'facefat', 'foreh', 'foreslope', 'temples', 'browridge', 'browh', 'browtilt', 'eyesize', 'eyeopen', 'eyegap', 'eyeslant', 'eyedeep', 'eyebags', 'eyefold', 'nosel', 'nosew', 'nosetop', 'nosemid', 'nosesize', 'nosecurve', 'nosehump', 'nosetip', 'tipw', 'flare', 'noseout', 'broken', 'mouthw', 'lipup', 'liplow', 'mouthtilt', 'mouthout', 'jaw', 'chinw', 'chinh', 'chinout', 'cleft', 'jawdrop', 'taper', 'underchin', 'cheekb', 'cheekv', 'ears', 'earwing', 'cauli'] as const satisfies readonly (keyof typeof RANGE)[];
export const NORMAL_M = 1.8;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** Value at a share of the sorted list, between neighbours. */
function quantile(v: number[], q: number): number { if (!v.length) return 0; v.sort((a, b) => a - b); const x = (v.length - 1) * q, i = Math.floor(x); return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (x - i); }

/** The settings the morphs of the base mesh understand. */
interface Hidden { mus: number; wt: number; hgt: number; ideal: number; old: number; afro: number; asia: number; legs: number; arm: number; girth: number; cut: number; femme: number }
export interface Shaped { /** skin points, metres, feet on the floor, and which way each faces */ pos: Float32Array; nor: Float32Array; body: RawBody; hidden: Hidden; /** kilos inside the skin */ kg: number; /** fold of a raised armpit, as in the files of the eight */ lift: Int8Array; liftN: Int8Array; /** six expressions, 18 numbers a point */ face: Int8Array }

/** What gets thinner or thicker when all of him does. */ const GIRTH: readonly [string, number][] = [['shoulders', 0.4], ['chest', 0.7], ['back', 0.6], ['waist', 0.9], ['hips', 0.9], ['neck', 0.5], ['arms', 0.8], ['forearms', 0.7], ['thighs', 1], ['calves', 0.7]];

export class ShapeKit {
  readonly np: number; private readonly b0: Float32Array; private readonly p0: Float32Array; private readonly morphs = new Map<string, Morph>(); private readonly grid: Morph[] = []; private readonly tri: Uint32Array; private readonly ends: number[] = [];
  /** four bones and weights of each skin point */ readonly bi: Uint8Array; readonly bw: Float32Array; readonly id: Record<string, number> = {};
  constructor(readonly head: Head, private readonly bin: ArrayBuffer, readonly S: Skin) {
    const NP = (this.np = S.raw.positions), H = head, q = new Uint16Array(bin, H.base, NP * 3); this.b0 = new Float32Array(NP * 3); for (let i = 0; i < NP * 3; i++) this.b0[i] = H.lo[i % 3] + (q[i] / 65535) * (H.hi[i % 3] - H.lo[i % 3]); this.p0 = Float32Array.from(H.p0.flat());
    const P = H.points * 3; for (let g = 0; g < H.grid.n; g++) { const at = H.grid.at + g * (NP * 3 + P * 2); this.grid.push({ i: null, d: new Int8Array(bin, at, NP * 3), s: H.grid.scale[g], p: new Int16Array(bin.slice(at + NP * 3, at + NP * 3 + P * 2)), ps: H.grid.pscale[g] }); }
    for (const [name, [at, n, s, ps]] of Object.entries(H.morphs)) { const skip = n ? n * 2 + (n % 2) * 2 : 0, m = n || NP, o = at + skip; this.morphs.set(name, { i: n ? new Uint16Array(bin, at, n) : null, d: new Int8Array(bin, o, m * 3), s, p: new Int16Array(bin.slice(o + m * 3, o + m * 3 + P * 2)), ps }); }
    S.raw.bones.forEach((b, i) => { this.id[b.name] = i; }); this.tri = new Uint32Array(S.raw.tris * 3); for (let i = 0; i < this.tri.length; i++) this.tri[i] = S.of[S.index[i]];
    this.bi = new Uint8Array(NP * 4); this.bw = new Float32Array(NP * 4); for (let v = S.raw.verts - 1; v >= 0; v--) { const p = S.of[v]; for (let c = 0; c < 4; c++) { this.bi[p * 4 + c] = S.bi[v * 4 + c]; this.bw[p * 4 + c] = S.bw[v * 4 + c] / 255; } }
    for (let i = 0; i < NP; i++) { const y = this.b0[i * 3 + 1]; if (y < 0.05 || y > 1.68) this.ends.push(i); }
  }
  /** How much of a point belongs to these bones. */
  share(bones: readonly string[]): Float32Array { const on = new Uint8Array(256); for (const b of bones) on[this.id[b]] = 1; const o = new Float32Array(this.np); for (let i = 0; i < this.np; i++) for (let c = 0; c < 4; c++) if (on[this.bi[i * 4 + c]]) o[i] += this.bw[i * 4 + c]; return o; }

  private hidden(s: CustomSpec): Hidden {
    const m = clamp(muscleOf(s), 0, 1), sum = s.euro + s.afro + s.asia || 1, white = s.euro / sum;
    return { mus: clamp(0.08 + 1.35 * m, 0, 1), wt: 0.4, hgt: clamp((s.height / 100 - 1.8) / 0.25, -0.8, 0.8), ideal: clamp(0.65 - 0.03 * s.fat, -1, 1), femme: (s as { femme?: number }).femme ?? 0, old: clamp((s.age - 24) / 60, 0, s.age > 45 ? 0.62 : 0.35), afro: s.afro / sum - white, asia: s.asia / sum - white, legs: 0, arm: 0, girth: 0, cut: clamp((s.cut - 50) / 50 - (s.fat - 14) / 30, -1, 1) };
  }
  private blend(h: Hidden): Float64Array {
    const knots = (x: number): number[] => [Math.max(0, 1 - 2 * x), 1 - Math.abs(2 * x - 1), Math.max(0, 2 * x - 1)], M = knots(h.mus), W = knots(h.wt), T = knots((h.hgt + 0.8) / 1.6), o = new Float64Array(this.grid.length); let k = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++, k++) { const w = M[a] * W[b] * T[c]; if (w) for (let g = 0; g < o.length; g++) o[g] += w * this.head.grid.c[k][g]; } return o;
  }
  private add(pos: Float32Array, pts: Float32Array, m: Morph, k: number): void {
    if (!k) return; const s = m.s * k, d = m.d, ix = m.i; if (ix) for (let n = 0; n < ix.length; n++) { const o = ix[n] * 3, q = n * 3; pos[o] += d[q] * s; pos[o + 1] += d[q + 1] * s; pos[o + 2] += d[q + 2] * s; } else for (let i = 0; i < d.length; i++) pos[i] += d[i] * s;
    const t = m.ps * k, p = m.p; for (let i = 0; i < p.length; i++) pts[i] += p[i] * t;
  }
  private slide(pos: Float32Array, pts: Float32Array, name: string, k: number, times = 1): void { if (!k) return; const m = this.morphs.get(name + (k > 0 ? '+' : '-')); if (m) this.add(pos, pts, m, Math.abs(k) * times); }
  private volume(p: Float32Array): number { const t = this.tri; let v = 0; for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } return v / 6; }
  private tall(p: Float32Array): [number, number] { let lo = 9, hi = -9; for (const i of this.ends) { const y = p[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; } return [lo, hi]; }
  private macro(h: Hidden, pos: Float32Array, pts: Float32Array): void { pos.set(this.b0); pts.set(this.p0); this.blend(h).forEach((k, g) => this.add(pos, pts, this.grid[g], k)); this.slide(pos, pts, 'ideal', h.ideal); this.slide(pos, pts, 'old', h.old); this.slide(pos, pts, 'femme', h.femme); const A = this.morphs.get('afro+')!, B = this.morphs.get('asia+')!; this.add(pos, pts, A, h.afro); this.add(pos, pts, B, h.asia); }

  /** Skin points of the base man, 1.80 m: what garments and drawings were made on. */ get rest(): Float32Array { return this.b0; }
  /** For the fitting tool: how far a control at full travel moves each skin point of a man of 1.80 m. */
  travel(name: string): Float32Array | null { const m = this.morphs.get(name); if (!m) return null; const o = new Float32Array(this.np * 3); this.add(o, new Float32Array(this.p0.length), m, 1); return o; }

  private readonly solved = new Map<string, [wt: number, legs: number, arm: number, girth: number]>();
  /** Legs and arms turned until the hips are at his height and the span is his, on the body in `pos`. */
  private limbs(s: CustomSpec, h: Hidden, pos: Float32Array, pts: Float32Array): void {
    const J = (n: string): number => this.id[n] * 3, far = (a: number, b: number): number => Math.hypot(pts[a] - pts[b], pts[a + 1] - pts[b + 1], pts[a + 2] - pts[b + 2]), tip = (this.head.p0.length - 5) * 3, legT = 0.518 + (s.legs / 1000 - 0.553) * 0.9, spanT = (s.height + s.ape) / s.height + 0.045;
    const leg = (): number => { const [lo, hi] = this.tall(pos); return (pts[J('thighL') + 1] - lo) / (hi - lo); }, span = (): number => { const [lo, hi] = this.tall(pos); return (2 * (far(J('uarmL'), J('farmL')) + far(J('farmL'), J('handL')) + far(J('handL'), J('f31L')) + far(J('f31L'), tip)) + 2 * pts[J('uarmL')]) / (hi - lo); };
    // Up and down are two different morphs, so a setting is taken back whole before the next is tried.
    const turn = (name: string, get: () => number, want: number, per: number): number => {
      let k = 0, was = get(); for (let n = 0; n < 6 && Math.abs(want - was) > 2e-4; n++) {
        const to = clamp(k + (want - was) / per, -2.2, 2.2); this.slide(pos, pts, name, k, -1); this.slide(pos, pts, name, to); const now = get(); if (Math.abs(to - k) > 1e-4) per = clamp((now - was) / (to - k), per * 0.4, per * 2.5); k = to; was = now;
      } return k;
    };
    h.legs = turn('legs', leg, legT, 0.03); h.arm = turn('reach', span, spanT, 0.12);
  }
  /**
   * The setting of "weight" at which the skin encloses what the scales say, for this height, these legs and arms, before
   * single muscles are made bigger or smaller. Remembered, because most sliders do not change it.
   */
  private weigh(s: CustomSpec, h: Hidden, pos: Float32Array, pts: Float32Array): void {
    const key = [s.height, s.ape, s.legs, s.weight, s.fat, h.old, h.afro, h.asia, h.femme].join(), old = this.solved.get(key); if (old) { [h.wt, h.legs, h.arm, h.girth] = old; return; }
    const want = fightKg(s.weight), H = s.height / 100;
    for (let round = 0; round < 2; round++) {
      // between two knots the skin moves in straight lines, so three bodies are enough to try any weight
      const at = [0, 0.5, 1].map((w) => { h.wt = w; this.macro(h, pos, pts); this.slide(pos, pts, 'legs', h.legs); this.slide(pos, pts, 'reach', h.arm); return pos.slice(); });
      const kg = (w: number): number => { const a = w < 0.5 ? 0 : 1, t = w * 2 - a, A = at[a], B = at[a + 1]; for (let i = 0; i < pos.length; i++) pos[i] = A[i] + (B[i] - A[i]) * t; const [lo, hi] = this.tall(pos); return this.volume(pos) * 1030 * Math.pow(H / (hi - lo), 3); };
      let a = 0, b = 1; for (let n = 0; n < 11; n++) { const w = (a + b) / 2; if (kg(w) < want) a = w; else b = w; } h.wt = (a + b) / 2;
      this.macro(h, pos, pts); this.limbs(s, h, pos, pts);
    }
    // Short legs under a long trunk, or the other way round, can be too heavy or too light for any setting of "weight". The rest is taken off or put on all over.
    h.girth = 0; const off = (h.wt < 0.01 ? -1 : h.wt > 0.99 ? 1 : 0); if (off) {
      const A = pos.slice(), D = pos.slice(); this.girth(off, D, pts.slice()); for (let i = 0; i < D.length; i++) D[i] -= A[i]; const kg = (g: number): number => { for (let i = 0; i < pos.length; i++) pos[i] = A[i] + D[i] * g; const [lo, hi] = this.tall(pos); return this.volume(pos) * 1030 * Math.pow(H / (hi - lo), 3); };
      if ((kg(0) - want) * off < 0) { let a = 0, b = 1.4; for (let n = 0; n < 9; n++) { const g = (a + b) / 2; if ((kg(g) - want) * off < 0) a = g; else b = g; } h.girth = (off * (a + b)) / 2; }
    }
    if (this.solved.size > 200) this.solved.clear(); this.solved.set(key, [h.wt, h.legs, h.arm, h.girth]);
  }
  private girth(k: number, pos: Float32Array, pts: Float32Array): void { if (k) for (const [f, w] of GIRTH) this.slide(pos, pts, f, k * w); }

  build(s: CustomSpec): Shaped {
    const P = this.head.points * 3, pos = new Float32Array(this.np * 3), pts = new Float32Array(P), h = this.hidden(s), H = s.height / 100; this.weigh(s, h, pos, pts); this.macro(h, pos, pts); this.girth(h.girth, pos, pts);
    for (const f of PLAIN) this.slide(pos, pts, f, s[f] / 100); this.slide(pos, pts, 'cut', h.cut); this.slide(pos, pts, 'belly', clamp((s.fat - 20) / 14, 0, 1)); this.slide(pos, pts, `form${s.form}`, s.formk / 100); this.slide(pos, pts, `lop${s.lop}`, s.uneven / 100);
    this.limbs(s, h, pos, pts);
    // to size, feet on the floor
    const [lo, hi] = this.tall(pos), k = H / (hi - lo); for (let i = 0; i < pos.length; i++) pos[i] = (pos[i] - (i % 3 === 1 ? lo : 0)) * k; for (let i = 0; i < P - 3; i++) pts[i] = (pts[i] - (i % 3 === 1 ? lo : 0)) * k; pts[P - 3] *= k; pts[P - 2] *= k;
    const nor = this.normals(pos), body = this.measure(pos, pts, nor), [li, ln] = this.lifts(h.wt), face = this.faces(); return { pos, nor, body, hidden: h, kg: this.volume(pos) * 1030, lift: li, liftN: ln, face };
  }

  private lifts(w: number): [Int8Array, Int8Array] {
    const at = [0.15, 0.45, 0.85], a = new Float32Array(this.np * 3), n = new Float32Array(this.np * 3), t = w <= at[1] ? clamp((w - at[0]) / (at[1] - at[0]), 0, 1) : 1 + clamp((w - at[1]) / (at[2] - at[1]), 0, 1);
    this.head.lift.forEach(([o, c], g) => { const k = Math.max(0, 1 - Math.abs(t - g)); if (!k) return; const ix = new Uint16Array(this.bin, o, c), s = o + c * 2 + (c % 2) * 2, d = new Int8Array(this.bin, s, c * 3), e = new Int8Array(this.bin, s + c * 3, c * 3); for (let i = 0; i < c; i++) for (let x = 0; x < 3; x++) { a[ix[i] * 3 + x] += d[i * 3 + x] * k; n[ix[i] * 3 + x] += e[i * 3 + x] * k; } });
    return [Int8Array.from(a, Math.round), Int8Array.from(n, Math.round)];
  }
  private six: Int8Array | null = null;
  private faces(): Int8Array { if (this.six) return this.six; const o = (this.six = new Int8Array(this.np * 18)), [at, c] = this.head.face, ix = new Uint16Array(this.bin, at, c), d = new Int8Array(this.bin, at + c * 2 + (c % 2) * 2, c * 18); for (let i = 0; i < c; i++) o.set(d.subarray(i * 18, i * 18 + 18), ix[i] * 18); return o; }

  // ---------------------------------------------------------------------------------------------- reading a body
  private masks = new Map<string, Float32Array>();
  private of(bones: readonly string[]): Float32Array { const k = bones.join(); let m = this.masks.get(k); if (!m) this.masks.set(k, (m = this.share(bones))); return m; }
  normals(p: Float32Array): Float32Array { const n = new Float32Array(p.length), t = this.tri; for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; } } for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } return n; }
  private measure(b: Float32Array, pts: Float32Array, nor = this.normals(b)): RawBody {
    type V = [number, number, number]; const NP = this.np, id = this.id, r4 = (v: number): number => Math.round(v * 1e4) / 1e4, P = (n: string): V => { const o = id[n] * 3; return [pts[o], pts[o + 1], pts[o + 2]]; }, add = (a: V, c: V, k = 1): V => [a[0] + c[0] * k, a[1] + c[1] * k, a[2] + c[2] * k], sub = (a: V, c: V): V => add(a, c, -1), mid = (a: V, c: V, k = 0.5): V => add(a, sub(c, a), k), dot = (a: V, c: V): number => a[0] * c[0] + a[1] * c[1] + a[2] * c[2], unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a: V, c: V): V => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    let top = 0, lo: V = [9, 9, 9], hi: V = [-9, -9, -9]; for (let i = 0; i < NP; i++) for (let c = 0; c < 3; c++) { const v = b[i * 3 + c]; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } top = hi[1];
    const joints: number[][] = []; for (let j = 0; j < this.S.raw.bones.length; j++) joints.push([pts[j * 3], pts[j * 3 + 1], pts[j * 3 + 2]]); const extra = this.S.raw.bones.length, E = (k: number): V => { const o = (extra + k) * 3; return [pts[o], pts[o + 1], pts[o + 2]]; }, eye = { L: { c: [...E(0)], r: pts[(extra + 6) * 3] }, R: { c: [...E(1)], r: pts[(extra + 6) * 3 + 1] } };
    // ---- anchors: from a point inside him outward to the furthest skin near that line
    const hit = (bones: string[], c: V, d: V, rad = 0.022): V => { d = unit(d); const m = this.of(bones); let k = -1; for (let i = 0; i < NP; i++) { if (m[i] <= 0.35) continue; const x = b[i * 3] - c[0], y = b[i * 3 + 1] - c[1], z = b[i * 3 + 2] - c[2], t = x * d[0] + y * d[1] + z * d[2]; if (t <= k || t <= 0) continue; const lx = x - t * d[0], ly = y - t * d[1], lz = z - t * d[2]; if (lx * lx + ly * ly + lz * lz < rad * rad) k = t; } return add(c, d, k > 0 ? k : 0.04); };
    const anchors: Record<string, number[]> = {}, put = (n: string, bone: string, p: V): void => { anchors[n] = [id[bone], ...sub(p, P(bone)).map(r4)]; }, crown: V = [0, top, P('head')[2]], face = mid(P('head'), crown, 0.42), nk = mid(P('neck'), P('head'), 0.55);
    put('head', 'head', crown); put('headBack', 'head', hit(['head'], face, [0, 0, -1])); put('neck', 'neck', nk); put('neckBack', 'neck', hit(['neck', 'head', 'upper'], nk, [0, 0, -1])); put('chin', 'jaw', hit(['jaw', 'head'], add(P('jaw'), [0, -0.03, 0]), [0, -0.45, 1], 0.03));
    let c = mid(P('chest'), P('neck'), 0.62); put('chest', 'upper', hit(['chest', 'upper'], c, [0, 0, 1], 0.05)); put('upperBack', 'upper', hit(['chest', 'upper', 'clavL', 'clavR'], c, [0, 0, -1], 0.05)); c = mid(P('spine2'), P('spine3'), 0.3); put('belly', 'spine2', hit(['spine1', 'spine2', 'spine3'], c, [0, 0, 1], 0.04)); put('lowerBack', 'spine2', hit(['spine1', 'spine2', 'spine3', 'hips'], c, [0, 0, -1], 0.04));
    put('pelvis', 'hips', hit(['hips', 'spine1'], add(P('hips'), [0, 0.05, 0]), [0, 0, 1], 0.04)); put('tailbone', 'hips', hit(['hips', 'gluteL', 'gluteR'], add(P('hips'), [0, 0.02, 0]), [0, 0, -1], 0.04));
    for (const [s, e] of [['L', 1], ['R', -1]] as const) {
      const el = P('farm' + s), wr = P('hand' + s), kn = P('shin' + s), an = P('foot' + s), sh = P('uarm' + s), hp = P('thigh' + s), kd = mid(P('f31' + s), P('f41' + s)), fd = sub(kd, wr), pn = unit(cross(fd, sub(P('f21' + s), P('f51' + s))).map((x) => x * e) as V);
      put('shoulder' + s, 'clav' + s, hit(['delt' + s, 'uarm' + s, 'clav' + s], sh, [e * 0.7, 0.7, 0], 0.03)); put('armpit' + s, 'upper', add(sh, [-e * 0.045, -0.1, 0])); put('bicep' + s, 'uarm' + s, hit(['uarm' + s, 'uarmT' + s], mid(sh, el, 0.55), [0, 0, 1], 0.025)); put('elbow' + s, 'uarm' + s, hit(['farm' + s, 'uarmT' + s], el, add(sub(el, sh), sub(el, wr)), 0.025));
      put('wrist' + s, 'farm' + s, wr); put('hand' + s, 'hand' + s, hit(['hand' + s, 'f31' + s, 'f41' + s], mid(wr, kd, 0.72), pn, 0.02)); put('hip' + s, 'hips', hit(['hips', 'glute' + s, 'thigh' + s], add(hp, [0, 0.03, 0]), [e, 0, 0], 0.03)); put('thigh' + s, 'thigh' + s, hit(['thigh' + s], mid(hp, kn), [0, 0, 1], 0.03)); put('knee' + s, 'shin' + s, hit(['thigh' + s, 'shin' + s], kn, [0, 0, 1], 0.03)); put('kneeBack' + s, 'thigh' + s, hit(['thigh' + s, 'shin' + s], kn, [0, 0, -1], 0.03));
      put('shin' + s, 'shin' + s, hit(['shin' + s], mid(kn, an, 0.45), [0, 0, 1], 0.03)); put('ankle' + s, 'shin' + s, an); put('foot' + s, 'foot' + s, hit(['foot' + s, 'toe' + s], mid(an, P('toe' + s), 0.55), [0, 1, 0.3], 0.03));
    }
    // ---- collision volumes fitted to the skin
    const capsules: [string, number, ...number[]][] = [], trunk = this.of(['hips', 'spine1', 'spine2', 'spine3', 'chest', 'upper', 'clavL', 'clavR', 'deltL', 'deltR', 'gluteL', 'gluteR']);
    const slab = (name: string, bone: string, y: number): void => { const z: number[] = [], x: number[] = []; for (let i = 0; i < NP; i++) if (trunk[i] > 0.5 && Math.abs(b[i * 3 + 1] - y) < 0.03) { x.push(Math.abs(b[i * 3])); if (Math.abs(b[i * 3]) < 0.06) z.push(b[i * 3 + 2]); } const z0 = quantile(z, 0.03), z1 = quantile(z, 0.97), r = (z1 - z0) / 2, k = Math.max(quantile(x, 0.97) - r, 0.01), o = sub([0, y, (z0 + z1) / 2], P(bone)); capsules.push([name, id[bone], ...add(o, [-k, 0, 0]).map(r4), ...add(o, [k, 0, 0]).map(r4), r4(r)]); };
    slab('pelvis', 'hips', P('hips')[1] + 0.02); slab('belly', 'spine2', P('spine3')[1] - 0.02); slab('chest', 'chest', P('chest')[1] + (P('neck')[1] - P('chest')[1]) * 0.3); slab('shoulders', 'upper', P('uarmL')[1] - 0.045);
    const limb = (name: string, bone: string, bones: string[], a: V, e: V, need = 0.6): void => { const ax = sub(e, a), L = Math.hypot(...ax), u = unit(ax), m = this.of(bones), d: number[] = []; for (let i = 0; i < NP; i++) if (m[i] > need) { const r = [b[i * 3] - a[0], b[i * 3 + 1] - a[1], b[i * 3 + 2] - a[2]] as V, t = dot(r, u); if (t > L * 0.15 && t < L * 0.85) d.push(Math.hypot(...add(r, u, -t))); } capsules.push([name, id[bone], ...sub(a, P(bone)).map(r4), ...sub(e, P(bone)).map(r4), r4(quantile(d, 0.5))]); };
    const hm = this.of(['head']); let hz = 0, hn = 0; const hx: number[] = []; for (let i = 0; i < NP; i++) if (hm[i] > 0.5) { hz += b[i * 3 + 2]; hn++; if (b[i * 3 + 1] > top - 0.13) hx.push(b[i * 3]); } const hc = sub([0, top - 0.105, hz / hn], P('head')), hr = 0.5 * (quantile(hx, 0.99) - quantile(hx, 0.01));
    capsules.push(['head', id.head, ...add(hc, [0, 0.015, -0.012]).map(r4), ...add(hc, [0, -0.05, 0.018]).map(r4), r4(hr * 1.04)]); limb('neck', 'neck', ['neck'], P('neck'), P('head'), 0.3);
    for (const s of ['L', 'R']) { limb('uarm' + s, 'uarm' + s, ['uarm' + s, 'uarmT' + s], P('uarm' + s), P('farm' + s)); limb('farm' + s, 'farm' + s, ['farm' + s, 'farmT' + s], P('farm' + s), P('hand' + s)); const kd = sub(mid(P('f31' + s), P('f41' + s)), P('hand' + s)); capsules.push(['hand' + s, id['hand' + s], ...kd.map((x) => r4(x * 0.5)), ...kd.map(r4), 0.036]); limb('thigh' + s, 'thigh' + s, ['thigh' + s, 'glute' + s], P('thigh' + s), P('shin' + s)); limb('shin' + s, 'shin' + s, ['shin' + s], P('shin' + s), P('foot' + s)); capsules.push(['foot' + s, id['foot' + s], 0, -0.038, -0.02, ...sub(add(P('toe' + s), [0, 0.012, 0]), P('foot' + s)).map(r4), 0.036]); }
    return { lo: [...lo], hi: [...hi], joints, eye, anchors, capsules, tip: { L: [...E(2)], R: [...E(3)] }, toeTip: { L: [...E(4)], R: [...E(5)] }, spots: this.spots(b, nor, P, eye.L.r) };
  }
  /** Where each damage Spot is: bind position, atlas place, and how the atlas moves per metre going down and going sideways. Same order as `Spot`. */
  private spots(b: Float32Array, n: Float32Array, P: (n: string) => [number, number, number], r: number): RawBody['spots'] {
    const NP = this.np, S = this.S, ey = P('eyeL')[1]; let nose = [0, 0, -9]; for (let i = 0; i < NP; i++) if (Math.abs(b[i * 3]) < 0.012 && Math.abs(b[i * 3 + 1] - (ey - 0.038)) < 0.012 && b[i * 3 + 2] > nose[2]) nose = [b[i * 3], b[i * 3 + 1], b[i * 3 + 2]];
    const mix = (a: string, c: string, k: number, o: number[]): number[] => P(a).map((v, i) => v * k + P(c)[i] * (1 - k) + o[i]), out: RawBody['spots'] = [];
    const list: [number[], number[]][] = [];
    for (const [s, e] of [['L', 1], ['R', -1]] as const) list.push([P(('eye' + s)).map((v, i) => v + [e * 0.006, r * 1.35, 0.012][i]), [0, 0, 1]]); list.push([[nose[0], nose[1] + 0.012, nose[2]], [0, 0, 1]], [[0.012, nose[1] - 0.034, nose[2] - 0.015], [0, 0, 1]]);
    for (const [s, e] of [['L', 1], ['R', -1]] as const) list.push([P('eye' + s).map((v, i) => v + [e * 0.016, -0.034, 0][i]), [e * 0.4, 0, 1]]); list.push([[0.018, ey + 0.05, nose[2] - 0.02], [0, 0, 1]]); for (const e of [1, -1]) list.push([P('head').map((v, i) => v + [e * 0.09, 0.065, 0.02][i]), [e, 0, 0]]);
    for (const e of [1, -1]) list.push([P('chest').map((v, i) => v + [e * 0.14, 0.07, 0.08][i]), [e, 0, 0.4]]); list.push([P('spine3').map((v, i) => v + [-0.09, 0.03, 0.15][i]), [-0.4, 0, 1]], [P('chest').map((v, i) => v + [0, 0.03, 0.2][i]), [0, 0, 1]]);
    for (const [s, e] of [['L', 1], ['R', -1]] as const) list.push([mix('thigh' + s, 'shin' + s, 0.5, [e * 0.07, 0, 0.03]), [e, 0, 0.3]]); for (const [s, e] of [['L', 1], ['R', -1]] as const) list.push([mix('shin' + s, 'foot' + s, 0.62, [e * 0.05, 0, 0]), [e, 0, 0]]); for (const [s, e] of [['L', 1], ['R', -1]] as const) list.push([mix('farm' + s, 'hand' + s, 0.55, [e * 0.03, 0.03, 0]), [e, 0.4, 0]]);
    this.around ??= ((): Int32Array => { const o = new Int32Array(NP).fill(-1); for (let t = 0; t < this.tri.length; t += 6) for (let k = 0; k < 6; k++) if (o[this.tri[t + k]] < 0) o[this.tri[t + k]] = t; return o; })();
    for (const [p, d0] of list) {
      const l = Math.hypot(...d0), d = d0.map((x) => x / l); let best = 9, i = 0; for (let q = 0; q < NP; q++) { const o = q * 3, x = b[o] - p[0], y = b[o + 1] - p[1], z = b[o + 2] - p[2], c = Math.sqrt(x * x + y * y + z * z) + (n[o] * d[0] + n[o + 1] * d[1] + n[o + 2] * d[2] < 0.2 ? 0.05 : 0); if (c < best) { best = c; i = q; } }
      const N = [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]]; let dn = [N[0] * N[1], -1 + N[1] * N[1], N[2] * N[1]]; const dl = Math.max(1e-6, Math.hypot(...dn)); dn = dn.map((x) => x / dl); const sd = [dn[1] * N[2] - dn[2] * N[1], dn[2] * N[0] - dn[0] * N[2], dn[0] * N[1] - dn[1] * N[0]];
      // slope of the atlas on this quad: least squares over its corners
      const t = this.around[i], vs = [0, 1, 2, 5].map((k) => S.index[t + k]), me = vs.find((v) => S.of[v] === i) ?? S.index[t]; let aa = 0, ab = 0, bb = 0; const au = [0, 0], bu = [0, 0];
      for (const v of vs) { const o = S.of[v] * 3, x = [b[o] - b[i * 3], b[o + 1] - b[i * 3 + 1], b[o + 2] - b[i * 3 + 2]], a = x[0] * dn[0] + x[1] * dn[1] + x[2] * dn[2], c = x[0] * sd[0] + x[1] * sd[1] + x[2] * sd[2]; aa += a * a; ab += a * c; bb += c * c; for (let q = 0; q < 2; q++) { const u = (S.uv[v * 2 + q] - S.uv[me * 2 + q]) / 65535; au[q] += a * u; bu[q] += c * u; } }
      const det = aa * bb - ab * ab || 1e-12, G = [0, 1].map((q) => [(au[q] * bb - bu[q] * ab) / det, (bu[q] * aa - au[q] * ab) / det]);
      out.push({ p: [b[i * 3], b[i * 3 + 1], b[i * 3 + 2]], n: N, uv: [S.uv[me * 2] / 65535, S.uv[me * 2 + 1] / 65535], dn: [G[0][0], G[1][0]], sd: [G[0][1], G[1][1]] });
    } return out;
  }
  private around: Int32Array | null = null;
}
