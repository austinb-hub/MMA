/**
 * The weight, seen. What the two push about with their sticks (sim/grapple/weight.ts) is the lean of both bodies: whoever is on top goes over that way with his hips and chest
 * and puts a hand on the canvas before he falls; whoever is underneath rolls with it. Hands and feet that stand on the canvas stay where they stand while the bodies over them
 * move and turn, and are set anew one at a time when they have been left too far behind. That is most of what makes two men look as if they were fighting for something.
 */
import { Move, Pos } from '../../../shared/ids';
import type { MatchState } from '../../../shared/state';
import { POSITIONS } from '../../../sim/grapple';
import { type Quat, type Vec, q4, qaxis, qmul, sat, smooth, v3, vmad, vset } from '../../core/q';
import type { FighterAnim } from '../fighter';
import { FL, HUNCH } from '../goals';
import type { Mat } from './mat';

const L = v3(), X = v3(), Q: Quat = q4(), Q2: Quat = q4();
function over(o: Quat, dx: number, dz: number, a: number): void { const l = Math.hypot(dx, dz); if (l < 1e-4 || Math.abs(a) < 1e-5) return; qaxis(Q, dz / l, 0, -dx / l, a); qmul(Q2, Q, o); o.set(Q2); }
/** How far a hand or foot is left behind before it is set anew, metres; how long that takes, seconds; how high it goes. */ const FAR = 0.12, STEP = 0.24, HIGH = 0.055;
interface Stand { on: boolean; x: number; z: number; /** -1 stands, else seconds since it was lifted */ t: number; fx: number; fz: number; /** what is still to be given back after letting go */ ox: number; oz: number }

export class Struggle {
  /** Where the weight is drawn, along the pair and across, and how fast it goes there: a body has mass of its own. */
  private x = 0; private z = 0; private vx = 0; private vz = 0;
  private readonly stand: Stand[] = Array.from({ length: 8 }, () => ({ on: false, x: 0, z: 0, t: -1, fx: 0, fz: 0, ox: 0, oz: 0 }));
  private readonly post = [0, 0, 0, 0];
  forget(): void { this.x = this.z = this.vx = this.vz = 0; for (const s of this.stand) { s.on = false; s.t = -1; s.ox = s.oz = 0; } this.post.fill(0); }

