/**
 * A WHOLE MOVEMENT AT ONCE. A transition on the ground is not a row of pictures, each put right on its own: that is what makes bodies pop. Here
 * both men are laid out over the whole movement, every joint at every moment, and all of it is settled together: bones keep their length, joints
 * their range, nobody is inside anybody or in the canvas, a hand that holds stays on what it holds, a foot that stands stays where it stands, and
 * through all of that every joint takes the smoothest way there is from the first moment to the last. A knee that has to come past a hip begins to
 * go round it long before it gets there, the way a man does who has done it a thousand times.
 *
 * Positions of joints as points, constraints projected one after the other (position based dynamics), time as one more direction in which
 * neighbours pull at each other. Pure numbers, no clock and no dice: the same two men and the same keys give the same movement on every machine.
 */
import { type Quat, type Vec, clampN, cross, dot, norm, perp, q4, qaxis, qbasis, qcopy, qexp, qlog, qmul, qrel, qrot, qrotInv, smooth, twistAngle, v3, vset } from '../../core/q';
import { R2D, RANGE, socket, spineLimit } from '../anatomy';
import type { BodySolver } from '../solver';

/** Points of a man. Four that make a pelvis, four that make a ribcage and the two shoulders on it, four that make a head, then elbows, wrists, knees, ankles, balls of the feet. */
export const enum K { HipL, HipR, PelT, PelF, ShL, ShR, RibB, RibF, RibS, RibU, Skull, HeadF, HeadT, HeadS, ElbL, ElbR, WrL, WrR, KnL, KnR, AnL, AnR, ToL, ToR, N }
const N = K.N, N3 = N * 3, F3 = N3 * 2;
/** Shares of the weight: a trunk is not moved by an arm that is in its way. */ const W = [0.35, 0.35, 0.35, 0.35, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.6, 0.6, 0.6, 0.6, 1, 1, 1.2, 1.2, 0.8, 0.8, 1, 1, 1.2, 1.2];
/** Furthest a trunk and a hand or foot go from one moment to the next, metres. */ const FAST = [0.11, 0.2];
/** Flesh gives this much, metres. */ const GIVE = 0.012, NEAR = 0.07;
interface Cap { r: number; /** where its two ends hang: points and shares */ ia: number[]; ca: number[]; ib: number[]; cb: number[]; name: string; limb: number; part: number }
interface Pair { p: Cap; q: Cap; bp: number; bq: number; /** their places among all volumes */ a: number; b: number; give: Float32Array; own: boolean }
/** A distance that is kept in one frame: a grip. */ interface Tie { f: number; i: number; j: number; d: number; w: number }
/** A point that stays put in one frame. */ interface Pin { f: number; i: number; x: number; y: number; z: number; w: number }
export interface WeaveReport { floor: number; trunk: number; limb: number; cross: number; at: string }

