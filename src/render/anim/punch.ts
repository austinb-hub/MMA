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
import { clampN, smooth } from '../core/q';

type Turn = readonly (readonly [at: number, deg: number, own: number])[];
type Keys = readonly (readonly [at: number, ...v: number[]])[];
export interface Punch {
  /** Turn of hips and chest. */ pel: Turn; chest: Turn;
  /** On top of how he stands: hips and chest leaning towards the other man, and to his right; radians. */ lean: Keys;
  /** Hips up and to his left, metres. */ hips: Keys;
  /** How much of the way to him the hips have gone (1 at contact); and metres on top of it, on the way. */ go: Keys;
  /** Share of his weight on the front foot when it lands. */ share: number;
  /** The front foot steps: always, at least so far, at most (metres); and is down so many ticks before the blow. 0 at least: only when he has to. */ step: readonly [least: number, most: number, early: number];
  /** Heels, front and back, 0..1; turn of the feet on their balls, front and back, degrees the way the punch turns him. */ heel: Keys; foot: Keys;
  /** How far the elbow is bent when it lands, degrees: a straight arm has stopped. */ bend: number; /** And how much further it may be, so that his weight can come over his front knee when there is no room. */ keeps: number;
  /** A straight one: m/s when it lands. */ fast: number;
  /** One that comes round: the corner of its road, from where it lands: out, up, forward as the chest sees it (metres); and when the arm is let go, 0..1. None: straight. */ round?: readonly [number, number, number, number];
  /** Where the hand is thrown from: out, up, forward from the shoulder as the chest sees it, in arm lengths; how much of it (0: from his guard, wherever that is). */ cock: readonly [number, number, number, number];
  /** Ticks until hips and chest are home, and until the hand is. */ home: number; back: number;
}
const jab = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.8, 3, 1], [-0.34, -10, 1], [-0.04, -21, 1], [3, -25, 1], [9, -12, 1]], chest: [[-0.62, 6, 1], [-0.2, -13, 1], [0, -40, 1], [2.5, -50, 1], [9, -20, 1]],
  lean: [[-0.6, 0.02, 0, 0.02, 0.01], [0, 0.03, 0.02, 0.05, 0.06], [4, 0.03, 0.02, 0.05, 0.06], [12, 0, 0, 0, 0]], hips: [[-0.6, -0.022, 0], [-0.15, -0.03, 0], [1, -0.034, 0], [6, -0.02, 0]],
  go: [[-0.8, 0.02], [-0.4, 0.38], [0, 0.95], [4, 1.03], [12, 0.45]], share: 0.48, step: [0.1, 0.36, 2.2], heel: [[-1, 0, 0.3], [-0.6, 0.1, 0.5], [0, 0, 0.5], [6, 0, 0.5], [15, 0, 0.36]], foot: [[-1, 0, 0], [0, 4, 6], [10, 0, 0]],
  bend: 50, keeps: 22, fast: 10.5, cock: [-0.05, 0.02, 0.42, 0.45], home: 15, back: 11, ...o });
const cross = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.72, -23, 0.5], [-0.27, -6, 0], [0, 16, 0], [4, 24, 0], [11, 4, 0]], chest: [[-0.6, -21, 0.5], [-0.21, 2, 0], [0, 43, 0], [3, 59, 0], [10, 22, 0]],
  lean: [[-0.6, 0.02, 0.03, 0, 0.05], [0, 0.05, -0.06, 0.07, -0.12], [4, 0.06, -0.07, 0.1, -0.16], [14, 0, 0, 0, 0]], hips: [[-0.6, -0.03, -0.01], [-0.2, -0.065, 0.015], [2, -0.085, 0.03], [10, -0.045, 0]],
  go: [[-0.75, -0.06], [-0.35, 0.33], [0, 0.93], [4, 1.04], [13, 0.5]], share: 0.68, step: [0, 0.34, 3], heel: [[-1, 0, 0.3], [-0.6, 0, 0.35], [-0.1, 0, 0.62], [6, 0, 0.62], [16, 0, 0.25]], foot: [[-1, 0, 0], [-0.65, 0, 0], [0, 0, 40], [5, 0, 44], [16, 0, 0]],
  bend: 48, keeps: 34, fast: 10.3, cock: [-0.02, 0.06, 0.3, 0.7], home: 20, back: 14, ...o });
