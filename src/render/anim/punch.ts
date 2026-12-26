/**
 * Punches and elbows thrown by a man who stands. The hand is the last thing that happens: he pushes off a foot, the hips turn on the ball of it, the chest is
 * pulled round after them, the shoulder after the chest, and the arm is let go at the end of all that. So a punch is written down for the whole of him, as feats.ts
 * does it for jumps and spins: when hips and chest are turned how far, how they lean and sink, what the feet do, and how bent the elbow is and how fast the
 * fist goes when it lands. Where he has to be for that is worked out from the man in front of him (`boxTrunk` in fighter.ts), and the feet go there first.
 *
 * Measured on captured boxers (CMU 13_17, 14_01 to 14_03, 15_13, 17_10): jab hips 25 to 40 degrees, chest 50 to 80, front foot down 3 to 8 ticks before the hand is there,
 * 17 to 37 cm; cross hips 45 to 75, chest 65 to 90; hooks hips 45 to 60, chest 75 to 95. Hips are fastest 4 to 8 ticks before the hand, the chest 2 to 5. Hips sink 3 to 10 cm.
 *
 * Nothing starts from the stance: it starts from wherever hips, chest and weight are by then and how they are moving (`Flow`), and what is left of a punch goes on
 * unwinding when something else begins. That is what makes the end of a cross the load of a hook.
 *
 * Times: below 0 a share of the time until the blow lands (-1 = pressed), above 0 ticks after it. All for the left foot in front. Turns in degrees, + to his left, from the
 * line to the man he hits; the third number says how much of his own stance is added (1: so much from how he stands, 0: that is where he is, whoever he is).
 */
import { StrikeId as S } from '../../shared/ids';
import { clampN } from '../core/q';

type Turn = readonly (readonly [at: number, deg: number, own: number])[];
type Keys = readonly (readonly [at: number, ...v: number[]])[];
export interface Punch {
  /** Turn of hips and chest. */ pel: Turn; chest: Turn;
  /** On top of how he stands: hips and chest leaning towards the other man, and to his right; radians. */ lean: Keys;
  /** Hips up and to his left, metres. */ hips: Keys;
  /** How much of the way to him the hips have gone (1 at contact). */ go: Keys;
  /** Share of his weight on the front foot when it lands. */ share: number;
  /** The front foot steps: always, at least so far, at most (metres); and is down so many ticks before the blow. 0 at least: only when he has to. */ step: readonly [least: number, most: number, early: number];
  /** Heels, front and back, 0..1; turn of the feet on their balls, front and back, degrees the way the punch turns him. */ heel: Keys; foot: Keys;
  /** How far the elbow is bent when it lands, degrees: a straight arm has stopped. */ bend: number;
  /** A straight one: m/s when it lands. */ fast: number;
  /** One that comes round: the corner of its road, from where it lands: out, up, forward as the chest sees it (metres); and when the arm is let go, 0..1. None: straight. */ round?: readonly [number, number, number, number];
  /** Where the hand is thrown from: out, up, forward from the shoulder as the chest sees it, in arm lengths; how much of it (0: from his guard, wherever that is). */ cock: readonly [number, number, number, number];
  /** Ticks until hips and chest are home. */ home: number;
}
const jab = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.75, 3, 1], [-0.24, -10, 1], [0, -17, 1], [3, -19, 1], [9, -9, 1]], chest: [[-0.62, 6, 1], [-0.2, -13, 1], [0, -40, 1], [2.5, -50, 1], [9, -20, 1]],
  lean: [[-0.6, 0.02, 0, 0.02, 0.01], [0, 0.03, 0.02, 0.05, 0.06], [4, 0.03, 0.02, 0.05, 0.06], [12, 0, 0, 0, 0]], hips: [[-0.6, -0.022, 0], [-0.15, -0.03, 0], [1, -0.034, 0], [6, -0.02, 0]],
  go: [[-0.8, 0.02], [-0.4, 0.38], [0, 0.95], [4, 1.03], [12, 0.45]], share: 0.48, step: [0.1, 0.36, 2.2], heel: [[-1, 0, 0.3], [-0.6, 0.1, 0.5], [0, 0, 0.5], [6, 0, 0.42], [14, 0, 0.2]], foot: [[-1, 0, 0], [0, 4, 6], [10, 0, 0]],
  bend: 36, fast: 8, cock: [-0.05, 0.02, 0.42, 0.45], home: 15, ...o });
