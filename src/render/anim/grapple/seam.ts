/**
 * Seams of a limb that is wound round another man. anim/inertia.ts hides jumps by an offset at the hand or foot, which is right for a
 * man in the open. A held arm is folded most of the time, and an offset in a straight line takes the hand through its own shoulder,
 * where the arm flips. So here the whole limb turns: one offset for the way it points and bends (a rotation about its root), one for
 * how far it reaches, one for the hand or foot. It goes round the joint and over the canvas, never through either.
 */
import { type Quat, type Vec, clampN, cross, len, q4, qbasis, qconj, qcopy, qexp, qlog, qmul, qrot, v3, vcopy, vset } from '../../core/q';
import { Offset, absorb } from '../inertia';
import { R2D, armCost, legCost, socket } from '../anatomy';

/** How fast a limb may carry on through a seam, rad/s. Little: past the seam it is another man it would carry on into. */ const COAST = 4;
/**
 * A knee that lies on the mat and is wanted a little further on past the lowest point goes on past it, and whoever keeps limbs above the canvas
 * (BodySolver.aboveCanvas) lifts it over. The way round by the top would take the thigh once round in its socket. Beyond this much by the top, radians, it goes underneath.
 */
const ROUND = Math.PI;
const F: Quat = q4(), Q: Quat = q4(), R: Quat = q4(), V = v3(), X = v3(), Y = v3(), D = v3(), J = v3(), V2 = v3(), V3 = v3();
/**
 * V = how far a target has turned from `was` to `now`, measured so that taking it off the offset `x` leaves exactly what was on the screen.
 * Turns do not add up like distances: with an offset of half a turn the plain difference would put the limb on another side.
 */
const moved = (x: Vec, was: Quat, now: Quat): void => { qexp(R, x); qmul(R, R, was); qconj(Q, now); qmul(Q, R, Q); if (Q[3] < 0) for (let k = 0; k < 4; k++) Q[k] *= -1; qlog(V, Q);
  const n = len(V), other = 1 - (2 * Math.PI) / Math.max(1e-6, n), near = V[0] * x[0] + V[1] * x[1] + V[2] * x[2]; // half a turn has two names; the one it had a tick ago, or the change of name would count as speed
  const flip = n > 1.5 && near < 0 ? other : 1; for (let k = 0; k < 3; k++) V[k] = x[k] - V[k] * flip; };
