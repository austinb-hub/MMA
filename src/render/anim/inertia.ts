/**
 * Hides seams, and nothing else. Whenever the pose the sim asks for jumps (an action appears half-way through after a rollback, a
 * grapple starts between two frames, a man is knocked out mid-kick), the difference between where the body was heading and what is
 * wanted now becomes an offset that dies away. Nothing is delayed: the target keeps playing underneath.
 *
 * Every joint carries its own offset (angle, speed, acceleration) through a critically damped spring of the third order, so what is
 * drawn has no step in position, in speed OR in acceleration. Two things matter for that. A jump is measured against where the
 * joint was GOING, not where it was: a fast arm that simply goes on being fast is not a seam. And the offset starts with the
 * difference between the old speed and the new target's, which is only known one frame later.
 * Seams the caller knows about are absorbed whole. For the rest every joint has an honest limit of acceleration; what a target asks
 * beyond it is absorbed too, so a flipped elbow becomes a quick one.
 */
import { type Quat, type Vec, clampN, cross, len, perp, q4, qconj, qcopy, qexp, qlog, qmul, qrel, v3, vadd, vcopy, vmad, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import type { Pose } from './solver';

const Q = q4(), R = q4(), V = v3(), U = v3(), J = v3();
/** Fastest a joint may carry on through a seam, rad/s: a limb let go in full swing coasts, it is not flung. */ const COAST = 20;
export class Offset {
  readonly x = v3(); readonly v = v3(); readonly a = v3(); /** speed of the target as last seen, and which share of the new one is still owed to `v` */ readonly u = v3(); wait = 0;
  clear(): void { this.x.fill(0); this.v.fill(0); this.a.fill(0); this.u.fill(0); this.wait = 0; }
  /** Exact step of x''' = -3w x'' - 3w2 x' - w3 x. */
  step(w: number, dt: number): void {
    const e = Math.exp(-w * dt); for (let k = 0; k < 3; k++) {
      const x = this.x[k], v = this.v[k], a = this.a[k]; if (x === 0 && v === 0 && a === 0) continue; const c1 = v + w * x, c2 = 0.5 * (a + 2 * w * v + w * w * x), p = x + (c1 + c2 * dt) * dt, d = c1 + 2 * c2 * dt;
      this.x[k] = p * e; this.v[k] = (d - w * p) * e; this.a[k] = (2 * c2 - 2 * w * d + w * w * p) * e; if (Math.abs(this.x[k]) + Math.abs(this.v[k]) * 0.02 + Math.abs(this.a[k]) * 4e-4 < 1e-6) this.x[k] = this.v[k] = this.a[k] = 0;
    }
  }
}
/** How much more than by his own strength a man's trunk and neck may be accelerated by a hard blow. */ const JOLT = 12;
export class Inertia {
  private readonly o: Offset[]; private readonly want: Quat[]; private readonly L: Quat[]; private readonly hip = new Offset(); private readonly hipWant = v3(); private n = 0; private quiet = 9;
  /** rad/s2 a joint's target may gain or lose without being taken for a seam. */ private readonly limit: Float64Array; /** which limb a bone belongs to (the solver's numbering), negative for the trunk */ private readonly limb: Int8Array;
  /** Biggest jump absorbed lately, radians. For the checks. */ absorbed = 0;
  /** Decay rate, 1/s: 32 settles in about 0.2 s. */ rate = 32;
  /** 0..1 a blow has just landed on him: heads and trunks then really are thrown about, and that is not a seam to hide. */ jolt = 0;
  /** What set off the last seam: 'cue', 'hips' or a bone name. For the checks. */ why = '';
  constructor(private readonly rig: Rig) {
    const m = <T>(f: () => T): T[] => Array.from({ length: rig.n }, f); this.o = m(() => new Offset()); this.want = m(q4); this.L = m(q4); this.limit = new Float64Array(rig.n);
    this.limb = Int8Array.from(rig.names, (s) => (/^(delt|uarm|farm|hand)/.test(s) ? 0 : /^(glute|thigh|shin|foot|toe)/.test(s) ? 2 : -3) + (s.endsWith('R') ? 1 : 0));
    // Hard strikes peak near 1,000 rad/s2 at the elbow and knee; a trunk stays under 250.
    rig.names.forEach((s, i) => { this.limit[i] = /^f[1-5]|^eye|^jaw/.test(s) ? 1e9 : /^(uarm|farm|hand|delt|thigh|shin|foot|toe|glute)/.test(s) ? 520 : /^clav/.test(s) ? 320 : 230; });
  }
  reset(): void { this.n = 0; this.quiet = 9; for (const o of this.o) o.clear(); this.hip.clear(); }
  /** Go on from what was drawn (`now`, and a tick earlier `was`), not from what was wanted: between the two stood layers that are not there any more. */
  seed(now: Pose, was: Pose, dt: number): void {
    const par = this.rig.parent, u = (o: Vec, a: Quat, b: Quat): void => { qconj(Q, a); qmul(Q, b, Q); if (Q[3] < 0) for (let k = 0; k < 4; k++) Q[k] *= -1; qlog(o, Q); vmul(o, o, 1 / dt); };
    for (let i = 0; i < this.rig.n; i++) { const o = this.o[i], q = q4(); o.clear(); if (i) { qrel(this.want[i], now.W[par[i]], now.W[i]); qrel(q, was.W[par[i]], was.W[i]); } else { qcopy(this.want[0], now.W[0]); qcopy(q, was.W[0]); } u(o.u, q, this.want[i]); limit(o.u, 12); }
    const h = this.hip; h.clear(); vcopy(this.hipWant, now.P[0]); vsub(h.u, now.P[0], was.P[0]); vmul(h.u, h.u, 1 / dt); limit(h.u, 4); this.n = 3;
  }
  /** Something is being hidden right now, so the pose no longer is exactly what the solver made. */ get active(): boolean { return this.quiet < 1; }
  /**
   * `cue`: the caller knows this is a seam. Rewrites the pose in place. hipSlack: metres the hips may legitimately move this
   * frame. Trunk, neck and collarbones only: arms and legs have a LimbSeam each.
   */
  apply(p: Pose, dt: number, cue: boolean, hipSlack: number, /** the pose comes out of physics: only a cue is a seam */ trust = false): void {
    const W = p.W, n = this.rig.n, par = this.rig.parent, L = this.L, hips = p.P[0]; dt = Math.max(1e-4, dt); const old = this.n > 0, w = this.rate; this.absorbed *= 0.9; let busy = false;
    qcopy(L[0], W[0]); for (let i = 1; i < n; i++) qrel(L[i], W[par[i]], W[i]); if (cue && old) this.why = 'cue';
    // a slow frame covers more ground: the limit is on speed gained, plus the little that a new key pose may jump unseen
    for (let i = 0; i < n; i++) {
      const o = this.o[i]; if (!old) { o.clear(); qcopy(this.want[i], L[i]); continue; }
      qconj(Q, this.want[i]); qmul(Q, L[i], Q); qlog(V, Q); // how far the target turned, in the frame the offset lives in
      const twice = cue && o.wait === 1 /* a seam right behind a seam: what lay between them was never under way, so its jump is no speed; he goes on as he was going */, fresh = !twice && o.wait > 0; if (twice) o.u.fill(0); if (fresh) { vmad(o.v, o.v, V, -o.wait / dt); this.cap(o.v); o.wait = 0; } // now the new target's speed is known
      o.step(w, dt); if (fresh && !cue) vmul(o.u, V, 1 / dt); else {
        vmul(U, o.u, dt); qexp(Q, U); vmul(J, V, -1); qexp(R, J); qmul(Q, Q, R); qlog(J, Q); const j = len(J), soft = this.limit[i] > 1e8, free = soft || trust || this.limb[i] >= 0, most = this.limit[i] * (1 + this.jolt * JOLT) * dt * dt + 0.012, part = cue ? (soft || this.limb[i] >= 0 ? 0 : 1) : free || j <= most ? 0 : 1 - most / j;
        if (part > 0) { if (!cue && j * part > 0.1) this.why = this.rig.names[i]; if (j * part > this.absorbed) this.absorbed = j * part; vmul(J, J, part); qexp(R, J); qexp(Q, o.x); qmul(Q, Q, R); qlog(o.x, Q); vmad(o.v, o.v, o.u, part); this.cap(o.v); o.wait = part; } vmul(o.u, V, 1 / dt);
      }
      qcopy(this.want[i], L[i]); if (Math.abs(o.x[0]) + Math.abs(o.x[1]) + Math.abs(o.x[2]) > 1e-4) { busy = true; const a = len(o.x); if (a > 2.6) vmul(o.x, o.x, 2.6 / a); qexp(R, o.x); qmul(L[i], R, L[i]); }
    }
    const h = this.hip; if (old) {
      vsub(V, hips, this.hipWant); const twice = cue && h.wait === 1, fresh = !twice && h.wait > 0; if (twice) h.u.fill(0); if (fresh) { vmad(h.v, h.v, V, -h.wait / dt); h.wait = 0; } h.step(w, dt);
      if (len(V) > 1.2) h.clear(); else if (!fresh || cue) { vmul(U, h.u, dt); vsub(J, U, V); const j = len(J), most = trust ? 9 : Math.max(0.006, hipSlack * 0.35), part = cue ? 1 : j <= most ? 0 : 1 - most / j; if (part > 0) { if (!cue && j * part > 0.03) this.why = 'hips'; vmad(h.x, h.x, J, part); vmad(h.v, h.v, h.u, part); h.wait = part; } } vmul(h.u, V, 1 / dt); limit(h.u, 4); /* a wish that has jumped for one tick is not a man under way */
      for (let k = 0; k < 3; k++) h.v[k] = clampN(h.v[k], -4, 4);
    } else h.clear();
    vcopy(this.hipWant, hips); if (len(h.x) > 2e-4) busy = true;
    if (busy) { vadd(hips, hips, h.x); qcopy(W[0], L[0]); for (let i = 1; i < n; i++) { qmul(W[i], W[par[i]], L[i]); p.fk(i); } }
    this.quiet = busy ? 0 : this.quiet + 1; if (this.n < 3) this.n++;
  }
  private cap(v: Vec): void { const s = len(v); if (s > COAST) vmul(v, v, COAST / s); }
}
/**
 * Seams of one limb, hidden where a limb lives: at its end. In joint angles a planted foot would be dragged about by whatever the hips
 * are still catching up with, and an arm would flip whenever its twist passed half a turn. So the end of the limb, the way hand or
 * foot is turned and the direction of elbow or knee carry their own offsets, and the limb is hung between its smoothed root and
 * them. Feet live in the world, so a foot that stands stands; hands live with the chest.
 */
export class LimbSeam {
  /** In: where the solver put it. Out: the same with jumps smoothed. `knee`: unit, across the line from root to end. */ readonly end = v3(); readonly turn = q4(); readonly knee = v3();
  private readonly oe = new Offset(); private readonly ot = new Offset(); private readonly ok = new Offset(); private readonly we = v3(); private readonly wt = q4(); private readonly wk = v3(); private known = false; busy = false;
  constructor(/** Gains of speed that are still movement and not a seam: end m/s2, hand or foot rad/s2, elbow or knee rad/s2. */ private readonly most: readonly [number, number, number]) {}
  clear(): void { this.known = false; this.oe.clear(); this.ot.clear(); this.ok.clear(); this.busy = false; }
  /** `free`: it is striking. However fast it goes that is the technique, and hiding it would make the blow arrive after it has landed. */
  update(w: number, dt: number, cue: boolean, free: boolean, axis: RO3, trust = false): void {
    const o = this.oe, M = this.most; if (!this.known) { this.clear(); this.known = true; this.keep(); return; }
    vsub(V, this.end, this.we); absorb(o, V, w, dt, cue, free || trust ? 1e9 : M[0] * dt * dt + 0.006, 7);
    qconj(Q, this.wt); qmul(Q, this.turn, Q); qlog(V, Q); absorb(this.ot, V, w, dt, cue, trust ? 1e9 : M[1] * (free ? 4 : 1) * dt * dt + 0.012, COAST);
    vcopy(U, this.wk); let a = 0; if (perp(U, axis) > 0.05) { cross(J, U, this.knee); a = Math.atan2(J[0] * axis[0] + J[1] * axis[1] + J[2] * axis[2], U[0] * this.knee[0] + U[1] * this.knee[1] + U[2] * this.knee[2]); } vset(V, a, 0, 0); absorb(this.ok, V, w, dt, cue, trust ? 1e9 : M[2] * (free ? 4 : 1) * dt * dt + 0.012, COAST); this.keep();
    this.busy = len(o.x) > 1e-4 || len(this.ot.x) > 1e-3 || Math.abs(this.ok.x[0]) > 1e-3; if (!this.busy) return;
    vadd(this.end, this.end, o.x); qexp(R, this.ot.x); qmul(this.turn, R, this.turn); const b = clampN(this.ok.x[0], -2.6, 2.6); cross(J, axis, this.knee); for (let k = 0; k < 3; k++) this.knee[k] = this.knee[k] * Math.cos(b) + J[k] * Math.sin(b);
  }
  /** A foot that has come down a little beside its mark stays where it came down. Takes the offset along the canvas out of here, for the footwork to adopt; null when it is too much to be called a landing. */
  adopt(o: Vec): Vec | null { const x = this.oe.x, d = Math.hypot(x[0], x[2]); if (d < 1e-5 || d > 0.14) return null; vset(o, x[0], 0, x[2]); this.we[0] += x[0]; this.we[2] += x[2]; x[0] = x[2] = 0; for (const v of [this.oe.v, this.oe.a]) v[0] = v[2] = 0; return o; }
  private keep(): void { vcopy(this.we, this.end); qcopy(this.wt, this.turn); vcopy(this.wk, this.knee); }
}
type RO3 = ArrayLike<number>;
/** Step an offset and take in whatever of the target's movement `d` goes beyond `most` more or less than it was moving. */
export function absorb(o: Offset, d: Vec, w: number, dt: number, cue: boolean, most: number, top: number): void {
  const twice = cue && o.wait === 1, fresh = !twice && o.wait > 0; if (twice) o.u.fill(0); if (fresh) { vmad(o.v, o.v, d, -o.wait / dt); o.wait = 0; limit(o.v, top); } o.step(w, dt);
  if (!fresh || cue) { vmul(J, o.u, dt); vsub(J, J, d); const j = len(J), part = most > 1e8 && !cue ? 0 : cue ? 1 : j <= most ? 0 : 1 - most / j; if (part > 0) { vmad(o.x, o.x, J, part); vmad(o.v, o.v, o.u, part); limit(o.v, top); o.wait = part; } } vmul(o.u, d, 1 / dt);
}
const limit = (v: Vec, m: number): void => { const s = len(v); if (s > m) vmul(v, v, m / s); };
