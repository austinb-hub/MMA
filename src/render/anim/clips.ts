/**
 * Motion-capture strikes (CMU, cut by tools/assets/clips.py), as size-free curves: trunk rotations, limb
 * offsets in limb lengths. Stored for a left-lead fighter; `mir` plays the mirror image for a southpaw.
 * tau: -1 launch, 0 contact, +1 back in guard.
 */
import { type Quat, type Vec, clampN, cross, dot, norm, perp, q4, qarc, qmir, qrot, qrotInv, qslerp, v3, vcopy, vmir, vset } from '../core/q';
import { RANGE, hipRange } from './anatomy';
export interface ClipFile { n: number; clips: Record<string, Record<string, number[][]>> }
const V3 = ['pelvis', 'hL', 'hR', 'hpL', 'hpR', 'fL', 'fR', 'fpL', 'fpR', 'fwL', 'fwR', 'fdL', 'fdR'] as const, Q4 = ['pq', 'cq', 'fqL', 'fqR'] as const;
type VK = (typeof V3)[number]; type QK = (typeof Q4)[number];
export class Clip {
  private readonly v = {} as Record<VK, Float64Array[]>; private readonly q = {} as Record<QK, Float64Array[]>;
  constructor(raw: Record<string, number[][]>, private readonly n: number) {
    for (const k of V3) this.v[k] = raw[k].map((a) => Float64Array.from(a));
    for (const k of Q4) this.q[k] = raw[k].map((a) => Float64Array.from(a));
    this.knees('L'); this.knees('R');
  }
  /**
   * Markers cannot tell which way a straight knee faces, and in the takes it flips about by up to a right angle there. A kneecap does not:
   * where the knee is bent by less than 25 degrees the turn of the thigh in its hip is drawn on from the samples around, and it stays in human range.
   */
  private knees(L: 'L' | 'R'): void {
    const N = 2 * this.n + 1, e = L === 'L' ? 1 : -1, roll = new Float64Array(N), sure: number[] = [], up = v3(), fold = v3(), zero = v3(), X = v3(), Q = q4(), foot = this.v[`f${L}`], pole = this.v[`fp${L}`];
    /** Thigh, and where the shin would fold to if the hip were not turned, seen from the pelvis. */ const pose = (i: number): number => { const c = Math.min(0.9985, norm(vcopy(X, foot[i]))), h = Math.sqrt(0.25 - (c * c) / 4); vcopy(fold, pole[i]); perp(fold, X); for (let k = 0; k < 3; k++) { up[k] = X[k] * c + fold[k] * 2 * h; fold[k] *= -1; } norm(up); perp(fold, up); qrotInv(up, this.q.pq[i], up); qrotInv(fold, this.q.pq[i], fold); qarc(Q, vset(X, 0, -1, 0), up); qrot(zero, Q, vset(zero, 0, 0, -1)); return 2 * Math.acos(c); };
    for (let i = 0; i < N; i++) { const bend = pose(i); cross(X, zero, fold); roll[i] = Math.atan2(dot(X, up), dot(zero, fold)) * e; if (bend > 0.44) sure.push(i); }
    for (let i = 0, k = 0; i < N; i++) { while (k + 1 < sure.length && sure[k + 1] <= i) k++; const a = sure[k], b = sure[k + 1], bend = pose(i), R = hipRange(up[0] * e, up[1], up[2], bend * 57.3, { up: 0, back: 0, out: 0, across: 0, in: 0, turnOut: 0 }), was = roll[i], w = a === undefined ? 0 : i <= a || b === undefined ? roll[a] : roll[a] + ((roll[b] - roll[a]) * (i - a)) / (b - a), to = clampN(w, -(R.turnOut - 8) / 57.3, (RANGE.hip.in - 8) / 57.3) * e;
      if (Math.abs(to - was * e) < 1e-3) continue; cross(X, up, zero); for (let q = 0; q < 3; q++) fold[q] = zero[q] * Math.cos(to) + X[q] * Math.sin(to); qrot(fold, this.q.pq[i], fold); vcopy(X, foot[i]); norm(X); for (let q = 0; q < 3; q++) fold[q] *= -1; perp(fold, X); vcopy(pole[i], fold); }
  }
  vec(o: Vec, k: VK, tau: number, mir = false): Vec {
    const a = this.v[mir ? flip(k) as VK : k], x = Math.min(2 * this.n, Math.max(0, (tau + 1) * this.n)), i = Math.min(2 * this.n - 1, Math.floor(x)), t = x - i;
    // Catmull-Rom: straight segments between samples show up as ticks in fast strikes
    const p0 = a[Math.max(0, i - 1)], p1 = a[i], p2 = a[i + 1], p3 = a[Math.min(2 * this.n, i + 2)], t2 = t * t, t3 = t2 * t;
    for (let c = 0; c < 3; c++) o[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3);
    return mir ? vmir(o, o) : o;
  }
  quat(o: Quat, k: QK, tau: number, mir = false): Quat {
    const a = this.q[mir ? flip(k) as QK : k], x = Math.min(2 * this.n, Math.max(0, (tau + 1) * this.n)), i = Math.min(2 * this.n - 1, Math.floor(x));
    qslerp(o, a[i], a[i + 1], x - i); return mir ? qmir(o, o) : o;
  }
}
const flip = (k: string): string => (k.endsWith('L') ? k.slice(0, -1) + 'R' : k.endsWith('R') ? k.slice(0, -1) + 'L' : k);
export class ClipLibrary {
  readonly clips: Record<string, Clip> = {};
  constructor(f: ClipFile) { for (const k in f.clips) this.clips[k] = new Clip(f.clips[k], f.n); }
}
export const scratch = { v: v3(), q: q4() };