const cross = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.72, -7, 1], [-0.27, -6, 0], [0, 16, 0], [4, 24, 0], [11, 4, 0]], chest: [[-0.6, -10, 1], [-0.21, 2, 0], [0, 43, 0], [3, 59, 0], [10, 22, 0]],
  lean: [[-0.6, 0.02, 0.03, 0, 0.05], [0, 0.07, -0.04, 0.08, -0.05], [4, 0.08, -0.05, 0.1, -0.07], [14, 0, 0, 0, 0]], hips: [[-0.6, -0.03, -0.01], [-0.2, -0.045, 0.01], [2, -0.05, 0.02], [9, -0.03, 0]],
  go: [[-0.75, -0.06], [-0.35, 0.33], [0, 0.93], [4, 1.04], [13, 0.5]], share: 0.62, step: [0, 0.34, 3], heel: [[-1, 0, 0.3], [-0.6, 0, 0.35], [-0.1, 0, 0.62], [6, 0, 0.62], [16, 0, 0.25]], foot: [[-1, 0, 0], [-0.65, 0, 0], [0, 0, 40], [5, 0, 44], [16, 0, 0]],
  bend: 36, fast: 9.5, cock: [-0.02, 0.06, 0.3, 0.7], home: 20, ...o });
const leadHook = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.62, -6, 0], [-0.26, -40, 0], [0, -62, 0], [4, -68, 0], [12, -46, 0]], chest: [[-0.54, 14, 0], [-0.22, -26, 0], [0, -74, 0], [3, -88, 0], [11, -48, 0]],
  lean: [[-0.55, 0.05, -0.05, 0.08, -0.12], [0, 0.02, 0.03, 0.03, 0.05], [5, 0.02, 0.03, 0.03, 0.06], [14, 0, 0, 0, 0]], hips: [[-0.55, -0.055, 0.025], [-0.15, -0.045, 0.01], [2, -0.04, -0.01], [10, -0.02, 0]],
  go: [[-0.78, 0.1], [-0.45, 0.6], [0, 0.98], [4, 1], [13, 0.5]], share: 0.5, step: [0, 0.34, 5], heel: [[-1, 0, 0.3], [-0.6, 0, 0.5], [-0.3, 0.2, 0.3], [0, 0.42, 0.1], [6, 0.42, 0.1], [15, 0, 0.25]], foot: [[-1, 0, 0], [-0.5, 0, 0], [0, 38, 0], [5, 44, 0], [16, 0, 0]],
  bend: 88, fast: 9.5, round: [0.1, 0.02, 0, 0.5], cock: [0.32, -0.02, 0.42, 0.85], home: 21, ...o });
const rearHook = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.7, -8, 1], [-0.27, -5, 0], [0, 20, 0], [4, 30, 0], [12, 8, 0]], chest: [[-0.58, -12, 1], [-0.21, 4, 0], [0, 52, 0], [3, 70, 0], [11, 26, 0]],
  lean: [[-0.6, 0.03, 0.05, 0.03, 0.12], [0, 0.05, -0.03, 0.06, -0.06], [5, 0.06, -0.04, 0.08, -0.08], [15, 0, 0, 0, 0]], hips: [[-0.6, -0.045, -0.02], [-0.2, -0.045, 0.01], [2, -0.045, 0.02], [10, -0.03, 0]],
  go: [[-0.75, -0.03], [-0.38, 0.42], [0, 0.95], [4, 1.02], [13, 0.5]], share: 0.6, step: [0, 0.34, 4], heel: [[-1, 0, 0.3], [-0.6, 0, 0.35], [-0.1, 0, 0.62], [6, 0, 0.66], [17, 0, 0.25]], foot: [[-1, 0, 0], [-0.65, 0, 0], [0, 0, 44], [5, 0, 50], [17, 0, 0]],
  bend: 74, fast: 9.5, round: [0.12, 0.02, 0, 0.5], cock: [0.36, -0.04, 0.36, 0.85], home: 22, ...o });
