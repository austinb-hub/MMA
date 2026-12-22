/** Capsule tests used by the solver, the ragdoll and the numeric checks. */
import { type Vec, v3 } from '../core/q';
const unit = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export interface Closest { s: number; t: number; d: number; n: Vec }
export const closest = (): Closest => ({ s: 0, t: 0, d: 0, n: v3() });
/** Closest points of segments p1q1 and p2q2. n points from segment 2 toward segment 1; d is the distance between axes. */
export function segSeg(o: Closest, p1: Vec, q1: Vec, p2: Vec, q2: Vec): Closest {
  // Written out in plain numbers: this runs several hundred times a frame while grappling and was its largest single cost.
  const ux = q1[0] - p1[0], uy = q1[1] - p1[1], uz = q1[2] - p1[2], vx = q2[0] - p2[0], vy = q2[1] - p2[1], vz = q2[2] - p2[2], rx = p1[0] - p2[0], ry = p1[1] - p2[1], rz = p1[2] - p2[2];
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, f = vx * rx + vy * ry + vz * rz; let s = 0, t = 0;
  if (a < 1e-10 && e < 1e-10) { s = t = 0; }
  else if (a < 1e-10) t = unit(f / e);
  else {
    const c = ux * rx + uy * ry + uz * rz;
    if (e < 1e-10) s = unit(-c / a);
    else {
      const b = ux * vx + uy * vy + uz * vz, den = a * e - b * b;
      s = den > 1e-9 ? unit((b * f - c * e) / den) : 0.5; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = unit(-c / a); } else if (t > 1) { t = 1; s = unit((b - c) / a); }
    }
  }
  const x = rx + ux * s - vx * t, y = ry + uy * s - vy * t, z = rz + uz * s - vz * t, d = Math.sqrt(x * x + y * y + z * z), n = o.n; o.s = s; o.t = t; o.d = d;
  if (d > 1e-7) { n[0] = x / d; n[1] = y / d; n[2] = z / d; } else { n[0] = 0; n[1] = 1; n[2] = 0; }
  return o;
}
