/**
 * What the steps do to the man above them. A fighter who gets about is not a trunk on wheels: he sinks a little into his knees to push off, comes up with the push, is caught by
 * them again as he lands; the hip goes with the foot that goes, the shoulders come after the hips, the hands after the shoulders; he leans into where he is going and against it when he
 * brakes. Everything here is a spring that the feet and the speed pull at, in the frame of his own stance, so it is there with every step and gone a moment after he stands.
 */
import { clampN, sat, smooth } from '../core/q';
import type { Feet, StanceSpot } from './feet';

/** One spring: `w` how fast (rad/s), `z` how much of the swing is damped away. */
class Spring { x = 0; v = 0; constructor(private readonly w: number, private readonly z: number) {}
  to(want: number, dt: number): number { const n = dt > 1 / 90 ? 2 : 1, h = dt / n; for (let i = 0; i < n; i++) { this.v = (this.v + (want - this.x) * this.w * this.w * h) / (1 + 2 * this.z * this.w * h + this.w * this.w * h * h); this.x += this.v * h; } return this.x; }
  clear(): void { this.x = this.v = 0; } }

/** Metres of a man of 1.8 m he sinks and rises. */ const DOWN = 0.038, UP = 0.028; /** Lower on the move than standing about: nobody pushes off from straight legs. */ const LOW = 0.042; /** Metres his hips go in over the front leg (or back over the back one), at a full walk. */ const OVER = 0.055;
/** Radians a metre of stretch between the feet turns the hips. */ const HIP = 0.5;
/** Lean by speed (rad per m/s) and by change of speed (rad per m/s²), forward and sideways. */ const GO = [0.022, 0.034], PUSH = [0.0085, 0.0075];

export class Ride {
  private readonly s = { y: new Spring(25, 0.42), on: new Spring(11, 0.62), side: new Spring(11, 0.62), over: new Spring(12, 0.8), hip: new Spring(28, 0.85), chest: new Spring(15, 0.6), hand: new Spring(14, 0.5), swing: new Spring(12, 0.55), ax: new Spring(16, 1), az: new Spring(16, 1) };
  /** metres his hips go ahead of where he stands */ over = 0; /** metres: hips up; head up; how far head and shoulders go forward and to his left */ y = 0; head = 0; ahead = 0; aside = 0;
  /** radians: hips turned (+ front foot's side goes forward), chest turned, lean forward, lean to his left */ hip = 0; chest = 0; on = 0; side = 0;
  /** metres: both hands up against the chest, front hand forward (the back hand goes the other way) */ hands = 0; swing = 0; /** 0..1 the foot that pushes is up on its ball */ push = 0; /** which foot that is, -1 none */ trail = -1;
  private vx = 0; private vz = 0; private fresh = true;
  clear(): void { for (const q of Object.values(this.s)) q.clear(); this.fresh = true; this.y = this.head = this.ahead = this.aside = this.hip = this.chest = this.on = this.side = this.hands = this.swing = this.push = 0; this.trail = -1; }
  /** `much`: 0 none of it (he throws, he is held, he is on his way to the cage) .. 1. `soft`: how much spring there is in his legs. */
  step(dt: number, feet: Feet, spot: StanceSpot, yaw: number, vx: number, vz: number, much: number, soft: number, /** 0..1: there is room in front of him */ room = 1): void {
    const S = this.s, F = feet.f, w = feet.walk * much, sn = Math.sin(yaw), cs = Math.cos(yaw); if (this.fresh) { this.vx = vx; this.vz = vz; this.fresh = false; }
    const ax = S.ax.to(clampN((vx - this.vx) / Math.max(dt, 1e-3), -14, 14), dt), az = S.az.to(clampN((vz - this.vz) / Math.max(dt, 1e-3), -14, 14), dt); this.vx = vx; this.vz = vz;
    const sp = Math.hypot(vx, vz), on = vx * sn + vz * cs, left = vx * cs - vz * sn, aOn = ax * sn + az * cs, aLeft = ax * cs - az * sn;
    // up and down: both feet under him, he sinks into his knees; one pushes, he comes up; none, he flies
    const n = (F[0].down ? 1 : 0) + (F[1].down ? 1 : 0), work = w * smooth(0.25, 1.2, sp); this.y = S.y.to(work * soft * (n === 2 ? -DOWN : n === 1 ? 0.1 * UP : UP) - LOW * work, dt); this.head = 0.62 * this.y;
    this.on = S.on.to(much * clampN(GO[0] * on + PUSH[0] * aOn, -0.13, 0.03 + 0.1 * room), dt); this.side = S.side.to(much * clampN(GO[1] * left + PUSH[1] * aLeft, -0.11, 0.11), dt); this.over = S.over.to(work * OVER * clampN(on / 1.4, -0.6, room), dt); this.ahead = 0.42 * this.on + 0.4 * this.over; this.aside = 0.42 * this.side;
    // the hip goes with the foot that goes
    const l = spot.lead, a = F[l], b = F[1 - l], far = (a.x - b.x) * sn + (a.z - b.z) * cs - (spot.fwdLead - spot.fwdRear); this.hip = S.hip.to(clampN(HIP * far * w, -0.15, 0.15), dt); this.chest = S.chest.to(1.15 * this.hip, dt) - 0.25 * this.hip;
    this.hands = 0.9 * (S.hand.to(this.y, dt) - this.y); this.swing = clampN(0.6 * S.swing.to(far * w * 0.4, dt), -0.055, 0.055);
    this.trail = feet.walking ? 1 - feet.goesFirst : -1; const f = this.trail < 0 ? null : F[1 - this.trail]; this.push += ((f && !f.down ? sat(0.35 + f.t / f.dur) : 0) * w - this.push) * (1 - Math.exp(-dt * 26));
  }
}
