/**
 * Motion-capture strikes (CMU, cut by tools/assets/clips.py), as size-free curves: trunk rotations, limb
 * offsets in limb lengths. Stored for a left-lead fighter; `mir` plays the mirror image for a southpaw.
 * tau: -1 launch, 0 contact, +1 back in guard.
 */
import { type Quat, type Vec, q4, qmir, qslerp, v3, vmir } from '../core/q';
export interface ClipFile { n: number; clips: Record<string, Record<string, number[][]>> }
const V3 = ['pelvis', 'hL', 'hR', 'hpL', 'hpR', 'fL', 'fR', 'fpL', 'fpR', 'fwL', 'fwR', 'fdL', 'fdR'] as const, Q4 = ['pq', 'cq', 'fqL', 'fqR'] as const;
type VK = (typeof V3)[number]; type QK = (typeof Q4)[number];
export class Clip {
  private readonly v = {} as Record<VK, Float64Array[]>; private readonly q = {} as Record<QK, Float64Array[]>;
  constructor(raw: Record<string, number[][]>, private readonly n: number) {
    for (const k of V3) this.v[k] = raw[k].map((a) => Float64Array.from(a));
    for (const k of Q4) this.q[k] = raw[k].map((a) => Float64Array.from(a));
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
