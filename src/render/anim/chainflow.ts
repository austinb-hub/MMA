/**
 * What is between two strikes. Every technique is written down from the stance and back to it; thrown one after another a man does not go there in between: where the one
 * has left hips and chest is where the next one is wound up. So this keeps in mind how he is turned, tilted and carried, and hands it to the next movement as its beginning:
 *   - a strike that follows starts from the body as it is, still going on as it was going, and takes it over bit by bit: the hips first, the chest after them, all of it by the time it lands;
 *   - a turn that loads the next blow is held until that blow lets it go; one that does not is given up at once, because he has to wind up the other way first;
 *   - when the next one is already on its way (pressed, waiting for its turn) he does not go home from the one before.
 * It knows no strike by name: only which way a limb turns him, where he is, how fast he goes and when the blow is due.
 *
 * Measured on captured boxers (CMU 13_17, 13_18, 14_01 to 14_03, 17_10, 80_10; 52 pairs of blows of alternate hands): 10 to 22 ticks from blow to blow; the chest turns 36 to 64 degrees, goes on for
 * a tick or two as it was, has done a third of the way at half time and is fastest 5 ticks before the next one is out; the hips are a little ahead of it; he goes up and down by 5 cm at most.
 */
import { type Quat, type Vec, clampN, mix, q4, qarc, qaxis, qcopy, qexp, qlog, qmul, sat, smooth, v3, vcopy, vset } from '../core/q';

/** Hips and ribcage of one moment, seen from where the simulation has him: turn about the upright (radians, unwrapped), tilt on top of it, place. */
interface Trunk { yaw: number; tilt: Quat; at: Vec }
const trunk = (): Trunk => ({ yaw: 0, tilt: q4(), at: v3() });
const near = (a: number, b: number): number => a - 2 * Math.PI * Math.round((a - b) / (2 * Math.PI)), F = v3(), UP = v3(0, 1, 0), Q = q4(), R = q4(), V = v3();
function split(o: Trunk, q: Quat, heading: number): void { // the turn is what its own up axis does not explain: a man bent double still has one
  vset(F, 2 * (q[0] * q[1] - q[3] * q[2]), 1 - 2 * (q[0] * q[0] + q[2] * q[2]), 2 * (q[1] * q[2] + q[3] * q[0])); qarc(R, F, UP); qmul(Q, R, q); o.yaw = near(2 * Math.atan2(Q[1], Q[3]) - heading, o.yaw); qaxis(R, 0, 1, 0, -(o.yaw + heading)); qmul(o.tilt, R, q); }
function join(q: Quat, yaw: number, tilt: Quat, heading: number): void { qaxis(Q, 0, 1, 0, yaw + heading); qmul(R, Q, tilt); qcopy(q, R); }

export interface Link {
  heading: number; x: number; z: number;
  /** Which strike this is (it counts them), 0 for none. */ blow: number; /** 0 at the button .. 1 when it lands, and ticks since that, negative before */ u: number; past: number; /** Ticks from the button until it lands. */ S: number;
  /** The way this blow turns him: +1 to his left, -1 to his right, 0 it does not. */ turns: number; /** The next one has been pressed and is waiting for its turn. */ next: boolean; /** The movement has his feet and the place of his hips written down itself (feats.ts): only the turn is carried into it. */ whole: boolean;
}
/** Share of the way from the button to contact in which hips, chest and place let go of what was there before. */
const HIPS = [0.04, 0.84] as const, CHEST = [0.14, 0.92] as const;
/** What is left of it: it goes slowly at first and fastest shortly before the blow lands. */ const letsGo = (u: number, w: readonly [number, number]): number => { const x = sat((u - w[0]) / (w[1] - w[0])); return 1 - x * x * (2.2 - 1.2 * x); };

/** The bigger of two, without a corner. */ const most = (a: number, b: number, soft: number): number => (a + b + Math.sqrt((a - b) * (a - b) + soft * soft) - soft) / 2;

