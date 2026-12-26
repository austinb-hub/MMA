/**
 * What a blow does to the body it lands on. A small chain of masses on springs, stepped once a tick: head on neck on trunk on hips, two
 * arms, two knees. A blow is a push at the place it hit, so a jab tips the head back, a hook spins it, an uppercut throws the chin up and
 * an overhand drives it down without anybody saying so; a second blow adds to what the first is still doing. On top of the push comes
 * what the man does about it himself, a moment later: he folds over a body shot and covers the place, he takes his weight off a kicked leg.
 */
import type { Blow } from './live';
import { type Vec, cross, len, mix, sat, smooth, v3, vmad, vmul, vset } from '../core/q';
import type { FighterState } from '../../shared/state';
import { ActionKind, HitResult, Limb, Region, Spot } from '../../shared/ids';
import { STRIKES } from '../../sim/combat/strikes';

/** Where on the head, from the top of the neck: left, up, forward, in metres. */
const HEAD_SPOTS: Record<number, [number, number, number]> = {
  [Spot.LeftEye]: [0.035, 0.13, 0.09], [Spot.RightEye]: [-0.035, 0.13, 0.09], [Spot.Nose]: [0, 0.11, 0.11], [Spot.Mouth]: [0, 0.07, 0.11], [Spot.LeftCheek]: [0.055, 0.09, 0.08], [Spot.RightCheek]: [-0.055, 0.09, 0.08], [Spot.Forehead]: [0, 0.18, 0.09], [Spot.LeftEar]: [0.075, 0.12, 0], [Spot.RightEar]: [-0.075, 0.12, 0],
};
const UP: Vec = v3(0, 1, 0), N = v3(), R = v3(), T = v3(), C = v3(), A = v3();
/** Ordinary hits must be seen and the biggest must not break a neck: strength grows a little slower than the simulation's number. */
const felt = (m: number): number => Math.pow(Math.min(1.5, m), 0.85);

/** 0..1: is this body shot one of the few that fold a man over? Everything else he takes standing: it moves him, it hurts, his elbow goes to the place. Liver and pit of the stomach need less. */
export const folds = (m: number, spot: number): number => (spot === Spot.Liver || spot === Spot.Solar ? smooth(0.78, 1.15, m) : smooth(0.92, 1.3, m));
/** A vector on a damped spring. */
class Sprung {
  readonly x = v3(); readonly v = v3();
  constructor(readonly w: number, readonly z: number, /** how quick the way back is, against the way out */ readonly back = 1) {}
  clear(): void { vset(this.x, 0, 0, 0); vset(this.v, 0, 0, 0); }
  /** `slack` < 1: a limp neck, legs that have gone. It is knocked away faster than it is brought back: the blow is over in a hundredth of a second, muscles are not. */
  step(dt: number, slack = 1): void { const x = this.x, v = this.v, w = this.w * slack * (x[0] * v[0] + x[1] * v[1] + x[2] * v[2] < 0 ? this.back : 1), k = w * w, c = 2 * w * (slack < 1 ? this.z * 0.85 : this.z); for (let i = 0; i < 3; i++) { this.v[i] += (-k * this.x[i] - c * this.v[i]) * dt; this.x[i] += this.v[i] * dt; } }
}

export class Shock {
  /** Turn of the head against the trunk, of the trunk against the hips (rotation vectors, world). */ readonly neck = new Sprung(17, 0.62, 0.52); readonly trunk = new Sprung(11.5, 0.62, 0.7);
  /** Hips pushed out of place. */ readonly hips = new Sprung(8.5, 0.72);
  readonly arm = [new Sprung(21, 0.42), new Sprung(21, 0.42)]; readonly knee = [new Sprung(14, 0.45), new Sprung(14, 0.45)];
  /** What he does about it: 0..1 doubled over, and which way (rotation vector of length 1). */ fold = 0; private foldV = 0; readonly over = v3(1, 0, 0);
  /** 0..1 elbow pulled down over his left, right side. */ readonly cover = [0, 0];
  /** 0..1 weight taken off a leg. */ readonly spare = [0, 0];
  /** Knees giving way under him, metres. */ give = 0; private giveV = 0;
  /** A foot knocked along by a kick this tick: which (or -1) and how far. */ swept = -1; readonly sweep = v3();
  /** 0..1 how freshly he was hit (inertia.ts). */ jolt = 0;
  /** How much a blow of the same size shakes him, 1 for a man of 70 kg: there is more to shake in a big one. */ gives = 1;
  /** The blow that landed this tick, for the body as a whole (live.ts). Here only what the neck, a knee and he himself do about it. */ fresh: Blow | null = null; private readonly blow: Blow = { m: 0, region: 0, spot: 0, result: 0, n: v3(), big: 0 };
  private want = 0; /** the elbow goes to a place that hurts long before he folds over it */ private ache = 0; private since = 9; private keep = 0; private side = 0; private late = 0; private readonly rest = [9, 9]; private readonly sore = [0, 0];
  private lastT = 9999; private given = 0; private stung = false; private tick = -1;