const leadUpper = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.6, -10, 0], [-0.25, -30, 0], [0, -48, 0], [4, -54, 0], [12, -40, 0]], chest: [[-0.52, 8, 0], [-0.2, -20, 0], [0, -52, 0], [3, -64, 0], [11, -40, 0]],
  lean: [[-0.5, 0.08, -0.08, 0.16, -0.16], [0, -0.03, 0.02, -0.08, 0.03], [4, -0.05, 0.03, -0.12, 0.05], [14, 0, 0, 0, 0]], hips: [[-0.5, -0.1, 0.03], [-0.2, -0.07, 0.02], [0, -0.01, 0], [3, 0.005, 0], [11, -0.01, 0]],
  go: [[-0.75, 0.15], [-0.45, 0.6], [0, 0.98], [4, 1], [13, 0.5]], share: 0.52, step: [0, 0.32, 5], heel: [[-1, 0, 0.3], [-0.5, 0, 0.3], [0, 0.45, 0.15], [6, 0.45, 0.15], [15, 0, 0.25]], foot: [[-1, 0, 0], [-0.5, 0, 0], [0, 28, 0], [5, 32, 0], [15, 0, 0]],
  bend: 88, fast: 8, round: [0.02, -0.26, 0.02, 0.45], cock: [0.08, -0.5, 0.36, 0.85], home: 20, ...o });
const rearUpper = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.62, -12, 1], [-0.27, -10, 0], [0, 14, 0], [4, 22, 0], [12, 0, 0]], chest: [[-0.55, -14, 1], [-0.21, -4, 0], [0, 38, 0], [3, 52, 0], [11, 18, 0]],
  lean: [[-0.52, 0.1, 0.06, 0.16, 0.17], [0, -0.02, -0.02, -0.06, -0.02], [4, -0.04, -0.03, -0.1, -0.04], [14, 0, 0, 0, 0]], hips: [[-0.52, -0.11, -0.02], [-0.22, -0.08, 0], [0, -0.02, 0.01], [3, -0.005, 0.02], [12, -0.01, 0]],
  go: [[-0.75, 0], [-0.4, 0.42], [0, 0.95], [4, 1.02], [13, 0.5]], share: 0.6, step: [0, 0.32, 4], heel: [[-1, 0, 0.3], [-0.55, 0, 0.3], [-0.05, 0, 0.7], [6, 0, 0.7], [16, 0, 0.25]], foot: [[-1, 0, 0], [-0.6, 0, 0], [0, 0, 38], [5, 0, 42], [16, 0, 0]],
  bend: 84, fast: 8.5, round: [0.02, -0.28, 0.02, 0.45], cock: [0.1, -0.52, 0.28, 0.85], home: 21, ...o });
export const PUNCHES: Partial<Record<S, Punch>> = {
  [S.Jab]: jab(),
  [S.Cross]: cross(),
  [S.LeadHook]: leadHook(),
  [S.RearHook]: rearHook(),
  [S.LeadUppercut]: leadUpper(),
  [S.RearUppercut]: rearUpper(),
};