const A = v3(), B = v3(), C = v3(), D = v3(), F = v3(), X = v3(), Y = v3(), Z = v3(), Q: Quat = q4();
/** Shares of four points that make a fifth: Cramer. */
function shares(p: Vec, o: Vec[]): number[] {
  const m = (a: Vec, b: Vec, c: Vec): number => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]), s = (a: Vec, b: Vec): Vec => v3(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const e1 = s(o[1], o[0]), e2 = s(o[2], o[0]), e3 = s(o[3], o[0]), r = s(p, o[0]), d = m(e1, e2, e3), a = m(r, e2, e3) / d, b = m(e1, r, e3) / d, c = m(e1, e2, r) / d; return [1 - a - b - c, a, b, c];
}
/** How the bend and the turn of a back are shared out among its five joints: solver.ts, trunk(). */ const BENDS = [0.3, 0.52, 0.74, 0.92, 1], TURNS = [0.1, 0.22, 0.42, 0.85, 1];
class Man {
  /** From joint to joint up the back, from hips to the root of the neck; then neck and head; and from the middle of the hips to the hips bone. */ readonly back: Vec[] = []; readonly neck = v3(); readonly skull = v3(); readonly low = v3();
  readonly caps: Cap[] = []; readonly k: number; private readonly mid = v3(); readonly arm: { a: number; b: number }; readonly leg: { a: number; b: number }; readonly toe: number; readonly kneeToe: [number, number];
  constructor(readonly S: BodySolver) {
    const R = S.rig, id = R.id, r = R.rest, at = (n: string): Vec => v3(r[id[n] * 3], r[id[n] * 3 + 1], r[id[n] * 3 + 2]), k = (this.k = R.k), off = (p: Vec, x: number, y: number, z: number): Vec => v3(p[0] + x * k, p[1] + y * k, p[2] + z * k); this.arm = R.arm[0]; this.leg = R.leg[0];
    const hl = at('thighL'), hr = at('thighR'), hm = v3((hl[0] + hr[0]) / 2, hl[1], hl[2]), sm = at('upper'), hd = at('head'), pel = [hl, hr, off(hm, 0, 0.12, 0), off(hm, 0, 0, 0.12)], rib = [off(sm, 0, -0.1, 0.02), off(sm, 0, 0.05, 0.14), off(sm, 0.14, 0, 0), off(sm, 0, 0.12, 0)], head = [hd, off(hd, 0, 0, 0.1), off(hd, 0, 0.1, 0), off(hd, 0.1, 0, 0)];
    { const b = ['hips', 'spine1', 'spine2', 'spine3', 'chest', 'upper'].map(at); for (let i = 1; i < 6; i++) this.back.push(v3(b[i][0] - b[i - 1][0], b[i][1] - b[i - 1][1], b[i][2] - b[i - 1][2])); const n = at('neck'); for (let i = 0; i < 3; i++) { this.neck[i] = n[i] - b[5][i]; this.skull[i] = hd[i] - n[i]; this.low[i] = b[0][i] - hm[i]; } }
    this.toe = Math.hypot(...[0, 1, 2].map((i) => at('footL')[i] - at('toeL')[i])); { const b = this.leg.b, t = this.toe, rest = Math.atan2(at('footL')[1] - at('toeL')[1], at('toeL')[2] - at('footL')[2]), far = (up: number): number => { const g = Math.PI / 2 + rest - up / R2D; return Math.sqrt(b * b + t * t - 2 * b * t * Math.cos(g)); }; this.kneeToe = [far(34), far(-55)]; }
    const mix = (p: Vec, w: number): [number[], number[]] => { const i: number[] = [], c: number[] = []; if (w < 1) shares(p, pel).forEach((v, n) => { i.push(K.HipL + n); c.push(v * (1 - w)); }); if (w > 0) shares(p, rib).forEach((v, n) => { i.push(K.RibB + n); c.push(v * w); }); return [i, c]; };
    for (const c of R.capsules) {
      const n = c.name, side = n.endsWith('R') ? 1 : 0, base = n.slice(0, -1), ends = [c.a, c.b].map((o): [number[], number[]] => {
        const b = c.bone, p = v3(r[b * 3] + o[0], r[b * 3 + 1] + o[1], r[b * 3 + 2] + o[2]);
        if (n === 'pelvis') return mix(p, 0); if (n === 'belly') return mix(p, 0.45); if (n === 'chest') return mix(p, 0.85); if (n === 'shoulders') return mix(p, 1); if (n === 'head') { const q = shares(p, head); return [[K.Skull, K.HeadF, K.HeadT, K.HeadS], q]; } if (n === 'neck') return o === c.a ? mix(p, 1) : [[K.Skull], [1]];
        const e = o === c.b ? 1 : 0; if (base === 'uarm') return [[e ? K.ElbL + side : K.ShL + side], [1]]; if (base === 'farm') return [[(e ? K.WrL : K.ElbL) + side], [1]]; if (base === 'hand') { const f = (e ? 0.105 : 0.05) * k / this.arm.b; return [[K.ElbL + side, K.WrL + side], [-f, 1 + f]]; } if (base === 'thigh') return [[(e ? K.KnL : K.HipL) + side], [1]]; if (base === 'shin') return [[(e ? K.AnL : K.KnL) + side], [1]];
        return e ? [[K.AnL + side, K.ToL + side], [-0.05, 1.05]] : [[K.AnL + side, K.ToL + side], [1.05, -0.05]];
      });
      const limb = /^(uarm|farm|hand)/.test(n) ? side : /^(thigh|shin|foot)/.test(n) ? 2 + side : -1, part = limb < 0 ? -1 : /^(uarm|thigh)/.test(n) ? 0 : /^(farm|shin)/.test(n) ? 1 : 2; this.caps.push({ name: n, r: base === 'foot' ? c.r * 0.9 : c.r, ia: ends[0][0], ca: ends[0][1], ib: ends[1][0], cb: ends[1][1], limb, part });
    }
  }
  /** The points of the pose the solver holds. */
  read(o: Float64Array, at: number): void {
    const P = this.S.pose, R = this.S.rig, id = R.id, k = this.k, put = (i: number, p: ArrayLike<number>): void => { o[at + i * 3] = p[0]; o[at + i * 3 + 1] = p[1]; o[at + i * 3 + 2] = p[2]; }, off = (i: number, p: Vec, q: Quat, x: number, y: number, z: number): void => { vset(A, x * k, y * k, z * k); qrot(A, q, A); A[0] += p[0]; A[1] += p[1]; A[2] += p[2]; put(i, A); };
    const hl = P.P[id.thighL], hr = P.P[id.thighR], m = this.mid; for (let i = 0; i < 3; i++) m[i] = (hl[i] + hr[i]) / 2; put(K.HipL, hl); put(K.HipR, hr); off(K.PelT, m, P.W[id.hips], 0, 0.12, 0); off(K.PelF, m, P.W[id.hips], 0, 0, 0.12);
    const u = P.P[id.upper], uq = P.W[id.upper]; put(K.ShL, P.P[R.arm[0].root]); put(K.ShR, P.P[R.arm[1].root]); off(K.RibB, u, uq, 0, -0.1, 0.02); off(K.RibF, u, uq, 0, 0.05, 0.14); off(K.RibS, u, uq, 0.14, 0, 0); off(K.RibU, u, uq, 0, 0.12, 0);
    const h = P.P[id.head], hq = P.W[id.head]; put(K.Skull, h); off(K.HeadF, h, hq, 0, 0, 0.1); off(K.HeadT, h, hq, 0, 0.1, 0); off(K.HeadS, h, hq, 0.1, 0, 0);
    for (let s = 0; s < 2; s++) { put(K.ElbL + s, P.P[R.arm[s].mid]); put(K.WrL + s, P.P[R.arm[s].end]); put(K.KnL + s, P.P[R.leg[s].mid]); put(K.AnL + s, P.P[R.leg[s].end]); put(K.ToL + s, P.P[id[s ? 'toeR' : 'toeL']]); }
  }
}
const GROUPS = [[K.HipL, K.HipR, K.PelT, K.PelF], [K.RibB, K.RibF, K.RibS, K.RibU], [K.Skull, K.HeadF, K.HeadT, K.HeadS]];
/** Kept at the length they have in the first layout: within a pelvis, a ribcage, a head, and head on ribcage. */
const RIGID: [number, number][] = []; for (const g of GROUPS) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) RIGID.push([g[i], g[j]]);
for (const j of GROUPS[1]) RIGID.push([K.Skull, j], [K.ShL, j], [K.ShR, j]);
/** Kept near it: a back is a little longer or shorter as it bends. */ const LOOSE: [number, number][] = [[K.PelT, K.RibB], [K.HipL, K.RibB], [K.HipR, K.RibB], [K.PelF, K.RibF], [K.PelT, K.ShL], [K.PelT, K.ShR], [K.HeadF, K.RibF], [K.HeadT, K.RibF], [K.HeadS, K.ShL], [K.HeadF, K.ShL], [K.HeadF, K.ShR]];