  clear(): void { for (const s of [this.neck, this.trunk, this.hips, ...this.arm, ...this.knee]) s.clear(); this.fold = this.foldV = this.want = this.give = this.giveV = this.late = this.ache = 0; this.since = 9; for (let i = 0; i < 2; i++) { this.cover[i] = this.spare[i] = this.sore[i] = 0; this.rest[i] = 9; } this.lastT = 9999; this.given = 0; this.tick = -1; this.swept = -1; this.jolt = 0; }

  /** One tick. `limp` 0..1: how badly he is hurt. Asked twice for the same tick it does nothing the second time. */
  step(f: FighterState, tick: number, yaw: number, dt: number, limp: number): void {
    if (tick === this.tick) return; this.tick = tick; this.fresh = null; this.swept = -1; this.jolt *= 0.55; const r = f.react;
    // his own kick met a shin: it hurts him too
    const a = f.action, stung = a.kind === ActionKind.Strike && a.resolved === HitResult.Checked; if (stung && !this.stung) { const d = STRIKES[a.strike]; if (d.limb >= Limb.LeadLeg) { const lead = f.stance === 0 ? 0 : 1, i = d.limb === Limb.LeadLeg ? lead : 1 - lead; vset(A, -Math.sin(yaw), 0, -Math.cos(yaw)); vmad(this.knee[i].v, this.knee[i].v, A, 5); vmad(this.hips.v, this.hips.v, A, 0.3); this.sore[i] = 1; this.rest[i] = 0; this.want = 0.08; this.ache = 0.3; this.keep = 0.3; this.since = 0; this.side = 0; vset(this.over, Math.cos(yaw), 0, -Math.sin(yaw)); } } this.stung = stung;
    // the liver takes its time: nothing much at first, then it closes him up
    this.late = f.crumpleT > 0 ? Math.min(1, this.late + dt * 3.2) : Math.max(0, this.late - dt * 2.5);
    const slack = 1 - 0.3 * limp, h = dt / 2; for (let n = 0; n < 2; n++) {
      // the trunk is dragged along by the neck, the head stays behind when the trunk is jerked away under it
      const K = 0.075; for (let i = 0; i < 3; i++) { const w = 9.5 * slack, pull = w * w * this.neck.x[i] + 1.2 * w * this.neck.v[i]; this.trunk.v[i] += K * pull * h; }
      A[0] = this.trunk.v[0]; A[1] = this.trunk.v[1]; A[2] = this.trunk.v[2]; this.trunk.step(h, slack); for (let i = 0; i < 3; i++) this.neck.v[i] -= 0.45 * (this.trunk.v[i] - A[i]); this.neck.step(h, slack); this.hips.step(h, slack); for (let i = 0; i < 2; i++) { this.arm[i].step(h); this.knee[i].step(h, slack); }
      const l = len(this.neck.x); if (l > 0.75) { const m = (0.75 + 0.35 * Math.tanh((l - 0.75) / 0.35)) / l; vmul(this.neck.x, this.neck.x, m); } // the end of a neck's range comes softly
      const t = this.since, aim = Math.max(this.want * smooth(-0.02, 0.05, t) * (1 - smooth(this.keep, this.keep + 0.5, t)), 0.75 * this.late); this.foldV += ((aim > this.fold ? 420 : 110) * (aim - this.fold) - (aim > this.fold ? 35 : 20) * this.foldV) * h; /* the body closes by itself when it is hit; opening again is work */ this.fold += this.foldV * h; this.since += h;
      this.giveV += (-70 * this.give - 11.5 * this.giveV) * h; this.give += this.giveV * h;
    }
    for (let i = 0; i < 2; i++) { const mine = this.side === 0 ? 0.55 : (this.side > 0) === (i === 0) ? 1 : 0.15; this.cover[i] += (Math.min(1, Math.max(this.fold * 1.7, this.ache * 1.4 * smooth(-0.02, 0.06, this.since) * (1 - smooth(this.keep, this.keep + 0.4, this.since)))) * mine - this.cover[i]) * (1 - Math.exp(-dt * 16)); this.rest[i] += dt; this.spare[i] += (this.sore[i] * smooth(0.05, 0.16, this.rest[i]) * (1 - smooth(0.35 + 0.35 * this.sore[i], 0.8 + 0.7 * this.sore[i], this.rest[i])) - this.spare[i]) * (1 - Math.exp(-dt * 14)); }
    // The picture in which it lands shows the fist on the skin and the head still where it was; from the next one on the head is on its way.
    if (r.t < this.lastT && r.t < 5 && r.mag > 0) { this.given = r.mag; this.hit(f, felt(r.mag), yaw); }
    else if (r.t < 60 && r.mag > this.given + 0.02 && r.t < r.dur) { this.hit(f, felt(r.mag) - felt(this.given), yaw); this.given = r.mag; } // told as a touch first, in full a moment later (net/doubts.ts)
    this.lastT = r.t;
  }

