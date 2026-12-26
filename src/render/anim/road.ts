/**
 * The last word on movement. Everything before this decides where a body should be; each part of it can change its mind from one tick to
 * the next (a plan, a push of the other man, a joint at its stop), and a body cannot. So what is drawn is the smooth road through where
 * he is wanted now and in the next `AHEAD` ticks, going on from how he was already moving: the picture runs that far behind the
 * simulation, and in return nothing is ever late, a fist on its way is not slowed down, and what goes off its road for a tick and
 * comes back is simply not there.
 *
 * Every joint is taken by itself, in its parent's frame, so a hand goes round in the arc its arm makes. For the ticks ahead the road
 * with the least change of speed and the least jerk is worked out that stays by the wanted places (a small system of equations, exact);
 * its first step is drawn and the rest is thrown away. Feet that stand and limbs that land a blow are then put exactly where they were wanted.
 */
import { type Quat, type Vec, clampN, dist, len, q4, qarc, qcopy, qexp, qlog, qmul, qnorm, qrel, qrot, qslerp, smooth, v3, vadd, vcopy, vlerp, vset, vsub } from '../core/q';
import type { Capsule, LimbDef, Rig } from '../body/rig';
import { AHEAD } from '../../shared/lag';
import { Pose } from './solver';

export { AHEAD };
/** What a change of speed and a jerk cost against being away from the wanted place. */ export const COST = { acc: 0.5, jerk: 6, land: 60, stand: 12, hit: 6, /** a wanted place this far (radians, metres) from where he would coast to in a tick is a surprise: he goes there with the strength he has, not at once */ turn: 0.12, go: 0.02, /** scales every top speed */ top: 1, whip: 2.2 };
/** Fastest a joint turns when it is not striking, radians a tick, and a hand, a foot, his hips get about, metres a tick. Beyond two thirds of it more and more is held back; what is held back is made up afterwards. */
const TOPS: [RegExp, number][] = [[/^thigh/, 0.15], [/^(shin|foot)/, 0.21], [/^(uarm|delt)/, 0.17], [/^(farm|hand)/, 0.23], [/^(head|neck)/, 0.1], [/^hips/, 0.13], [/^(spine|chest|upper|clav|glute)/, 0.06]], END = 0.11, HIPS = 0.075;
/** What is left of a step of size `m`. */ const held = (m: number, top: number, /** a limb that is striking has more */ free: number): number => { top *= 1 + COST.whip * free; const a = top * 0.66; return m <= a ? 1 : (a + (top - a) * Math.tanh((m - a) / (top - a))) / m; };
const N1 = AHEAD + 1, M = new Float64Array(N1 * N1), B3 = new Float64Array(N1 * 3), Q = q4(), R = q4(), V = v3(), U = v3(), A1 = v3();
/** What the equations are for costs of one: how the ticks ahead hang together, and what the three ticks before have to do with it. */
const LINK = new Float64Array(N1 * N1), PAST = new Float64Array(N1 * 3); let made = '';
function make(): void {
  const key = `${COST.acc} ${COST.jerk}`; if (key === made) return; made = key; LINK.fill(0); PAST.fill(0);
  for (const [c, cost] of [[[1, -2, 1], COST.acc], [[1, -3, 3, -1], COST.jerk]] as const) for (let k = 0; k < N1; k++) for (let j = 0; j < c.length; j++) for (let l = 0; l < c.length; l++) { const q = k - j, r = k - l; if (q < 0) continue; if (r >= 0) LINK[q * N1 + r] += cost * c[j] * c[l]; else PAST[q * 3 - r - 1] += cost * c[j] * c[l]; }
}
/** The first step of the road, for three numbers at once: `x` wanted now and ahead, `w` how much it matters, `p` where they were one, two and three ticks ago. */
export function first(o: Vec, x: readonly ArrayLike<number>[], w: ArrayLike<number>, p1: ArrayLike<number>, p2: ArrayLike<number>, p3: ArrayLike<number>): void {
  make(); M.set(LINK); for (let i = 0; i < N1; i++) M[i * N1 + i] += w[i];
  // from the far end back to now
  for (let c = 0; c < 3; c++) for (let i = 0; i < N1; i++) B3[c * N1 + i] = w[i] * x[c][i] - PAST[i * 3] * p1[c] - PAST[i * 3 + 1] * p2[c] - PAST[i * 3 + 2] * p3[c];
  for (let i = N1 - 1; i > 0; i--) for (let r = 0; r < i; r++) { const f = M[r * N1 + i] / M[i * N1 + i]; for (let c = 0; c <= i; c++) M[r * N1 + c] -= f * M[i * N1 + c]; for (let c = 0; c < 3; c++) B3[c * N1 + r] -= f * B3[c * N1 + i]; }
  for (let c = 0; c < 3; c++) o[c] = B3[c * N1] / M[0];
}
const ZERO = [0, 0, 0];

