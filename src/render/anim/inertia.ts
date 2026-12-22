/**
 * Hides seams. Whenever the pose the sim asks for jumps (an action appears half-way through after a rollback, a
 * grapple starts between two frames, a man is knocked out mid-kick), the difference between what was on screen and
 * what is wanted now becomes an offset that dies away like a critically damped spring, starting with the speed the
 * body really had. Nothing is delayed: the target keeps playing underneath.
 */
import { type Quat, type Vec, len, q4, qconj, qcopy, qexp, qlog, qmul, qrel, v3, vadd, vcopy, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import type { Pose } from './solver';

const Q = q4(), R = q4(), V = v3(), U = v3();
export class Inertia {
  private readonly shown: Quat[]; private readonly shown2: Quat[]; private readonly want: Quat[]; private readonly x: Vec[]; private readonly v: Vec[]; private readonly local: Quat[];
  private readonly hip = v3(); private readonly hip2 = v3(); private readonly hipWant = v3(); private readonly hx = v3(); private readonly hv = v3();
  private t = 9; private n = 0; private lastDt = 1 / 60; private readonly limit: Float64Array; private readonly slow: Float64Array; /** which limb a bone belongs to (the solver's numbering), negative for the trunk */ private readonly limb: Int8Array;
  /** Biggest jump absorbed lately, radians. For the checks. */ absorbed = 0;
  /** Decay rate, 1/s: 24 settles in about 0.16 s. */ rate = 24;
  /** What set off the last seam: 'cue', 'hips' or a bone name. For the checks. */ why = '';
  constructor(private readonly rig: Rig) {
    const m = <T>(f: () => T): T[] => Array.from({ length: rig.n }, f); this.shown = m(q4); this.shown2 = m(q4); this.want = m(q4); this.local = m(q4); this.x = m(v3); this.v = m(v3);
    // honest top speeds: a kick's shin or a jab's forearm may cross 40 rad/s, a spine never does
    this.limit = new Float64Array(rig.n); this.slow = new Float64Array(rig.n); this.limb = Int8Array.from(rig.names, (s) => (/^(clav|delt|uarm|farm|hand)/.test(s) ? 0 : /^(glute|thigh|shin|foot|toe)/.test(s) ? 2 : -3) + (s.endsWith('R') ? 1 : 0)); rig.names.forEach((s, i) => { const arm = /^(uarm|farm|hand|delt)/.test(s), leg = /^(thigh|shin|foot|toe|glute)/.test(s), fin = /^f[1-5]/.test(s) || s.startsWith('eye'); this.limit[i] = fin ? 1e9 : arm ? 42 : leg ? 42 : 24; this.slow[i] = arm ? 0.3 : 0.2; });
  }
  reset(): void { this.n = 0; this.t = 9; }
  get active(): boolean { return this.t < 0.5; }
  /**
   * `cue`: the caller knows this is a seam. Rewrites the pose in place. hipSlack: metres the hips may legitimately move this
   * frame. `loose`: limbs (left hand, right hand, left foot, right foot) that are striking: however fast they go it is the
   * technique, not a seam, and hiding it would make the blow arrive after it has landed.
   */
  apply(p: Pose, dt: number, cue: boolean, hipSlack: number, loose?: readonly boolean[]): void {
    const W = p.W, n = this.rig.n, par = this.rig.parent, L = this.local, hips = p.P[0]; dt = Math.max(1e-4, dt);
    qcopy(L[0], W[0]); for (let i = 1; i < n; i++) qrel(L[i], W[par[i]], W[i]);
    let jump = cue && this.n > 0; this.absorbed *= 0.9;
    if (jump) this.why = 'cue'; if (this.n > 0) { vsub(V, hips, this.hipWant); if (len(V) > 0.045 + hipSlack) { jump = true; this.why = 'hips'; } for (let i = 0; i < n && !jump; i++) { if (this.limit[i] > 1e8 || (loose && this.limb[i] >= 0 && loose[this.limb[i]])) continue; const q = L[i], w = this.want[i], d = Math.abs(q[0] * w[0] + q[1] * w[1] + q[2] * w[2] + q[3] * w[3]); if (d < 0.9999 && 2 * Math.acos(Math.min(1, d)) > this.limit[i] * dt + this.slow[i]) { jump = true; this.why = this.rig.names[i]; } } }
    if (jump) {
      const h = this.lastDt;
      for (let i = 0; i < n; i++) {
        qconj(Q, L[i]); qmul(Q, this.shown[i], Q); qlog(this.x[i], Q); const a = len(this.x[i]); if (a > this.absorbed) this.absorbed = a;
        if (this.n > 1) { qconj(Q, this.shown2[i]); qmul(Q, this.shown[i], Q); qlog(this.v[i], Q); const s = len(this.v[i]) / h; vmul(this.v[i], this.v[i], (s > 14 ? 14 / s : 1) / h); } else vset(this.v[i], 0, 0, 0);
      }
      vsub(this.hx, this.hip, hips); if (len(this.hx) > 1.2) vset(this.hx, 0, 0, 0); if (this.n > 1) { vsub(this.hv, this.hip, this.hip2); vmul(this.hv, this.hv, 0.5 / h); } else vset(this.hv, 0, 0, 0); this.t = 0;
    }
    vcopy(this.hipWant, hips); for (let i = 0; i < n; i++) qcopy(this.want[i], L[i]);
    if (this.t < 0.5) {
      this.t += dt; const w = this.rate, e = Math.exp(-w * this.t), a = (1 + w * this.t) * e, b = this.t * e;
      vmul(U, this.hx, a); vadd(hips, hips, U); vmul(U, this.hv, b); vadd(hips, hips, U);
      for (let i = 0; i < n; i++) {
        const x = this.x[i], v = this.v[i]; vset(V, x[0] * a + v[0] * b, x[1] * a + v[1] * b, x[2] * a + v[2] * b); if (Math.abs(V[0]) + Math.abs(V[1]) + Math.abs(V[2]) > 1e-5) { qexp(R, V); qmul(L[i], R, L[i]); }
        if (i === 0) qcopy(W[0], L[0]); else { qmul(W[i], W[par[i]], L[i]); p.fk(i); }
      }
    }
    for (let i = 0; i < n; i++) { qcopy(this.shown2[i], this.shown[i]); qcopy(this.shown[i], L[i]); } vcopy(this.hip2, this.hip); vcopy(this.hip, hips); this.lastDt = dt; if (this.n < 3) this.n++;
  }
}