export class HeldLimb {
  /** As in LimbSeam. In: where the solver put it, seen from `root` in the same axes. Out: the same with jumps smoothed. */ readonly end = v3(); readonly knee = v3(); readonly turn = q4(); busy = false;
  private readonly of = new Offset(); private readonly or = new Offset(); private readonly ot = new Offset(); private readonly wf = q4(); private readonly wt = q4(); private wr = 0; private known = false;
  /** Gains of speed that are still movement: the limb rad/s2, its reach m/s2, hand or foot rad/s2. */
  constructor(private readonly most: readonly [number, number, number], /** left arm, right arm, left leg, right leg */ private readonly limb: number) {}
  /** Smoothing turns the limb as a whole and knows nothing of sockets: what it has made is brought back into this one, in the world, before the elbow or knee finds its way (route). `trunk`: chest or hips; `a`, `b`: upper and lower bone. */
  human(trunk: Quat, a: number, b: number): void {
    const arm = this.limb < 2, e = this.limb & 1 ? -1 : 1, r = len(this.end), c = clampN(r, Math.abs(a - b) + 1e-3, (a + b) * 0.9985); if (r < 1e-3) return; for (let k = 0; k < 3; k++) V[k] = this.end[k] / r; vcopy(Y, this.knee); const t = V[0] * Y[0] + V[1] * Y[1] + V[2] * Y[2]; for (let k = 0; k < 3; k++) Y[k] -= V[k] * t; const n = len(Y); if (n < 0.02) return;
    const x = (c * c + a * a - b * b) / (2 * c), h = Math.sqrt(Math.max(0, a * a - x * x)), bend = Math.acos(clampN((c * c - a * a - b * b) / (2 * a * b), -1, 1)); this.bend = bend * R2D; this.a = a; this.b = b; if (h < 0.01) return; for (let k = 0; k < 3; k++) { X[k] = (V[k] * x + (Y[k] / n) * h) / a; J[k] = V[k] * h - (Y[k] / n) * x; } // upper bone, and across it the way the lower one folds
    qconj(Q, trunk); qrot(X, Q, X); qrot(J, Q, J); const jl = len(J) || 1; for (let k = 0; k < 3; k++) J[k] /= jl; let any = false; for (let i = 0; i < 4; i++) any = socket(arm, X, J, e, this.bend, 1) || any; if (!any) return;
    qrot(X, trunk, X); qrot(J, trunk, J); const cs = a + b * Math.cos(bend), sn = b * Math.sin(bend); for (let k = 0; k < 3; k++) { this.end[k] = X[k] * cs + J[k] * sn; this.knee[k] = X[k] * a; }
  }
  private bend = 90; private a = 0.3; private b = 0.3;
  /** What it would cost the socket to have the elbow or knee at angle `g` round the line to the hand or foot (frame of `set`). */
  private strain(g: number, axis: Vec, trunk: Quat, x: number, h: number): number { const l = Math.hypot(x, h) || 1; this.set(J, g); for (let k = 0; k < 3; k++) { V2[k] = (axis[k] * x + J[k] * h) / l; V3[k] = (axis[k] * h - J[k] * x) / l; } qconj(Q, trunk); qrot(V2, Q, V2); qrot(V3, Q, V3); const e = this.limb & 1 ? -1 : 1; return this.limb < 2 ? armCost(V2, V3, e, 1) : legCost(V2, V3, e, this.bend, 1); }
  clear(): void { this.known = false; this.shown = false; this.of.clear(); this.or.clear(); this.ot.clear(); this.busy = false; }
  private frame(): number { const r = len(this.end); if (r < 1e-3) return 0; vset(D, this.end[0] / r, this.end[1] / r, this.end[2] / r); cross(X, this.knee, D); const l = len(X); if (l < 1e-3) return 0; for (let k = 0; k < 3; k++) X[k] /= l; cross(Y, D, X); qbasis(F, X, Y, D); return r; }
  /** `down`: how far below the root the canvas is for this end, or null where it does not matter. */
  update(w: number, dt: number, cue: boolean, free: boolean, planted: boolean, down: number | null): void {
    const r = this.frame(), M = this.most; if (!r) return; if (!this.known) { this.clear(); this.known = true; this.keep(r); return; }
    moved(this.of.x, this.wf, F); absorb(this.of, V, w, dt, cue, free ? 1e9 : M[0] * dt * dt + 0.015, COAST);
    vset(V, r - this.wr, 0, 0); absorb(this.or, V, w, dt, cue, free ? 1e9 : M[1] * dt * dt + 0.004, 5);
    moved(this.ot.x, this.wt, this.turn); absorb(this.ot, V, w, dt, cue, M[2] * dt * dt + 0.015, 18); this.keep(r);
    if (planted && !cue && len(this.of.x) < 0.03) for (const o of [this.of, this.or]) for (let k = 0; k < 3; k++) { o.x[k] *= 0.6; o.v[k] *= 0.6; }
    this.busy = len(this.of.x) > 2e-3 || Math.abs(this.or.x[0]) > 1e-3 || len(this.ot.x) > 2e-3; if (!this.busy) return;
    const far = Math.max(r * 0.5, r + this.or.x[0]), a = len(this.of.x); vcopy(V, this.of.x); if (a > 2.8) for (let k = 0; k < 3; k++) V[k] *= 2.8 / a; vcopy(X, this.end); qexp(Q, V); qrot(this.knee, Q, vcopy(Y, this.knee)); qrot(D, Q, D); for (let k = 0; k < 3; k++) this.end[k] = D[k] * far;
    if (down !== null && this.end[1] < down) { // lay it along the canvas at the length it has, the way it points; straight down, the way it is going
      const h = Math.hypot(this.end[0], this.end[2]), y = Math.max(-far, down), flat = Math.sqrt(Math.max(0, far * far - y * y)), s = clampN(1 - h / (0.4 * far), 0, 1), hx = Math.hypot(X[0], X[2]) || 1, x0 = this.end[0] + (X[0] / hx) * s * far * 0.4, z0 = this.end[2] + (X[2] / hx) * s * far * 0.4, n = Math.hypot(x0, z0) || 1; vset(this.end, (x0 / n) * flat, y, (z0 / n) * flat);
    }
    qexp(Q, this.ot.x); qmul(this.turn, Q, this.turn);
  }
  /** Where the elbow or knee was drawn, in the trunk's frame. */ private readonly at = v3(); private shown = false;
  /**
   * The last word on the elbow or knee, in the world: it turns about the line from root to end no faster than a joint can, and where the
   * canvas is in the way it goes round by the top, unless that is the longer way (ROUND). Without this it would lie on the mat pointing one way until it is wanted exactly
   * underneath, and then flip to the other. `low`: height of the canvas for this joint; `x`, `h`: where along the line it sits and how far out.
   */
  route(knee: Vec, axis: Vec, trunk: Quat, rootY: number, x: number, h: number, low: number, speed: number, dt: number): void {
    const base = rootY + axis[1] * x, side = Math.sqrt(Math.max(0, 1 - axis[1] * axis[1])), room = (base - low) / Math.max(1e-4, h * side); // sine of the steepest dip the canvas allows
    vset(X, -axis[0] * axis[1], 1 - axis[1] * axis[1], -axis[2] * axis[1]); const us = len(X), sure = us > 0.08 && h > 0.01; if (sure) for (let k = 0; k < 3; k++) X[k] /= us; cross(Y, axis, X);
    const ang = (v: Vec): number => Math.atan2(v[0] * Y[0] + v[1] * Y[1] + v[2] * Y[2], v[0] * X[0] + v[1] * X[1] + v[2] * X[2]), most = !sure || room >= 1 ? Math.PI : Math.PI / 2 + Math.asin(clampN(room, -1, 1)); // measured from straight up
    let to = sure ? ang(knee) : 0; if (sure) to = clampN(to, -most, most); if (!this.shown) { this.shown = true; if (sure) this.set(knee, to); qconj(Q, trunk); qrot(this.at, Q, knee); return; }
    qrot(V, trunk, this.at); const d = V[0] * axis[0] + V[1] * axis[1] + V[2] * axis[2]; for (let k = 0; k < 3; k++) V[k] -= axis[k] * d; const l = len(V); if (l > 0.1) for (let k = 0; k < 3; k++) V[k] /= l;
    if (l > 0.1 && sure) { let from = ang(V), a = to - from; if (Math.abs(a) > (most > Math.PI - 0.02 ? Math.PI : ROUND)) a -= 2 * Math.PI * Math.sign(a); else { from = clampN(from, -most, most); a = to - from; }
      if (Math.abs(a) > 1 && h > 0.02) { const o = a - 2 * Math.PI * Math.sign(a), here = this.strain(from + a / 2, axis, trunk, x, h), there = this.strain(from + o / 2, axis, trunk, x, h); if (there < here * 0.5 - 50) a = o; } /* a joint goes back the way it can go */ this.set(knee, from + clampN(a * (1 - Math.exp(-dt * 40)), -speed * dt, speed * dt)); }
    else if (l > 0.1) { cross(J, V, knee); const a = Math.atan2(J[0] * axis[0] + J[1] * axis[1] + J[2] * axis[2], V[0] * knee[0] + V[1] * knee[1] + V[2] * knee[2]), b = clampN(a * (1 - Math.exp(-dt * 40)), -speed * dt, speed * dt); cross(J, axis, V); for (let k = 0; k < 3; k++) knee[k] = V[k] * Math.cos(b) + J[k] * Math.sin(b); }
    if (h > 0.02) { vcopy(this.knee, knee); this.human(trunk, this.a, this.b); vcopy(knee, this.knee); } // on its way it may not leave the socket either: then hand or foot comes along
    qconj(Q, trunk); qrot(this.at, Q, knee);
  }
  private set(o: Vec, a: number): void { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) o[k] = X[k] * c + Y[k] * s; }
  private keep(r: number): void { qcopy(this.wf, F); qcopy(this.wt, this.turn); this.wr = r; }
}