/** One tick as it was wanted. `lands`: how much each limb belongs to a blow that is landing; `stands`: which feet stand. */
interface Want { pose: Pose; lands: Float64Array; /** limbs that are striking: however fast they go, that is the technique */ free: Float64Array; stands: [number, number]; /** the picture cuts here */ cut: boolean; /** 0..1 a blow has just hit him: heads and trunks then really are thrown about */ hit: number }
const X = Array.from({ length: 3 }, () => new Float64Array(N1)), W = new Float64Array(N1), P2 = v3(), P3 = v3(), D1 = q4(), D2 = q4(), S1 = v3(), S2 = v3(), S3 = v3();
/** Something that is a place in the world and nothing else. */
class Spot { readonly y = v3(); private readonly y2 = v3(); private readonly y3 = v3(); set(p: Vec): void { vcopy(this.y, p); vcopy(this.y2, p); vcopy(this.y3, p); }
  /** That is where it was drawn in the end. */ is(p: Vec, w: number): void { vlerp(this.y, this.y, p, w); }
  /** How far a place wanted in `k` + 1 ticks is from where it would coast to. */ surprise(p: Vec, k: number): number { const y = this.y, z = this.y2, n = k + 1; return Math.hypot(p[0] - y[0] - n * (y[0] - z[0]), p[1] - y[1] - n * (y[1] - z[1]), p[2] - y[2] - n * (y[2] - z[2])); }
  go(at: (k: number) => Vec, w: ArrayLike<number>, top = 9, free = 0): Vec { for (let k = 0; k < N1; k++) { const p = at(k); for (let c = 0; c < 3; c++) X[c][k] = p[c]; } first(U, X, w, this.y, this.y2, this.y3); vsub(U, U, this.y); const h = held(len(U), top, free); for (let c = 0; c < 3; c++) { this.y3[c] = this.y2[c]; this.y2[c] = this.y[c]; this.y[c] += U[c] * h; } return this.y; } }
/** How a standing foot is turned is a matter between it and the canvas, not of the leg above it. */
class Spin { readonly y = q4(); private readonly y2 = q4(); private readonly y3 = q4(); set(q: Quat): void { qcopy(this.y, q); qcopy(this.y2, q); qcopy(this.y3, q); }
  go(at: (k: number) => Quat, w: ArrayLike<number>): Quat { for (let k = 0; k < N1; k++) { log(V, this.y, at(k)); X[0][k] = V[0]; X[1][k] = V[1]; X[2][k] = V[2]; } log(P2, this.y, this.y2); log(P3, this.y, this.y3); first(U, X, w, ZERO, P2, P3); qexp(Q, U); qcopy(this.y3, this.y2); qcopy(this.y2, this.y); qmul(R1, this.y, Q); qnorm(R1); qcopy(this.y, R1); return this.y; } }