export class Weave {
  readonly men: [Man, Man]; n = 0; x = new Float64Array(0); private g = new Float64Array(0); private y = new Float64Array(0); private rig = new Float32Array(0); private loose = new Float32Array(0); private readonly pairs: Pair[] = []; private readonly live: number[][] = []; readonly ties: Tie[] = []; readonly pins: Pin[] = [];
  /** Shares of every point that may be moved in a frame: the first and the last are what they are. */ private ends = [true, true];
  constructor(S: readonly [BodySolver, BodySolver]) {
    this.men = [new Man(S[0]), new Man(S[1])]; const [a, b] = this.men, give = (): Float32Array => new Float32Array(2);
    for (const p of a.caps) for (const q of b.caps) if (!(p.name === 'neck' && q.limb < 0 && q.name !== 'head') && !(q.name === 'neck' && p.limb < 0 && p.name !== 'head') && !(p.part === 2 && p.limb < 2 && q.part === 2 && q.limb < 2)) this.pairs.push({ p, q, bp: 0, bq: 1, a: a.caps.indexOf(p), b: a.caps.length + b.caps.indexOf(q), give: give(), own: false });
    for (let m = 0; m < 2; m++) { const c = this.men[m].caps; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) { const p = c[i].limb >= 0 ? c[i] : c[j], q = p === c[i] ? c[j] : c[i]; if (p.limb < 0 || p.limb === q.limb) continue; if (q.limb < 0) { if (p.part === 0 || q.name === 'neck' || p.limb > 1 && (q.name === 'pelvis' || q.name === 'belly' && p.part < 2)) continue; } else if (p.part === 0 && q.part === 0) continue; this.pairs.push({ p, q, bp: m, bq: m, a: m * a.caps.length + c.indexOf(p), b: m * a.caps.length + c.indexOf(q), give: give(), own: true }); } }
  }
  /** Room for a movement of `n` moments. */
  begin(n: number): void { this.n = n; this.x = new Float64Array(n * F3); this.g = new Float64Array(n * F3); this.y = new Float64Array(n * F3); this.rig = new Float32Array(n * 2 * RIGID.length); this.loose = new Float32Array(n * 2 * LOOSE.length); this.down = new Uint8Array(n * 2); this.ties.length = this.pins.length = 0; }
  /** The first layout of moment f: what both solvers hold now. */
  put(f: number): void { this.men[0].read(this.x, f * F3); this.men[1].read(this.x, f * F3 + N3); }
  at(f: number, man: number, i: number): number { return f * F3 + man * N3 + i * 3; }
  private gap(i: number, j: number): number { const x = this.x, a = x[i] - x[j], b = x[i + 1] - x[j + 1], c = x[i + 2] - x[j + 2]; return Math.sqrt(a * a + b * b + c * c); }
  /** `d`: as far as it is to be; else as far as it is. */ tie(f: number, i: number, j: number, w: number, d = this.gap(i, j)): void { this.ties.push({ f, i, j, d, w }); }
  /** How far a point is from where a hand or foot would be, moved by `by`. */ gapFrom(i: number, by: ArrayLike<number>, j: number): number { const x = this.x; return Math.hypot(x[i] + by[0] - x[j], x[i + 1] + by[1] - x[j + 1], x[i + 2] + by[2] - x[j + 2]); }
  pin(f: number, i: number, w: number, y = -1): void { this.pins.push({ f, i, x: this.x[i], y: y < 0 ? this.x[i + 1] : y, z: this.x[i + 2], w }); }

  /** Who lies on the canvas, for a position on its own: he sinks onto it as far as the other man lets him. */ readonly lies = [false, false];
  /** [moment * 2 + man]: 1 = he is on the canvas with something at this moment, foot, knee, hand or back. Nobody floats who has not been thrown. */ down = new Uint8Array(0);
  /** Air under the lowest part of him, metres. */ gapUnder(f: number, m: number): number { let y = 9; const o = f * F3 + m * N3; for (const c of this.men[m].caps) { this.end(o, c.ia, c.ca, P1); y = Math.min(y, P1[1] - c.r); this.end(o, c.ib, c.cb, P1); y = Math.min(y, P1[1] - c.r); } return y; }
  /** Air under his back or belly, metres. */ private air(m: number): number { let y = 9; for (const c of this.men[m].caps) if (c.limb < 0 && c.name !== 'neck' && c.name !== 'head') { this.end(m * N3, c.ia, c.ca, P1); y = Math.min(y, P1[1] - c.r); this.end(m * N3, c.ib, c.cb, P1); y = Math.min(y, P1[1] - c.r); } return y; }
  /** Everything is laid out: what it was is remembered. */
  start(hold: readonly [boolean, boolean] = [true, true]): void {
    const { n, x, g } = this, last = n - 1; this.ends = [hold[0], hold[1]]; g.set(x);
    for (let f = 0; f < n; f++) for (let m = 0; m < 2; m++) { const o = f * F3 + m * N3; RIGID.forEach(([i, j], r) => { this.rig[(f * 2 + m) * RIGID.length + r] = this.gap(o + i * 3, o + j * 3); }); LOOSE.forEach(([i, j], r) => { this.loose[(f * 2 + m) * LOOSE.length + r] = this.gap(o + i * 3, o + j * 3); }); }
    for (const p of this.pairs) for (const e of [0, 1]) { this.touch(p, e ? last : 0); p.give[e] = Math.max(0, HD.need - HD.d - 1e-4); }
  }
  /** Where the solver has put this man's shoulders on his ribs, now that his arms are somewhere else than in the first layout. */
  shoulders(f: number, m: number): void { const t = this.probe, o = (f * 2 + m) * RIGID.length; this.men[m].read(t, 0); RIGID.forEach(([i, j], r) => { if (i !== K.ShL && i !== K.ShR) return; const a = t[i * 3] - t[j * 3], b = t[i * 3 + 1] - t[j * 3 + 1], c = t[i * 3 + 2] - t[j * 3 + 2]; this.rig[o + r] = Math.sqrt(a * a + b * b + c * c); }); }
  private readonly probe = new Float64Array(N3);
  /** Settle everything: rounds `from` to `to` of `rounds`, which trades time for quality. */
  run(from: number, to0: number, rounds: number, smoothBy: (f: number) => number = () => 1): void {
    const { n, x, g, y } = this, last = n - 1; const sm = new Float32Array(n); for (let f = 0; f < n; f++) sm[f] = smoothBy(f); const f0 = this.ends[0] ? 1 : 0, still = n < 2, f1 = this.ends[1] ? last - 1 : last;
    for (let it = from; it < to0; it++) {
      const a = it / Math.max(1, rounds - 1); if (it % 8 === 0) this.look();
      // the smoothest way: every point against what its neighbours in time say, and a little towards where the plan has it
      const soft = a > 0.93 ? 0.25 : 0.62, to = 0.05 * (1 - smooth(0.2, 0.9, a)) + 0.004;
      if (still) { const to1 = 0.02 * (1 - smooth(0.3, 0.8, a)); for (let i = 0; i < F3; i++) x[i] += (g[i] - x[i]) * to1; if (a < 0.8) for (let m = 0; m < 2; m++) if (this.lies[m] && this.air(m) > 0.008) for (let i = 0; i < N; i++) x[m * N3 + i * 3 + 1] -= 0.0011; } else for (let s = 0; s < (a > 0.93 ? 1 : 3); s++) {
        y.set(x); for (let f = f0; f <= f1; f++) { const o = f * F3, p1 = Math.max(0, f - 1) * F3, p2 = Math.max(0, f - 2) * F3, n1 = Math.min(last, f + 1) * F3, n2 = Math.min(last, f + 2) * F3, k = soft * sm[f]; for (let i = 0; i < F3; i++) x[o + i] = y[o + i] - (k * (y[p2 + i] - 4 * y[p1 + i] + 6 * y[o + i] - 4 * y[n1 + i] + y[n2 + i])) / 8 + (g[o + i] - y[o + i]) * to; }
      }
      if (!still) for (let f = 1; f <= last; f++) for (let m = 0; m < 2; m++) { const o = f * F3 + m * N3; for (let i = 0; i < N; i++) this.link(o + i * 3, o - F3 + i * 3, f > f1 ? 0 : 1, f - 1 < f0 ? 0 : 1, 0, i < K.ElbL ? FAST[0] : FAST[1], 0.8); }
      for (const p of this.pins) if (p.f >= f0 && p.f <= f1) { x[p.i] += (p.x - x[p.i]) * p.w; x[p.i + 1] += (p.y - x[p.i + 1]) * p.w; x[p.i + 2] += (p.z - x[p.i + 2]) * p.w; }
      for (const t of this.ties) if (t.f >= f0 && t.f <= f1) this.link(t.i, t.j, 1, 0.35, t.d, t.d, t.w);
      if (!still) for (let f = f0; f <= f1; f++) for (let m = 0; m < 2; m++) if (this.down[f * 2 + m]) { const g = this.gapUnder(f, m) - 0.01; if (g > 0) for (let i = 0; i < N; i++) x[f * F3 + m * N3 + i * 3 + 1] -= g * 0.5; }
      for (let f = f0; f <= f1; f++) { this.touching(f, 0.8); this.bones(f, it % 3 === 0 || a > 0.9); this.floor(f); if (a > 0.9) { this.touching(f, 1); this.floor(f); this.bones(f, true); } }
    }
  }
  /** A point pair brought between two distances. */
  private link(i: number, j: number, wi: number, wj: number, lo: number, hi: number, k: number): void {
    const x = this.x, a = x[i] - x[j], b = x[i + 1] - x[j + 1], c = x[i + 2] - x[j + 2], d = Math.sqrt(a * a + b * b + c * c); if (d < 1e-6 || d >= lo && d <= hi) return; const e = ((d - (d < lo ? lo : hi)) / d) * k / (wi + wj), p = e * wi, q = e * wj; x[i] -= a * p; x[i + 1] -= b * p; x[i + 2] -= c * p; x[j] += a * q; x[j + 1] += b * q; x[j + 2] += c * q;
  }
  private bones(f: number, sockets: boolean): void {
    for (let m = 0; m < 2; m++) {
      const o = f * F3 + m * N3, M = this.men[m], R0 = (f * 2 + m) * RIGID.length, L0 = (f * 2 + m) * LOOSE.length; 
      for (let r = 0; r < LOOSE.length; r++) { const [i, j] = LOOSE[r], d = this.loose[L0 + r]; this.link(o + i * 3, o + j * 3, 1, 1, d * 0.88 - 0.01, d * 1.1 + 0.01, 0.6); }
      for (let q = 0; q < 2; q++) for (let r = 0; r < RIGID.length; r++) { const [i, j] = RIGID[r], d = this.rig[R0 + r]; this.link(o + i * 3, o + j * 3, W[i], W[j], d, d, 1); }
      for (let s = 0; s < 2; s++) {
        const sh = o + (K.ShL + s) * 3, el = o + (K.ElbL + s) * 3, wr = o + (K.WrL + s) * 3, hi = o + (K.HipL + s) * 3, kn = o + (K.KnL + s) * 3, an = o + (K.AnL + s) * 3, to = o + (K.ToL + s) * 3, { a, b } = M.arm, l = M.leg;
        this.link(sh, wr, 0.3, 1, (a + b) * 0.32, (a + b) * 0.999, 1); this.link(hi, an, 0.3, 1, (l.a + l.b) * 0.31, (l.a + l.b) * 0.999, 1); this.link(sh, el, 0.25, 1, a, a, 1); this.link(el, wr, 1, 1, b, b, 1); this.link(hi, kn, 0.25, 1, l.a, l.a, 1); this.link(kn, an, 1, 1, l.b, l.b, 1); this.link(an, to, 0.6, 1, M.toe, M.toe, 1); this.link(kn, to, 0.4, 1, M.kneeToe[0], M.kneeToe[1], 1);
      }
      if (sockets) { this.spine(o, M); this.sockets(o, M); }
    }
  }
  /** A ribcage is where the back has it, as it is bent between hips and chest, and a head where the neck has it: both as solver.ts will draw them. */
  private spine(o: number, M: Man): void {
    const x = this.x, hl = o + K.HipL * 3, hr = o + K.HipR * 3; qcopy(QP, this.frame(o, false)); qcopy(QC, this.frame(o, true)); qrel(QR, QP, QC); if (QR[3] < 0) for (let i = 0; i < 4; i++) QR[i] *= -1; vset(A, 0, 1, 0); let tw = twistAngle(QR, A); qaxis(Q2, 0, 1, 0, -tw); qmul(Q3, QR, Q2); qlog(T, Q3); tw = spineLimit(T, tw, RANGE.back, 4);
    qrot(A, QP, M.low); for (let i = 0; i < 3; i++) B[i] = (x[hl + i] + x[hr + i]) / 2 + A[i]; qcopy(QR, QP); for (let j = 0; j < 5; j++) { qrot(A, QR, M.back[j]); for (let i = 0; i < 3; i++) B[i] += A[i]; vset(A, T[0] * BENDS[j], T[1] * BENDS[j], T[2] * BENDS[j]); qexp(Q2, A); qaxis(Q3, 0, 1, 0, tw * TURNS[j]); qmul(Q2, Q2, Q3); qmul(QR, QP, Q2); }
    // B: the root of the neck, QR: the ribcage. The points go there as one, and the hips a little towards them
    this.lead(o, GROUPS[1], K.RibB, QC, QR, vset(D, 0, -0.1 * M.k, 0.02 * M.k), B, 0.5, GROUPS[0]);
    qcopy(QC, this.frame(o, true)); const rb = o + K.RibB * 3; qrot(A, QC, vset(A, 0, -0.1 * M.k, 0.02 * M.k)); for (let i = 0; i < 3; i++) B[i] = x[rb + i] - A[i]; this.face(o); qcopy(QP, QH); qrel(QR, QC, QP); if (QR[3] < 0) for (let i = 0; i < 4; i++) QR[i] *= -1; vset(A, 0, 1, 0); tw = twistAngle(QR, A); qaxis(Q2, 0, 1, 0, -tw); qmul(Q3, QR, Q2); qlog(T, Q3); tw = spineLimit(T, tw, RANGE.neck, 4);
    qrot(A, QC, M.neck); for (let i = 0; i < 3; i++) B[i] += A[i]; vset(A, T[0] * 0.46, T[1] * 0.46, T[2] * 0.46); qexp(Q2, A); qaxis(Q3, 0, 1, 0, tw * 0.46); qmul(Q2, Q2, Q3); qmul(QR, QC, Q2); qrot(A, QR, M.skull); for (let i = 0; i < 3; i++) B[i] += A[i]; qexp(Q2, T); qaxis(Q3, 0, 1, 0, tw); qmul(Q2, Q2, Q3); qmul(QR, QC, Q2); this.lead(o, GROUPS[2], K.Skull, QP, QR, vset(D, 0, 0, 0), B, 0.6, GROUPS[1]);
  }
  /** A group of points, standing as `from` round one of them, brought `w` of the way to where it stands as `to` with that one at `at` + `off`. `back`: what gives way for it. */
  private lead(o: number, g: number[], about: number, from: Quat, to: Quat, off: Vec, at: Vec, w: number, back: number[]): void {
    const x = this.x, a = o + about * 3; qrot(A, to, off); for (let i = 0; i < 3; i++) { C[i] = at[i] + A[i]; X[i] = x[a + i]; } let mx = 0, my = 0, mz = 0; for (const k of g) { const q = o + k * 3; for (let i = 0; i < 3; i++) Y[i] = x[q + i] - X[i]; qrotInv(Y, from, Y); qrot(Y, to, Y); const dx = (C[0] + Y[0] - x[q]) * w, dy = (C[1] + Y[1] - x[q + 1]) * w, dz = (C[2] + Y[2] - x[q + 2]) * w; x[q] += dx; x[q + 1] += dy; x[q + 2] += dz; mx += dx; my += dy; mz += dz; }
    for (const k of back) { const q = o + k * 3; x[q] -= mx * 0.08; x[q + 1] -= my * 0.08; x[q + 2] -= mz * 0.08; }
  }
  /** Which way the head looks, into QH. */
  face(o: number): Quat { const x = this.x, s = o + K.Skull * 3, f = o + K.HeadF * 3, t = o + K.HeadT * 3; for (let i = 0; i < 3; i++) { Z[i] = x[f + i] - x[s + i]; Y[i] = x[t + i] - x[s + i]; } norm(Z); perp(Y, Z); cross(X, Y, Z); return qbasis(QH, X, Y, Z); }
  /** Shoulders and hips as they are: anatomy.ts says where the bone goes, and knee and ankle go most of the way there. */
  private sockets(o: number, M: Man): void {
    const x = this.x, p = (v: Vec, i: number): Vec => { v[0] = x[o + i * 3]; v[1] = x[o + i * 3 + 1]; v[2] = x[o + i * 3 + 2]; return v; };
    for (let l = 0; l < 4; l++) {
      const arm = l < 2, s = l & 1, e = s ? -1 : 1, i0 = arm ? K.ShL : K.HipL, root = i0 + s, mid = (arm ? K.ElbL : K.KnL) + s, end = (arm ? K.WrL : K.AnL) + s, d = arm ? M.arm : M.leg;
      if (!arm) this.foot(o, root, mid, end, K.ToL + s, M); this.frame(o, arm); p(A, root); p(B, mid); p(C, end); for (let i = 0; i < 3; i++) { D[i] = B[i] - A[i]; F[i] = C[i] - B[i]; } norm(D); norm(F); const bend = Math.acos(clampN(dot(D, F), -1, 1)); if (perp(F, D) < 1e-3) continue; const sure = smooth(0.15, 0.5, bend); qrotInv(D, Q, D); qrotInv(F, Q, F);
      X.set(D); Y.set(F); const most = (arm ? RANGE.elbow.flex : RANGE.knee.flex) / R2D, b = Math.min(bend, most); if (!socket(arm, D, F, e, b * R2D, 0.7) && b === bend) continue; if (sure < 1) for (let i = 0; i < 3; i++) F[i] = Y[i] + (F[i] - Y[i]) * sure; perp(F, D); qrot(D, Q, D); qrot(F, Q, F);
      const c = Math.cos(b), n = Math.sin(b); for (let i = 0; i < 3; i++) { const k1 = A[i] + D[i] * d.a, k2 = k1 + (D[i] * c + F[i] * n) * d.b, m1 = (k1 - B[i]) * 0.5, m2 = (k2 - C[i]) * 0.5; x[o + mid * 3 + i] += m1; x[o + end * 3 + i] += m2; if (!arm) x[o + (K.ToL + s) * 3 + i] += m2; x[o + root * 3 + i] -= m1 * 0.2; }
    }
  }
  /** Toes point where the knee points: not back, and hardly out to the side. A straight leg does not say where that is. */
  private foot(o: number, root: number, mid: number, end: number, toe: number, M: Man): void {
    const x = this.x, h = o + root * 3, k = o + mid * 3, a = o + end * 3, t = o + toe * 3; for (let i = 0; i < 3; i++) { D[i] = x[a + i] - x[k + i]; F[i] = x[k + i] - x[h + i]; C[i] = x[t + i] - x[a + i]; } norm(D); norm(F); const straight = dot(D, F); if (straight > 0.985) return; if (perp(F, D) < 1e-3) return; cross(X, D, F); const w = smooth(0.985, 0.9, straight) * 0.5, side = dot(C, X), fore = dot(C, F), down = dot(C, D), most = 0.5 * M.toe; let s1 = clampN(side, -most, most), f1 = Math.max(fore, 0.12 * M.toe); if (s1 === side && f1 === fore) return; const q = Math.sqrt(Math.max(0, M.toe * M.toe - s1 * s1)) / (Math.hypot(f1, down) || 1e-6); f1 *= q; const d1 = down * q; for (let i = 0; i < 3; i++) x[t + i] += (X[i] * s1 + F[i] * f1 + D[i] * d1 - C[i]) * w;
  }
  /** Which way pelvis or ribcage stands, into Q. The marks on a ribcage belong to the bone; shoulders say nothing, for they move on it. */
  frame(o: number, rib: boolean): Quat {
    const x = this.x; if (rib) { const b = o + K.RibB * 3, f = o + K.RibF * 3, u = o + K.RibU * 3; for (let i = 0; i < 3; i++) { Y[i] = x[u + i] - x[b + i]; Z[i] = x[f + i] - x[b + i]; } cross(X, Y, Z); norm(X); perp(Y, X); cross(Z, X, Y); for (let i = 0; i < 3; i++) { const v = Y[i], z = Z[i]; Y[i] = v * CR + z * SR; Z[i] = z * CR - v * SR; } }
    else { const l = o + K.HipL * 3, r = l + 3, t = o + K.PelT * 3; for (let i = 0; i < 3; i++) { X[i] = x[l + i] - x[r + i]; Y[i] = x[t + i] - (x[l + i] + x[r + i]) / 2; } norm(X); perp(Y, X); cross(Z, X, Y); } return qbasis(Q, X, Y, Z);
  }
  private floor(f: number): void {
    const x = this.x; for (let m = 0; m < 2; m++) { const o = f * F3 + m * N3; for (const c of this.men[m].caps) for (let e = 0; e < 2; e++) { const I = e ? c.ib : c.ia, S = e ? c.cb : c.ca; let y = 0, q = 0; for (let i = 0; i < I.length; i++) { y += x[o + I[i] * 3 + 1] * S[i]; q += S[i] * S[i]; } const d = c.r - 0.008 - y; if (d <= 0) continue; for (let i = 0; i < I.length; i++) x[o + I[i] * 3 + 1] += (d * S[i]) / q; } }
  }
  /** Which bodies come near each other at which moment: middles first, the rest only for those that could. */
  private look(): void {
    const all = this.men.map((m) => m.caps), C = this.mids ??= new Float64Array((all[0].length + all[1].length) * 4), n0 = all[0].length; for (let f = 0; f < this.n; f++) {
      const l = (this.live[f] ??= []); l.length = 0; for (let m = 0; m < 2; m++) for (let i = 0; i < all[m].length; i++) { const c = all[m][i], q = (m * n0 + i) * 4, o = f * F3 + m * N3; this.end(o, c.ia, c.ca, P1); this.end(o, c.ib, c.cb, P2); C[q] = (P1[0] + P2[0]) / 2; C[q + 1] = (P1[1] + P2[1]) / 2; C[q + 2] = (P1[2] + P2[2]) / 2; C[q + 3] = Math.hypot(P1[0] - P2[0], P1[1] - P2[1], P1[2] - P2[2]) / 2 + c.r; }
      for (let i = 0; i < this.pairs.length; i++) { const p = this.pairs[i], a = p.a * 4, b = p.b * 4, x = C[a] - C[b], y = C[a + 1] - C[b + 1], z = C[a + 2] - C[b + 2], r = C[a + 3] + C[b + 3] + NEAR; if (x * x + y * y + z * z > r * r) continue; this.touch(p, f); if (HD.d < HD.need + NEAR) l.push(i); }
    } this.live.length = this.n;
  }
  private mids: Float64Array | null = null;
  private end(o: number, I: number[], S: number[], v: Vec): void { const x = this.x; let a = 0, b = 0, c = 0; for (let i = 0; i < I.length; i++) { const k = o + I[i] * 3, s = S[i]; a += x[k] * s; b += x[k + 1] * s; c += x[k + 2] * s; } v[0] = a; v[1] = b; v[2] = c; }
  private touch(p: Pair, f: number): void { const a = f * F3 + p.bp * N3, b = f * F3 + p.bq * N3; this.end(a, p.p.ia, p.p.ca, P1); this.end(a, p.p.ib, p.p.cb, P2); this.end(b, p.q.ia, p.q.ca, P3); this.end(b, p.q.ib, p.q.cb, P4); near(P1, P2, P3, P4); HD.need = p.p.r + p.q.r - (p.own ? GIVE * 2 : GIVE); }
  /** Out of each other, as far as they are not in each other at the beginning or the end anyway. */
  private touching(f: number, k: number): void {
    const L = this.live[f], u = this.n < 2 ? 0 : f / (this.n - 1), e0 = this.n < 2 ? 0 : this.ends[0] ? 1 - smooth(0, 0.22, u) : 0, e1 = this.n < 2 ? 0 : this.ends[1] ? smooth(0.78, 1, u) : 0; for (let q = 0; q < L.length; q++) {
      const p = this.pairs[L[q]]; this.touch(p, f); const d = HD.need - HD.d - Math.max(p.give[0] * e0, p.give[1] * e1); if (d <= 0) continue; const s = HD.s, t = HD.t, a = f * F3 + p.bp * N3, b = f * F3 + p.bq * N3; let w = 0; const c = p.p, h = p.q;
      for (let i = 0; i < c.ia.length; i++) { const v = c.ca[i] * (1 - s); w += v * v * W[c.ia[i]]; } for (let i = 0; i < c.ib.length; i++) { const v = c.cb[i] * s; w += v * v * W[c.ib[i]]; } for (let i = 0; i < h.ia.length; i++) { const v = h.ca[i] * (1 - t); w += v * v * W[h.ia[i]]; } for (let i = 0; i < h.ib.length; i++) { const v = h.cb[i] * t; w += v * v * W[h.ib[i]]; }
      const g = (Math.min(d, 0.05) * k) / Math.max(0.05, w); this.move(a, c.ia, c.ca, g * (1 - s)); this.move(a, c.ib, c.cb, g * s); this.move(b, h.ia, h.ca, -g * (1 - t)); this.move(b, h.ib, h.cb, -g * t);
    }
  }
  private move(o: number, I: number[], S: number[], g: number): void { const x = this.x; for (let i = 0; i < I.length; i++) { const k = o + I[i] * 3, v = g * S[i] * W[I[i]]; x[k] += HD.x * v; x[k + 1] += HD.y * v; x[k + 2] += HD.z * v; } }

  /** One number for how bad a movement still is: how deep and how long bodies are in each other and in the canvas, and how fast anything has to go. */
  cost(): number { this.look(); let c = 0; const sq = (v: number, free: number): number => (v > free ? (v - free) ** 1.5 : 0), x = this.x; for (let f = 0; f < this.n; f++) { for (let m = 0; m < 2; m++) { if (this.down[f * 2 + m]) c += 2 * sq(this.gapUnder(f, m) * 100, 2.5); for (const k of this.men[m].caps) for (const [I, S] of [[k.ia, k.ca], [k.ib, k.cb]]) { this.end(f * F3 + m * N3, I, S, P1); c += sq((k.r - P1[1]) * 100, 3); } if (f) { const o = f * F3 + m * N3; for (let i = 0; i < N; i++) { const q = o + i * 3; c += 0.25 * sq(this.gap(q, q - F3) * 100, i < K.ElbL ? 9 : 19); } } if (f > 1) { const o = f * F3 + m * N3; for (let i = 0; i < N; i++) { const q = o + i * 3; c += 0.12 * sq(Math.hypot(x[q] - 2 * x[q - F3] + x[q - 2 * F3], x[q + 1] - 2 * x[q + 1 - F3] + x[q + 1 - 2 * F3], x[q + 2] - 2 * x[q + 2 - F3] + x[q + 2 - 2 * F3]) * 100, 7); } } } for (const q of this.live[f]) { const p = this.pairs[q]; this.touch(p, f); const d = (HD.need + GIVE - HD.d) * 100; if (d > 2.5) c += sq(d, p.own ? 5 : p.p.limb < 0 && p.q.limb < 0 ? 2.5 : 3.2); } } return c; }
  /** Where it is worst: [when 0..1, man, limb or -1 for his trunk, how bad]. */
  hot(): [number, number, number, number][] { const o: [number, number, number, number][] = [], x = this.x, last = Math.max(1, this.n - 1); for (let f = 0; f < this.n; f++) { for (const q of this.live[f]) { const p = this.pairs[q]; this.touch(p, f); const d = (HD.need + GIVE - HD.d) * 100 - (p.own ? 5 : 3); if (d > 0) o.push([f / last, p.bp, p.p.limb, d], [f / last, p.bq, p.q.limb, d]); } for (let m = 0; m < 2; m++) { for (const k of this.men[m].caps) for (const [I, S] of [[k.ia, k.ca], [k.ib, k.cb]]) { this.end(f * F3 + m * N3, I, S, P1); const d = (k.r - P1[1]) * 100 - 3; if (d > 0) o.push([f / last, m, k.limb, d]); } if (f) for (const [i, l] of [[K.WrL, 0], [K.WrR, 1], [K.AnL, 2], [K.AnR, 3], [K.PelT, -1]]) { const q = f * F3 + m * N3 + i * 3, d = this.gap(q, q - F3) * 100 - (l < 0 ? 9 : 19); void x; if (d > 0) o.push([f / last, m, l, d * 0.4]); } } } return o; }
  /** What is left that should not be: the deepest anything goes, centimetres. */
  report(): WeaveReport { const o: WeaveReport = { floor: 0, trunk: 0, limb: 0, cross: 0, at: '' }; const at = { floor: '', trunk: '', limb: '', cross: '' };
    for (let f = 0; f < this.n; f++) { for (let m = 0; m < 2; m++) for (const c of this.men[m].caps) for (const [I, S] of [[c.ia, c.ca], [c.ib, c.cb]]) { this.end(f * F3 + m * N3, I, S, P1); const d = (c.r - P1[1]) * 100; if (d > o.floor) { o.floor = d; at.floor = `${m}${c.name}@${f}`; } } for (const p of this.pairs) { if (p.own) continue; this.touch(p, f); const d = (HD.need + GIVE - HD.d) * 100, k = p.p.limb < 0 && p.q.limb < 0 ? 'trunk' : p.p.limb < 0 || p.q.limb < 0 ? 'limb' : 'cross'; if (d > o[k]) { o[k] = d; at[k] = `${p.p.name}/${p.q.name}@${f}`; } } } o.at = Object.values(at).join('  '); return o; }
}
/** The marks stand this far from upright. */ const AR = Math.atan2(0.02, 0.22), CR = Math.cos(AR), SR = Math.sin(AR);
const QP = q4(), QC = q4(), QR = q4(), QH = q4(), Q2 = q4(), Q3 = q4(), T = v3();
const P1 = v3(), P2 = v3(), P3 = v3(), P4 = v3(), HD = { d: 0, s: 0, t: 0, x: 0, y: 1, z: 0, need: 0 };
/** segSeg of collide.ts into plain numbers. */
function near(p1: Vec, q1: Vec, p2: Vec, q2: Vec): void {
  const ux = q1[0] - p1[0], uy = q1[1] - p1[1], uz = q1[2] - p1[2], vx = q2[0] - p2[0], vy = q2[1] - p2[1], vz = q2[2] - p2[2], rx = p1[0] - p2[0], ry = p1[1] - p2[1], rz = p1[2] - p2[2], a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * rx + vy * ry + vz * rz, c = ux * rx + uy * ry + uz * rz, b = ux * vx + uy * vy + uz * vz, den = a * e - b * b; let s = den > 1e-9 ? clampN((b * f - c * e) / den, 0, 1) : 0.5, t = e > 1e-10 ? (b * s + f) / e : 0;
  if (t < 0) { t = 0; s = a > 1e-10 ? clampN(-c / a, 0, 1) : 0; } else if (t > 1) { t = 1; s = a > 1e-10 ? clampN((b - c) / a, 0, 1) : 0; } const x = rx + ux * s - vx * t, y = ry + uy * s - vy * t, z = rz + uz * s - vz * t, d = Math.sqrt(x * x + y * y + z * z); HD.s = s; HD.t = t; HD.d = d; if (d > 1e-7) { HD.x = x / d; HD.y = y / d; HD.z = z / d; } else { HD.x = 0; HD.y = 1; HD.z = 0; }
}