  private hit(f: FighterState, m: number, yaw: number): void {
    this.jolt = 1; const r = f.react, part = r.result === HitResult.Partial ? 0.8 : 1, big = folds(m * part, r.spot); vset(N, r.dx, r.dy, r.dz); const l = len(N); if (l < 1e-4) return; vmul(N, N, 1 / l); m *= part * this.gives * (1 + 0.35 * f.body.stun + 0.35 * sat((0.6 - f.stamina) / 0.6) + 0.35 * (1 - f.balance)); /* a tired man, a hurt man and one who is caught off balance have less to hold it with */ const w = this.blow; w.m = m; w.region = r.region; w.spot = r.spot; w.result = r.result; w.big = big; vset(w.n, N[0], N[1], N[2]); this.fresh = w;
    if (r.region === Region.Head) this.head(r.spot, m, yaw, r.strike ? STRIKES[r.strike].arcSide : 0);
    else if (r.region === Region.Body) {
      // the belly goes with the blow, chest and head stay behind: he closes over it, to the side it came from
      vset(A, N[0], 0, N[2]); cross(C, UP, A); vmad(this.hips.v, this.hips.v, A, 0.55 * m); vmad(this.trunk.v, this.trunk.v, C, mix(-0.35, -1.5, big) * m); this.giveV += mix(0.4, 0.6, big) * m; /* short of folding he gives round it by a hand's breadth, for a moment */
      if (m * 0.62 > this.ache * (1 - smooth(this.keep, this.keep + 0.5, this.since))) { this.ache = Math.min(0.85, 0.62 * m); this.want = this.ache * mix(0.08, 1, big); this.keep = 0.12 + 0.34 * m; this.since = 0; vmul(this.over, C, -1); // mostly forward whatever side it came from: ribs do not bend far sideways
        A[0] = Math.cos(yaw); A[2] = -Math.sin(yaw); vmul(this.over, this.over, 0.6); this.over[0] += A[0] * 0.6; this.over[2] += A[2] * 0.6; const q = Math.max(0.5, len(this.over)); vmul(this.over, this.over, 1 / q); this.side = r.spot === Spot.LeftRibs ? 1 : r.spot === Spot.RightRibs || r.spot === Spot.Liver ? -1 : 0; }
    } else if (r.region === Region.LeftLeg || r.region === Region.RightLeg) {
      const i = r.region === Region.LeftLeg ? 0 : 1, calf = r.spot === Spot.LeftCalf || r.spot === Spot.RightCalf, shin = r.result === HitResult.Checked; vset(A, N[0], 0, N[2]); cross(C, UP, A);
      vmad(this.knee[i].v, this.knee[i].v, A, (shin ? 6 : calf ? 12 : 18) * m); vmad(this.hips.v, this.hips.v, A, 0.2 * m); vmad(this.trunk.v, this.trunk.v, C, -0.9 * m); this.giveV += (shin ? 0.35 : 2) * m; this.sore[i] = Math.min(1, Math.max(this.spare[i], shin ? 0.35 : 1.25 * m)); this.rest[i] = 0;
      if (!shin && m > 0.3) { this.swept = i; vmul(this.sweep, A, (calf ? 0.26 : 0.18) * Math.min(1, m)); }
    } else {
      // on the guard: the forearms are driven back, the head behind them gets the rest
      const i = r.region === Region.LeftArm ? 0 : 1; for (let q = 0; q < 2; q++) vmad(this.arm[q].v, this.arm[q].v, N, (q === i ? 2.4 : 1.2) * m); vset(A, N[0], 0, N[2]); cross(C, UP, A); vmad(this.trunk.v, this.trunk.v, C, 2.3 * m); vmad(this.hips.v, this.hips.v, A, 0.24 * m); vmad(this.neck.v, this.neck.v, C, 4.4 * m); this.giveV += 0.45 * m;
    }
  }
  private head(spot: number, m: number, yaw: number, /** 0..1 how far round the blow comes (strikes.ts) */ round = 0): void {
    const s = HEAD_SPOTS[spot] ?? HEAD_SPOTS[Spot.Nose], c = Math.cos(yaw), q = Math.sin(yaw), w = Math.min(1, Math.max(0, round) * 1.6); vset(R, s[0] * (1 - w), s[1] + 0.03 - 0.03 * w, mix(s[2], 0.1, w)); const x = R[0]; R[0] = x * c + R[2] * q; R[2] = R[2] * c - x * q; vset(A, q, 0, c); const on = N[0] * A[0] + N[2] * A[2]; vmad(A, N, A, -0.6 * w * on); const l = len(A); vmul(A, A, l > 1e-4 ? 1 / l : 1); cross(T, R, A); // torque about the top of the neck. What comes round the side takes the chin along: that is what turns a head, and what puts men to sleep
    T[1] *= 1.7; /* a head turns easier than it tips */ vmad(this.neck.v, this.neck.v, T, 280 * m);
    vset(A, N[0], 0, N[2]); vmad(this.hips.v, this.hips.v, A, 0.1 * m); cross(C, UP, A); vmad(this.trunk.v, this.trunk.v, C, 2.6 * m * Math.min(1, m / 0.5)); if (m > 0.4) this.giveV += 0.9 * (m - 0.4); // shoulders go after the head, and a hard one gets as far as the knees
  }
}