export class ChainFlow {
  private readonly pel = trunk(); private readonly chest = trunk(); private readonly pelWas = trunk(); private readonly chestWas = trunk();
  /** Where he was when this movement began, against where the technique begins; and how fast he was going, a tick. */ private readonly pel0 = trunk(); private readonly chest0 = trunk(); private readonly v0 = { pel: 0, chest: 0, at: v3() };
  private blow = 0; private since = 0; private known = 0; /** 0 nothing to carry over, 1 out of what was before into this blow, 2 this blow is over and the next one is waiting */ private mode = 0; private held = 0; private readonly own = trunk(); private readonly ownP = trunk(); /** the turn the technique begins with */ private readonly from = [0, 0];
  clear(): void { this.known = 0; this.blow = 0; this.mode = 0; }
  /** Takes the trunk as the technique wants it and gives it back as it is with what came before still in it. */
  step(pelvis: Vec, pq: Quat, cq: Quat, f: Link): void {
    const sin = Math.sin(f.heading), cos = Math.cos(f.heading), P = this.pel, C = this.chest, p = this.ownP, c = this.own, was = c.yaw;
    split(p, pq, f.heading); split(c, cq, f.heading); vset(p.at, (pelvis[0] - f.x) * cos - (pelvis[2] - f.z) * sin, pelvis[1], (pelvis[0] - f.x) * sin + (pelvis[2] - f.z) * cos); this.since++;
    if (!f.blow) this.mode = 0;
    else if (this.known > 1 && f.blow !== this.blow) { this.begin(P, C); for (const [o, own] of [[this.pel0, p], [this.chest0, c]] as const) { o.yaw = near(o.yaw, own.yaw) - own.yaw; this.away(o.tilt, own.tilt); for (let i = 0; i < 3; i++) o.at[i] -= own.at[i]; } this.from[0] = p.yaw; this.from[1] = c.yaw; this.mode = 1; }
    else if (f.past > 0 && this.mode !== 2) { this.mode = 0; if (this.known > 1 && f.next && ((c.yaw - was) * f.turns < 0 || f.past > 6)) { this.begin(P, C); this.mode = 2; this.held = 0; } } // he has swung through and would now go home
    else if (this.mode === 2 && !f.next && this.held <= 0) this.mode = 0; // nothing came of it
    if (this.known) { keep(this.pelWas, P); keep(this.chestWas, C); } if (this.known < 2) this.known++; this.blow = f.blow; const pl = P.yaw, cl = C.yaw; keep(P, p); keep(C, c); P.yaw = near(P.yaw, pl); C.yaw = near(C.yaw, cl); if (!this.mode) return;
    // what was moving goes on for a moment; longer when it goes the way the next blow goes
    const runs = (v: number): number => { const t = this.mode === 1 && v * f.turns > 0 ? 5 : 1.6; return v * t * (1 - Math.exp(-this.since / t)); }, on = 1.6 * (1 - Math.exp(-this.since / 1.6));
    if (this.mode === 1) { const kt = f.whole ? 0 : 1 - smooth(0.05, 0.85, f.u); P.yaw += this.over(this.pel0.yaw + runs(this.v0.pel), p.yaw - this.from[0], f, HIPS); C.yaw += this.over(this.chest0.yaw + runs(this.v0.chest), c.yaw - this.from[1], f, CHEST); add(P.tilt, this.pel0.tilt, kt); add(C.tilt, this.chest0.tilt, kt); for (let i = 0; i < 3; i++) P.at[i] += (this.pel0.at[i] + this.v0.at[i] * on) * kt; }
    else { this.held = clampN(this.held + (f.next ? 0.34 : -0.09), 0, 1); const k = smooth(0, 1, this.held), go = smooth(-3, 13, this.since) /* and is on his way round before the next one has been called: slowly, as anything heavy sets off, the hips before the chest */; P.yaw += (near(mix(this.pel0.yaw, near(this.from[0], this.pel0.yaw), 0.5 * go), P.yaw) + runs(this.v0.pel) - P.yaw) * k; C.yaw += (near(mix(this.chest0.yaw, near(this.from[1], this.chest0.yaw), 0.3 * go), C.yaw) + runs(this.v0.chest) - C.yaw) * k; toward(P.tilt, this.pel0.tilt, k); toward(C.tilt, this.chest0.tilt, k); for (let i = 0; i < 3; i++) P.at[i] += (this.pel0.at[i] + this.v0.at[i] * on - P.at[i]) * k; }
    join(pq, P.yaw, P.tilt, f.heading); join(cq, C.yaw, C.tilt, f.heading); pelvis[0] = f.x + P.at[0] * cos + P.at[2] * sin; pelvis[1] = P.at[1]; pelvis[2] = f.z - P.at[0] * sin + P.at[2] * cos;
  }
  /** What of an older turn `d` (against where the technique begins) is in this blow: all of it as long as it loads it, and then he need not wind up for it as well; none of it after half the way when it is the wrong way round. */
  private over(d: number, own: number, f: Link, w: readonly [number, number]): number {
    const quick = 1 - smooth(0, 0.5, f.u); if (!f.turns) return d * quick; const had = -f.turns * d, load = Math.max(0, had) * letsGo(f.u, w), wound = Math.max(0, -f.turns * own); return -f.turns * (most(load, wound, 0.06) - wound + Math.min(0, had) * quick);
  }
  private begin(P: Trunk, C: Trunk): void { this.since = 0; keep(this.pel0, P); keep(this.chest0, C); this.v0.pel = clampN(P.yaw - this.pelWas.yaw, -0.14, 0.14); this.v0.chest = clampN(C.yaw - this.chestWas.yaw, -0.18, 0.18); for (let i = 0; i < 3; i++) this.v0.at[i] = clampN(P.at[i] - this.pelWas.at[i], -0.03, 0.03); }
  /** o becomes the way from b to o. */ private away(o: Quat, b: Quat): void { qcopy(Q, b); Q[0] *= -1; Q[1] *= -1; Q[2] *= -1; qmul(R, o, Q); qcopy(o, R); }
}
function keep(o: Trunk, a: Trunk): void { o.yaw = a.yaw; qcopy(o.tilt, a.tilt); vcopy(o.at, a.at); }
/** Turns `o` on by the share `w` of `d`. */ function add(o: Quat, d: Quat, w: number): void { qcopy(R, d); if (R[3] < 0) for (let i = 0; i < 4; i++) R[i] *= -1; qlog(V, R); for (let i = 0; i < 3; i++) V[i] *= w; qexp(Q, V); qmul(R, Q, o); qcopy(o, R); }
function toward(o: Quat, a: Quat, w: number): void { qcopy(Q, a); Q[0] *= -1; Q[1] *= -1; Q[2] *= -1; qmul(R, o, Q); if (R[3] < 0) for (let i = 0; i < 4; i++) R[i] *= -1; qlog(V, R); for (let i = 0; i < 3; i++) V[i] *= 1 - w; qexp(Q, V); qmul(R, Q, a); qcopy(o, R); }