const leadHook = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.62, -10, 0], [-0.26, -40, 0], [0, -62, 0], [4, -68, 0], [12, -46, 0]], chest: [[-0.52, 14, 0], [-0.2, -18, 0], [0, -61, 0], [3, -83, 0], [11, -46, 0]],
  lean: [[-0.55, 0.05, -0.05, 0.08, -0.12], [0, 0.02, 0.03, 0.03, 0.05], [5, 0.02, 0.03, 0.03, 0.06], [14, 0, 0, 0, 0]], hips: [[-0.55, -0.055, 0.025], [-0.15, -0.045, 0.01], [2, -0.055, -0.02], [10, -0.02, 0]],
  go: [[-0.78, 0.1], [-0.48, 0.5, 0.05], [0, 0.98], [4, 1], [13, 0.5]], share: 0.42, step: [0, 0.34, 5], heel: [[-1, 0, 0.3], [-0.6, 0, 0.5], [-0.3, 0.2, 0.3], [0, 0.42, 0.1], [6, 0.42, 0.1], [15, 0, 0.25]], foot: [[-1, 0, 0], [-0.5, 0, 0], [0, 38, 0], [5, 44, 0], [16, 0, 0]],
  bend: 88, keeps: 24, fast: 9.5, round: [0.2, 0, -0.02, 0.5], cock: [0.22, -0.08, 0.52, 0.85], home: 21, back: 15, ...o });
const rearHook = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.7, -24, 0.5], [-0.27, -5, 0], [0, 20, 0], [4, 30, 0], [12, 8, 0]], chest: [[-0.58, -23, 0.5], [-0.2, 4, 0], [0, 48, 0], [3, 68, 0], [11, 26, 0]],
  lean: [[-0.6, 0.03, 0.05, 0.03, 0.12], [0, 0.04, -0.05, 0.06, -0.12], [5, 0.05, -0.06, 0.08, -0.15], [15, 0, 0, 0, 0]], hips: [[-0.6, -0.045, -0.02], [-0.2, -0.065, 0.015], [2, -0.08, 0.03], [11, -0.04, 0]],
  go: [[-0.75, -0.03], [-0.38, 0.42], [0, 0.95], [4, 1.02], [13, 0.5]], share: 0.66, step: [0, 0.34, 4], heel: [[-1, 0, 0.3], [-0.6, 0, 0.35], [-0.1, 0, 0.62], [6, 0, 0.66], [17, 0, 0.25]], foot: [[-1, 0, 0], [-0.65, 0, 0], [0, 0, 44], [5, 0, 50], [17, 0, 0]],
  bend: 74, keeps: 34, fast: 9.5, round: [0.18, 0, 0, 0.47], cock: [0.32, -0.1, 0.5, 0.85], home: 22, back: 15, ...o });
const leadUpper = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.6, -5, 0], [-0.27, -32, 0], [0, -54, 0], [4, -60, 0], [12, -42, 0]], chest: [[-0.52, 8, 0], [-0.2, -20, 0], [0, -56, 0], [3, -70, 0], [11, -42, 0]],
  lean: [[-0.5, 0.08, -0.08, 0.16, -0.16], [0, -0.03, 0.02, -0.08, 0.03], [4, -0.05, 0.03, -0.12, 0.05], [14, 0, 0, 0, 0]], hips: [[-0.5, -0.1, 0.03], [-0.2, -0.07, 0.02], [0, -0.01, 0], [3, 0.005, 0], [11, -0.01, 0]],
  go: [[-0.75, 0.15], [-0.45, 0.6, 0.04], [0, 0.98], [4, 1], [13, 0.5]], share: 0.46, step: [0, 0.32, 5], heel: [[-1, 0, 0.3], [-0.5, 0, 0.3], [0, 0.45, 0.15], [6, 0.45, 0.15], [15, 0, 0.25]], foot: [[-1, 0, 0], [-0.5, 0, 0], [0, 28, 0], [5, 32, 0], [15, 0, 0]],
  bend: 88, keeps: 24, fast: 8, round: [0.02, -0.26, 0.02, 0.45], cock: [0.2, -0.46, 0.46, 0.85], home: 20, back: 14, ...o });
