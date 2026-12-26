/**
 * Kicks and knees thrown by a man who stands. A leg weighs a sixth of him and hangs on his hips, so a kick is a turn or a thrust of the hips that ends
 * in a leg, and everything about it is decided on the canvas: he steps, he stands on that foot and on nothing else, it turns on its ball as the hips go
 * over it, and only then the knee comes, and the shin last.
 *
 * So all of him is written down here, as in feats.ts, but for one leg: how hips and chest are turned and lie back, how far the hips are over the standing
 * foot, where thigh and shin point, both hands. Where he steps is worked out from the man he kicks: the foot goes where the hips have to be for this leg
 * to reach him as it is written, and what is still missing the hips make up. Until the foot is down again it belongs to the kick, not to the footwork.
 *
 * Everything is seen along the line of the kick, for either leg: `out` is the side of the leg that kicks, then up, then forward. Turns are degrees, 0
 * square to the target, + the kicking hip in front. Times: from -1 (pressed) to 0 (it lands) shares of the time there is, afterwards ticks. After it has
 * landed there are two ways to go on: he has hit something (the leg is stopped, the hips are not) or nothing was there.
 * References: CMU 135_04, 135_07, 135_11, 86_06, 141_14 (hips fastest 4 to 6 ticks before the foot, the knee nearly stands as the shin goes, the foot
 * under him turned by 80 degrees in five ticks, hips lying back 25 degrees in a front kick and 40 in a high one).
 */
