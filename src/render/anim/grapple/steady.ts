/**
 * In a hold nothing flicks. Where a knee lies almost on the canvas, or an elbow almost behind a back, the joints have two ways out, and the picture may take the one for a tick
 * or two and then the other again. No leg can do that: seen from the hips it turns so fast and no faster. A way out that was only taken for a moment is then hardly begun.
 */
import { type Vec, dot, norm, perp, q4, qcopy, qrot, qrotInv, v3, vcopy, vmad, vsub } from '../../core/q';
import type { BodySolver } from '../solver';

/** Radians a second: upper arm or thigh in its socket, and what hangs on it. */ const UPPER = 8, LOWER = 11;
const D = v3(), A = v3(), B = v3(), K = v3(), Q = q4();
/** `to`, but no more than `most` away from `was`; `was` goes along. True when it was too far. */
function after(was: Vec, to: Vec, most: number): boolean {
  const a = Math.acos(Math.max(-1, Math.min(1, dot(was, to)))); if (a <= most) { vcopy(was, to); return false; } vcopy(A, to); if (perp(A, was) < 1e-3) { vcopy(was, to); return false; } const c = Math.cos(most), s = Math.sin(most); for (let k = 0; k < 3; k++) was[k] = was[k] * c + A[k] * s; norm(was); return true;
}
export class Steady {
  private readonly up = Array.from({ length: 4 }, () => v3()); private readonly low = Array.from({ length: 4 }, () => v3()); private on = false;
  forget(): void { this.on = false; }
  /** The limbs as they have been solved, limited to what they can have done since the last tick. True when one had to be held back. */
  keep(S: BodySolver, dt: number): boolean {
    const P = S.pose, R = S.rig; let any = false; for (let l = 0; l < 4; l++) {
      const arm = l < 2, d = arm ? R.arm[l] : R.leg[l - 2], W = P.W[arm ? R.id.upper : R.id.hips], u = this.up[l], v = this.low[l]; vsub(D, P.P[d.mid], P.P[d.root]); norm(D); qrotInv(B, W, D); vsub(D, P.P[d.end], P.P[d.mid]); norm(D); qrotInv(K, W, D); if (!this.on) { vcopy(u, B); vcopy(v, K); continue; }
      const x = after(u, B, UPPER * dt), y = after(v, K, LOWER * dt); if (!x && !y) continue; any = true; qrot(D, W, u); vmad(A, P.P[d.root], D, d.a); qrot(B, W, v); vmad(A, A, B, d.b); const low = arm ? 0.045 : 0.06; if (A[1] < low) A[1] = low; vsub(K, A, P.P[d.root]); norm(K); vcopy(B, D); if (perp(B, K) < 0.02) S.kneeOf(B, K, l); qcopy(Q, P.W[d.end]); if (arm) S.hangArm(l, A, S.able(l, Q), B); else S.hang(l - 2, A, Q, B);
    } this.on = true; if (any) S.caps.update(); return any;
  }
}
