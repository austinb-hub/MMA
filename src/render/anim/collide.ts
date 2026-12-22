/** Capsule tests used by the solver, the ragdoll and the numeric checks. */
import { type Vec, clampN, dot, v3, vmad, vsub } from '../core/q';
const d1 = v3(), d2 = v3(), r = v3();
export interface Closest { s: number; t: number; d: number; n: Vec }
export const closest = (): Closest => ({ s: 0, t: 0, d: 0, n: v3() });
/** Closest points of segments p1q1 and p2q2. n points from segment 2 toward segment 1; d is the distance between axes. */
export function segSeg(o: Closest, p1: Vec, q1: Vec, p2: Vec, q2: Vec): Closest {
  vsub(d1, q1, p1); vsub(d2, q2, p2); vsub(r, p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r); let s = 0, t = 0;
  if (a < 1e-10 && e < 1e-10) { s = t = 0; }
  else if (a < 1e-10) t = clampN(f / e, 0, 1);
  else {
    const c = dot(d1, r);
    if (e < 1e-10) s = clampN(-c / a, 0, 1);
    else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den > 1e-9 ? clampN((b * f - c * e) / den, 0, 1) : 0.5; t = (b * s + f) / e;
      if (t < 0) { t = 0; s = clampN(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clampN((b - c) / a, 0, 1); }
    }
  }
  o.s = s; o.t = t; const n = o.n; vmad(n, r, d1, s); vmad(n, n, d2, -t);
  o.d = Math.sqrt(dot(n, n)); if (o.d > 1e-7) { n[0] /= o.d; n[1] /= o.d; n[2] /= o.d; } else { n[0] = 0; n[1] = 1; n[2] = 0; }
  return o;
}