const rearUpper = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.62, -28, 0.5], [-0.27, -10, 0], [0, 14, 0], [4, 22, 0], [12, 0, 0]], chest: [[-0.55, -25, 0.5], [-0.21, -4, 0], [0, 38, 0], [3, 52, 0], [11, 18, 0]],
  lean: [[-0.52, 0.1, 0.06, 0.16, 0.17], [0, -0.02, -0.02, -0.06, -0.02], [4, -0.04, -0.03, -0.1, -0.04], [14, 0, 0, 0, 0]], hips: [[-0.52, -0.11, -0.02], [-0.22, -0.08, 0], [0, -0.02, 0.01], [3, -0.005, 0.02], [12, -0.01, 0]],
  go: [[-0.75, 0], [-0.4, 0.42], [0, 0.95], [4, 1.02], [13, 0.5]], share: 0.66, step: [0, 0.32, 4], heel: [[-1, 0, 0.3], [-0.55, 0, 0.3], [-0.05, 0, 0.7], [6, 0, 0.7], [16, 0, 0.25]], foot: [[-1, 0, 0], [-0.6, 0, 0], [0, 0, 38], [5, 0, 42], [16, 0, 0]],
  bend: 84, keeps: 32, fast: 8.5, round: [0.02, -0.28, 0.02, 0.45], cock: [0.12, -0.46, 0.5, 0.85], home: 21, back: 15, ...o });
const overhand = (o: Partial<Punch> = {}): Punch => ({
  pel: [[-0.68, -26, 0.5], [-0.27, -6, 0], [0, 24, 0], [4, 36, 0], [13, 10, 0]], chest: [[-0.57, -25, 0.5], [-0.21, 2, 0], [0, 50, 0], [3, 74, 0], [12, 30, 0]],
  lean: [[-0.6, 0.04, 0.05, 0.02, 0.16], [-0.25, 0.08, 0, 0.1, 0.02], [0, 0.12, -0.05, 0.24, -0.2], [5, 0.14, -0.06, 0.32, -0.26], [16, 0, 0, 0, 0]], hips: [[-0.6, -0.05, -0.03], [-0.2, -0.06, 0.02], [0, -0.1, 0.035], [4, -0.115, 0.04], [13, -0.04, 0]],
  go: [[-0.75, -0.06], [-0.35, 0.36], [0, 0.94], [4, 1.04], [15, 0.5]], share: 0.72, step: [0.06, 0.36, 3], heel: [[-1, 0, 0.3], [-0.6, 0, 0.35], [-0.1, 0, 0.66], [7, 0, 0.7], [18, 0, 0.25]], foot: [[-1, 0, 0], [-0.65, 0, 0], [0, 0, 48], [5, 0, 54], [18, 0, 0]],
  bend: 54, keeps: 42, fast: 10, round: [0.12, 0.25, 0, 0.42], cock: [0.3, 0.1, 0.4, 0.8], home: 24, back: 17, ...o });