const RAD = Math.PI / 180;
/** What a punch does to the trunk, one number each: turn of hips and chest, lean of both (to him, to the right), up, aside, and how far the hips have gone (along the line, across it; metres). */
export const enum T { Pel, Chest, PelOn, PelR, ChOn, ChR, Up, Side, Go, Off, N }
const KT = new Float64Array(12), KX = new Float64Array(12); let kn = 0;
/** The numbers of a row at tick `t`: a curve without corners through where he is (`x0`, moving at `v0` a tick, at `t0`), the keys still ahead of him, and home. */
function road(t: number, t0: number, x0: number, v0: number): number {
  // KT, KX [1..kn) hold the keys; those that are already behind him, or so near that he would have to jump, do not count
  let n = 1; KT[0] = t0; KX[0] = x0; for (let i = 1; i < kn; i++) if (KT[i] > t0 + 1.5) { KT[n] = KT[i]; KX[n] = KX[i]; n++; } if (n === 1) return KX[kn - 1];
  let i = 0; while (i < n - 2 && t >= KT[i + 1]) i++; const h = KT[i + 1] - KT[i], u = clampN((t - KT[i]) / h, 0, 1), u2 = u * u, u3 = u2 * u;
  const s = (j: number): number => { if (j === 0) return v0; if (j >= n - 1) return 0; const l = (KX[j] - KX[j - 1]) / (KT[j] - KT[j - 1]), r = (KX[j + 1] - KX[j]) / (KT[j + 1] - KT[j]); return l * r <= 0 ? 0 : (2 * l * r) / (l + r); };
  return (2 * u3 - 3 * u2 + 1) * KX[i] + (u3 - 2 * u2 + u) * h * s(i) + (3 * u2 - 2 * u3) * KX[i + 1] + (u3 - u2) * h * s(i + 1);
}
/** Trunk and weight of a man who punches, and what is left of it afterwards. Kept as the difference from how he would stand, so that everything else he does with himself goes on underneath. */
export class Flow {
  /** by how much he is off his stance, and how fast that is changing, a tick */ readonly x = new Float64Array(T.N); readonly v = new Float64Array(T.N);
  private readonly x0 = new Float64Array(T.N); private readonly v0 = new Float64Array(T.N); private t0 = 0; private S = 1; private slow = 1; private p: Punch | null = null; /** which throw this is */ private n = -1; private was = 0;
  /** How much of the turn and lean is this one's own: small differences from throw to throw. */ private much = 1;
  clear(): void { this.x.fill(0); this.v.fill(0); this.p = null; this.n = -1; }
  /** A punch is on. True in its first tick. */
  begin(p: Punch, n: number, t: number, startup: number, after: number, much: number): boolean {
    this.slow = Math.min(1, after / (p.home + 1)); this.S = startup; if (n === this.n && this.p === p && t >= this.was) { this.was = t; return false; }
    this.p = p; this.n = n; this.was = t; this.t0 = Math.max(0, t - 1); this.much = much; this.x0.set(this.x); this.v0.set(this.v); return true;
  }
  /** Where it all is at tick `t`. `own`: turn of hips and chest in his stance; `far`, `aside`: how far the hips have to go; `over`: 0..1 nothing was there to stop him. */
  at(o: Float64Array, t: number, own: readonly number[], far: number, aside: number, over: number): Float64Array {
    const p = this.p!, S0 = this.S, w = this.slow, end = S0 + p.home * w, T_ = (at: number): number => (at <= 0 ? S0 * (1 + at) : S0 + at * w), one = (i: number, K: Keys, c: number, scale: number, own_ = 0): void => { kn = 1; for (const k of K) { KT[kn] = T_(k[0]); let x = own_ ? (k[1] * RAD * this.much + (k[2] - 1) * own[i] /* from the stance */) : k[c] * scale; if (own_ && over > 0 && k[0] > 0) x += Math.sign(k[1] || 1) * over * (i ? 0.24 : 0.14) * (k[0] < 6 ? 1 : 0.5); KX[kn++] = x; } KT[kn] = Math.max(end, KT[kn - 1] + 3); KX[kn++] = 0; o[i] = road(t, this.t0, this.x0[i], this.v0[i]); };
    one(T.Pel, p.pel, 1, 1, 1); one(T.Chest, p.chest, 1, 1, 1); for (let c = 0; c < 4; c++) one(T.PelOn + c, p.lean, 1 + c, 1); one(T.Up, p.hips, 1, 1); one(T.Side, p.hips, 2, 1); one(T.Go, p.go, 1, far); one(T.Off, p.go, 1, aside); return o;
  }
  /** That is where he is now. */ is(o: Float64Array): void { for (let i = 0; i < T.N; i++) { this.v[i] = clampN(o[i] - this.x[i], -0.25, 0.25); this.x[i] = o[i]; } }
  /** No punch: what is left dies away the way a body comes to rest. */
  rest(dt: number): boolean { this.p = null; this.n = -1; let any = false; const w = 13, e = Math.exp(-w * dt); for (let i = 0; i < T.N; i++) { const x = this.x[i], v = this.v[i] / dt, c = v + w * x, y = (x + c * dt) * e; this.v[i] = y - x; this.x[i] = Math.abs(y) < 1e-4 && Math.abs(y - x) < 1e-4 ? 0 : y; any ||= this.x[i] !== 0; } return any; }
}
/** Shoulder to knuckles with the elbow bent by `deg`. */
export const chord = (a: number, b: number, deg: number): number => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(deg * RAD));