  /** After the movement has put the bodies down, before anything holds on to anything. `moving`: a change of position is under way, `p` how far. */
  apply(s: MatchState, f: readonly [FighterAnim, FighterAnim], mat: Mat, nudge: readonly (readonly Vec[])[], dt: number, moving: boolean, p: number): void {
    const g = s.grapple, c = Math.cos(g.yaw), n = Math.sin(g.yaw), pos = g.pos as Pos, low = !POSITIONS[g.pos].standing;
    { const w = 15, k = Math.min(dt, 1 / 30), ax = w * w * ((low ? g.wx : 0) - this.x) - 2 * 0.8 * w * this.vx, az = w * w * ((low ? g.wz : 0) - this.z) - 2 * 0.8 * w * this.vz; this.vx += ax * k; this.vz += az * k; this.x += this.vx * k; this.z += this.vz * k; }
    // In the middle of a movement the movement leads; at both ends of it the weight does.
    const room = moving ? 0.55 + 0.45 * Math.abs(2 * p - 1) : 1, turned = moving && g.top !== g.toTop && p > 0.5, topNow = turned ? g.toTop : g.top, on = room * (g.sub.id ? 0.75 : 1);
    // +x on the pad is the pair's own +Z, +z on it is to the right of the man on top: the pair's -X.
    const dx = (n * this.x - c * this.z) * on, dz = (c * this.x + n * this.z) * on, far = Math.min(1, Math.hypot(dx, dz)), jerk = Math.min(1, Math.hypot(this.vx, this.vz) / 5);
    vset(L, dx, 0, dz);
    for (let i = 0; i < 2; i++) {
      const G = f[i].g, k = f[i].rig.k, top = i === topNow, up = sat((G.pelvis[1] / k - 0.16) / 0.3), free = i === topNow ? 1 : 0.8; if (!low && !moving) continue;
      if (top) {
        vmad(G.pelvis, G.pelvis, L, (0.05 + 0.075 * up) * k); G.pelvis[1] -= 0.022 * far * up * k; over(G.pelvisQ, dx, dz, (0.05 + 0.1 * up) * far); over(G.chestQ, dx, dz, (0.13 + 0.17 * up) * far); over(G.headQ, dx, dz, 0.05 * far); G.d[HUNCH] += 0.06 * jerk;
      } else {
        // On his back he goes over on that hip; the head comes after it, looking for the way.
        vmad(G.pelvis, G.pelvis, L, 0.07 * k); G.pelvis[1] += (0.02 * far + 0.02 * jerk) * k; over(G.pelvisQ, dx, dz, 0.2 * far * free); over(G.chestQ, dx, dz, 0.16 * far * free); over(G.headQ, dx, dz, 0.2 * far); G.d[HUNCH] += 0.05 * jerk;
      }
    }
    // The hand on that side goes to the canvas when the weight goes past where the knees would hold it.
    for (let i = 0; i < 2; i++) for (let l = 0; l < 2; l++) {
      const q = i * 2 + l, G = f[i].g, S = f[i].solver, P = S.pose, k = f[i].rig.k, sh = P.P[S.rig.arm[l].root], own = P.P[S.rig.arm[1 - l].root], side = (sh[0] - own[0]) * dx + (sh[2] - own[2]) * dz, busy = s.fighters[i].action.kind !== 0 || (g.sub.id !== 0 && g.sub.attacker === i) || Math.max(...mat.cover[i]) > 0.05;
      const can = low && i === topNow && !busy && pos !== Pos.BackControl && g.move !== Move.LetUp && sh[1] > 0.3 * k, want = can && side > 0.02 ? smooth(0.4, 0.72, far) : 0; this.post[q] += Math.max(-dt * 4.2, Math.min(dt * 6.5, want - this.post[q]));
      const w = smooth(0, 1, this.post[q]), o = mat.post[q]; o.w = w; if (w < 0.01) { o.set = false; continue; } const d = Math.max(far, 0.3), ex = sh[0] + (dx / d) * 0.3 * k, ez = sh[2] + (dz / d) * 0.3 * k;
      if (!o.set) { o.set = true; o.x = ex; o.z = ez; } else { const e = Math.hypot(ex - o.x, ez - o.z), r = 1 - Math.exp(-dt * (e > 0.22 ? 9 : 0)); o.x += (ex - o.x) * r; o.z += (ez - o.z) * r; } void G;
    }
    // Hands and feet on the canvas stand where they stand.
    for (let i = 0; i < 2; i++) { let lifted = 0; for (let l = 0; l < 4; l++) if (this.stand[i * 4 + l].t >= 0) lifted++;
      for (let l = 0; l < 4; l++) {
        const h = this.stand[i * 4 + l], T = f[i].g.pos[l], k = f[i].rig.k, N = nudge[i][l], down = low && !moving && mat.free(i, l) && T[1] < (l < FL ? 0.1 : 0.13) * k;
        if (!down) { if (h.on) { h.on = false; h.t = -1; h.ox = h.x - T[0]; h.oz = h.z - T[2]; } const r = Math.exp(-dt / 0.09); h.ox *= r; h.oz *= r; if (Math.hypot(h.ox, h.oz) < 0.4) { N[0] += h.ox; N[2] += h.oz; } continue; }
        if (!h.on) { h.on = true; h.t = -1; h.x = T[0] + h.ox; h.z = T[2] + h.oz; h.ox = h.oz = 0; }
        const e = Math.hypot(T[0] - h.x, T[2] - h.z); if (h.t < 0 && e > FAR * k * (1 + 0.6 * lifted)) { h.t = 0; h.fx = h.x; h.fz = h.z; lifted++; }
        if (h.t >= 0) { h.t += dt; const u = sat(h.t / STEP), a = u * u * (3 - 2 * u); h.x = h.fx + (T[0] - h.fx) * a; h.z = h.fz + (T[2] - h.fz) * a; N[1] += Math.sin(Math.PI * u) * HIGH * k; if (u >= 1) h.t = -1; }
        N[0] += h.x - T[0]; N[2] += h.z - T[2];
      }
    } void X;
  }
}
