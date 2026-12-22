/** The third man: walks on the same footwork as the fighters, watches, and signals what the sim tells him to. */
import { RefSignal } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { type Vec, clampN, norm, q4, qaxis, qeuler, qrot, smooth, v3, vadd, vcopy, vlerp, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { Feet, type StanceSpot } from './feet';
import { CURL, FL, Goals, HUNCH, JAW, L_QW, THUMB, lo } from './goals';
import { BodySolver } from './solver';
import { handFromPalm } from './pair';

const A = v3(), B = v3(), C = v3(), QY = q4();
export class RefAnim {
  readonly solver: BodySolver; private readonly g = new Goals(); private readonly feet: Feet; private crouch = 0; private started = false; private readonly arm = [v3(), v3()]; private readonly want = [v3(), v3()]; private readonly palmDir = v3();
  private readonly spot: StanceSpot = { lead: 0, fwdLead: 0.1, fwdRear: -0.12, side: 0.13, toeLead: 0.15, toeRear: -0.3 };
  constructor(readonly rig: Rig) { this.solver = new BodySolver(rig); this.feet = new Feet(rig); }
  /** heads: where the two fighters' heads are; hands: fighter hand positions for the raised arm at the decision. */
  update(p: MatchState, c: MatchState, al: number, dt: number, heads: [Vec, Vec], hold: Vec | null): void {
    const a = p.ref, r = c.ref, cut = Math.hypot(r.x - a.x, r.z - a.z) > 0.5, k = cut ? 1 : al, x = a.x + (r.x - a.x) * k, z = a.z + (r.z - a.z) * k, dy = r.yaw - a.yaw, yaw = a.yaw + (dy - 2 * Math.PI * Math.round(dy / (2 * Math.PI))) * k, g = this.g, R = this.rig, s = this.solver, t = (r.t + k - 1) / 60, sig = r.signal, time = (c.tick + k) / 60;
    if (!this.started || cut) { this.feet.snap(x, z, yaw, this.spot); this.started = true; }
    this.feet.update(dt, x, z, yaw, r.vx, r.vz, 0, this.spot, 0, 0.1, [0, 0], [0.02, 0.12], false);
    // a slow machine or a hidden tab skips frames: feet left behind would pull him down into the floor
    if (this.feet.f.some((f) => Math.hypot(f.x - x, f.z - z) > 0.5 * R.legLen)) this.feet.snap(x, z, yaw, this.spot), this.feet.place(0), this.feet.place(1);
    // he gets low when the fight is on the floor, but waves a fight off standing up, where everyone can see it
    const low = Math.min(heads[0][1], heads[1][1]) < 0.9 ? (sig === RefSignal.WaveOff && t < 2.3 ? 0.12 : 1) : 0; this.crouch += (low - this.crouch) * Math.min(1, dt * 2.5); const cr = this.crouch, br = Math.sin(time * 1.6), sway = Math.sin(time * 0.9) * 0.012;
    vset(g.pelvis, x + sway * Math.cos(yaw), (R.legLen + R.ankleH) * (0.965 - 0.2 * cr), z - sway * Math.sin(yaw)); qeuler(g.pelvisQ, yaw, 0.05 + 0.35 * cr, 0); qeuler(g.chestQ, yaw, 0.08 + 0.5 * cr + 0.012 * br, 0); g.d[HUNCH] = 0.1;
    vlerp(A, heads[0], heads[1], 0.5); vsub(B, A, g.pelvis); B[1] = A[1] - (g.pelvis[1] + 0.66); const l = Math.hypot(B[0], B[2]); qeuler(g.headQ, Math.atan2(B[0], B[2]), clampN(-Math.atan2(B[1], Math.max(0.4, l)), -0.3, 0.8), 0); g.d[JAW] = sig === RefSignal.Fight || sig === RefSignal.Work || sig === RefSignal.FightBack ? 0.25 + 0.25 * Math.abs(Math.sin(time * 9)) * (t < 1.4 ? 1 : 0) : 0;
    // hands: offsets from each shoulder in his own frame, arm lengths
    const W = this.want, pulse = Math.sin(time * 8), on = (u: number): number => smooth(0, 0.18, t) * (1 - smooth(u, u + 0.35, t)); vset(W[0], 0.12, -0.78, 0.3); vset(W[1], -0.12, -0.8, 0.26); vset(this.palmDir, 0, -0.2, -1); let open = 0.35; const ready = 0.35 + 0.4 * cr; vset(A, 0.02, -0.42, 0.62); vlerp(W[0], W[0], A, ready); vset(A, -0.02, -0.44, 0.6); vlerp(W[1], W[1], A, ready);
    const put = (i: number, X: number, Y: number, Z: number, w: number): void => { vlerp(W[i], W[i], vset(A, X, Y, Z), w); }; let flat = 0;
    switch (sig) {
      case RefSignal.Fight: { const up = on(0.9), chop = smooth(0.42, 0.62, t); put(1, -0.05, 0.75 - 1.05 * chop, 0.35 + 0.5 * chop, up); flat = up; break; }
      case RefSignal.Stop: case RefSignal.Separate: { const w = on(1.6); put(0, 0.35, 0.05, 0.8, w); put(1, -0.35, 0.05, 0.8, w); flat = w; break; }
      case RefSignal.StandUp: { const w = on(1.6), u = smooth(0.2, 0.8, t); put(0, 0.15, -0.5 + 0.55 * u, 0.7, w); put(1, -0.15, -0.5 + 0.55 * u, 0.7, w); flat = w; break; }
      case RefSignal.WaveOff: { const w = on(2.4), c2 = Math.sin(t * 9); put(0, 0.1 - 0.42 * c2, 0.55, 0.6, w); put(1, -0.1 + 0.42 * c2, 0.62, 0.52, w); flat = w; break; }
      case RefSignal.Work: { const w = on(1.5); put(0, -0.16 + 0.06 * pulse, -0.3, 0.55, w); put(1, 0.16 - 0.06 * pulse, -0.3, 0.55, w); break; }
      case RefSignal.FightBack: { const w = on(1.4); put(1, -0.02, -0.18 + 0.08 * pulse, 0.86, w); open = 0.6; break; }
    }
    for (let i = 0; i < 2; i++) vlerp(this.arm[i], this.arm[i], W[i], 1 - Math.exp(-dt * 14));
    s.trunk(g); qaxis(QY, 0, 1, 0, yaw);
    for (let i = 0; i < 2; i++) {
      const d = i ? -1 : 1, sh = s.pose.P[R.arm[i].root]; vcopy(A, this.arm[i]); for (let q = 0; q < 3; q++) A[q] *= R.armLen; qrot(A, QY, A); vadd(g.pos[i], sh, A); vset(B, d * 0.55, -0.8, -0.35); qrot(g.pole[i], QY, B); g.d[CURL + i] = open * (1 - flat * 0.8); g.d[THUMB + i] = 0.15;
      vsub(C, g.pos[i], sh); norm(C); vset(B, -d * (1 - flat), -0.4 * (1 - flat), -0.2 + 1.2 * flat); qrot(B, QY, B); handFromPalm(g.q[i], R, i, B, C); g.d[lo(i) + L_QW] = 0.5 + 0.4 * flat; const f = this.feet.f[i]; vcopy(g.pos[FL + i], f.ankle); g.q[FL + i].set(f.q); g.d[lo(FL + i) + L_QW] = 1; const y = f.yaw + d * 0.1; vset(g.pole[FL + i], Math.sin(y), 0, Math.cos(y)); s.plant[i] = f.down;
    }
    if (hold) { const d0 = Math.hypot(hold[0] - s.pose.P[R.arm[0].root][0], hold[2] - s.pose.P[R.arm[0].root][2]), d1 = Math.hypot(hold[0] - s.pose.P[R.arm[1].root][0], hold[2] - s.pose.P[R.arm[1].root][2]), i = d0 < d1 ? 0 : 1; vcopy(g.pos[i], hold); g.d[CURL + i] = 0.6; g.d[lo(i) + L_QW] = 0; } for (let it = 0; it < 2; it++) { const lim = Math.min(...[0, 1].map((i) => { const f = this.feet.f[i], dx = g.pelvis[0] - f.ankle[0], dz = g.pelvis[2] - f.ankle[2], L = R.legLen * 0.99; return f.ankle[1] + Math.sqrt(Math.max(0.05, L * L - dx * dx - dz * dz)); })); if (g.pelvis[1] > lim) g.pelvis[1] = lim; }
    s.trunk(g); s.limbs(g);
  }
}
