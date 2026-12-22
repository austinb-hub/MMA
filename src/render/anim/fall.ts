/**
 * A fall is a pure function of the record the simulation wrote when it happened (FallState) and of how long ago that was. Nothing
 * from the screen goes in: not the pose that happened to be drawn, not the frame rate, not where the other man is drawn. Steps are
 * 1/120 s, counted from the record, so a player who drops frames, joins late or watches the replay gets the same masses to the bit.
 * What each screen was showing at that moment is blended out afterwards (Inertia), which only touches the first quarter second.
 */
import type { FallState } from '../../shared/state';
import { Region } from '../../shared/ids';
import { type Vec, sat, smooth, v3, vcopy, vlerp, vset } from '../core/q';
import type { Rig } from '../body/rig';
import type { Goals } from './goals';
import { MASSES, Ragdoll, STEP, type Solid } from './ragdoll';
import type { BodySolver, Pose } from './solver';

/** Seconds of physics. After that he lies where he lies. */ export const SETTLED = 2.6;
export interface FallPoses { /** standing as he was hit */ start: Pose; /** where a conscious man is trying to get to, and a doubled-up one */ down: Pose; curled: Pose; /** slack */ flat: Pose }
export class Fall {
  private readonly doll: Ragdoll; private n = 0; private readonly prev: Vec[] = Array.from({ length: MASSES }, () => v3()); private readonly shown: Vec[] = Array.from({ length: MASSES }, () => v3()); private readonly start: Vec[]; private readonly poleWas = [v3(), v3(), v3(), v3()]; private readonly pole = [v3(), v3(), v3(), v3()];
  private readonly aims: Record<'down' | 'curled' | 'flat', Vec[]>; private readonly solids: Solid[] = []; private readonly push = v3(); private readonly tip = v3(); private readonly atHead: boolean;
  constructor(readonly rig: Rig, readonly f: FallState, foe: { k: number; height: number }, p: FallPoses) {
    const m = (q: Pose): Vec[] => { const o = Array.from({ length: MASSES }, () => v3()); this.doll.read(q, o); for (const v of o) for (let i = 0; i < 3; i++) v[i] = round(v[i]); return o; }; this.doll = new Ragdoll(rig); this.aims = { down: m(p.down), curled: m(p.curled), flat: m(p.flat) }; this.start = m(p.start); this.atHead = f.region === Region.Head;
    // the other two men as pillars where they stood. Not as drawn: that differs by centimetres between screens, and a ragdoll makes decimetres of it.
    const man = (x: number, z: number, yaw: number, k: number, apart: number): void => { const c = Math.cos(yaw), s = Math.sin(yaw); for (const e of [1, -1]) { const fx = e * 0.2 * k * apart, sx = e * 0.12 * k; this.solids.push({ a: v3(x + s * fx + c * sx, 0.05, z + c * fx - s * sx), b: v3(x + s * fx * 0.3 + c * sx * 0.7, 0.92 * k, z + c * fx * 0.3 - s * sx * 0.7), r: 0.085 * k }); } this.solids.push({ a: v3(x, 0.98 * k, z), b: v3(x, 1.42 * k, z), r: 0.14 * k }); };
    man(f.ox, f.oz, f.oyaw, foe.k, 1); man(f.rx, f.rz, 0, 1.03, 0.4);
    const k = 1.1 + 1.3 * Math.min(1.5, f.mag); vset(this.push, f.dx * k + f.vx * 0.5, Math.max(-0.5, f.dy) * k * 0.5 + 0.2, f.dz * k + f.vz * 0.5);
    // which way a slack man topples when nothing else decides it: the way the blow went, turned a little to one side
    const a = Math.atan2(f.dx, f.dz) + (f.seed - 0.5) * 2.2; vset(this.tip, round(Math.sin(a)), 0, round(Math.cos(a))); for (const q of this.solids) for (const v of [q.a, q.b]) for (let i = 0; i < 3; i++) v[i] = round(v[i]); this.rewind();
  }
  private rewind(): void { this.n = 0; this.doll.start(this.start, this.push, this.atHead ? 1 : 0); this.keep(); }
  private keep(): void { for (let i = 0; i < MASSES; i++) vcopy(this.prev[i], this.doll.x[i]); for (let i = 0; i < 4; i++) vcopy(this.poleWas[i], this.doll.pole[i]); }
  /** Masses `t` seconds after he was hit. */
  at(t: number): readonly Vec[] {
    const want = Math.max(0, Math.min(t, SETTLED)) / STEP, n = Math.floor(want + 1e-6); if (n < this.n - 1 || (n < this.n && want < this.n - 1)) this.rewind();
    while (this.n < n + 1) { this.keep(); this.one(this.n++ * STEP); }
    const u = sat(want - (this.n - 1)); for (let i = 0; i < MASSES; i++) vlerp(this.shown[i], this.prev[i], this.doll.x[i], u); for (let i = 0; i < 4; i++) vlerp(this.pole[i], this.poleWas[i], this.doll.pole[i], u); return this.shown;
  }
  private one(T: number): void {
    const f = this.f, out = f.out === 1, body = !out && f.region === Region.Body, A = this.aims, to = out ? A.flat : body ? A.curled : A.down;
    // consciousness comes back into the limbs as he lands; a man who is out never gets any
    const tone = out ? 0.02 + 0.1 * smooth(0.6, 1.6, T) : smooth(0.12, 0.55, T) * 0.75 + 0.25 * smooth(0.5, 1.1, T), hips = 0.02 + (out ? 0.7 : 0.9) * smooth(0.45, 1.05, T), hold = 1 - smooth(0.05, out ? 0.4 : 0.6, T); // he falls at the speed things fall; where the simulation has him only draws his hips once he is down
    // a man who is out cannot sit on his heels or stay folded over his knees: whatever is still up goes over
    let tip: Vec | null = null; if (out && T > 0.4) { const x = this.doll.x, high = Math.max(x[2][1], x[3][1], (x[0][1] + x[1][1]) / 2); const w = smooth(0.24, 0.42, high) * smooth(0.4, 0.8, T); if (w > 0) { vset(TIP, this.tip[0] * 5.5 * w, 0, this.tip[2] * 5.5 * w); tip = TIP; } }
    this.doll.step(to, tone, hips, this.solids, hold, out, tip);
  }
  /** The four limbs as the masses have them, moved along by (dx, dz). */
  limbs(s: BodySolver, g: Goals, dx: number, dz: number): void { const x = this.shown; for (let l = 0; l < 4; l++) { const r = x[(l < 2 ? 5 : 0) + (l & 1)], m = x[(l < 2 ? 7 : 11) + (l & 1)], e = x[(l < 2 ? 9 : 13) + (l & 1)]; s.lay3(l, vset(LR, r[0] + dx, r[1], r[2] + dz), vset(LM, m[0] + dx, m[1], m[2] + dz), vset(LE, e[0] + dx, e[1], e[2] + dz), this.pole[l], g); } s.caps.update(); }
  goals(g: Goals, t: number): void { const x = this.at(t); this.doll.goals(g, this.f.out ? 1 : 0.4 * (1 - smooth(0.4, 1.4, t)), x, this.pole); }
}
/** Sines differ in the last digit from one browser to the next; rounded to a micrometre the start is the same in all of them, and from there on it is only sums, products and roots. */ const round = (v: number): number => Math.round(v * 1e6) / 1e6;
const TIP = v3(), LR = v3(), LM = v3(), LE = v3();