export const PUNCHES: Partial<Record<S, Punch>> = {
  [S.Jab]: jab(),
  [S.Cross]: cross(),
  [S.LeadHook]: leadHook(),
  [S.RearHook]: rearHook(),
  [S.LeadUppercut]: leadUpper(),
  [S.RearUppercut]: rearUpper(),
  [S.Overhand]: overhand(),
  // to the body he goes down to it with his legs, and looks at the man's chin all the while
  [S.BodyJab]: jab({ lean: [[-0.55, 0.1, 0, 0.1, 0.02], [0, 0.17, 0.02, 0.27, 0.08], [4, 0.17, 0.02, 0.27, 0.08], [14, 0, 0, 0, 0]], hips: [[-0.5, -0.05, 0], [0, -0.085, 0.01], [3, -0.09, 0.01], [11, -0.03, 0]], share: 0.56, step: [0.12, 0.38, 2.5], bend: 78, cock: [0, -0.18, 0.4, 0.6], home: 18, back: 13 }),
  [S.BodyCross]: cross({ lean: [[-0.55, 0.1, 0.03, 0.1, 0.06], [0, 0.2, -0.04, 0.3, -0.06], [4, 0.21, -0.05, 0.32, -0.08], [16, 0, 0, 0, 0]], hips: [[-0.55, -0.055, -0.01], [-0.1, -0.085, 0.02], [3, -0.095, 0.02], [12, -0.035, 0]], share: 0.68, step: [0.06, 0.36, 3], bend: 66, cock: [0.02, -0.16, 0.32, 0.75], home: 22, back: 15 }),
  [S.LeadBodyHook]: leadHook({ lean: [[-0.55, 0.12, -0.1, 0.2, -0.24], [0, 0.1, -0.02, 0.18, -0.1], [5, 0.1, 0, 0.18, -0.08], [16, 0, 0, 0, 0]], hips: [[-0.52, -0.09, 0.04], [-0.15, -0.075, 0.03], [2, -0.055, 0], [11, -0.02, 0]], round: [0.15, -0.06, 0, 0.5], cock: [0.32, -0.42, 0.46, 0.85], bend: 84, home: 23, back: 15 }),
  [S.RearBodyHook]: rearHook({ lean: [[-0.58, 0.12, 0.08, 0.18, 0.24], [0, 0.12, 0.02, 0.2, 0.08], [5, 0.12, 0, 0.2, 0.06], [16, 0, 0, 0, 0]], hips: [[-0.55, -0.09, -0.03], [-0.15, -0.075, 0], [2, -0.055, 0.01], [11, -0.02, 0]], round: [0.16, -0.06, 0, 0.5], cock: [0.14, -0.4, 0.5, 0.85], bend: 78, home: 24, back: 15 }),
  // the point of an elbow lands: hips and chest have to bring it all the way
  [S.LeadElbow]: leadHook({ chest: [[-0.54, 12, 0], [-0.2, -22, 0], [0, -64, 0], [3, -82, 0], [11, -46, 0]], share: 0.54, step: [0, 0.36, 3], cock: [0.2, -0.05, 0.4, 0.6], home: 18, back: 10 }),
  [S.RearElbow]: rearHook({ chest: [[-0.58, -23, 0.5], [-0.2, 8, 0], [0, 58, 0], [3, 78, 0], [11, 28, 0]], share: 0.63, step: [0.06, 0.36, 3], cock: [0.2, -0.05, 0.4, 0.6], home: 20, back: 11 }),
  [S.BoloPunch]: rearUpper({ pel: [[-0.55, -32, 0.5], [-0.25, -10, 0], [0, 18, 0], [4, 28, 0], [13, 2, 0]], chest: [[-0.48, -31, 0.5], [-0.19, -4, 0], [0, 42, 0], [3, 60, 0], [12, 22, 0]], share: 0.66, home: 24, back: 16 }),
  [S.ShovelHook]: leadUpper({ lean: [[-0.5, 0.14, -0.12, 0.24, -0.26], [0, 0.03, -0.02, 0.04, -0.06], [5, 0, 0, 0, -0.04], [16, 0, 0, 0, 0]], hips: [[-0.5, -0.09, 0.04], [-0.2, -0.07, 0.03], [0, -0.03, 0], [3, -0.02, 0], [12, -0.01, 0]], round: [0.1, -0.16, 0, 0.45], cock: [0.26, -0.5, 0.42, 0.85], share: 0.48, home: 23, back: 16 }),
  [S.RisingElbow]: rearUpper({ share: 0.64, step: [0.06, 0.36, 3], cock: [0.1, -0.2, 0.4, 0.5], home: 22, back: 10 }),
  // sprung in on both feet: he drops into his legs, they throw him, and he is down again as it lands
  [S.GazelleHook]: leadHook({ hips: [[-0.72, -0.11, 0.02], [-0.5, -0.03, 0.02], [-0.1, 0, 0], [2, -0.03, -0.01], [6, -0.07, -0.01], [16, -0.02, 0]], home: 26, back: 17 }),
  [S.FallingOverhand]: overhand({ hips: [[-0.72, -0.11, -0.03], [-0.5, -0.03, 0], [-0.1, -0.01, 0.02], [3, -0.09, 0.03], [8, -0.12, 0.03], [18, -0.04, 0]], home: 27, back: 19 }),
  [S.LeapingElbow]: leadHook({ hips: [[-0.84, -0.07, 0.02], [-0.62, -0.01, 0.02], [-0.1, 0, 0], [2, -0.02, -0.01], [6, -0.07, -0.01], [16, -0.02, 0]], chest: [[-0.54, 14, 0], [-0.2, -22, 0], [0, -64, 0], [3, -82, 0], [11, -46, 0]], cock: [0.2, 0, 0.4, 0.6], home: 24, back: 17 }),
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
  at(o: Float64Array, t: number, own: readonly number[], far: number, aside: number, over: number, /** up out of his crouch, or down, to a man of another size, metres */ rise = 0, /** sitting up over his front knee, radians */ up = 0): Float64Array {
    const p = this.p!, S0 = this.S, w = this.slow, end = S0 + p.home * w, T_ = (at: number): number => (at <= 0 ? S0 * (1 + at) : S0 + at * w), one = (i: number, K: Keys, c: number, scale: number, own_ = 0): void => { kn = 1; for (const k of K) { KT[kn] = T_(k[0]); let x = own_ ? (k[1] * RAD * this.much + (k[2] - 1) * own[i] /* from the stance */) : k[c] * scale + (i === T.Go ? k[2] ?? 0 : 0); if (own_ && over > 0 && k[0] > 0) x += Math.sign(k[1] || 1) * over * (i ? 0.24 : 0.14) * (k[0] < 6 ? 1 : 0.5); if (rise && (i === T.Up || i === T.ChOn || i === T.PelOn)) x += rise * (i === T.Up ? 1 : i === T.ChOn ? -1.3 : -0.5) * (k[0] <= 0 ? smooth(-0.95, -0.1, k[0]) : 1 - smooth(4, p.home, k[0])); if (up && (i === T.ChOn || i === T.PelOn)) x -= up * (i === T.ChOn ? 1 : 0.6) * (k[0] <= 0 ? smooth(-0.8, -0.1, k[0]) : 1 - smooth(4, p.home, k[0])); KX[kn++] = x; } KT[kn] = Math.max(end, KT[kn - 1] + 3); const r = KX[kn - 1], go = i === T.Go || i === T.Off ? ((r - KX[kn - 2]) / (KT[kn - 1] - KT[kn - 2])) * (KT[kn] - KT[kn - 1]) + r : 0; /* the weight comes back no faster at the end than it began to: what is left is `rest`'s */ KX[kn++] = go * r > 0 ? go : 0; o[i] = road(t, this.t0, this.x0[i], this.v0[i]); };
    one(T.Pel, p.pel, 1, 1, 1); one(T.Chest, p.chest, 1, 1, 1); for (let c = 0; c < 4; c++) one(T.PelOn + c, p.lean, 1 + c, 1); one(T.Up, p.hips, 1, 1); one(T.Side, p.hips, 2, 1); one(T.Go, p.go, 1, far); one(T.Off, p.go, 1, aside); return o;
  }
  /** That is where he is now. */ is(o: Float64Array): void { for (let i = 0; i < T.N; i++) { this.v[i] = clampN(o[i] - this.x[i], -0.25, 0.25); this.x[i] = o[i]; } }
  /** No punch: what is left dies away the way a body comes to rest. */
  rest(dt: number): boolean { this.p = null; this.n = -1; let any = false; const w = 13, e = Math.exp(-w * dt); for (let i = 0; i < T.N; i++) { const x = this.x[i], v = this.v[i] / dt, c = v + w * x, y = (x + c * dt) * e; this.v[i] = y - x; this.x[i] = Math.abs(y) < 1e-4 && Math.abs(y - x) < 1e-4 ? 0 : y; any ||= this.x[i] !== 0; } return any; }
}
/** Shoulder to knuckles with the elbow bent by `deg`. */
export const chord = (a: number, b: number, deg: number): number => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(deg * RAD));
