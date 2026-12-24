/**
 * A fall is a pure function of the record the simulation wrote when it happened (FallState) and of how long ago that was. Nothing
 * from the screen goes in: not the pose that happened to be drawn, not the frame rate, not where the other man is drawn. Steps are
 * 1/120 s, counted from the record, so a player who drops frames, joins late or watches the replay gets the same masses to the bit.
 * What each screen was showing at that moment is blended out afterwards (Inertia), which only touches the first quarter second.
 */
import type { FallState } from '../../shared/state';
import { Region } from '../../shared/ids';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z } from '../../sim/cage';
import { type FallStyle, behind, fallStyle, landsAway } from '../../sim/combat/falling';
import { type Vec, mix, norm, qrot, qrotInv, sat, smooth, v3, vadd, vcopy, vlerp, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { CLAV, CURL, type Goals, L_QW, THUMB, lo } from './goals';
import { MASSES, Ragdoll, STEP, type Solid, type Will } from './ragdoll';
import type { BodySolver, Pose } from './solver';

/** Seconds of physics. After that he lies where he lies. */ export const SETTLED = 2.6;
export interface FallPoses { /** standing as he was hit */ start: Pose; /** how a man who is still there catches himself */ catch: Pose; /** what his hands were asked to do when he was hit, and what they are asked to do then */ guard: Goals; hands: Goals; /** hands that go down on the canvas */ post: readonly [boolean, boolean]; /** locked up */ lock: Pose }
export class Fall {
  private readonly doll: Ragdoll; private n = 0; private readonly prev: Vec[] = Array.from({ length: MASSES }, () => v3()); private readonly shown: Vec[] = Array.from({ length: MASSES }, () => v3()); private readonly start: Vec[]; private readonly poleWas = [v3(), v3(), v3(), v3()]; private readonly pole = [v3(), v3(), v3(), v3()];
  private readonly aims: Vec[]; private readonly solids: Solid[] = []; private readonly push = v3(); private readonly tip = v3(); private readonly atHead: boolean; private readonly spin: number;
  constructor(readonly rig: Rig, readonly f: FallState, foe: { k: number; height: number }, private readonly poses: FallPoses) {
    const p = poses, m = (q: Pose): Vec[] => { const o = Array.from({ length: MASSES }, () => v3()); this.doll.read(q, o); for (const v of o) for (let i = 0; i < 3; i++) v[i] = round(v[i]); return o; }; this.doll = new Ragdoll(rig); this.aims = m(p.catch); this.start = m(p.start); this.doll.shape(m(p.lock)); this.atHead = f.region === Region.Head;
    // the other two men as pillars where they stood. Not as drawn: that differs by centimetres between screens, and a ragdoll makes decimetres of it.
    const man = (x: number, z: number, yaw: number, k: number, apart: number): void => { const c = Math.cos(yaw), s = Math.sin(yaw); for (const e of [1, -1]) { const fx = e * 0.2 * k * apart, sx = e * 0.12 * k; this.solids.push({ a: v3(x + s * fx + c * sx, 0.05, z + c * fx - s * sx), b: v3(x + s * fx * 0.3 + c * sx * 0.7, 0.92 * k, z + c * fx * 0.3 - s * sx * 0.7), r: 0.085 * k }); } this.solids.push({ a: v3(x, 0.98 * k, z), b: v3(x, 1.42 * k, z), r: 0.14 * k }); };
    man(f.ox, f.oz, f.oyaw, foe.k, 1); man(f.rx, f.rz, 0, 1.03, 0.4);
    const k = 1.1 + 1.3 * Math.min(1.5, f.mag); vset(this.push, f.dx * k + f.vx * 0.7, Math.max(-0.5, f.dy) * k * 0.5 + 0.2, f.dz * k + f.vz * 0.7);
    const sn = Math.sin(f.yaw), cs = Math.cos(f.yaw), side = f.dx * cs - f.dz * sn, dice = f.seed, more = (f.seed * 7.31) % 1; this.how = fallStyle(f); const d = landsAway(f); vset(this.lands, round(f.x + f.dx * d), 0, round(f.z + f.dz * d));
    this.spin = this.how === 'spin' ? -Math.sign(side) * (4 + 3 * more) : this.how === 'stiff' ? 0 : -side * 2.5 + (more - 0.5) * 1.5;
    // which way whatever is still up goes over when he is down: forward, the way he was turned, or the way the blow went
    const a = this.how === 'face' ? f.yaw + (more - 0.5) * 1.1 : Math.atan2(f.dx, f.dz) + (dice - 0.5) * 1.6; vset(this.tip, round(Math.sin(a)), 0, round(Math.cos(a))); const w = behind(f); if (w.room < 1.5) { this.fenced = true; const n = w.side, e = Math.abs(f.dx * CAGE_NORMALS_Z[n] - f.dz * CAGE_NORMALS_X[n]) > 0.15 ? Math.sign(f.dx * CAGE_NORMALS_Z[n] - f.dz * CAGE_NORMALS_X[n]) : dice < 0.5 ? 1 : -1; vset(this.tip, round(e * CAGE_NORMALS_Z[n]), 0, round(-e * CAGE_NORMALS_X[n])); } // with his back to the fence he goes over along it
    for (const q of this.solids) for (const v of [q.a, q.b]) for (let i = 0; i < 3; i++) v[i] = round(v[i]); this.rewind();
  }
  private rewind(): void { this.n = 0; this.doll.start(this.start, this.push, this.atHead ? 1 : 0, this.spin, this.how === 'stiff'); this.keep(); }
  private keep(): void { for (let i = 0; i < MASSES; i++) vcopy(this.prev[i], this.doll.x[i]); for (let i = 0; i < 4; i++) vcopy(this.poleWas[i], this.doll.pole[i]); }
  /** Masses `t` seconds after he was hit. */
  at(t: number): readonly Vec[] {
    const want = Math.max(0, Math.min(t, SETTLED)) / STEP, n = Math.floor(want + 1e-6); if (n < this.n - 1 || (n < this.n && want < this.n - 1)) this.rewind();
    while (this.n < n + 1) { this.keep(); this.one(this.n++ * STEP); }
    const u = sat(want - (this.n - 1)); for (let i = 0; i < MASSES; i++) vlerp(this.shown[i], this.prev[i], this.doll.x[i], u); for (let i = 0; i < 4; i++) vlerp(this.pole[i], this.poleWas[i], this.doll.pole[i], u); return this.shown;
  }
/** The fence is behind him. */ private fenced = false; /** Where the simulation has him lie, or sit. */ private readonly lands = v3(); readonly how: FallStyle;
  private readonly will: Will = { hold: [1, 1, 1, 1], trunk: 0, arms: 0, legs: 0, home: 0, to: v3(), limp: false, buckle: 0, calm: 0, tip: null, sag: 0, lock: [0, 0], into: 0 };
  private one(T: number): void {
    const f = this.f, out = f.out === 1, body = f.region === Region.Body, W = this.will, how = this.how, stiff = how === 'stiff', H = W.hold;
    W.limp = out; W.to = this.lands; W.tip = null; W.sag = out && !stiff ? 30 * smooth(0, 0.12, T) * (1 - smooth(0.3, 0.6, T)) : 0; /* the guard is the first thing that goes */ W.calm = out ? smooth(1.05, 2.1, T) : 0; W.buckle = stiff || body ? 0 : (out ? 22 : 12) * (1 - smooth(0.1, 0.3, T));
    // what lets go, and when: a man who locks up keeps his shape until he lands; else the legs are the first to go and the arms fall out of the guard at once
    if (stiff) { W.lock[0] = 0.9 * (1 - smooth(0.62, 0.85, T)); W.lock[1] = 0.9 * (1 - smooth(0.75, 1.15, T)); W.into = smooth(0, 0.22, T); }
    H[0] = stiff ? 1 - smooth(0.5, 0.75, T) : 0.5 * (1 - smooth(0, out ? 0.06 : 0.12, T)); H[1] = stiff ? 1 - smooth(0.45, 0.7, T) : out ? 0 : 0.6 * (1 - smooth(0.05, 0.25, T)); H[2] = 1 - smooth(stiff ? 0.6 : 0.2, stiff ? 0.9 : 0.6, T); H[3] = stiff ? 1 - smooth(0.4, 0.7, T) : 0.7 * (1 - smooth(0.02, 0.2, T));
    if (out) { // whatever is still up when he is down goes over
      W.home = 34 * smooth(0.05, 0.2, T) * (1 - smooth(0.45, 0.7, T)) + (this.fenced ? 9 * smooth(0.4, 0.7, T) * (1 - smooth(1.4, 1.8, T)) : 0); /* down the fence he slides, not along it */ const x = this.doll.x, high = Math.max(x[2][1], x[3][1], (x[0][1] + x[1][1]) / 2), w = smooth(0.34, 0.52, high) * (how === 'face' ? smooth(0.06, 0.2, T) : smooth(0.3, 0.5, T)) * (1 - smooth(1, 1.5, T)) /* what has not gone over by then lies as it lies: a push that goes on lifts him */; W.calm *= 1 - smooth(0.26, 0.36, high); if (w > 0 && !stiff) { const q = (how === 'face' ? 6 : 7.5) * w; vset(TIP, this.tip[0] * q, 0, this.tip[2] * q); W.tip = TIP; }
      this.doll.step(this.start, this.solids, W); return;
    }
    // a man who is still there falls no less, but he sees the canvas coming: hands and feet go where they will catch him, and his back stays off it if it can
    const y = this.doll.x, up = smooth(0.3, 0.6, Math.max(y[2][1], y[3][1], (y[0][1] + y[1][1]) / 2) / this.rig.k); // what is down is down: his back keeps him upright only while there is some way to go
    W.trunk = (body ? 0.8 : 0.55) * smooth(0.08, 0.4, T) * up; W.arms = 2.4 * smooth(0.04, 0.16, T); W.legs = 0.9 * smooth(0.06, 0.35, T) * (0.4 + 0.6 * up); H[1] = 0.4 * (1 - smooth(0.02, 0.1, T)); W.home = 14 * smooth(0.05, 0.3, T); this.doll.step(this.aims, this.solids, W);
  }
  /**
   * Where the arms of a man who is still there go: out of the guard and down to where they catch him, or round his ribs. He puts them there himself, so they are asked for,
   * not thrown about. The trunk of `s` is solved already.
   */
  reach(s: BodySolver, g: Goals, T: number): void {
    const { start, catch: to, guard, hands, post } = this.poses, u = this.rig.id.upper, W = s.pose.W[u], P = s.pose.P[u], h = s.pose.P[0], c = to.P[0];
    for (let i = 0; i < 2; i++) {
      const w = smooth(0.05 + 0.03 * i, 0.34, T); from(RA, start, u, guard.pos[i]); qrot(RA, W, RA); vadd(RA, RA, P); if (post[i]) vset(RB, hands.pos[i][0] - c[0] + h[0], hands.pos[i][1], hands.pos[i][2] - c[2] + h[2]); else { from(RB, to, u, hands.pos[i]); qrot(RB, W, RB); vadd(RB, RB, P); }
      vlerp(g.pos[i], RA, RB, w); g.pos[i][1] = Math.max(g.pos[i][1], 0.04 * this.rig.k); qrotInv(RA, start.W[u], guard.pole[i]); qrot(RA, W, RA); if (post[i]) vcopy(RB, hands.pole[i]); else { qrotInv(RB, to.W[u], hands.pole[i]); qrot(RB, W, RB); } vlerp(g.pole[i], RA, RB, w); norm(g.pole[i]);
      g.q[i].set(w < 0.5 ? guard.q[i] : hands.q[i]); g.d[lo(i) + L_QW] = post[i] ? hands.d[lo(i) + L_QW] * smooth(0.5, 1, w) : 0; g.d[CURL + i] = mix(guard.d[CURL + i], hands.d[CURL + i], w); g.d[THUMB + i] = mix(guard.d[THUMB + i], hands.d[THUMB + i], w);
    }
  }
  /** The limbs as the masses have them, moved along by (dx, dz): all four, or only the legs. */
  limbs(s: BodySolver, g: Goals, dx: number, dz: number, legs = false): void { const x = this.shown; for (let l = legs ? 2 : 0; l < 4; l++) { const r = x[(l < 2 ? 5 : 0) + (l & 1)], m = x[(l < 2 ? 7 : 11) + (l & 1)], e = x[(l < 2 ? 9 : 13) + (l & 1)]; s.lay3(l, vset(LR, r[0] + dx, r[1], r[2] + dz), vset(LM, m[0] + dx, m[1], m[2] + dz), vset(LE, e[0] + dx, e[1], e[2] + dz), this.pole[l], g); } s.caps.update(); }
  goals(g: Goals, t: number): void { const x = this.at(t); this.doll.goals(g, this.f.out ? 1 : 0.4 * (1 - smooth(0.4, 1.4, t)), x, this.pole); for (let i = 0; i < 4; i++) g.d[CLAV + i] = this.poses.guard.d[CLAV + i] * (1 - smooth(0, 0.35, t)); /* his shoulders come down with the rest of him, and do not hang where this screen last saw them */ }
}
/** Sines differ in the last digit from one browser to the next; rounded to a micrometre the start is the same in all of them, and from there on it is only sums, products and roots. */ const round = (v: number): number => Math.round(v * 1e6) / 1e6;
/** A point in a bone's own frame. */ const from = (o: Vec, p: Pose, bone: number, at: Vec): void => { vsub(o, at, p.P[bone]); qrotInv(o, p.W[bone], o); };
const RA = v3(), RB = v3(), TIP = v3(), LR = v3(), LM = v3(), LE = v3();