export class Road {
  private readonly ring: Want[]; private n = 0; private readonly L: Quat[][]; private readonly hips = new Spot(); private readonly ends = [new Spot(), new Spot(), new Spot(), new Spot()]; private readonly soles = [new Spin(), new Spin()]; /** which limb a bone belongs to, -1 none; 0 upper part, 1 lower, 2 the end and what hangs on it, 3 the muscle at its root */ private readonly limb: Int8Array; private readonly part: Int8Array;
  private readonly tops: Float64Array; /** The last step was a cut: nothing is to be drawn between it and the one before. */ jumped = false; readonly out: Pose; private readonly toe: number[];
  constructor(private readonly rig: Rig) {
    this.ring = Array.from({ length: N1 }, () => ({ pose: new Pose(rig), lands: new Float64Array(4), free: new Float64Array(4), stands: [0, 0] as [number, number], cut: false, hit: 0 })); this.out = new Pose(rig); this.L = [0, 1, 2].map(() => Array.from({ length: rig.n }, () => q4()));
    const side = (s: string): number => (s.endsWith('R') ? 1 : 0); this.limb = Int8Array.from(rig.names, (s) => (/^(delt|uarm|farm|hand|f[1-5])/.test(s) ? side(s) : /^(glute|thigh|shin|foot|toe)/.test(s) ? 2 + side(s) : -1)); this.part = Int8Array.from(rig.names, (s) => (/^(uarm|thigh)/.test(s) ? 0 : /^(farm|shin)/.test(s) ? 1 : /^(delt|glute)/.test(s) ? 3 : 2));
    const cap = (n: string): Capsule => rig.capsules.find((c) => c.name === n)!; this.trunk = ['head', 'shoulders', 'chest', 'belly', 'pelvis'].map(cap); this.sockets = ['uarmL', 'uarmR'].map(cap).map((c) => ({ ...c, b: c.a })); this.mids = ['uarmL', 'uarmR', 'thighL', 'thighR'].map(cap);
    this.tips = ['handL', 'handR', 'footL', 'footR'].map(cap); this.tops = Float64Array.from(rig.names, (n) => TOPS.find((t) => t[0].test(n))?.[1] ?? 9); this.toe = [rig.id.toeL, rig.id.toeR];
  }
  /** Nothing before this counts: the picture cuts. */ clear(): void { this.n = 0; }
  /** Takes in what is wanted this tick; leaves in `out` what is drawn, `AHEAD` ticks behind. */
  step(pose: Pose, lands: ArrayLike<number>, stands: readonly boolean[], cut = false, hit = 0, free: ArrayLike<number> = NOBODY): Pose {
    const R = this.rig, O = this.out, r = this.ring; const w0 = r.shift()!; r.push(w0); w0.pose.copy(pose); for (let i = 0; i < 4; i++) { w0.lands[i] = lands[i]; w0.free[i] = free[i]; } w0.stands[0] = stands[0] ? 1 : 0; w0.stands[1] = stands[1] ? 1 : 0; w0.cut = cut; w0.hit = hit; this.jumped = false;
    if (this.n === 0) { for (let k = 0; k < N1 - 1; k++) { r[k].pose.copy(pose); r[k].lands.set(w0.lands); r[k].stands = [w0.stands[0], w0.stands[1]]; r[k].cut = false; } w0.cut = false; this.set(pose); this.n = 1; this.jumped = true; return O; }
    if (r[0].cut) { r[0].cut = false; this.set(r[0].pose); this.jumped = true; return O; } /* the road ends at a cut: what is behind it is another place */ let end = N1; for (let k = 1; k < end; k++) if (r[k].cut) end = k; const at = (k: number): Want => r[Math.min(k, end - 1)];
    const F0 = at(0).free, all = Math.max(F0[0], F0[1], F0[2], F0[3]); /* who strikes does it with the whole of him */
    for (let k = 0; k < N1; k++) W[k] = 1 / Math.max(1, this.hips.surprise(at(k).pose.P[0], k) / (COST.go * (k + 1) * (1 + 3 * at(k).hit))); vcopy(O.P[0], this.hips.go((k) => at(k).pose.P[0], W, HIPS * COST.top, all)); const [a, b, c] = this.L;
    for (let i = 0; i < R.n; i++) {
      const p = R.parent[i], l = this.limb[i]; log(P2, a[i], b[i]); log(P3, a[i], c[i]); for (let k = 0; k < N1; k++) { const s = at(k).pose; if (p < 0) qcopy(Q, s.W[i]); else qrel(Q, s.W[p], s.W[i]); log(V, a[i], Q); X[0][k] = V[0]; X[1][k] = V[1]; X[2][k] = V[2]; W[k] = l < 0 ? 1 + COST.hit * at(k).hit : 1 + COST.land * at(k).lands[l]; const f = l < 0 ? at(k).hit : at(k).free[l], n = k + 1, s1 = Math.hypot(V[0] + n * P2[0], V[1] + n * P2[1], V[2] + n * P2[2]) / (COST.turn * n); if (s1 > 1 && f < 1) W[k] *= f + (1 - f) / s1; }
      first(U, X, W, ZERO, P2, P3); { const h = held(len(U), this.tops[i] * COST.top, l < 0 ? all : at(0).free[l]); for (let k = 0; k < 3; k++) U[k] *= h; } qexp(Q, U); qcopy(c[i], b[i]); qcopy(b[i], a[i]); qmul(R1, a[i], Q); qnorm(R1); qcopy(a[i], R1);
      if (p < 0) qcopy(O.W[i], a[i]); else { qmul(O.W[i], O.W[p], a[i]); qnorm(O.W[i]); O.fk(i); }
    }
    const sunk = (c: Capsule): number => { let least = 0; for (let k = 0; k < N1; k++) least = Math.min(least, this.low(at(k).pose, c)); return Math.max(least, -0.03) - this.low(O, c); };
    if (O.P[0][1] < 0.6) { let up = 0; for (const c of this.trunk) up = Math.max(up, sunk(c)); for (const c of this.sockets) up = Math.max(up, sunk(c)); if (up > 5e-4) for (let i = 0; i < R.n; i++) O.P[i][1] += up; }
    for (let i = 0; i < 4; i++) {
      let near = 0; for (let k = 0; k < N1; k++) { const s = at(k), f = i < 2 ? s.lands[i] : Math.max(s.lands[i], s.stands[i - 2]); W[k] = 1 + COST.land * s.lands[i] + (i > 1 ? COST.stand * s.stands[i - 2] : 0); near = Math.max(near, f * (k === 0 ? 1 : k === 1 ? 0.7 : 0.35)); }
      if (i > 1) { const f = this.rig.leg[i - 2].end, q = this.soles[i - 2].go((k) => at(k).pose.W[f], W); if (this.near[i] > 0.01) { qrel(D2, O.W[f], O.W[this.toe[i - 2]]); qslerp(Q, O.W[f], q, Math.min(1, this.near[i])); qcopy(O.W[f], Q); qmul(O.W[this.toe[i - 2]], Q, D2); O.fk(this.toe[i - 2]); } }
      const t = this.ends[i].go((k) => this.at(at(k).pose, i), W, END * COST.top, at(0).free[i]); this.near[i] += clampN(near - this.near[i], -0.12, 0.5); if (this.near[i] > 0.01) this.bring(i, t, Math.min(1, this.near[i]), i < 2 ? 0.1 : at(0).stands[i - 2] ? 9 : 0.12);
      // the short way from one place to the next may lead through the canvas: no lower than he was wanted
      const c = this.tips[i], mid = sunk(this.mids[i]); if (mid > 5e-4) this.raise(i, mid); const deep = sunk(c); if (deep > 5e-4) { vcopy(LIFT, this.at(O, i)); LIFT[1] += deep; this.bring(i, LIFT, 1, i > 1 && at(0).stands[i - 2] ? 9 : 0.2); const left = sunk(c); if (left > 5e-4) this.raise(i, left, true); /* folded under him: from the knee */ }
      this.ends[i].is(this.at(O, i), 1 - smooth(0, 1, this.near[i])); // while nothing binds it to a place it goes by its joints, and the place goes on from there: else a foot that comes to stand is fetched back to where the place had got to
    }
    return O;
  }
  private set(p: Pose): void { const R = this.rig, O = this.out; O.copy(p); for (let i = 0; i < R.n; i++) { const q = R.parent[i]; for (const l of this.L) if (q < 0) qcopy(l[i], O.W[i]); else qrel(l[i], O.W[q], O.W[i]); } this.hips.set(O.P[0]); for (let i = 0; i < 4; i++) { this.ends[i].set(this.at(O, i)); this.near[i] = 0; if (i > 1) this.soles[i - 2].set(O.W[R.leg[i - 2].end]); } }
  /** Elbow or knee up by `h`, and all that hangs on it along with it. */ private raise(i: number, h: number, /** only what is beyond elbow or knee */ outer = false): void { const O = this.out, l: LimbDef = i < 2 ? this.rig.arm[i] : this.rig.leg[i - 2], a = outer ? l.b : l.a; vsub(S1, O.P[outer ? l.end : l.mid], O.P[outer ? l.mid : l.root]); const y = clampN((S1[1] + h) / a, -1, 1), flat = Math.hypot(S1[0], S1[2]) || 1e-6, q = (Math.sqrt(1 - y * y) * a) / flat; vset(V, S1[0] * q, y * a, S1[2] * q); qarc(D1, unit(S1), unit(V)); for (let j = 0; j < this.rig.n; j++) { if (this.limb[j] !== i) continue; if (this.part[j] !== 3 && !(outer && this.part[j] === 0)) { qmul(Q, D1, O.W[j]); qcopy(O.W[j], Q); } O.fk(j); } }
  private readonly trunk: Capsule[]; /** the shoulder end of the arms */ private readonly sockets: Capsule[]; private readonly mids: Capsule[];
  /** Hands and feet as volumes, and how high over the canvas the lowest of one is. */ private readonly tips: Capsule[]; private low(p: Pose, c: Capsule): number { p.point(S1, c.bone, c.a); p.point(S2, c.bone, c.b); return Math.min(S1[1], S2[1]) - c.r; }
  private readonly near = [0, 0, 0, 0];
  /** Hand: the wrist. Foot: the ball, which is what stands and turns. */ private at(p: Pose, i: number): Vec { return p.P[i < 2 ? this.rig.arm[i].end : this.toe[i - 2]]; }
  /** Bends and turns a limb so that its end comes to `t` (by the share `w`); hand or foot stay turned as they are. */
  private bring(i: number, t: Vec, w: number, /** farther than this it is not pulled: a foot that stands is nailed, a blow is only helped */ most = 9): void {
    const O = this.out, l: LimbDef = i < 2 ? this.rig.arm[i] : this.rig.leg[i - 2], P = O.P; vsub(A1, t, this.at(O, i)); { const far = len(A1) * w; if (most < 9) most *= clampN(dist(P[l.end], P[l.root]) / (0.7 * (l.a + l.b)), 0.05, 1); /* a limb that is folded up turns a long way for a hand's breadth */ if (far > most) w *= most / far; } for (let k = 0; k < 3; k++) A1[k] = P[l.end][k] + A1[k] * w; // where the wrist or ankle has to be
    vsub(S1, P[l.mid], P[l.root]); vsub(S2, P[l.end], P[l.mid]); vsub(V, A1, P[l.root]); const d = clampN(len(V), Math.abs(l.a - l.b) + 0.02, (l.a + l.b) * 0.9995), was = Math.acos(clampN((S1[0] * S2[0] + S1[1] * S2[1] + S1[2] * S2[2]) / (l.a * l.b), -1, 1)), to = Math.acos(clampN((d * d - l.a * l.a - l.b * l.b) / (2 * l.a * l.b), -1, 1)), room = i < 2 ? 0.22 * (1 - clampN((Math.max(was, to) - 0.35) / 0.5, 0, 1)) : 0, now = was + Math.sign(to - was) * Math.max(0, Math.abs(to - was) - room); /* a fist a centimetre deeper or not is nothing to see, but for a straight arm it is the elbow a hand's breadth up or down */
    // about its hinge first, then the whole limb onto the line
    U[0] = S1[1] * S2[2] - S1[2] * S2[1]; U[1] = S1[2] * S2[0] - S1[0] * S2[2]; U[2] = S1[0] * S2[1] - S1[1] * S2[0]; const m = len(U), sure = clampN((m / (l.a * l.b) - 0.05) / 0.15, 0, 1); vset(S3, 1, 0, 0); qrot(S3, l.fLo, S3); qrot(S3, O.W[l.mid], S3); for (let k = 0; k < 3; k++) U[k] = S3[k] * (1 - sure) + (m > 1e-6 ? U[k] / m : 0) * sure; unit(U); /* a straight limb does not show which way it folds: its bone knows */ for (let k = 0; k < 3; k++) U[k] *= now - was; qexp(D2, U); qrot(S2, D2, S2); vadd(S1, S1, S2); qarc(D1, unit(S1), unit(V)); qmul(R1, D1, D2);
    for (let j = 0; j < this.rig.n; j++) { if (this.limb[j] !== i) continue; const q = this.part[j]; if (q < 2) { qmul(Q, q ? R1 : D1, O.W[j]); qcopy(O.W[j], Q); } else if (q === 3) { qslerp(Q, NONE, D1, 0.5); qmul(D2, Q, O.W[j]); qcopy(O.W[j], D2); } O.fk(j); }
  }
}
const LIFT = v3(), NOBODY = [0, 0, 0, 0], NONE = q4(), R1 = q4(), LQ = q4(); const unit = (v: Vec): Vec => { const m = len(v) || 1; v[0] /= m; v[1] /= m; v[2] /= m; return v; };
function log(o: Vec, from: Quat, to: Quat): void { qrel(LQ, from, to); if (LQ[3] < 0) for (let k = 0; k < 4; k++) LQ[k] *= -1; qlog(o, LQ); }
