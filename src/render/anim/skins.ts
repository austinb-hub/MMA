/**
 * Two solid men (solid.ts) asked against each other: where is the skin of the one inside the other, how deep, and which way is out.
 * Parts are carried by whoever turns or moves them (flesh.ts) without posing the whole man again, so this can be asked many times in one tick.
 */
import { type Quat, type Vec, q4, qcopy, qmul, qrot, v3, vadd, vcopy, vsub } from '../core/q';
import { type Part, type Solid, G, depthAt } from './solid';
import type { BodySolver, Pose } from './solver';

/** One man's parts where they are now. */
export class Carried {
  readonly q: Quat[]; readonly t: Vec[]; private readonly q0: Quat[]; private readonly t0: Vec[]; readonly mid: Vec[];
  constructor(readonly S: { readonly pose: Pose }, readonly solid: Solid) { const n = solid.parts.length, Q = (): Quat[] => Array.from({ length: n }, () => q4()), V = (): Vec[] => Array.from({ length: n }, () => v3()); this.q = Q(); this.q0 = Q(); this.t = V(); this.t0 = V(); this.mid = V(); }
  /** As the bones are. */ begin(): void { const P = this.S.pose; this.solid.parts.forEach((p, i) => { this.bone(p, i, P.W); vcopy(this.t0[i], P.P[p.bone]); this.back(i); }); }
  private bone(p: Part, i: number, W: readonly Quat[]): void { const q = this.q0[i], a = W[p.bone]; if (p.half < 0) { qcopy(q, a); return; } half(q, a, W[p.half]); }
  /** This part again, from its bone. */ again(i: number): void { const p = this.solid.parts[i], P = this.S.pose; qcopy(this.q[i], P.W[p.bone]); vcopy(this.t[i], P.P[p.bone]); this.centre(i); } /* fingers only: they have no joint pieces */
  private back(i: number): void { qcopy(this.q[i], this.q0[i]); vcopy(this.t[i], this.t0[i]); this.centre(i); }
  private centre(i: number): void { qrot(this.mid[i], this.q[i], this.solid.parts[i].mid); vadd(this.mid[i], this.mid[i], this.t[i]); }
  /** The parts of one limb (or trunk, or head) turned by `a` about `ra` and then by `b` about `rb`, and moved by `go`. `a` only below the hinge. */
  turn(limb: number, a: Quat | null, ra: Vec, b: Quat | null, rb: Vec, go: Vec | null): void {
    const L = this.solid.parts; let a0: Quat | null = null, b0: Quat | null = null; for (let i = 0; i < L.length; i++) { const p = L[i]; if (p.limb !== limb) continue; const q = this.q[i], t = this.t[i], joint = p.half >= 0; if (joint) { if (a && p.low) { half(HA, a, ONE); a0 = HA; } else if (b) { half(HB, b, ONE); b0 = HB; } } qcopy(q, this.q0[i]); vcopy(t, this.t0[i]); const A1 = joint && p.low ? a0 : a, B1 = joint && !p.low ? b0 : b; if (A1 && p.low) { qmul(q, A1, vq(q)); vsub(X, t, ra); qrot(X, A1, X); vadd(t, X, ra); } if (B1) { qmul(q, B1, vq(q)); vsub(X, t, rb); qrot(X, B1, X); vadd(t, X, rb); } if (go) vadd(t, t, go); this.centre(i); }
  }
}
/** Half way from b to a. */ const half = (o: Quat, a: Quat, b: Quat): void => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) o[k] = a[k] + b[k] * s; const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1; for (let k = 0; k < 4; k++) o[k] /= l; };
const ONE = q4(), HA = q4(), HB = q4(); ONE[3] = 1;
const X = v3(), TQ = q4(), vq = (q: Quat): Quat => { qcopy(TQ, q); return TQ; };
/** Points of part `a` of one man that may come into part `b` of the other. */
export interface Pair { /** whose points: 0 or 1 */ m: number; a: number; b: number; near: Uint16Array; n: number; /** metres inside, 0 if not */ d: number; /** where, and which way out of `b`, world */ at: Vec; out: Vec; /** the way out it had, while they stay in contact */ was: Vec; seen: number; /** ticks he has been deep in it without getting out */ stuck: number }
const M = new Float64Array(12), LOCAL = v3();
export class Skins {
  readonly men: readonly [Carried, Carried]; readonly pairs: Pair[] = []; private readonly all = new Map<number, Pair>(); private now = 0;
  constructor(s: readonly [BodySolver, BodySolver], solids: readonly [Solid, Solid]) { this.men = [new Carried(s[0], solids[0]), new Carried(s[1], solids[1])]; }
  forget(): void { this.all.clear(); }
  /** Another sixtieth of a second. */ tick(): void { this.now++; }
  /** From b's frame to a's, as numbers. */
  private frame(m: number, a: number, b: number): void { const A = this.men[m], B = this.men[1 - m], p = A.q[a], q = B.q[b], x = -q[0], y = -q[1], z = -q[2], w = q[3], r0 = w * p[0] + x * p[3] + y * p[2] - z * p[1], r1 = w * p[1] - x * p[2] + y * p[3] + z * p[0], r2 = w * p[2] + x * p[1] - y * p[0] + z * p[3], r3 = w * p[3] - x * p[0] - y * p[1] - z * p[2]; M[0] = 1 - 2 * (r1 * r1 + r2 * r2); M[1] = 2 * (r0 * r1 - r2 * r3); M[2] = 2 * (r0 * r2 + r1 * r3); M[4] = 2 * (r0 * r1 + r2 * r3); M[5] = 1 - 2 * (r0 * r0 + r2 * r2); M[6] = 2 * (r1 * r2 - r0 * r3); M[8] = 2 * (r0 * r2 - r1 * r3); M[9] = 2 * (r1 * r2 + r0 * r3); M[10] = 1 - 2 * (r0 * r0 + r1 * r1); vsub(X, A.t[a], B.t[b]); TQ[0] = x; TQ[1] = y; TQ[2] = z; TQ[3] = w; qrot(X, TQ, X); M[3] = X[0]; M[7] = X[1]; M[11] = X[2]; }
  /** Who could touch whom this tick, and with which points. `margin`: how far a part may still be moved before it is asked again. */
  gather(margin: number, may: (p: Part, q: Part) => boolean): void {
    const L = this.pairs; L.length = 0; for (let m = 0; m < 2; m++) { const A = this.men[m], B = this.men[1 - m], pa = A.solid.parts, pb = B.solid.parts; for (let a = 0; a < pa.length; a++) for (let b = 0; b < pb.length; b++) {
      const p = pa[a], q = pb[b], r = p.r + q.r + margin, u = A.mid[a], v = B.mid[b], dx = u[0] - v[0], dy = u[1] - v[1], dz = u[2] - v[2]; if (dx * dx + dy * dy + dz * dz > r * r || !may(p, q)) continue; this.frame(m, a, b); const key = (m * 64 + a) * 64 + b; let o = this.all.get(key); if (!o) this.all.set(key, (o = { m, a, b, near: new Uint16Array(p.pts.length / 3), n: 0, d: 0, at: v3(), out: v3(), was: v3(), seen: -9, stuck: 0 }));
      o.n = 0; const s = p.pts, c = q.mid, R = (q.r + margin) ** 2; for (let i = 0; i < s.length; i += 3) { const x = M[0] * s[i] + M[1] * s[i + 1] + M[2] * s[i + 2] + M[3], y = M[4] * s[i] + M[5] * s[i + 1] + M[6] * s[i + 2] + M[7], z = M[8] * s[i] + M[9] * s[i + 1] + M[10] * s[i + 2] + M[11]; if ((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2 > R || depthAt(q, x, y, z) > margin && inBlock(q, x, y, z)) continue; o.near[o.n++] = i; } if (o.n) L.push(o);
    } }
  }
  /** How deep part `a` of man `m` is in anything of the other man, metres; 0 if not. */
  depth(m: number, a: number): number {
    const A = this.men[m], B = this.men[1 - m], p = A.solid.parts[a], L = B.solid.parts, s = p.pts, u = A.mid[a]; let best = 0; for (let b = 0; b < L.length; b++) { const q = L[b], v = B.mid[b], r = p.r + q.r; if ((u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2 > r * r) continue; this.frame(m, a, b); for (let i = 0; i < s.length; i += 3) { const d = depthAt(q, M[0] * s[i] + M[1] * s[i + 1] + M[2] * s[i + 2] + M[3], M[4] * s[i] + M[5] * s[i + 1] + M[6] * s[i + 2] + M[7], M[8] * s[i] + M[9] * s[i + 1] + M[10] * s[i + 2] + M[11]); if (d < best) best = d; } } return -best;
  }
  /** The deepest point of a pair as everything is now. True when deeper than `slack`. */
  ask(o: Pair, slack: number): boolean {
    const A = this.men[o.m], B = this.men[1 - o.m], p = A.solid.parts[o.a], q = B.solid.parts[o.b], s = p.pts; this.frame(o.m, o.a, o.b); let best = -slack, bi = -1, bx = 0, by = 0, bz = 0; for (let k = 0; k < o.n; k++) { const i = o.near[k], x = M[0] * s[i] + M[1] * s[i + 1] + M[2] * s[i + 2] + M[3], y = M[4] * s[i] + M[5] * s[i + 1] + M[6] * s[i + 2] + M[7], z = M[8] * s[i] + M[9] * s[i + 1] + M[10] * s[i + 2] + M[11], d = depthAt(q, x, y, z); if (d < best) { best = d; bi = i; bx = x; by = y; bz = z; } }
    if (bi < 0) { o.d = 0; return false; } depthAt(q, bx, by, bz, true); qrot(o.out, B.q[o.b], G); LOCAL[0] = s[bi]; LOCAL[1] = s[bi + 1]; LOCAL[2] = s[bi + 2]; qrot(o.at, A.q[o.a], LOCAL); vadd(o.at, o.at, A.t[o.a]); o.d = -best - slack;
    // through the middle the shortest way out turns round. He goes out on the side he came in by
    if (o.seen >= this.now - 1 && o.seen > 0) { const c = o.out[0] * o.was[0] + o.out[1] * o.was[1] + o.out[2] * o.was[2]; if (c < -0.1) { vcopy(o.out, o.was); TQ[0] = -B.q[o.b][0]; TQ[1] = -B.q[o.b][1]; TQ[2] = -B.q[o.b][2]; TQ[3] = B.q[o.b][3]; qrot(X, TQ, o.out); let g = 0; for (; g < 0.2; g += 0.012) if (depthAt(q, bx + X[0] * g, by + X[1] * g, bz + X[2] * g) > -slack) break; o.d = g; } else { for (let k = 0; k < 3; k++) o.was[k] += (o.out[k] - o.was[k]) * 0.3; const l = Math.hypot(o.was[0], o.was[1], o.was[2]) || 1; for (let k = 0; k < 3; k++) o.was[k] /= l; } } else { vcopy(o.was, o.out); o.stuck = 0; } o.seen = this.now; return true;
  }
}

const inBlock = (p: Part, x: number, y: number, z: number): boolean => x >= p.lo[0] && y >= p.lo[1] && z >= p.lo[2] && x < p.lo[0] + (p.n[0] - 1) * p.cell && y < p.lo[1] + (p.n[1] - 1) * p.cell && z < p.lo[2] + (p.n[2] - 1) * p.cell;