import { StrikeId as S, HitResult, Zone } from '../../shared/ids';
import { STRIKES } from '../../sim/combat/strikes';
import { type Quat, type Vec, clampN, dist, dot, len, mix, norm, perp, q4, qarc, qaxis, qconj, qcopy, qeuler, qmul, qrot, qslerp, sat, smooth, v3, vadd, vcopy, vlerp, vmad, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import type { Feet, StanceSpot } from './feet';
import { CLAV, FL, type Goals, HUNCH, L_QW, TOE, lo } from './goals';
import type { BodySolver, CapsuleSet } from './solver';
import type { FView } from './fighter';
import type { Feat } from './feats';

type Row = readonly number[];
/** A number of things over time: on the way in, and afterwards when it has hit and when it has not. `end`: how fast it arrives, 1 at the pace of the last stretch; `on`: how much of that speed is left once it has hit. */
interface Way { in: readonly Row[]; hit: readonly Row[]; miss?: readonly Row[]; end?: number; on?: number }
export interface Kick {
  tip: 'shin' | 'ball' | 'heel' | 'knee';
  /** Turn, lying back, leaning to the side he stands on: hips and chest, degrees. */ pel: Way; chest: Way;
  /** Hips: how much they are over the standing foot (0 in his stance .. 1), then from the ball of that foot forward and out (m), and how long the standing leg is (share of its length). */ hips: Way;
  /** Thigh, shin: directions, out, up, forward. */ leg: Way;
  /** Standing foot: turned out (degrees), heel (0..1); heel of the foot that is going to kick. */ foot: Way;
  /** Hand on the kicking side and the other: out, up, forward from the shoulder in arm lengths as the chest sees it, how much of it (0 his guard), elbow. */ handS: Way; handO: Way;
  /** The foot he stands on: when it steps, and how far out. */ step: readonly [off: number, on: number, out: number];
  /** The foot that kicks: leaves the canvas; is down again, ticks after a hit and after a miss. */ off: number; down: readonly [hit: number, miss: number];
  /** It changes places with the other one first: off, on, how far behind that one it lands and how far out. */ swap?: readonly [off: number, on: number, back: number, out: number];
  /** On a miss it comes down in front of him first: where (forward and out from the foot he stands on), when it is down and when it leaves again. */ across?: readonly [on: number, out: number, down: number, off: number, /** toes turned out, degrees */ turn: number];
  /** The side it comes from as it lands: out, up, forward. */ from: readonly [number, number, number];
  /** Where on the shin (0 knee, 1 ankle). */ at?: number; /** How much of the leg's length he counts on when he steps: less than all of it leaves the knee some bend. */ spare?: number; /** The longest step he takes after a man who is far away: about what he needs where the simulation still counts it, or a miss would touch. */ far?: number;
  /** Both hands go with the chest: neither of them swings. */ hang?: boolean;
  /** Everything is over, ticks after a hit, after a miss. */ over: readonly [number, number];
}
const R = Math.PI / 180;

// ------------------------------------------------------------------------------------------------------------------ how they are thrown
const GUARD: Row = [0, -0.3, 0.4, 0, 0.3, -1, 0], g = (at: number): Row => [at, ...GUARD];
/** The arm on the side of the leg is thrown down and back as the leg comes: hips and legs turn against it. */
const SWING: Way = { in: [g(-1), [-0.64, 0.05, -0.22, 0.48, 0.6, 0.4, -1, 0], [-0.4, 0.14, -0.46, 0.46, 1, 0.5, -0.9, -0.2], [-0.2, 0.32, -0.88, 0.0, 1, 0.3, -0.3, -0.9], [0, 0.46, -0.82, -0.36, 1, 0.2, -0.2, -1]], hit: [[5, 0.46, -0.8, -0.42, 1, 0.2, -0.2, -1], [11, 0.2, -0.62, 0.1, 0.9, 0.5, -0.7, -0.4], [20, ...GUARD]], miss: [[5, 0.46, -0.78, -0.42, 1, 0.2, -0.2, -1], [14, 0.3, -0.55, 0.2, 0.9, 0.7, -0.7, -0.3], [26, ...GUARD]], end: 1, on: 0.7 };
/** The other hand stays between his face and the counter. */
const COVER: Way = { in: [g(-1), [-0.5, 0.02, -0.12, 0.4, 0.75, 0.4, -1, 0], [0, 0.04, 0.0, 0.42, 0.95, 0.5, -1, 0]], hit: [[8, 0.04, -0.02, 0.42, 0.9, 0.5, -1, 0], [19, ...GUARD]], end: 0, on: 0 };

/** Which way the back leg hangs when its foot leaves the canvas, the front leg; how it is put down behind him again and in front. */
const BACK: Row = [0.14, -0.93, -0.33, 0.02, -0.66, -0.75], FRONT: Row = [0.1, -0.97, 0.12, 0.04, -0.88, -0.46];
const HOME_B: Row[] = [[13, 0.32, -0.6, 0.73, 0.12, -0.78, -0.62], [17, 0.22, -0.92, 0.3, 0.02, -0.6, -0.8], [20, 0.16, -0.97, -0.12, 0.02, -0.7, -0.72]], HOME_F: Row[] = [[13, 0.26, -0.56, 0.79, 0.1, -0.82, -0.56], [17, 0.16, -0.85, 0.5, 0.02, -0.8, -0.6], [20, 0.12, -0.95, 0.28, 0.02, -0.92, -0.4]];
/** Nothing was there: it goes on past, sinks, and he has to catch himself on it. */ const PAST: Row[] = [[14, -0.45, -0.8, 0.35, -0.2, -0.97, 0.1], [20, -0.2, -0.9, 0.3, 0, -0.9, -0.4], [30, 0.18, -0.96, 0, 0.02, -0.78, -0.62]];

/**
 * Round kicks. `start` how his hips stand before it, `load` how far they go back for it and when, `turn` where they are when it lands; `back` and `side`:
 * how hips and chest lie over then; `ext` how long the standing leg is, `stand` how far that foot has turned out.
 */
interface Round { start: number; load: number; when?: number; turn: number; back: [number, number]; side: [number, number]; ext: number; stand: number; heel: number; legs: Row[]; hit: Row[]; miss: Row[] }
const round = (o: Round & Partial<Kick>): Kick => { const W0 = o.when ?? -0.68, front = o.start > 0, home = front ? HOME_F : HOME_B; return {
  tip: 'shin', at: 0.66, from: [0.8, 0.05, -0.55], step: front ? [-0.97, -0.52, -0.02] : [-0.98, -0.59, 0.05], off: front ? -0.5 : -0.58, down: [19.5, 14], over: [24, 40], across: [0.3, -0.12, 14, 20, -80], handS: SWING, handO: COVER, ...o,
  pel: { in: [[-1, o.start, 0, 0], [W0, o.load, 1, 3], [front ? W0 + 0.17 : -0.42, o.load + 0.16 * (o.turn - o.load), 0.3 * o.back[0], 0.5 * o.side[0]], [-0.16, o.turn - Math.min(31, 0.4 * (o.turn - o.load)), 0.8 * o.back[0], 0.9 * o.side[0]], [0, o.turn, o.back[0], o.side[0]]], end: 0.95, on: 0.8,
    hit: [[3, o.turn + 7, o.back[0], o.side[0]], [9, (front ? 0.7 : 0.58) * o.turn, 0.65 * o.back[0], 0.5 * o.side[0]], [17, front ? 30 : -14, 3, 2], [24, front ? 34 : -34, 0, 0]], miss: [[4, o.turn + 30, o.back[0] * 0.9, o.side[0]], [10, o.turn + 62, o.back[0] * 0.4, 0], [16, o.turn + 62, 0, 0], [28, front ? 50 : 10, 0, 0], [38, front ? 34 : -34, 0, 0]] },
  chest: { in: [[-1, o.start * 0.7, -14, 0], [W0 + 0.06, o.load * 0.95 - (front ? 14 : 0), -8, 2], [front ? W0 + 0.21 : -0.36, o.load * 0.55 - (front ? 10 : 0), 0.35 * o.back[1], 0.5 * o.side[1]], [-0.16, o.turn - 66, 0.78 * o.back[1], 0.9 * o.side[1]], [0, o.turn - 36, o.back[1], o.side[1]]], end: 1.1, on: 0.9,
    hit: [[4, o.turn - 23, o.back[1], o.side[1]], [11, 0.42 * o.turn, 0.5 * o.back[1], 0.5 * o.side[1]], [18, front ? 22 : -8, -4, 2], [24, front ? 24 : -24, -14, 0]], miss: [[5, o.turn + 14, o.back[1] * 0.8, o.side[1]], [11, o.turn + 46, o.back[1] * 0.2 - 8, 0], [17, o.turn + 52, -16, 0], [28, front ? 40 : 14, -16, 0], [38, front ? 24 : -24, -14, 0]] },
  hips: { in: [[-1, 0, -0.06, 0.05, 0.9], [-0.86, 0.02, -0.06, 0.05, 0.9], [-0.7, 0.14, -0.06, 0.05, 0.9], [-0.55, 0.39, -0.05, 0.05, 0.9], [-0.3, 0.92, -0.05, 0.11, 0.9], [0, 1, 0.02, 0.15, o.ext]], end: 1, on: 0.7, hit: [[3, 1, 0.06, 0.15, o.ext], [10, 0.78, 0.02, 0.1, 0.92], [18, 0.2, 0, 0.05, 0.9], [24, 0, 0, 0.05, 0.92]], miss: [[4, 1, 0.06, 0.13, o.ext], [12, 0.85, 0.1, 0.06, 0.9], [18, 0.65, 0.1, 0.03, 0.88], [30, 0.2, 0, 0.05, 0.9], [38, 0, 0, 0.05, 0.92]] },
  foot: { in: [[-1, front ? 45 : 10, 0, front ? 0.05 : 0.35], [-0.62, 42, 0.1, front ? 0.4 : 1], [-0.4, 58, 0.25, 1], [-0.14, o.stand - 14, o.heel, 1], [0, o.stand, o.heel, 1]], end: 0.8, on: 0.5, hit: [[3, o.stand + 4, o.heel, 0], [10, o.stand - 28, 0.25, 0.3], [18, front ? 50 : 34, 0.05, 0.3], [24, front ? 45 : 20, front ? 0.35 : 0, 0.35]], miss: [[4, o.stand + 22, o.heel, 0], [12, o.stand + 44, 0.45, 0.2], [18, o.stand + 40, 0.5, 0.5], [30, 60, 0.1, 0.5], [38, 30, 0, 0.35]] },
  leg: { in: [[front ? -0.5 : -0.58, ...(front ? FRONT : BACK)], ...o.legs], hit: [...o.hit, ...home], miss: [...o.miss, ...PAST], end: 1.15, on: 0.5 } }; };
/** The same movement in less of the time there is: who has long to get there waits and loads longer, he does not kick slower. */
const late = (k: Kick, q: number): Kick => { const t = (x: number): number => (x <= -1 || x > 0 ? x : x * q), w = (y: Way): Way => ({ ...y, in: y.in.map(([a, ...v]) => [t(a), ...v]) }); return { ...k, pel: w(k.pel), chest: w(k.chest), hips: w(k.hips), leg: w(k.leg), foot: w(k.foot), handS: w(k.handS), handO: w(k.handO), off: t(k.off), step: [k.step[0] * (0.2 + 0.8 * q), t(k.step[1]), k.step[2]] }; };
/** What has hit something heavy comes back at about half the speed it went in with: softly out of the stop, the knee first, chambered after 12 ticks and down after 23. Written tick after contact -> tick it is played at. */
const HEAVY = (k: Kick): readonly (readonly [number, number])[] => { const front = k.pel.in[0][1] > 0, near = k.tip === 'ball' || k.tip === 'knee', [a, b] = near ? [4.6, 9.6] : k.tip === 'heel' ? [5.4, 11] : front ? [6, 12] : [5.4, 11]; return [[0, 0], [2, 2], [4.4, a], [8, b], [13, near ? 15 : front && k.tip === 'shin' ? 16.5 : 15.4], [17, 20.6], [20, 24.5], [24, 28.5]]; };
const heavy = (k: Kick): Kick => { const M = HEAVY(k), t = (x: number): number => { let i = 1; while (i < M.length - 1 && x > M[i][0]) i++; const [a, b] = M[i - 1], [c, d] = M[i]; return b + ((x - a) / (c - a)) * (d - b); }, low = k.leg.in[k.leg.in.length - 1][2] < -0.2, z = (x: number): number => (x <= 4 ? x : x + Math.min(low ? 1.5 : 4, 0.5 * (x - 4))) /* and a leg that is up there takes its time to come down */, w = (y: Way): Way => ({ ...y, hit: y.hit.map(([a, ...v]) => [t(a), ...v]), miss: y.miss?.map(([a, ...v]) => [z(a), ...v]) }); return { ...k, pel: w(k.pel), chest: w(k.chest), hips: w(k.hips), leg: w(k.leg), foot: w(k.foot), handS: w(k.handS), handO: w(k.handO), down: [t(k.down[0]), z(k.down[1])], over: [t(k.over[0]), z(k.over[1])], across: k.across && [k.across[0], k.across[1], z(k.across[2]), z(k.across[3]), k.across[4]] }; };
/** After it has hit: it stops in him for a moment, and then the knee folds at once, heel to the backside, while the hips turn back. */
const LOW = { legs: [[-0.34, 0.32, -0.92, 0.12, 0.08, -0.44, -0.9], [-0.17, 0.36, -0.72, 0.6, 0.52, -0.66, -0.54], [-0.065, 0.14, -0.55, 0.82, 0.64, -0.7, 0.3], [0, -0.06, -0.48, 0.87, 0.3, -0.62, 0.72]], hit: [[1.6, -0.11, -0.46, 0.88, 0.22, -0.6, 0.77], [3.6, 0.04, -0.42, 0.91, 0.52, -0.76, 0.38], [6.4, 0.24, -0.4, 0.88, 0.42, -0.84, -0.34]], miss: [[4, -0.5, -0.4, 0.76, -0.24, -0.52, 0.82], [9, -0.7, -0.5, 0.5, -0.35, -0.9, 0.2]] };
const RIBS = { legs: [[-0.34, 0.42, -0.84, 0.3, 0.08, -0.36, -0.93], [-0.18, 0.46, -0.3, 0.84, 0.58, -0.62, -0.52], [-0.07, 0.2, 0.0, 0.98, 0.84, -0.26, 0.4], [0, -0.04, 0.14, 0.99, 0.38, 0.1, 0.92]], hit: [[2, -0.1, 0.15, 0.98, 0.29, 0.12, 0.95], [4.2, 0.06, 0.15, 0.98, 0.76, -0.34, 0.55], [7.2, 0.26, 0.04, 0.96, 0.56, -0.76, -0.32]], miss: [[4, -0.55, 0.0, 0.83, -0.26, -0.06, 0.96], [9, -0.72, -0.3, 0.62, -0.4, -0.7, 0.6]] };
const HEAD = { legs: [[-0.34, 0.44, -0.78, 0.44, 0.08, -0.42, -0.9], [-0.18, 0.46, 0.1, 0.88, 0.6, -0.62, -0.5], [-0.075, 0.2, 0.52, 0.83, 0.86, 0.0, 0.5], [0, -0.04, 0.7, 0.71, 0.4, 0.66, 0.63]], hit: [[2, -0.1, 0.7, 0.7, 0.29, 0.69, 0.66], [4.4, 0.06, 0.62, 0.78, 0.84, 0.1, 0.53], [8, 0.28, 0.24, 0.93, 0.58, -0.78, -0.22]], miss: [[4, -0.6, 0.55, 0.58, -0.3, 0.6, 0.74], [9, -0.74, 0.0, 0.67, -0.45, -0.4, 0.8]] };

/** Kicks that go straight in: the knee first, up in front of him, then the hips push the sole into him and the leg goes straight behind it. */
interface Thrust { start: number; load: number; turn: number; back: [number, number]; ext: number; stand: number; heel: number; legs: Row[]; hit: Row[]; miss: Row[]; push?: number }
const thrust = (o: Thrust & Partial<Kick>): Kick => { const front = o.start > 0, P = o.push ?? 0.13; return {
  tip: 'ball', from: [0, -0.05, -1], step: front ? [-0.97, -0.56, -0.03] : [-0.97, -0.64, 0], off: front ? -0.62 : -0.58, down: [19, 13], over: [24, 36], across: [0.44, 0.2, 13, 19, 10], handO: COVER, ...o,
  pel: { in: [[-1, o.start, 0, 0], [-0.64, o.load, -2, 3], [-0.36, o.load + 0.3 * (o.turn - o.load), 0.3 * o.back[0], 6], [-0.13, o.turn - 0.3 * (o.turn - o.load), 0.78 * o.back[0], 8], [0, o.turn, o.back[0], 8]], end: 1, on: 1, hit: [[4, o.turn + 8, o.back[0] + 3, 8], [10, o.turn - 4, 0.5 * o.back[0], 5], [17, 0.6 * o.start, 2, 2], [24, o.start, 0, 0]], miss: [[5, o.turn + 14, o.back[0] - 4, 6], [13, o.turn + 24, 0, 0], [19, o.turn + 14, -6, 0], [35, o.start, 0, 0]] },
  chest: { in: [[-1, o.start * 0.7, -14, 0], [-0.6, o.load * 0.8, -14, 2], [-0.3, 0.5 * o.load, 0.3 * o.back[1], 5], [0, 0.35 * o.turn, o.back[1], 7]], end: 1, on: 0.8, hit: [[4, 0.6 * o.turn, o.back[1], 6], [11, 0.4 * o.turn, 0.35 * o.back[1], 3], [18, 0.5 * o.start, -8, 1], [24, o.start * 0.7, -14, 0]], miss: [[5, o.turn, 0.6 * o.back[1], 5], [13, o.turn + 14, -16, 0], [19, o.turn + 6, -20, 0], [35, o.start * 0.7, -14, 0]] },
  hips: { in: [[-1, 0, -0.06, 0.04, 0.9], [-0.7, 0.26, -0.08, 0.04, 0.9], [-0.55, 0.52, -0.07, 0.04, 0.9], [-0.3, 0.92, -0.06, 0.09, 0.91], [0, 1, 0.0, 0.11, o.ext]], end: 1.2, on: 1, hit: [[4, 1, P - 0.03, 0.1, o.ext], [10, 0.85, 0.05, 0.06, 0.93], [18, 0.25, 0, 0.05, 0.9], [24, 0, 0, 0.05, 0.92]], miss: [[5, 1, P + 0.05, 0.05, o.ext], [12, 0.95, 0.24, 0.06, 0.9], [18, 0.8, 0.22, 0.05, 0.87], [29, 0.2, 0, 0.05, 0.9], [36, 0, 0, 0.05, 0.92]] },
  foot: { in: [[-1, front ? 45 : 10, 0, front ? 0.05 : 0.35], [-0.6, 34, 0.05, front ? 0.5 : 1], [-0.25, o.stand - 6, 0.5 * o.heel, 1], [0, o.stand, o.heel, 1]], end: 1, on: 1, hit: [[4, o.stand + 6, o.heel + 0.12, 0], [11, o.stand, 0.2, 0.3], [18, front ? 46 : 26, 0.05, 0.3], [24, front ? 45 : 15, front ? 0.35 : 0, 0.35]], miss: [[5, o.stand + 8, o.heel + 0.2, 0], [13, o.stand + 6, 0.7, 0.2], [20, o.stand, 0.5, 0.5], [35, front ? 45 : 20, 0.1, 0.35]] },
  handS: { in: [g(-1), [-0.55, 0.08, -0.3, 0.42, 0.7, 0.4, -1, 0], [-0.25, 0.2, -0.62, 0.3, 1, 0.5, -0.8, -0.4], [0, 0.26, -0.8, -0.08, 1, 0.6, -0.4, -0.7]], hit: [[5, 0.28, -0.8, -0.2, 1, 0.6, -0.4, -0.7], [11, 0.18, -0.56, 0.2, 0.9, 0.5, -0.8, -0.3], [20, ...GUARD]], end: 1, on: 0.8 },
  leg: { in: [[front ? -0.62 : -0.58, ...(front ? FRONT : BACK)], ...o.legs], hit: [...o.hit, ...(front ? HOME_F : HOME_B)], miss: [...o.miss, [13, 0.14, -0.62, 0.77, 0.02, -0.97, 0.22], [19, 0.1, -0.9, 0.4, 0, -0.9, -0.4], [30, 0.16, -0.96, 0, 0.02, -0.78, -0.62]], end: 1.1, on: 0.45 } }; };

/** Knees: up on the ball of the foot, the hips thrust in under him, and both hands pull down what the knee comes up to meet. */
interface Drive { start: number; load: number; turn: number; legs: Row[] }
const drive = (o: Drive & Partial<Kick>): Kick => { const front = o.start > 0; return {
  tip: 'knee', hang: true, from: [0, -0.35, -0.95], step: front ? [-0.97, -0.56, -0.03] : [-0.97, -0.64, 0], off: front ? -0.54 : -0.58, down: [17, 12], over: [22, 33], across: [0.36, 0.2, 12, 18, 12], ...o,
  pel: { in: [[-1, o.start, 0, 0], [-0.62, o.load, -8, 2], [-0.34, o.load + 0.25 * (o.turn - o.load), -4, 5], [-0.12, o.turn - 0.32 * (o.turn - o.load), 12, 7], [0, o.turn, 22, 7]], end: 1.1, on: 1, hit: [[4, o.turn + 8, 27, 7], [10, o.turn - 6, 12, 4], [17, 0.6 * o.start, 0, 2], [24, o.start, 0, 0]], miss: [[4, o.turn + 14, 22, 6], [12, o.turn + 18, -2, 0], [18, o.turn + 8, -6, 0], [32, o.start, 0, 0]] },
  chest: { in: [[-1, o.start * 0.7, -14, 0], [-0.58, o.load * 0.85, -20, 0], [-0.28, o.load * 0.4, -12, 3], [0, 0.45 * o.turn, 9, 6]], end: 1.1, on: 0.9, hit: [[4, 0.7 * o.turn, 12, 5], [11, 0.4 * o.turn, -4, 2], [18, 0.5 * o.start, -12, 0], [24, o.start * 0.7, -14, 0]], miss: [[4, o.turn, 8, 4], [12, o.turn + 6, -18, 0], [18, o.turn, -20, 0], [32, o.start * 0.7, -14, 0]] },
  hips: { in: [[-1, 0, -0.06, 0.04, 0.9], [-0.7, 0.26, -0.08, 0.04, 0.88], [-0.55, 0.5, -0.08, 0.04, 0.88], [-0.3, 0.92, -0.06, 0.08, 0.9], [0, 1, 0.05, 0.1, 0.945]], end: 1.2, on: 1, hit: [[4, 1, 0.12, 0.09, 0.95], [11, 0.85, 0.08, 0.04, 0.93], [19, 0.3, 0, 0.04, 0.89], [24, 0, 0, 0.04, 0.92]], miss: [[4, 1, 0.2, 0.04, 0.97], [11, 0.95, 0.24, 0.05, 0.9], [17, 0.8, 0.2, 0.05, 0.87], [27, 0.2, 0, 0.05, 0.9], [33, 0, 0, 0.05, 0.92]] },
  foot: { in: [[-1, front ? 45 : 10, 0, front ? 0.05 : 0.35], [-0.6, 30, 0.05, front ? 0.5 : 1], [-0.25, 32, 0.4, 1], [0, 36, 0.66, 1]], end: 1, on: 0.6, hit: [[4, 38, 0.7, 0], [11, 36, 0.35, 0.3], [19, front ? 45 : 24, 0.05, 0.3], [24, front ? 45 : 15, front ? 0.35 : 0, 0.35]], miss: [[4, 40, 0.85, 0], [12, 42, 0.7, 0.2], [18, 40, 0.5, 0.5], [32, front ? 45 : 18, 0.1, 0.35]] },
  handS: { in: [g(-1), [-0.56, 0.06, 0.04, 0.66, 1, 0.7, -0.8, 0], [-0.32, 0.02, 0.08, 0.72, 1, 0.9, -0.6, 0], [-0.13, 0.06, -0.22, 0.6, 1, 0.8, -0.7, -0.2], [0, 0.14, -0.48, 0.32, 1, 0.7, -0.7, -0.4]], hit: [[4, 0.16, -0.56, 0.12, 1, 0.8, -0.6, -0.5], [11, 0.06, -0.4, 0.36, 0.7, 0.4, -1, 0], [19, ...GUARD]], end: 1, on: 0.7 },
  handO: { in: [g(-1), [-0.56, 0.04, 0.06, 0.68, 1, 0.7, -0.8, 0], [-0.32, 0.0, 0.1, 0.74, 1, 0.9, -0.6, 0], [-0.13, 0.02, -0.12, 0.62, 1, 0.8, -0.7, -0.1], [0, 0.06, -0.26, 0.46, 1, 0.7, -0.7, -0.2]], hit: [[5, 0.06, -0.3, 0.36, 1, 0.7, -0.8, -0.2], [12, 0.02, -0.16, 0.4, 0.8, 0.4, -1, 0], [21, ...GUARD]], end: 0.8, on: 0.5 },
  leg: { in: [[front ? -0.54 : -0.58, ...(front ? FRONT : BACK)], ...o.legs], hit: [[2.5, -0.02, 0.34, 0.94, 0.08, -0.9, -0.42], [6.5, 0.1, -0.05, 0.99, 0.06, -0.92, -0.39], ...(front ? HOME_F : HOME_B).map(([a, ...v]) => [a - 2.5, ...v])], miss: [[4, -0.05, 0.42, 0.9, 0.08, -0.92, -0.4], [8, 0.06, 0, 1, 0.04, -1, 0.05], [12, 0.14, -0.62, 0.77, 0.02, -0.98, 0.18], [18, 0.1, -0.9, 0.4, 0, -0.9, -0.4], [28, 0.16, -0.96, 0, 0.02, -0.78, -0.62]], end: 1.1, on: 0.4 } }; };

export const KICK: Partial<Record<S, Kick>> = {
  [S.RearLowKick]: round({ start: -35, load: -40, turn: 64, back: [20, 30], side: [10, 14], ext: 0.9, stand: 96, heel: 0.35, at: 0.74, ...LOW }),
  [S.CalfKick]: round({ far: 0.26, start: -35, load: -40, turn: 58, back: [18, 28], side: [10, 15], ext: 0.87, stand: 92, heel: 0.3, at: 0.95, ...LOW,
    legs: [[-0.34, 0.28, -0.94, 0.1, 0.08, -0.5, -0.86], [-0.17, 0.32, -0.8, 0.5, 0.46, -0.76, -0.46], [-0.065, 0.12, -0.68, 0.72, 0.6, -0.76, 0.26], [0, -0.06, -0.62, 0.78, 0.28, -0.7, 0.66]] }),
  [S.RearBodyKick]: round({ start: -35, load: -40, turn: 70, back: [32, 40], side: [12, 15], ext: 0.93, stand: 108, heel: 0.45, ...RIBS }),
  [S.RearHeadKick]: late(round({ start: -35, load: -42, turn: 72, back: [42, 54], side: [14, 15], ext: 0.97, stand: 118, heel: 0.6, at: 0.8, ...HEAD }), 0.8),
  // the front leg has its hip in front already: the back foot comes up and turns out, the hips open over it, and only then there is a turn to kick with
  [S.LeadLowKick]: round({ spare: 0.97, start: 34, load: 0, when: -0.52, turn: 54, back: [18, 24], side: [9, 13], ext: 0.9, stand: 84, heel: 0.3, at: 0.78, ...LOW, legs: [[-0.36, 0.36, -0.9, 0.24, 0.12, -0.5, -0.86], [-0.22, 0.36, -0.72, 0.6, 0.52, -0.66, -0.54], [-0.11, 0.16, -0.56, 0.81, 0.62, -0.7, 0.26], LOW.legs[3]] }),
  [S.LeadBodyKick]: round({ start: 34, load: -6, when: -0.52, turn: 68, back: [32, 40], side: [12, 15], ext: 0.93, stand: 104, heel: 0.45, ...RIBS, legs: [[-0.33, 0.44, -0.8, 0.4, 0.12, -0.42, -0.9], ...RIBS.legs.slice(1)] }),
  [S.LeadHeadKick]: late(round({ start: 34, load: -8, when: -0.54, turn: 70, back: [42, 54], side: [14, 15], ext: 0.97, stand: 114, heel: 0.6, at: 0.8, ...HEAD }), 0.84),
  // he shows a kick to the front, knee straight up, foot low, and when the hands go down after it the hips turn over and the shin comes round the top
  [S.QuestionMarkKick]: (() => { const k = late(round({ start: -35, load: -36, when: -0.7, turn: 74, back: [42, 54], side: [14, 15], ext: 0.97, stand: 118, heel: 0.6, at: 0.8, ...HEAD, legs: [[-0.42, 0.16, -0.62, 0.77, 0.02, -0.66, -0.75], [-0.27, 0.12, 0.05, 0.99, 0.06, -0.96, 0.26], [-0.16, 0.36, 0.44, 0.82, 0.7, -0.7, 0.14], [-0.07, 0.18, 0.62, 0.76, 0.9, 0.16, 0.4], [0, -0.04, 0.7, 0.71, 0.4, 0.66, 0.63]] }), 0.86); return { ...k, pel: { ...k.pel, in: [[-1, -35, 0, 0], [-0.62, -36, 0, 3], [-0.36, -6, 10, 6], [-0.22, 6, 20, 10], [-0.09, 48, 36, 12], [0, 74, 42, 14]] }, chest: { ...k.chest, in: [[-1, -24, -14, 0], [-0.55, -28, -8, 2], [-0.3, -14, 14, 8], [-0.1, 14, 44, 13], [0, 38, 54, 15]] } }; })(),
  // the feet change places first, and then it is a kick with the back leg
  [S.SwitchKick]: round({ start: 34, load: -28, when: -0.54, turn: 64, back: [30, 38], side: [12, 15], ext: 0.93, stand: 106, heel: 0.45, ...RIBS, swap: [-0.82, -0.52, 0.33, 0.13], step: [-0.98, -0.74, -0.02], off: -0.42, legs: [[-0.42, ...BACK], [-0.3, 0.42, -0.84, 0.3, 0.08, -0.36, -0.93], ...RIBS.legs.slice(1)] }),

  [S.RearTeep]: thrust({ start: -35, load: -38, turn: 14, back: [24, 30], ext: 0.94, stand: 40, heel: 0.3, legs: [[-0.34, 0.14, -0.6, 0.78, 0.02, -0.72, -0.69], [-0.16, 0.08, 0.26, 0.96, 0.02, -0.92, 0.38], [0, 0, 0.32, 0.95, 0, -0.02, 1]], hit: [[3, 0, 0.2, 0.98, 0, 0.12, 0.99], [5.5, 0.04, 0.22, 0.97, 0.02, -0.34, 0.94], [8.5, 0.1, 0.1, 0.99, 0.05, -0.96, 0.27]], miss: [[4, 0, 0.16, 0.98, 0, 0.12, 0.99], [8, 0.08, -0.1, 0.99, 0.04, -0.6, 0.8]] }),
  [S.LeadTeep]: thrust({ start: 34, load: 16, turn: 42, back: [22, 28], ext: 0.94, stand: 56, heel: 0.3, legs: [[-0.38, 0.12, -0.5, 0.86, 0.02, -0.8, -0.6], [-0.18, 0.08, 0.26, 0.96, 0.02, -0.92, 0.38], [0, 0, 0.32, 0.95, 0, -0.02, 1]], hit: [[3, 0, 0.2, 0.98, 0, 0.12, 0.99], [5.5, 0.04, 0.22, 0.97, 0.02, -0.34, 0.94], [8.5, 0.1, 0.1, 0.99, 0.05, -0.96, 0.27]], miss: [[4, 0, 0.16, 0.98, 0, 0.12, 0.99], [8, 0.08, -0.1, 0.99, 0.04, -0.6, 0.8]] }),
  [S.FrontKickHead]: thrust({ down: [19, 15], across: [0.44, 0.2, 15, 21, 10], start: -35, load: -40, turn: 18, back: [34, 46], ext: 0.97, stand: 50, heel: 0.6, push: 0.1, legs: [[-0.34, 0.14, -0.56, 0.82, 0.02, -0.76, -0.65], [-0.15, 0.08, 0.5, 0.86, 0.02, -0.86, 0.5], [0, 0, 0.78, 0.63, 0, 0.6, 0.8]], hit: [[2, 0, 0.76, 0.65, 0, 0.66, 0.75], [5, 0.05, 0.62, 0.78, 0.02, -0.16, 0.98], [8.5, 0.1, 0.25, 0.96, 0.05, -0.95, 0.3]], miss: [[4, 0, 0.84, 0.54, 0, 0.8, 0.6], [8, 0.06, 0.4, 0.92, 0.04, -0.2, 0.98]] }),

  [S.RearKnee]: drive({ start: -35, load: -40, turn: 26, legs: [[-0.34, 0.24, -0.8, 0.55, 0.04, -0.4, -0.92], [-0.13, 0.14, -0.12, 0.98, 0.05, -0.62, -0.78], [0, -0.02, 0.3, 0.95, 0.08, -0.86, -0.5]] }),
  [S.LeadKnee]: drive({ start: 34, load: 4, turn: 44, legs: [[-0.32, 0.22, -0.76, 0.6, 0.04, -0.46, -0.89], [-0.13, 0.14, -0.12, 0.98, 0.05, -0.62, -0.78], [0, -0.02, 0.3, 0.95, 0.08, -0.86, -0.5]] }),

  // straight out of a hip that has turned past him: the knee is folded across the body first, the heel goes in, and he lies away from it as far as the leg goes up
  [S.SideKick]: thrust({ tip: 'heel', start: -35, load: -36, turn: 84, back: [46, 54], ext: 0.95, stand: 132, heel: 0.35, push: 0.13, from: [0, 0, -1], across: [0.4, 0.05, 13, 20, -60], legs: [[-0.38, 0.12, -0.62, 0.77, -0.02, -0.72, -0.69], [-0.19, -0.42, 0.0, 0.9, 0.66, -0.68, -0.3], [-0.08, -0.26, 0.12, 0.95, 0.56, -0.12, 0.8], [0, -0.06, 0.17, 0.98, 0.2, 0.14, 0.97]], hit: [[2.5, 0.0, 0.14, 0.99, 0.1, 0.13, 0.98], [5.5, -0.16, 0.13, 0.97, 0.46, -0.12, 0.87], [9, -0.2, 0.0, 0.97, 0.55, -0.82, 0.1]], miss: [[4, 0.02, 0.1, 0.99, 0.02, 0.08, 0.99], [8, -0.1, -0.2, 0.97, 0.2, -0.6, 0.77]] }),
  // up outside him with a nearly straight leg, over the top, and the hips go in under it as the heel comes down
  [S.AxeKick]: (() => { const k = thrust({ tip: 'heel', start: 34, load: 10, turn: 34, back: [24, 22], ext: 0.95, stand: 60, heel: 0.6, push: 0.18, from: [0, 0.8, -0.6], legs: [[-0.42, 0.16, -0.5, 0.85, 0.12, -0.56, 0.82], [-0.27, 0.22, 0.42, 0.88, 0.2, 0.46, 0.87], [-0.13, 0.12, 0.88, 0.46, 0.1, 0.93, 0.35], [0, 0.0, 0.64, 0.77, 0.0, 0.52, 0.86]], hit: [[2.5, 0, 0.48, 0.88, 0, 0.32, 0.95], [8, 0.05, -0.02, 1, 0.02, -0.72, 0.69]], miss: [[4, 0, 0.2, 0.98, 0, -0.05, 1], [8, 0.02, -0.25, 0.97, 0, -0.5, 0.87]] }); return { ...k, leg: { ...k.leg, on: 0.8 }, pel: { ...k.pel, in: [[-1, 34, 0, 0], [-0.62, 10, -2, 3], [-0.4, 14, 14, 5], [-0.15, 26, 42, 6], [0, 34, 27, 6]] }, chest: { ...k.chest, in: [[-1, 24, -14, 0], [-0.6, 6, -14, 2], [-0.36, 4, 4, 4], [-0.14, 10, 32, 5], [0, 14, 20, 4]] } }; })(),
};

// ------------------------------------------------------------------------------------------------------------------ playing them
/** What the fighter lends to his kicks. */
export interface Host {
  rig: Rig; solver: BodySolver; g: Goals; feet: Feet; spot: StanceSpot; heel: number[]; vary: readonly number[]; tgt: Vec; kneeKick: readonly Vec[];
  /** Where his head can be hit, and where it is as he is posed now. */ head(o: Vec, v: FView): void; headAt(o: Vec): void; redraw(v: FView): void; course(): boolean; landOn(T: Vec, dir: Vec, zone: number, res: number, opp: CapsuleSet): void; passBy(T: Vec, dir: Vec, zone: number, opp: CapsuleSet, clear: number): void; steer(T: Vec, v: FView): void;
  kickFoot(tip: Kick['tip'], s: number, w: number): void; tip(o: Vec, tip: Kick['tip'], s: number, at: number): void;
}
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), U = new Float64Array(8), A = v3(), B = v3(), C = v3(), D = v3(), N = v3(), TH = v3(), SH = v3(), Q1 = q4(), Q2 = q4(), ID = q4(), OFF = v3(), FIX = q4();

