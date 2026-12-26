/**
 * The third man. He walks on the same footwork as the fighters, but as anybody walks: hips and feet turned to where he is going, eyes on the fight,
 * arms hanging and swinging against his legs. Standing, his hands are down; when it gets close they come up in front of him; when it is on the floor
 * he goes down with it, hands on his thighs. On top of that one gesture for every signal the simulation has him give.
 */
import { Mode, RefSignal } from '../../shared/ids';
import { READY, RULES } from '../../sim/match/timing';
import type { MatchState } from '../../shared/state';
import { type Quat, type Vec, clampN, mix, norm, q4, qaxis, qeuler, qrot, qslerp, sat, smooth, v3, vadd, vcopy, vlerp, vmad, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { Feet, type StanceSpot } from './feet';
import { CLAV, CURL, FL, Goals, HUNCH, JAW, L_QW, THUMB, lo } from './goals';
import { Joints } from './joints';
import { BodySolver, Pose } from './solver';
import { Road } from './road';
import { handFromPalm } from './pair';
import { speaking } from './stage';

const NOBODY4 = [0, 0, 0, 0], A = v3(), B = v3(), C = v3(), QY = q4(), HOLD = q4(), PI2 = 2 * Math.PI, wrap = (a: number): number => a - PI2 * Math.round(a / PI2);
/** A value that is brought to where it is wanted by something with weight: no jolt at either end. */
class Eased { v = 0; private s = 0; constructor(private readonly w: number) {} set(x: number): void { this.v = x; this.s = 0; } to(x: number, dt: number): number { for (let n = Math.max(1, Math.ceil(dt * 120)), h = dt / n; n > 0; n--) { this.s += (this.w * this.w * (x - this.v) - 2 * this.w * this.s) * h; this.v += this.s * h; } return this.v; } }
/** How far hips and feet turn towards the way he walks, radians. */ const TURN = 1.1;

const NOBODY = [0, 0];
export class RefAnim {
  /** How far his mouth is open. */ says = 0; readonly solver: BodySolver; private readonly g = new Goals(); readonly feet: Feet; private readonly joints: Joints; private started = false; /** he backs away rather than turning round */ private backs = false;
  private readonly spot: StanceSpot = { lead: 0, fwdLead: 0.05, fwdRear: -0.05, side: 0.12, toeLead: 0.12, toeRear: -0.12 };
  /** down on his haunches; hands up ready; hips turned; walking; looking (turn, nod) */
  private readonly low = new Eased(4.2); private readonly ready = new Eased(5); private readonly turn = new Eased(6); private readonly look = [new Eased(9), new Eased(8)]; private readonly lean = new Eased(5); private readonly wide = new Eased(12); private readonly held = new Eased(14);
  private readonly hand = Array.from({ length: 2 }, () => [new Eased(11), new Eased(11), new Eased(11)]); private readonly flat = new Eased(12); private readonly over = [new Eased(9), new Eased(9)];
  private readonly want = [v3(), v3()]; private readonly none = [true, true]; private readonly free = [false, false];
  constructor(readonly rig: Rig) { this.solver = new BodySolver(rig); this.feet = new Feet(rig); this.joints = new Joints(this.solver); this.pose = new Pose(rig); this.was = new Pose(rig); this.road = new Road(rig); }

  /** What is drawn: like the fighters he is worked out once a tick and goes the smooth road between what he is wanted to do (road.ts). */
  readonly pose: Pose; private readonly road: Road; private readonly was: Pose; private tick = -1; private owed = 0; private readonly planted = [false, false]; private readonly at = v3();
  draw(p: MatchState, c: MatchState, al: number, dt: number, heads: [Vec, Vec], wrists: readonly [Vec, Vec] | null = null, grips: readonly number[] = NOBODY): void {
    const gap = c.tick - this.tick, still = p === c; this.owed = still ? this.owed + dt : 0; const n = this.tick < 0 || gap < 0 || gap > 40 ? 1 : still ? Math.min(4, Math.floor(this.owed * 60 + 1e-6)) : Math.min(8, gap); if (still) this.owed -= n / 60; if (this.tick < 0 || gap < 0 || gap > 40) this.road.clear(); this.tick = c.tick;
    for (let k = 0; k < n; k++) { this.was.copy(this.road.out); this.update(p, c, 1, 1 / 60, heads, wrists, grips); const P = this.solver.pose, h = P.P[0], cut = Math.hypot(h[0] - this.at[0], h[2] - this.at[2]) > 0.5; vcopy(this.at, h); for (const i of [0, 1]) this.planted[i] = this.feet.f[i].down; this.road.step(P, NOBODY4, this.planted, cut); if (this.road.jumped) this.was.copy(this.road.out); }
    this.pose.between(this.was, this.road.out, still ? 1 : al);
  }
  /** heads: where the two fighters' heads are; wrists, grips: what he holds at the decision, one of them goes up. */
  update(p: MatchState, c: MatchState, al: number, dt: number, heads: [Vec, Vec], wrists: readonly [Vec, Vec] | null = null, grips: readonly number[] = NOBODY): void {
    const a = p.ref, r = c.ref, cut = !this.started || Math.hypot(r.x - a.x, r.z - a.z) > 0.5, k = cut ? 1 : al, x = a.x + (r.x - a.x) * k, z = a.z + (r.z - a.z) * k, yaw = a.yaw + wrap(r.yaw - a.yaw) * k, g = this.g, R = this.rig, K = R.k, s = this.solver, d = g.d, t = (r.t + k - 1) / 60, sig = r.signal, clock = c.tick - 1 + k, time = clock / 60;
    dt = Math.min(dt, 0.1); const vx = r.vx, vz = r.vz, sp = Math.hypot(vx, vz), going = smooth(0.05, 0.4, sp);
    // ---------------------------------------------------------------- how low, how ready
    const down = Math.min(heads[0][1], heads[1][1]) < 0.9, tied = c.grapple.pos !== 0 || c.fighters.some((f) => f.mode === Mode.KnockedDown || f.body.stunTicks > 0), lowW = down ? (sig === RefSignal.WaveOff && t < 2.3 ? 0.1 : 1 - 0.45 * going) : 0;
    // hips go where he goes: forwards when he can, backwards when he must, never sideways with crossed legs
    const way = wrap(Math.atan2(vx, vz) - yaw), back = this.backs = Math.abs(way) > (this.backs ? 1.65 : 2.3), turnW = going * clampN(back ? way - Math.sign(way) * Math.PI : way, -TURN, TURN);
    if (cut) { this.low.set(lowW); this.ready.set(0); this.turn.set(0); this.lean.set(0); this.wide.set(0); this.held.set(0); }
    const cr = this.low.to(lowW, dt), rd = this.ready.to(tied || down ? 1 : 0.12, dt), goYaw = yaw + this.turn.to(turnW, dt), S = this.spot; S.side = (0.115 + 0.075 * cr) * K; S.fwdLead = (0.16 + 0.09 * cr) * K; S.fwdRear = (0.08 - 0.05 * cr) * K; /* balls of the feet: his weight is over the middle of them */ S.toeLead = 0.12 + 0.12 * cr; S.toeRear = -0.12 - 0.2 * cr;
    // going sideways he sets his feet wide, one out and the other up to it: neither passes the other
    const across = sp > 0.05 ? Math.abs(vx * Math.cos(goYaw) - vz * Math.sin(goYaw)) / sp : 0; S.side += this.wide.to(clampN((0.5 * this.feet.reach * across * going - 2 * S.side + 0.08 * K) / 2, 0, 0.16 * K), dt);
    // ---------------------------------------------------------------- feet
    if (cut) { this.feet.snap(x, z, goYaw, S); this.started = true; } this.feet.update(dt, x, z, goYaw, vx, vz, 0, S, 0, 0, [0, 0], [0.02, 0.02 + 0.2 * cr], false, 1, -2, clock); const F = this.feet.f;
    if (F.some((f) => Math.hypot(f.x - x, f.z - z) > (f.down ? 1.15 : 1.6) /* one in the air is on its way */ * R.legLen)) { this.feet.snap(x, z, goYaw, S); this.feet.place(0); this.feet.place(1); } // a machine that skipped a second
    // his hips turn once a foot is there to turn on, never past the line of the two: that is when legs cross
    const fx = F[0].x - F[1].x, fz = F[0].z - F[1].z, off = wrap(Math.atan2(fx, fz) - goYaw - Math.PI / 2), past = Math.max(0, Math.abs(off) - 1.15) * smooth(0.08 * K, 0.22 * K, Math.hypot(fx, fz)), hipYaw = goYaw + this.held.to(clampN(Math.sign(off) * past, -1.5, 1.5), dt);
    // ---------------------------------------------------------------- hips and trunk, over the feet and not over a point that glides
    const air = Math.max(...F.map((f) => (f.down ? 0 : Math.sin(Math.PI * sat(f.t / f.dur))))), hit = Math.max(...F.map((f) => (f.down ? Math.sin(Math.PI * sat(f.since / 0.2)) : 0))), w = this.feet.walk, sn = Math.sin(hipYaw), cs = Math.cos(hipYaw), shift = 0.5 + 0.5 * Math.tanh(4 * Math.sin(time * 0.23 + 1)) /* now on the one leg, now on the other */, st = (1 - w) * (1 - 0.7 * cr) * (shift - 0.5) * 0.34, mx = (F[0].x + F[1].x) / 2 - (sn * (S.fwdLead + S.fwdRear)) / 2, mz = (F[0].z + F[1].z) / 2 - (cs * (S.fwdLead + S.fwdRear)) / 2;
    const px = mix(x, mx, 0.55) + (F[0].x - F[1].x) * (st + 0.09 * this.feet.side * w), pz = mix(z, mz, 0.55) + (F[0].z - F[1].z) * (st + 0.09 * this.feet.side * w); if (cut) { this.over[0].set(px - x); this.over[1].set(pz - z); }
    const breath = Math.sin(time * 1.5), ahead = this.lean.to((vx * sn + vz * cs) * (1 - cr), dt), stand = R.legLen + R.ankleH, seat = 0.12 * cr * K;
    vset(g.pelvis, x + this.over[0].to(px - x, dt) - sn * seat, stand * (0.972 - 0.225 * cr) + K * w * (0.012 * air - 0.016 * hit) - 0.008 * K * Math.abs(shift - 0.5) * (1 - w), z + this.over[1].to(pz - z, dt) - cs * seat);
    const roll = 0.05 * (shift - 0.5) * (1 - w) + 0.03 * this.feet.side * w, sway = 0.09 * this.feet.side * w; qeuler(g.pelvisQ, hipYaw + sway, 0.03 + 0.42 * cr + 0.015 * ahead, -roll); qeuler(g.chestQ, mix(hipYaw, yaw, 0.55) - 0.9 * sway, 0.05 + 0.72 * cr + 0.035 * ahead + 0.008 * breath, roll * 0.6); d[HUNCH] = 0.06 + 0.1 * cr; for (let i = 0; i < 2; i++) { d[CLAV + i * 2] = 0.04 + 0.1 * cr; d[CLAV + i * 2 + 1] = -0.02 + 0.015 * breath; }
    // eyes on the fight, whatever the hips do
    const T60 = t * 60, to2 = sig === RefSignal.Rules ? 0.5 - 0.5 * smooth(RULES[1] - 8, RULES[1] + 10, T60) + smooth(RULES[2] - 8, RULES[2] + 12, T60) - 0.5 * smooth(RULES[3] - 6, RULES[3] + 14, T60) : sig === RefSignal.Ready ? 0.5 - 0.5 * smooth(0, 8, T60) + smooth(READY.ask[1] - 8, READY.ask[1] + 6, T60) - 0.5 * smooth(READY.hand - 6, READY.hand + 10, T60) : 0.5; /* whom he is talking to: 0 blue, 1 red */ vlerp(A, heads[0], heads[1], to2); vsub(B, A, g.pelvis); B[1] = A[1] - (g.pelvis[1] + (0.66 - 0.2 * cr) * K); const l = Math.hypot(B[0], B[2]), to = clampN(wrap(Math.atan2(B[0], B[2]) - yaw), -1, 1), nod = clampN(-Math.atan2(B[1], Math.max(0.5, l)), -0.25, 0.75); if (cut) { this.look[0].set(to); this.look[1].set(nod); }
    qeuler(g.headQ, yaw + this.look[0].to(to, dt), this.look[1].to(nod, dt), 0); const talks = sig === RefSignal.Fight || sig === RefSignal.Work || sig === RefSignal.FightBack || sig === RefSignal.Stop || sig === RefSignal.Separate || sig === RefSignal.Ready && t * 60 < READY.hand || sig === RefSignal.Rules; this.says = talks && (t < 1.4 || sig === RefSignal.Rules && t < 5) ? speaking(time * 1.15 + 2, 5) : 0; d[JAW] = talks && (t < 1.4 || sig === RefSignal.Rules && t < 4.6 && Math.sin(t * 2.9) > -0.75) ? 0.12 + 0.3 * Math.abs(Math.sin(time * 9)) : 0;
    for (let i = 0; i < 2; i++) { const f = F[i], o = i ? -1 : 1, y = f.yaw + o * (0.06 + 0.12 * cr); vcopy(g.pos[FL + i], f.ankle); g.q[FL + i].set(f.q); d[lo(FL + i) + L_QW] = 1; vset(g.pole[FL + i], Math.sin(y), 0, Math.cos(y)); s.plant[i] = f.down; }
    this.reachDown(); s.trunk(g);
    // ---------------------------------------------------------------- arms: offsets from each shoulder in his own frame, arm lengths
    const W = this.want, on = (u: number): number => smooth(0, 0.16, t) * (1 - smooth(u, u + 0.4, t)), chest = mix(hipYaw, yaw, 0.55), rest = (1 - going) * cr; qaxis(QY, 0, 1, 0, chest); const sc = Math.sin(chest), cc = Math.cos(chest);
    for (let i = 0; i < 2; i++) { const o = i ? -1 : 1, f = F[1 - i], swing = clampN((((f.x - F[i].x) * sc + (f.z - F[i].z) * cc) * 0.5) / K, -0.4, 0.4) * w; // the arm goes with the other leg
      vset(W[i], o * 0.14, -1.075 + 0.22 * Math.abs(swing), 0.1 + 0.62 * swing); vset(A, -o * 0.08, -0.6, 0.5 + 0.15 * swing); vlerp(W[i], W[i], A, sat(rd) * (1 - 0.35 * going)); }
    let flat = 0, palmUp = 0; const put = (i: number, X: number, Y: number, Z: number, m: number): void => { vlerp(W[i], W[i], vset(A, X, Y, Z), m); }, both = (X: number, Y: number, Z: number, m: number): void => { put(0, X, Y, Z, m); put(1, -X, Y, Z, m); }; let talk = 0;
    switch (sig) {
      case RefSignal.Fight: { const m = on(0.75), cutDown = smooth(0.06, 0.24, t); put(1, 0.08, 0.1 - 0.75 * cutDown, 0.93 - 0.2 * cutDown, m); flat = m; talk = m; break; } // hand between them, and away
      case RefSignal.Rules: { // open hands to both; his own guard; a flat hand that comes down; two fists that meet
        const at = RULES.map((x) => x / 60), w = (i: number, end: number): number => smooth(at[i] - 0.12, at[i] + 0.22, t) * (1 - smooth(end - 0.12, end + 0.2, t)), a = w(0, at[1]), b = w(1, at[2]), c = w(2, at[3]), e = w(3, at[3] + 1.35), q = Math.sin(t * 7.5);
        both(0.3 + 0.03 * q, -0.52 + 0.05 * q, 0.56, a); both(-0.2, -0.14 + 0.03 * q, 0.44, b); put(1, 0.02, -0.2 - 0.26 * Math.max(0, Math.sin((t - at[2]) * 7)), 0.68, c); put(0, -0.02, -0.62, 0.42, c * 0.9); const meet = 0.5 - 0.5 * Math.cos(Math.min(1, Math.max(0, (t - at[3] - 0.25) / 0.7)) * PI2 * 1.5); both(mix(0.0, -0.31, meet), -0.36, 0.58, e);
        palmUp = Math.max(0.9 * a, 0.3 * c); talk = Math.max(a, b, c, e); break; }
      case RefSignal.Ready: { // to the one, to the other, then a hand between them until the bell
        const q = READY.ask[1] / 60, one = smooth(0, 0.2, t) * (1 - smooth(q - 0.12, q + 0.14, t)), two = smooth(q - 0.06, q + 0.16, t) * (1 - smooth(q + 0.5, q + 0.78, t)), go = smooth(READY.hand / 60 - 0.2, READY.hand / 60 + 0.12, t) * (1 - smooth(4.6, 5, t)), beat = 0.05 * Math.sin(t * 17); put(1, -0.66, -0.02 + beat, 0.6, one); put(0, 0.66, -0.02 + beat, 0.6, two); put(1, 0.08, 0.1, 0.9, go); flat = Math.max(0.35 * one, 0.35 * two, go); talk = Math.max(one, two, go); break; }
      case RefSignal.Stop: case RefSignal.Separate: { const m = on(1.5); both(0.2, -0.08, 0.84, m); flat = talk = m; break; }
      case RefSignal.StandUp: { const m = on(1.5), u = smooth(0.15, 0.75, t); both(0.1, -0.62 + 0.5 * u, 0.62, m); palmUp = talk = m; break; }
      case RefSignal.WaveOff: { const m = on(2.3), q = Math.sin(t * 8.5); put(0, 0.12 - 0.36 * q, 0.2, 0.74, m); put(1, -0.12 + 0.36 * q, 0.26, 0.66, m); flat = talk = m; break; } // both arms crossing in front of his face
      case RefSignal.Work: { const m = on(1.4), q = Math.sin(t * 9); put(1, 0.05, -0.38 + 0.05 * q, 0.62, m); palmUp = 0.6 * m; talk = m; break; }
      case RefSignal.FightBack: { const m = on(1.3), q = Math.sin(t * 8); put(1, 0.02, -0.2 + 0.05 * q, 0.86, m); talk = m; break; }
    }
    const fl = this.flat.to(flat, dt);
    for (let i = 0; i < 2; i++) {
      const o = i ? -1 : 1, sh = s.pose.P[R.arm[i].root], e = this.hand[i]; if (cut) for (let q = 0; q < 3; q++) e[q].set(W[i][q]); for (let q = 0; q < 3; q++) A[q] = e[q].to(W[i][q], dt) * R.armLen; qrot(A, QY, A); vadd(g.pos[i], sh, A);
      const knees = sat(rest * 1.15 - 0.15) * (1 - (i ? talk : Math.max(fl, palmUp))); this.thigh(B, i); if (knees > 0) vlerp(g.pos[i], g.pos[i], B, smooth(0, 1, knees));
      // elbows hang behind the hands and only a little away from him
      vset(B, o * (0.22 + 0.35 * knees), -0.55 - 0.3 * fl, -0.8 + 0.5 * fl); qrot(g.pole[i], QY, B); d[CURL + i] = mix(0.42, 0.12, Math.max(fl, palmUp, knees)); d[THUMB + i] = 0.12;
      // hands in line with the forearm: palms to his sides, to the floor on his thighs, to the men when he stops them
      vsub(C, g.pos[i], sh); vmad(C, C, g.pole[i], -0.3 * R.armLen * (1 - fl)); norm(C); vset(B, -o * (1 - fl), -0.2 - knees * 1.6 + 1.6 * palmUp, 1.2 * fl); if (fl > 0.02) vset(A, 0, 1, 0), vlerp(C, C, A, 0.85 * fl), norm(C); qrot(B, QY, B); handFromPalm(g.q[i], R, i, B, C); d[lo(i) + L_QW] = 0.35 + 0.5 * Math.max(fl, palmUp, knees);
    }
    if (wrists) for (const f of [0, 1]) if (grips[f] > 0) { const h = wrists[f], far = (i: number): number => { const q = s.pose.P[R.arm[i].root]; return Math.hypot(h[0] - q[0], h[2] - q[2]); }, i = far(0) < far(1) ? 0 : 1, u = grips[f], up = smooth(-0.1, 0.25, h[1] - s.pose.P[R.arm[i].root][1]); vlerp(g.pos[i], g.pos[i], h, u); vset(B, (i ? -1 : 1) * 0.6, mix(-0.4, -1, up), mix(-0.8, 0, up)); qrot(B, QY, B); vlerp(g.pole[i], g.pole[i], B, u); d[CURL + i] = mix(d[CURL + i], 0.8, u); d[THUMB + i] = mix(0.12, 0.6, u); vsub(C, h, s.pose.P[R.arm[i].root]); norm(C); vset(B, (i ? -1 : 1) * 0.5, -0.2, 0.8); qrot(B, QY, B); handFromPalm(HOLD, R, i, B, C); qslerp(g.q[i], g.q[i], HOLD, u); d[lo(i) + L_QW] = mix(d[lo(i) + L_QW], 0.4, u); }
    s.trunk(g); s.limbs(g); for (let i = 0; i < 2; i++) { this.none[i] = F[i].down; this.free[i] = true; } this.joints.limit(this.none, this.free, 0);
  }
  /** Where a hand rests on its thigh, a hand's breadth above the knee, from the leg as it was last drawn. */
  private thigh(o: Vec, i: number): Vec { const P = this.solver.pose.P, n = i ? 'R' : 'L', a = P[this.rig.id[`thigh${n}`]], b = P[this.rig.id[`shin${n}`]]; vlerp(o, a, b, 0.8); o[1] += 0.075 * this.rig.k; return o; }
  /** Hips no higher than both legs reach. */
  private reachDown(): void {
    const g = this.g, R = this.rig, L = R.legLen * 0.985; for (let i = 0; i < 2; i++) { const f = this.feet.f[i], l = R.leg[i].root * 3; vset(A, R.rest[l] - R.rest[0], R.rest[l + 1] - R.rest[1], R.rest[l + 2] - R.rest[2]); qrot(A, g.pelvisQ as Quat, A); const dx = g.pelvis[0] + A[0] - f.ankle[0], dz = g.pelvis[2] + A[2] - f.ankle[2], top = f.ankle[1] + Math.sqrt(Math.max(0.05, L * L - dx * dx - dz * dz)) - A[1]; if (g.pelvis[1] > top) g.pelvis[1] = top; }
  }
}