/** Value of column `c` at `t` on a curve through the rows whose times are given by `T`, with the slopes at both ends. */
function curve(o: Float64Array, K: readonly Row[], T: (i: number) => number, t: number, first: ((c: number) => number) | null, last: ((c: number) => number) | null): void {
  const n = K.length; let i = 0; while (i < n - 2 && t >= T(i + 1)) i++; const a = K[i], b = K[Math.min(n - 1, i + 1)], ta = T(i), tb = T(Math.min(n - 1, i + 1)), h = tb - ta, u = h > 0 ? clampN((t - ta) / h, 0, 1) : 0, u2 = u * u, u3 = u2 * u;
  for (let c = 1; c < a.length; c++) {
    const s = (j: number): number => { if (j <= 0) return first ? first(c) : 0; if (j >= n - 1) return last ? last(c) : 0; const l = (K[j][c] - K[j - 1][c]) / Math.max(1e-6, T(j) - T(j - 1)), r = (K[j + 1][c] - K[j][c]) / Math.max(1e-6, T(j + 1) - T(j)); return l * r <= 0 ? 0 : (2 * l * r) / (l + r); };
    o[c - 1] = (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * s(i) + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * s(i + 1);
  }
}
/** How much of its way a stepping foot has done: it is off the canvas before it goes, and over its place before it is down on it. */ const there = (u: number): number => { const x = sat((u - 0.08) / 0.69); return x * x * (3 - 2 * x); };
/** How high it is meanwhile, 0..1: up quickly. */ const arc = (u: number): number => Math.sin(Math.PI * Math.pow(u, 0.65));
interface Ebb { p: Vec; pel: Quat; chest: Quat; t: number; span: number }
const ebbs = (): Ebb => ({ p: v3(), pel: q4(), chest: q4(), t: 9, span: 0.2 });
/** One flight of a foot: from where, and to where. */ interface Fly { id: number; x: number; y: number; z: number; yaw: number }

export class Kicker {
  constructor(private readonly h: Host) {}
  private k!: Kick; private s = 0; private S0 = 1; private past = 0; private slow = 1; private hit = false; private H = 0; private n = -1; private t0 = 0;
  /** Where the foot he stands on goes, and how far that is forward from where it stood. */ private readonly to = v3(); private step = 0; private readonly was = v3(); private readonly back = v3();
  private readonly fly: [Fly, Fly] = [{ id: -1, x: 0, y: 0, z: 0, yaw: 0 }, { id: -1, x: 0, y: 0, z: 0, yaw: 0 }]; /** 0..1 the leg goes where the kick has it, not where the canvas is */ private air = 0; private readonly shift = v3(); private readonly struck = v3(); private readonly toe = v3(); private readonly bP = v3(); private readonly bP2 = q4(); private readonly bC = q4(); private readonly goal = v3(); private goalYaw = 0; private bend = 0; private anew = false; /** What his chest leans further, back and aside, so that his head is where the simulation has it to be hit, degrees. */ private readonly lean = [0, 0];
  /** Time of a row in ticks from the press. */ private at(x: number): number { return x <= 0 ? this.S0 * (1 + x) : this.S0 + x * this.slow; }
  private read(w: Way, t: number): Float64Array {
    const S0 = this.S0, I = w.in, l = I.length - 1, end = (c: number): number => ((w.end ?? 1) * (I[l][c] - I[l - 1][c])) / Math.max(1e-6, S0 * (I[l][0] - I[l - 1][0])); if (t <= S0) { curve(U, I, (i) => this.at(I[i][0]), t, null, end); return U; }
    const K = [I[l], ...(this.hit || !w.miss ? w.hit : w.miss)], on = this.hit ? w.on ?? 0.6 : 1; curve(U, K, (i) => (i ? this.at(K[i][0]) : S0), t, (c) => on * end(c), null); return U;
  }
  /** Out, up, forward along the kick, in the world. */ private world(o: Vec, x: number, y: number, z: number): Vec { const c = Math.cos(this.H), n = Math.sin(this.H), e = this.s ? -1 : 1; return vset(o, e * x * c + z * n, y, -e * x * n + z * c); }
  /** The clock of this kick, and where it goes. */
  private begin(v: FView, k: Kick, s: number): void {
    const a = v.s.action, h = this.h, d = STRIKES[a.strike]; if (this.n !== v.s.stats.thrown || v.t < this.t0) { this.n = v.s.stats.thrown; this.anew = true; h.redraw(v); this.fly[0].id = this.fly[1].id = -1; this.shift.fill(0); this.step = NaN; const f = h.feet.f[1 - s]; vset(this.was, f.down || Number.isNaN(f.gx) ? f.x : f.x, 0, f.z); this.bend = 0; this.air = 0; this.lean[0] = this.lean[1] = 0; } this.t0 = v.t;
    this.k = k; this.s = s; this.S0 = Math.max(1, a.startup); this.past = v.t - this.S0; this.hit = a.resolved > 0 && a.resolved !== HitResult.Slipped; const whole = k.over[this.hit || !k.across ? 0 : 1], left = a.active + a.recovery + (a.resolved < 0 ? d.whiff * 1.23 : 0) - 1; this.slow = clampN(left / whole, 0.55, this.hit ? 1.05 : 1.12);
    const hx = v.tx - v.x, hz = v.tz - v.z; this.H = v.yaw + (hx * hx + hz * hz > 0.04 ? clampN(wrap(Math.atan2(hx, hz) - v.yaw), -0.6, 0.6) : 0) * (1 - smooth(6, 22, this.past));
  }

  /** The feet. The one he stands on steps and then stands, whatever the stick does; the one that kicks is off the canvas until it is put down again. True when nothing of him is on it. */
  feet(v: FView, k: Kick, s: number, dt: number, opp: CapsuleSet | undefined): boolean {
    this.begin(v, k, s); const h = this.h, F = h.feet, st = 1 - s, t = v.t, kk = h.rig.k, e = s ? -1 : 1, fo = this.read(k.foot, t), turn = fo[0] * R, heelS = fo[1], heelK = fo[2]; h.heel[st] = heelS; h.heel[s] = heelK; if (t <= this.at(k.step[1])) this.aim(v, opp);
    for (const f of F.f) if (!f.down && !f.held && !f.free && f.t < 0.35 * f.dur) f.lift = Math.max(f.lift, 0.055 * kk); /* a step he was in the middle of: picked up like the others */
    // --- the one he stands on
    { const f = F.f[st], q = this.fly[st], off = this.at(k.step[0]), on = this.at(k.step[1]), yaw = this.H - e * turn /* toes to the side away from the leg */, stepping = t >= off && t < on, over = this.past > 0 && this.hit ? this.at(k.down[0] + 1) : this.at(k.down[1] + (k.across && !this.hit ? 12 : 1)), end = v.s.action.startup + v.s.action.active + v.s.action.recovery;
      if (stepping) { if (q.id !== 0) this.leave(st, 0); const u = sat((t - off) / Math.max(1, on - off)), w = there(u), a = f.yaw; F.carry(st, mix(q.x, this.to[0], w), mix(q.y, 0, w) + (0.05 + 0.08 * Math.hypot(this.to[0] - q.x, this.to[2] - q.z)) * kk * arc(u), mix(q.z, this.to[2], w), a + clampN(wrap(yaw - a), -0.3, 0.3), dt); }
      else if (t >= over && t < end - 1 && this.past > 0 && this.air <= 0 && end - over > 9 /* else there is no time for it: the footwork fetches it */) { F.spot(st, v.x + v.vx * 0.1, v.z + v.vz * 0.1, v.yaw, h.spot, OFF); if (q.id === 1) { const w = 1 - smooth(0.25, 0.7, (t - over) / 14); OFF[0] = mix(this.back[0], OFF[0], w); OFF[2] = mix(this.back[2], OFF[2], w); } vcopy(this.back, OFF); const far = q.id === 1 ? Math.hypot(OFF[0] - q.x, OFF[2] - q.z) : Math.hypot(OFF[0] - f.x, OFF[2] - f.z), stop = Math.min(end - 1, over + 10 + 20 * far), g1 = h.spot.toeRear, g0 = h.spot.toeLead; if (q.id !== 1) this.leave(st, 1); if (t < stop) { const u = sat((t - over) / Math.max(1, stop - over)), w = there(u), to = v.yaw + (st === h.spot.lead ? g0 : g1) * (h.spot.lead ? -1 : 1); F.carry(st, mix(q.x, OFF[0], w), 0.06 * kk * arc(u), mix(q.z, OFF[2], w), q.yaw + wrap(to - q.yaw) * w, dt); } else if (f.held) F.put(st); }
      else { if (f.held) F.put(st); if (f.down && t > off && q.id !== 1) f.yaw += clampN(wrap(yaw - f.yaw), -0.38, 0.38); } }
    // --- the one that kicks
    { const f = F.f[s], q = this.fly[s], off = this.at(k.off), hit = this.hit || this.past <= 0, c = hit ? undefined : k.across, on = c ? this.at(c[2]) : this.at(k.down[hit ? 0 : 1]), sw = k.swap; this.air = 0;
      const ground = (x: number, z: number, yaw: number): void => { this.goal[0] = x; this.goal[2] = z; this.goalYaw = yaw; }, home = (left: number, /** it has nearly come down: there it is, whatever he does meanwhile */ sure = 0): void => { const y = F.spot(s, v.x + v.vx * left, v.z + v.vz * left, v.yaw, h.spot, OFF), w = sure > 0 ? 1 - smooth(0.25, 0.7, sure) : 1; ground(mix(this.goal[0], OFF[0], w), mix(this.goal[2], OFF[2], w), this.goalYaw + wrap(y - this.goalYaw) * w); };
      if (sw && t >= this.at(sw[0]) && t < this.at(sw[1])) { if (q.id !== 0) this.leave(s, 0); const a = this.at(sw[0]), u = sat((t - a) / Math.max(1, this.at(sw[1]) - a)), w = there(u); this.world(OFF, sw[3] * kk, 0, -sw[2] * kk); vadd(OFF, OFF, this.to); F.carry(s, mix(q.x, OFF[0], w), 0.09 * kk * arc(u), mix(q.z, OFF[2], w), q.yaw + wrap(this.H + e * 0.7 - q.yaw) * w, dt); }
      else if (t >= off && t < on) {
        if (q.id !== 1) this.leave(s, 1); { const n = c ? (k.tip === 'heel' ? 13 : k.tip === 'ball' ? 11 : 10) : STRIKES[v.s.action.strike].zone === Zone.Legs ? 16 : k.tip === 'shin' ? 15 : 14; this.set = sat((t - on + n) / n); } if (c) { this.world(OFF, c[1] * kk, 0, c[0] * kk); const g2 = F.f[st]; this.clear(OFF, g2.x, g2.z); ground(g2.x + OFF[0], g2.z + OFF[2], this.H - e * c[4] * R); } else home(Math.min(0.2, (on - t) / 60), this.set); F.carry(s, f.x, f.y, f.z, f.yaw, dt);
        this.air = 1; this.lift = smooth(-0.5, Math.min(6, 0.45 * (this.S0 - off) + 1), t - off); }
      else if (c && t >= this.at(c[3]) && t < this.at(c[3]) + 13) { if (q.id !== 2) this.leave(s, 2); home(0.1, (t - this.at(c[3])) / 13); const u = sat((t - this.at(c[3])) / 13), w = there(u); F.carry(s, mix(q.x, this.goal[0], w), (0.05 + 0.08 * Math.hypot(this.goal[0] - q.x, this.goal[2] - q.z)) * kk * arc(u), mix(q.z, this.goal[2], w), q.yaw + wrap(this.goalYaw - q.yaw) * w, dt); }
      else if (f.held) F.put(s); }
    return !F.f[0].down && !F.f[1].down && !!k.swap;
  }
  private leave(i: number, id: number): void { const f = this.h.feet.f[i], q = this.fly[i], P = this.h.solver.pose.P, l = this.h.rig.leg[i]; if (i === this.s && id === 1) { vsub(this.th0, P[l.mid], P[l.root]); norm(this.th0); vsub(this.sh0, P[l.end], P[l.mid]); norm(this.sh0); } q.id = id; q.x = f.x; q.y = f.y; q.z = f.z; q.yaw = f.yaw; }

  /** Where the ankle of the foot he stands on is, for a ball at (x, z). */ private ankle(o: Vec, x: number, z: number, yaw: number, heel: number): Vec { const r = this.h.rig, a = r.leg[1 - this.s].end * 3, t = r.id[this.s ? 'toeL' : 'toeR'] * 3, T = r.rest; qeuler(Q1, yaw, heel * 0.95, 0); vset(o, T[a] - T[t], T[a + 1] - T[t + 1], T[a + 2] - T[t + 2]); qrot(o, Q1, o); o[0] += x; o[1] += T[t + 1]; o[2] += z; return o; }
  /** Hips and chest as written for tick `t`, over a standing foot whose ball is at `ball`. `full`: nothing of his stance is left in it. */
  private body(t: number, ball: { x: number; z: number }, full: boolean): void {
    const h = this.h, g = h.g, k = this.k, kk = h.rig.k, e = this.s ? 1 : -1, V = h.vary, end = this.at(k.over[this.hit || !k.across ? 0 : 1]), w = full ? 1 : smooth(0, 0.34 * this.S0, t) * (1 - smooth(end - 15, end - 1, t));
    const put = (q: Quat, yaw: number, back: number, side: number): void => { const c = Math.cos(this.H), n = Math.sin(this.H); qaxis(Q1, 0, 1, 0, this.H + e * yaw * R); qaxis(Q2, c, 0, -n, -back * R); qmul(Q1, Q2, Q1); qaxis(Q2, n, 0, c, -e * side * R); qmul(Q1, Q2, Q1); qslerp(q, q, Q1, w); };
    let r = this.read(k.pel, t); put(g.pelvisQ, r[0] + 2.5 * V[0], r[1] * (1 + 0.08 * V[1]), r[2]); r = this.read(k.chest, t); const by = full ? 1 : smooth(0.2, 0.8, t / this.S0) * (1 - smooth(8, 20, this.past)); put(g.chestQ, r[0] + 3 * V[2], r[1] + 2.5 * V[1] + this.lean[0] * by, r[2] + 2 * V[3] + this.lean[1] * by); g.d[HUNCH] *= 1 - 0.5 * w;
    const foot = this.read(k.foot, t), yaw = this.H + e * foot[0] * R, heel = foot[1]; r = this.read(k.hips, t); const over = full ? 1 : r[0], ext = r[3], sx = full ? 0 : this.shift[0], sz = full ? 0 : this.shift[2]; this.world(B, r[2] * kk, 0, r[1] * kk); const P = g.pelvis; B[0] += ball.x + sx; B[2] += ball.z + sz; P[0] += (B[0] - P[0]) * over; P[2] += (B[2] - P[2]) * over;
    this.stand(ball, yaw, heel, ext, full ? 1 : w * smooth(0, 0.8, r[0]));
  }
  /** As high as the leg he stands on is long, with his hips where they are going (B). */
  private stand(ball: { x: number; z: number }, yaw: number, heel: number, ext: number, w: number): void { const r = this.h.rig, P = this.h.g.pelvis, i = r.leg[1 - this.s].root * 3; this.ankle(A, ball.x, ball.z, yaw, heel); vset(C, r.rest[i] - r.rest[0], r.rest[i + 1] - r.rest[1], r.rest[i + 2] - r.rest[2]); qrot(C, this.h.g.pelvisQ, C); const dx = B[0] + C[0] - A[0], dz = B[2] + C[2] - A[2], L = r.legLen * Math.min(0.99, ext), y = A[1] + Math.sqrt(Math.max(0.2, L * L - dx * dx - dz * dz)) - C[1]; P[1] += (y - P[1]) * w; }

  /** A foot that comes down after a miss comes down beside the other man's feet, not on them: `o` from (x, z) moved out of the way. */
  private clear(o: Vec, x: number, z: number): void {
    const b = this.foe?.by; if (!b) return; const r = 0.27 * this.h.rig.k; for (const f of [b.shinL, b.shinR]) { const dx = x + o[0] - f.b[0], dz = z + o[2] - f.b[2], d = Math.hypot(dx, dz), m = Math.max(0, r - d) / Math.max(0.05, d); if (f.b[1] < 0.35) { o[0] += dx * m; o[2] += dz * m; } }
  }
  private foe: CapsuleSet | undefined; /** Where on the shin it lands (0 knee, 1 ankle). */ private on = 0.68;
  /** 0..1 each foot has to be exactly where the kick has it: stepping, and as it leaves the canvas. */ readonly sure = [0, 0];
  /** Seconds since the last kick. */ private idle = 9;
  private readonly b0 = new Float64Array(72);
  /** What he kicks at, and how his foot and hips have to stand for this leg to get there. */
  private aim(v: FView, opp: CapsuleSet | undefined): void {
    const h = this.h, g = h.g, S = h.solver, P = S.pose, k = this.k, l = h.rig.leg[this.s], kk = h.rig.k, a = v.s.action, st = h.feet.f[1 - this.s], fixed = v.t >= this.at(k.step[1]); this.b0.set(g.d); const hit = this.hit; this.hit = false;
    this.foe = opp; if (Number.isNaN(this.step)) { this.step = 0.15 * kk; this.on = k.at ?? 0.68; } const wide = -k.step[2] * kk * (1 + 0.2 * h.vary[4]);
    for (let it = 0; it < (fixed ? 1 : 3); it++) {
      if (!fixed) { this.world(this.to, wide, 0, this.step); vadd(this.to, this.to, this.was); } g.d.set(this.b0); const ball = fixed ? st : { x: this.to[0], z: this.to[2] }; this.body(this.S0, ball, true); S.trunk(g); P.fk(l.root); const root = P.P[l.root];
      const zone = STRIKES[a.strike].zone, rad = zone === Zone.Head ? 0.085 : zone === Zone.Body ? 0.12 : 0.075, T = vset(D, v.tx, v.ty, v.tz); this.world(N, k.from[0], k.from[1], k.from[2]); norm(N); vmad(T, T, N, rad * kk); vmad(N, N, N, -2); if (opp) { /* how far he is out of reach: v.tx goes as far as the simulation lets it */ const c = (zone === Zone.Head ? opp.by.head : opp.by.chest).a, to = Math.hypot(v.tx - v.x, v.tz - v.z), edge = zone === Zone.Head ? 0.15 : k.tip === 'shin' ? 0.18 : 0.27, far = zone === Zone.Legs ? (fixed ? 1 : 0.2) * smooth(1, 1.4, to / kk) : smooth(edge - 0.01, edge + 0.05, Math.hypot(c[0] - v.x, c[2] - v.z) - to);
        if (h.course() && (fixed || far < 0.7 || zone === Zone.Legs)) h.landOn(T, N, zone, a.resolved, opp); else { h.passBy(T, N, zone, opp, (k.tip === 'shin' ? 0.12 : 0.1) * kk); /* it goes by in front of him, toes and all, and he does not step after it */ const x = T[0] - root[0], z = T[2] - root[2], m = ((k.tip === 'shin' ? 0.32 : 0.2) * kk * far) / Math.max(1e-6, Math.hypot(x, z)); T[0] -= x * m; T[2] -= z * m; } } if (it === 0) h.steer(T, v); vcopy(h.tgt, T);
      // as far as this leg goes with the knee bent as it is written
      this.legs(this.S0); const q = k.tip === 'shin' ? this.on : 1; for (let i = 0; i < 3; i++) C[i] = TH[i] * l.a + (k.tip === 'knee' ? TH[i] * 0.055 * kk : SH[i] * (q * l.b + (k.tip === 'shin' ? 0 : 0.1 * kk))); const r = len(C) * (k.spare ?? 1), dy = T[1] - root[1], need = Math.sqrt(Math.max(0.09 * r * r, r * r - dy * dy)), flat = Math.hypot(T[0] - root[0], T[2] - root[2]), miss = flat - need;
      if (!fixed) { this.step = clampN(this.step + miss, (k.tip === 'knee' || k.tip === 'shin' ? -0.24 : -0.12) * kk, (k.far ?? 0.6) * kk); continue; } const m = clampN(miss, k.tip === 'knee' || !h.course() ? -0.32 : k.tip === 'shin' ? -0.2 : -0.14, k.tip === 'shin' ? 0.32 : 0.24) / Math.max(1e-6, flat); this.shift[0] = (T[0] - root[0]) * m; this.shift[2] = (T[2] - root[2]) * m; this.bend = clampN((miss - m * flat) / 0.3, -0.5, 0.5); /* too near for the end of the shin: it lands higher up, below the knee */ /* too far for the hips to bring it: lower down, by the ankle, before the leg is stretched for it */ if (k.tip === 'shin' && v.t < this.S0 - 2) { const at = k.at ?? 0.68, left = miss - Math.min(m * flat, 0.16); this.on = left > 0.01 || this.on > at + 0.01 ? clampN(this.on + clampN((0.8 * left) / l.b, -0.1, 0.1), at, Math.max(at, 0.96)) : this.on + clampN(at + clampN((left + 0.1) / l.b, -0.5, 0) - this.on, -0.1, 0.1); }
    }
    { // his head, where it will be when it lands, against where it can be hit
      h.head(A, v); h.headAt(C); vsub(C, C, A); const c = Math.cos(this.H), n = Math.sin(this.H), e = this.s ? -1 : 1, on = C[0] * n + C[2] * c, out = e * (C[0] * c - C[2] * n), L = 0.0095 * kk; this.lean[0] = clampN(this.lean[0] + (0.5 * on) / L, -8, 8); this.lean[1] = clampN(this.lean[1] - (0.5 * out) / L, -14, 6); }
    g.d.set(this.b0); this.hit = hit;
  }
  /** Thigh and shin as written for tick `t`, in the world. */
  private legs(t: number): void { const r = this.read(this.k.leg, t); this.world(TH, r[0], r[1], r[2]); this.world(SH, r[3], r[4], r[5]); norm(TH); norm(SH); }

  /** Where a kick had hips and chest, seen from his stance, and how long ago (s). Broken off in the middle, or gone on from with the next blow, he stands on one leg with his hips over it: they come back as the foot does, not at a stroke. */
  private readonly gone = ebbs(); /** the same of the one before */ private readonly old = ebbs(); private readonly raw = ebbs();
  private back1(o: Ebb, dt: number): void { if (o.t >= o.span) return; const g = this.h.g; o.t += dt; const w = 1 - smooth(0, 1, o.t / o.span); vmad(g.pelvis, g.pelvis, o.p, w); qslerp(Q1, ID, o.pel, w); qmul(Q2, Q1, g.pelvisQ); qcopy(g.pelvisQ, Q2); qslerp(Q1, ID, o.chest, w); qmul(Q2, Q1, g.chestQ); qcopy(g.chestQ, Q2); }
  /** He is doing something else by now. */ ebb(dt: number): void { this.idle += dt; if (this.idle < 0.5) for (const f of this.h.feet.f) if (!f.down && !f.held && !f.free && f.t < 0.03) f.lift = Math.max(f.lift, 0.06 * this.h.rig.k); /* he picks his feet up again after it, he does not skim */ if (this.gone.t === 0) for (const f of this.h.feet.f) if (!f.down && !f.held && f.free && f.t < 0.03) f.dur = Math.min(f.dur, 0.05 + 0.9 * f.y); /* a foot that has hardly left the canvas is down again at once */ this.back1(this.gone, dt); }
  hips(v: FView, opp: CapsuleSet | undefined, dt: number): void {
    this.idle = 0; const g = this.h.g, b = this.raw, o = this.gone, was = this.old; if (this.anew) { this.anew = false; vcopy(was.p, o.p); qcopy(was.pel, o.pel); qcopy(was.chest, o.chest); was.t = o.t; was.span = o.span; } vcopy(b.p, g.pelvis); qcopy(b.pel, g.pelvisQ); qcopy(b.chest, g.chestQ); this.back1(was, dt); this.pose(v, opp);
    vsub(o.p, g.pelvis, b.p); qconj(Q1, b.pel); qmul(o.pel, g.pelvisQ, Q1); qconj(Q1, b.chest); qmul(o.chest, g.chestQ, Q1); o.t = 0; o.span = 0.16 + 0.6 * Math.min(0.5, Math.hypot(o.p[0], o.p[2])) + 0.12 * Math.min(2, 2 * Math.acos(Math.min(1, Math.abs(o.pel[3]))));
  }
  private pose(v: FView, opp: CapsuleSet | undefined): void {
    const st = this.h.feet.f[1 - this.s], t = v.t; if (this.past <= (this.hit ? 0 : 2)) { if (t > this.at(this.k.step[1])) this.aim(v, opp); }
    this.body(t, t < this.at(this.k.step[1]) ? { x: this.to[0], z: this.to[2] } : st, false);
  }
  /** The leg that kicks, the arms, and where it lands. */
  limbs(v: FView, opp: CapsuleSet | undefined): void {
    const h = this.h, g = h.g, S = h.solver, P = S.pose, R0 = h.rig, k = this.k, s = this.s, l = R0.leg[s], limb = FL + s, d = g.d, t = v.t, S0 = this.S0, T = h.tgt, V = h.vary; S.loose[limb] = this.air > 0.3 && (t < S0 + 10 || !this.hit && this.set < 0.8); /* a leg that goes on past him is still being thrown */ for (let i = 0; i < 2; i++) { const own = h.feet.f[i].held && (i !== s || this.air <= 0); if (own) S.loose[FL + i] = true; this.sure[i] = own || h.feet.f[i].down ? 1 : i === s && this.air > 0 ? Math.max(1 - smooth(1, 5, t - this.at(k.off)), smooth(0.2, 0.7, this.set)) : 0; } /* a step within a kick is part of the kick: it comes off the canvas at once, and is down when it is due */ S.trunk(g); for (let i = 0; i < 2; i++) P.fk(R0.leg[i].root);
    for (let i = 0; i < 2; i++) { const f = h.feet.f[i], L = FL + i; vcopy(g.pos[L], f.ankle); qcopy(g.q[L], f.q); d[lo(L) + L_QW] = 1; vset(g.pole[L], Math.sin(f.yaw), 0, Math.cos(f.yaw)); vmad(g.pole[L], g.pole[L], h.kneeKick[i], 1); }
    // the arms
    for (let i = 0; i < 2; i++) { const r = this.read(i === s ? k.handS : k.handO, t), sd = i ? -1 : 1, L = R0.armLen, w = r[3]; vset(A, sd * (r[0] + 0.04 * V[i]) * L, (r[1] + 0.03 * V[2 + i]) * L, r[2] * L); vset(B, sd * r[4], r[5], r[6]); let q = g.chestQ; if (i === s && !k.hang) { vset(C, 0, 0, 1); qrot(C, q, C); qslerp(Q2, q, qaxis(Q1, 0, 1, 0, Math.atan2(C[0], C[2])), 0.8); q = Q2; } /* an arm that swings hangs from the shoulder, however far the chest lies over */ qrot(A, q, A); qrot(B, q, B); norm(B); vadd(A, A, P.P[R0.arm[i].root]); vlerp(g.pos[i], g.pos[i], A, w); vlerp(g.pole[i], g.pole[i], B, w); norm(g.pole[i]); if (i === s) { d[lo(i) + L_QW] *= 1 - 0.7 * w; if (!k.hang) { d[CLAV + i * 2] = mix(d[CLAV + i * 2], -0.05, w); d[CLAV + i * 2 + 1] = mix(d[CLAV + i * 2 + 1], -0.16, w); } } }
    if (this.air > 0) {
      const root = P.P[l.root], near = smooth(0.62, 1, t / S0) * (this.hit ? 1 - smooth(2, 8, this.past) : 1 - smooth(1, 7, this.past)); 
      // the whole leg turned so that it points at him, and the knee a little more or less bent than written
      this.legs(S0); const q = k.tip === 'shin' ? this.on : 1; for (let i = 0; i < 3; i++) C[i] = TH[i] * l.a + (k.tip === 'knee' ? 0 : SH[i] * q * l.b); norm(C); vsub(D, T, root); if (this.past > 0) vcopy(D, this.dir); else { norm(D); vcopy(this.dir, D); } qarc(FIX, C, D); { const a = 2 * Math.acos(clampN(FIX[3], -1, 1)); qslerp(FIX, ID, FIX, near * Math.min(1, 0.6 / Math.max(0.01, a))); }
      this.legs(t); qrot(TH, FIX, TH); qrot(SH, FIX, SH); if (this.lift < 1) { vlerp(TH, this.th0, TH, this.lift); vlerp(SH, this.sh0, SH, this.lift); norm(TH); norm(SH); } if (this.bend && k.tip !== 'knee') { const f = Math.acos(clampN(dot(TH, SH), -1, 1)), to = Math.max(k.tip === 'shin' ? 0.52 : 0.12, f - this.bend * near); vcopy(B, SH); if (perp(B, TH) > 0.01) for (let i = 0; i < 3; i++) SH[i] = TH[i] * Math.cos(to) + B[i] * Math.sin(to); }
      const pole = B; vcopy(pole, SH); perp(pole, TH); for (let i = 0; i < 3; i++) { A[i] = root[i] + TH[i] * l.a + SH[i] * l.b; pole[i] *= -1; }
      vsub(C, A, root); norm(C); perp(pole, C); { const u = t - this.at(k.off), low = R0.ankleH + (0.07 + 0.1 * smooth(-0.5, 3, u) * (1 - smooth(5, 9, u))) * R0.k - A[1]; if (t < S0 - 2 && u < 9 && low > 0) A[1] += low; } /* the heel is pulled up behind him: nothing drags */ const land = this.set; vcopy(g.pos[limb], A); vcopy(g.pole[limb], pole); if (land > 0) { this.lay(OFF, this.goal[0], this.goal[2], this.goalYaw, Q2); const past = !this.hit && this.past > 0, w = smooth(0, past ? 0.68 : 0.8, land), y = past ? land * land * land * land : land * land; /* over its place before it is down on it */ g.pos[limb][0] = mix(A[0], OFF[0], w); g.pos[limb][2] = mix(A[2], OFF[2], w); g.pos[limb][1] = Math.max(mix(A[1], OFF[1], y), OFF[1] + 0.15 * R0.k * (1 - smooth(0.5, 1, land))); vset(B, Math.sin(this.goalYaw), 0, Math.cos(this.goalYaw)); vlerp(g.pole[limb], pole, B, w); qcopy(g.q[limb], Q2); } norm(g.pole[limb]);
      const out = 1 - smooth(0.1, 0.7, land); S.leg(g, s, undefined); h.kickFoot(k.tip, s, out); if (k.tip === 'ball') d[TOE + s] = 0.5 * out; S.leg(g, s, undefined); { const toe = P.P[R0.id[s ? 'toeR' : 'toeL']], u = t - this.at(k.off), stay = 1 - smooth(0.5, 4, u), low = R0.rest[R0.id.toeL * 3 + 1] + 0.05 * R0.k * smooth(-1, 1.6, u) * (1 - smooth(0.62, 1, land)) - toe[1]; if (low > 0.002 || stay > 0) { if (low > 0.002) g.pos[limb][1] += low; g.pos[limb][0] += (this.fly[s].x - toe[0]) * stay; g.pos[limb][2] += (this.fly[s].z - toe[2]) * stay; S.leg(g, s, undefined); } } /* off the canvas, not along it, with the toes too */
      // on the skin, exactly, in the tick in which it counts; stopped by it afterwards while the hips still come
      const w = t < S0 ? smooth(S0 - 1.5, S0, t) : this.hit ? 1 - smooth(1, 4, this.past) : 1 - smooth(0, 2, this.past); if (w > 0.001 && k.tip !== 'knee' /* that is there when the thigh points at him */) { if (this.past <= 0) vcopy(this.struck, T); else vcopy(T, this.struck); for (let it = 0; it < 4; it++) { h.tip(A, k.tip, s, q); vsub(B, T, A); const m = len(B); if (m < 0.004) break; vmad(g.pos[limb], g.pos[limb], B, it ? w : w * Math.min(1, 0.25 / m)); if (k.tip === 'shin') { vsub(C, g.pos[limb], root); const most = Math.sqrt(l.a * l.a + l.b * l.b + 2 * l.a * l.b * Math.cos(0.52)), far = len(C); if (far > most) vmad(g.pos[limb], root, C, most / far); } /* never on a straight knee */ S.leg(g, s, undefined); h.kickFoot(k.tip, s, out); S.leg(g, s, undefined); if (w < 0.98) break; } }
    }
    S.limbs(g, opp, this.air > 0 ? limb : -1); const f = h.feet.f[s], p = P.P[R0.id[s ? 'toeR' : 'toeL']]; if (this.air > 0.03) { f.vx = (p[0] - this.toe[0]) * 60; f.vy = (p[1] - this.toe[1]) * 60; f.vz = (p[2] - this.toe[2]) * 60; f.x = p[0]; f.z = p[2]; f.y = Math.max(0, p[1] - R0.rest[R0.id.toeL * 3 + 1]); qcopy(f.from, P.W[l.end]); } vcopy(this.toe, p);
  }
  private readonly dir = v3(); /** The leg as it stood when it left the canvas. */ private readonly th0 = v3(); private readonly sh0 = v3(); private lift = 0; private set = 0;
  /** Ankle and turn of the kicking foot when it is put down with its ball at (x, z). */ private lay(o: Vec, x: number, z: number, yaw: number, q: Quat): void { const r = this.h.rig, s = this.s, a = r.leg[s].end * 3, t = r.id[s ? 'toeR' : 'toeL'] * 3, T = r.rest; qeuler(q, yaw, 0.3, 0); vset(o, T[a] - T[t], T[a + 1] - T[t + 1], T[a + 2] - T[t + 2]); qrot(o, q, o); o[0] += x; o[1] += T[t + 1]; o[2] += z; }
  // ---------------------------------------------------------------------------------------------- a kick stopped with the shin
  /** All of him goes onto the back leg, he comes up on the ball of it, the hip of the leg that is lifted opens and rises, and the ribs on that side come down to it: elbow to knee, nothing open between them. `w` how far it is up. */
  brace(v: FView, lead: number, w: number): void {
    const g = this.h.g, k = this.h.rig.k, sf = this.h.feet.f[1 - lead], e = lead ? -1 : 1, a = v.s.action, c = Math.cos(v.yaw), n = Math.sin(v.yaw), end = a.startup + a.active + a.recovery, r = v.s.react, hit = r.result === HitResult.Checked && r.t < 20 ? (1 - Math.exp(-r.t / 1.5)) * Math.exp(-r.t / 6) : 0, down = Math.sin(Math.PI * sat((v.t - end + 7) / 9));
    g.pelvis[0] += (sf.x + 0.05 * n * k - g.pelvis[0]) * 0.8 * w; g.pelvis[2] += (sf.z + 0.05 * c * k - g.pelvis[2]) * 0.8 * w; g.pelvis[1] += (0.06 * w - 0.03 * down) * k; g.pelvis[0] -= n * 0.05 * hit * k; g.pelvis[2] -= c * 0.05 * hit * k;
    const turn = (q: Quat, yaw: number, back: number, up: number): void => { qaxis(Q1, 0, 1, 0, e * yaw * w); qmul(Q2, Q1, q); qaxis(Q1, c, 0, -n, -back * w); qmul(q, Q1, Q2); qaxis(Q1, n, 0, c, e * up * w); qmul(Q2, Q1, q); qcopy(q, Q2); }; turn(g.pelvisQ, 0.28, 0.16 + 0.08 * hit, 0.2); turn(g.chestQ, 0.16, -0.06 + 0.12 * hit, -0.2);
  }
  /** Knee out and up to the elbow, the shin upright in front of it and turned out, toes pulled up so that it is hard. What hits it drives it back into him a little. */
  shield(v: FView, lead: number, w: number): void {
    const h = this.h, g = h.g, k = h.rig.k, l = FL + lead, sd = lead ? -1 : 1, r = v.s.react, hit = r.result === HitResult.Checked && r.t < 20 ? (1 - Math.exp(-r.t / 1.2)) * Math.exp(-r.t / 5) : 0; qaxis(Q1, 0, 1, 0, v.yaw);
    vset(A, sd * (0.29 - 0.05 * hit), 0, 0.33 - 0.12 * hit); qrot(A, Q1, A); vset(B, g.pelvis[0] + A[0] * k, (0.44 + 0.03 * hit) * k, g.pelvis[2] + A[2] * k); vlerp(g.pos[l], h.feet.f[lead].ankle, B, w);
    vset(A, sd * 0.7, 0.7, 0.75); qrot(A, Q1, A); vlerp(g.pole[l], g.pole[l], A, w); qeuler(Q2, v.yaw + sd * 0.5, -0.3, 0); qslerp(g.q[l], g.q[l], Q2, w);
    vset(A, sd * 0.05, -0.2, 0.0); qrot(A, Q1, A); vmad(g.pos[lead], g.pos[lead], A, w * k); vset(A, sd * 0.35, -1, 0.1); qrot(A, Q1, A); vlerp(g.pole[lead], g.pole[lead], A, 0.8 * w); norm(g.pole[lead]);
  }
  /** How far it was from where it should have landed. */ error(s: number): number { this.h.tip(A, this.k.tip, s, this.on); return dist(A, this.h.tgt); }
}
const NONE_: Omit<Feat, 'kick'> = { way: 0, lead: [], rear: [] };
export const KICKS: Partial<Record<S, Feat>> = Object.fromEntries(Object.entries(KICK).map(([i, kick]) => [i, { ...NONE_, kick: heavy(kick) }]));
