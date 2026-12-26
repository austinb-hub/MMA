/**
 * Techniques of the whole body: he leaves his feet, or goes right round. A punch or a kick is a limb thrown by a man who stands; these are not, so they
 * are written down for all of him: hips, trunk, head, both legs, both arms and where his feet stand meanwhile.
 *
 * Jumps are thrown, not lifted: he steps, sinks, pushes off, and from the tick in which his foot leaves the canvas his hips are in free fall until one
 * is down again. Turns go through him the way they do through a person (CMU 78_17, 141_06, 75_08): the foot is set across, hips and shoulders wind
 * against it, the head is round first and finds its man, and the limb comes last, while everything else is still turning. Nothing stops when it lands.
 *
 * Times: below 0 a share of the time until the blow lands (-1 = pressed), above 0 ticks after it. Everything is written for the left foot in front;
 * out = to the limb's own side, up, forward. Turns are radians in the direction of the technique (`way`), 2 pi and he looks at his man again.
 */
import { StrikeId as S } from '../../shared/ids';
import type { Kick } from './kick';
type Keys<_N extends number> = readonly (readonly [at: number, ...v: number[]])[] ;
/** One time off the canvas for a foot. `to`: his place in the stance, a spot (out, forward from the middle of the stance, metres), or round the other foot by an angle at a share of the stance's length. `air`: the leg follows `leg`, else it skims. `down` counted from the landing when he jumps. */
export interface Flight { off: number; on: number; to: 'home' | { spot: [number, number] } | { round: number; r: number }; air?: boolean; lift?: number }
export interface Feat {
  /** One leg thrown by a man who stands on the other: kick.ts plays it. */ kick?: Kick;
  /** 1 turns to the striking rear hand's side (backwards), 0 does not turn */ way: number;
  jump?: { /** he leaves the canvas, metres a second upwards */ at: number; v: number; dip: number };
  /** Turn of hips, chest and head. */ pel?: Keys<1>; chest?: Keys<1>; head?: Keys<1>;
  /** Forward (+) and side tilt of hips and chest as seen from himself; twist of the chest for jumps (turn towards the striking side's front +). */ bend?: Keys<4>; /** Tilt of hips and chest away from his man, wherever he faces. */ away?: Keys<2>;
  /** Hips: up, forward (metres), and how far they are over the standing foot 0..1. */ hips?: Keys<3>;
  /** Feet: turn of front and back foot, radians. */ foot?: Keys<2>; lead: Flight[]; rear: Flight[]; /** heel off, front and back */ heel?: Keys<2>;
  /** Legs in the air, seen from the turning hips, in leg lengths from the hip joint: out, up, forward, then where the kneecap points. */ legL?: Keys<6>; legR?: Keys<6>;
  /** Hands seen from the chest, in arm lengths from the shoulder, how much of it (0 = his guard), elbow direction. */ handS?: Keys<7>; handO?: Keys<7>;
  /** Shin or forearm at the moment it lands, for knees and elbows, seen from hips or chest. */ fold?: readonly [number, number, number];
}
const TAU = 2 * Math.PI, UP: [number, number, number] = [0, 0.25, 1];
const turnKick = (over: Partial<Feat>): Feat => ({
  way: 1,
  pel: [[-1, 0], [-0.74, 0.2], [-0.5, 1], [-0.25, 2.5], [0, 4.25], [4, 5], [10, 5.8], [17, TAU]], chest: [[-1, -0.05], [-0.8, -0.14], [-0.68, 0.1], [-0.48, 1.15], [-0.25, 2.8], [0, 4.2], [4, 4.8], [10, 5.65], [17, TAU]], head: [[-1, 0], [-0.7, 0.2], [-0.48, 1.9], [-0.27, 4.2], [0, 5.35], [6, 5.8], [13, TAU]],
  away: [[-1, 0, 0], [-0.45, 0, 0], [-0.2, 0.4, 0.45], [0, 0.8, 0.92], [6, 0.62, 0.75], [13, 0.15, 0.22], [20, 0, 0]], bend: [[-1, 0, 0, 0, 0], [-0.7, 0.04, 0, 0.16, 0], [-0.35, 0, 0, 0.12, 0], [0, 0, 0, 0, 0], [20, 0, 0, 0, 0]],
  hips: [[-1, 0, 0, 0], [-0.7, -0.06, 0.05, 0.4], [-0.4, -0.05, 0, 0.8], [0, 0.02, 0.02, 0.85], [8, -0.02, 0, 0.75], [16, -0.05, 0, 0.3], [22, 0, 0, 0]],
  foot: [[-1, 0, 0], [-0.74, 0.7, 0], [-0.4, 2, 0.6], [0, 3.9, 4], [6, 4.8, 5], [14, 5.9, TAU], [20, TAU, TAU]], heel: [[-1, 0, 0.3], [-0.5, 0.45, 0.8], [0, 0.35, 0], [12, 0.4, 0.4], [20, 0, 0.3]],
  lead: [{ off: -0.97, on: -0.7, to: { spot: [-0.05, 0.24] } }], rear: [{ off: -0.5, on: 18, to: 'home', air: true }],
  legR: [[-0.55, 0.1, -0.86, -0.1, ...UP], [-0.3, 0.22, -0.5, 0.12, 0.3, 0.3, 1], [-0.13, 0.6, -0.1, 0.05, 0.3, 0.2, 1], [0, 0.82, 0.3, -0.42, 0.45, 0.1, 0.9], [3, 0.6, 0.26, -0.7, 0.75, -0.1, 0.6], [7, 0.4, -0.3, -0.36, 0.6, 0, 0.8], [13, 0.15, -0.82, -0.05, 0.2, 0.1, 1], [18, 0.1, -0.9, 0, 0.2, 0, 1]],
  handS: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.5, 0.02, -0.28, 0.36, 0.8, 0.4, -1, 0], [-0.2, 0.2, -0.66, 0.2, 1, 0.8, -0.5, -0.1], [0, 0.34, -0.9, 0.04, 1, 0.9, -0.2, 0.1], [8, 0.3, -0.7, 0.16, 0.8, 0.7, -0.6, 0], [18, 0, -0.3, 0.4, 0, 0.3, -1, 0]], handO: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.5, 0, -0.2, 0.36, 0.7, 0.4, -1, 0], [0, 0.1, -0.12, 0.42, 0.9, 0.6, -0.9, 0], [16, 0, -0.3, 0.4, 0, 0.3, -1, 0]], ...over });
const turnHand = (over: Partial<Feat>): Feat => ({
  way: 1,
  // the hips are driven round by the feet, the chest lags and then overtakes them as they brake: that is what throws the arm out
  pel: [[-1, 0], [-0.74, 0.25], [-0.48, 1.3], [-0.22, 3.15], [0, 4.45], [5, 5.15], [11, 5.85], [18, TAU]], chest: [[-1, -0.05], [-0.8, -0.2], [-0.66, 0], [-0.46, 1], [-0.22, 2.95], [0, 4.8], [3, 5.4], [9, 5.95], [16, TAU]], head: [[-1, 0], [-0.7, 0.2], [-0.47, 1.9], [-0.25, 4.3], [0, 5.5], [7, 6.05], [13, TAU]],
  bend: [[-1, 0, 0, 0, 0], [-0.7, 0.05, 0, 0.16, 0], [-0.3, 0.03, 0, 0.14, 0.03], [0, 0, 0, 0.02, 0.08], [6, 0, 0, 0.05, 0.05], [16, 0, 0, 0, 0]], hips: [[-1, 0, 0, 0], [-0.72, -0.075, 0.06, 0.35], [-0.35, -0.06, 0.06, 0.6], [0, -0.01, 0.1, 0.42], [7, -0.04, 0.03, 0.3], [18, 0, 0, 0]],
  foot: [[-1, 0, 0], [-0.74, 0.7, 0], [-0.4, 2, 1], [0, 3.8, 3.9], [6, 4.8, 4.6], [14, 5.9, 5.9], [20, TAU, TAU]], heel: [[-1, 0, 0.3], [-0.5, 0.45, 0.7], [0, 0.4, 0.5], [8, 0.4, 0.4], [18, 0, 0.3]],
  lead: [{ off: -0.97, on: -0.7, to: { spot: [-0.05, 0.2] } }], rear: [{ off: -0.6, on: -0.06, to: { round: 4.1, r: 0.72 }, lift: 0.07 }, { off: 2.5, on: 20, to: 'home', lift: 0.07 }],
  handS: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.55, -0.12, -0.2, 0.34, 0.95, 0.5, -0.9, 0.1], [-0.2, 0.02, -0.1, 0.42, 1, 0.9, -0.3, -0.2], [0, 0.88, 0.06, 0.32, 1, 0.6, -0.6, -0.5], [3, 0.92, -0.02, 0.14, 1, 0.6, -0.6, -0.5], [9, 0.45, -0.25, 0.3, 0.7, 0.5, -1, -0.1], [15, 0, -0.3, 0.4, 0, 0.3, -1, 0]], handO: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.5, 0, -0.16, 0.36, 0.8, 0.4, -1, 0], [0, 0.06, -0.1, 0.38, 0.9, 0.5, -1, 0], [14, 0, -0.3, 0.4, 0, 0.3, -1, 0]], ...over });

const KNEE: Feat = {
  way: 0, jump: { at: -0.46, v: 2.65, dip: 0.13 },
  // + turns the striking hip forward
  bend: [[-1, 0, 0, 0, 0], [-0.7, 0.08, -0.1, 0.24, -0.1], [-0.46, 0.02, 0.15, 0.08, 0.05], [-0.18, -0.16, 0.45, 0, 0.12], [0, -0.26, 0.62, -0.1, 0.2], [7, -0.12, 0.35, 0.06, 0.12], [15, 0.03, 0.08, 0.14, 0], [26, 0, 0, 0, 0]], hips: [[-1, 0, 0, 0], [-0.46, 0, 0.12, 0], [0, 0, 0.3, 0], [10, 0, 0.12, 0], [22, 0, 0, 0]],
  lead: [{ off: -0.98, on: -0.72, to: { spot: [0.04, 0.34] } }, { off: -0.46, on: 0, to: 'home', air: true }], rear: [{ off: -0.72, on: 3, to: 'home', air: true }], heel: [[-1, 0, 0.4], [-0.75, 0.1, 0.9], [-0.46, 1, 0.9], [30, 0, 0.3]],
  // the leg he jumped off trails, long and then bent; the other thigh is thrown up with the shin folded under it. On the way down they change over and reach for the canvas.
  legL: [[-0.46, 0.05, -0.98, -0.12, ...UP], [-0.25, 0.05, -0.88, -0.3, 0, 0.1, 1], [0, 0.05, -0.76, -0.34, 0, -0.1, 1], [6, 0.06, -0.78, -0.12, 0, 0.1, 1], [14, 0.08, -0.9, 0.1, ...UP], [30, 0.08, -0.9, 0.1, ...UP]],
  legR: [[-0.72, 0.08, -0.85, -0.35, 0.1, 0, 1], [-0.5, 0.08, -0.66, -0.26, 0.15, 0.2, 1], [-0.3, 0.1, -0.56, -0.08, 0.12, 0.35, 1], [-0.13, 0.1, -0.46, 0.08, 0.1, 0.55, 0.95] /* the thigh is thrown up when he is up there, not on the way */, [0, 0.06, -0.22, 0.36, 0.05, 0.9, 0.7], [4, 0.08, -0.36, 0.34, 0.08, 0.7, 0.8], [11, 0.1, -0.74, 0.08, 0.1, 0.3, 1], [18, 0.1, -0.88, -0.14, 0.1, 0.1, 1], [30, 0.1, -0.88, -0.14, 0.1, 0.1, 1]],
  // the arm on the side of the knee is thrown down as the knee comes up, the other stays between his face and the counter
  handS: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.7, 0.12, -0.5, 0.2, 0.7, 0.4, -0.7, -0.5], [-0.46, 0.1, -0.2, 0.45, 0.8, 0.5, -1, 0], [0, 0.26, -0.68, -0.14, 1, 0.7, -0.4, -0.7], [9, 0.22, -0.55, 0.16, 0.8, 0.6, -0.8, -0.3], [22, 0, -0.3, 0.4, 0, 0.3, -1, 0]], handO: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.46, 0.02, -0.12, 0.42, 0.8, 0.5, -1, 0], [0, 0, -0.02, 0.5, 0.9, 0.6, -0.9, 0], [12, 0.05, -0.22, 0.45, 0.6, 0.6, -0.9, 0], [22, 0, -0.3, 0.4, 0, 0.3, -1, 0]], fold: [0.02, -0.86, -0.5],
};
export const FEATS: Partial<Record<S, Feat>> = {
  [S.FlyingKnee]: KNEE,
  // the back knee goes up first, as if it were the one, and they change over in the air: written for the front leg as the striking one
  [S.SwitchKnee]: { ...KNEE, jump: { at: -0.52, v: 2.55, dip: 0.13 }, bend: [[-1, 0, 0, 0, 0], [-0.75, 0.08, 0.05, 0.22, 0.05], [-0.42, -0.08, -0.4, 0.05, -0.15], [0, -0.26, 0.3, -0.1, 0.15], [7, -0.12, 0.2, 0.06, 0.1], [15, 0.03, 0, 0.14, 0], [26, 0, 0, 0, 0]],
    lead: [{ off: -0.52, on: 0, to: 'home', air: true }], rear: [{ off: -0.85, on: 3, to: 'home', air: true }],
    legL: [[-0.52, 0.05, -0.97, -0.12, ...UP], [-0.36, 0.06, -0.74, -0.36, 0.05, 0.1, 1], [-0.16, 0.08, -0.5, -0.12, 0.1, 0.35, 1], [0, 0.05, -0.22, 0.36, 0.05, 0.9, 0.7], [5, 0.06, -0.42, 0.32, 0.05, 0.6, 0.9], [13, 0.08, -0.84, 0.16, ...UP], [30, 0.08, -0.9, 0.12, ...UP]],
    legR: [[-0.85, 0.08, -0.84, -0.3, 0.1, 0, 1], [-0.6, 0.1, -0.5, 0.05, 0.15, 0.5, 1], [-0.42, 0.1, -0.4, 0.26, 0.12, 0.7, 0.9], [-0.18, 0.08, -0.72, 0, 0.1, 0.3, 1], [0, 0.08, -0.8, -0.34, 0.05, -0.1, 1], [8, 0.1, -0.82, -0.26, 0.1, 0, 1], [30, 0.1, -0.88, -0.18, 0.1, 0.1, 1]] },
  // the same knee is only shown; as the leg kicks back behind him the hand goes out
  [S.SupermanPunch]: { way: 0, jump: { at: -0.44, v: 1.95, dip: 0.1 }, bend: [[-1, 0, 0, 0, 0], [-0.7, 0.08, -0.15, 0.2, -0.2], [-0.4, 0, 0.1, 0.05, -0.3], [-0.15, 0.08, 0.35, 0.16, 0.15], [0, 0.18, 0.48, 0.3, 0.62], [4, 0.17, 0.56, 0.35, 0.86], [13, 0.04, 0.1, 0.14, 0.1], [24, 0, 0, 0, 0]], hips: [[-1, 0, 0, 0], [-0.44, 0, 0.08, 0], [0, 0, 0.06, 0], [18, 0, 0, 0]],
    lead: [{ off: -0.98, on: -0.72, to: { spot: [0.02, 0.26] } }, { off: -0.44, on: 0, to: 'home', air: true }], rear: [{ off: -0.72, on: 5, to: 'home', air: true }], heel: KNEE.heel,
    legL: [[-0.44, 0.05, -0.98, -0.1, ...UP], [-0.15, 0.06, -0.84, -0.1, 0, 0.1, 1], [0, 0.07, -0.84, 0.04, 0, 0.1, 1], [10, 0.08, -0.9, 0.12, ...UP], [30, 0.08, -0.9, 0.12, ...UP]], legR: [[-0.72, 0.08, -0.85, -0.35, 0.1, 0, 1], [-0.48, 0.1, -0.52, 0.05, 0.1, 0.5, 1], [-0.32, 0.1, -0.45, 0.16, 0.1, 0.6, 0.9], [-0.15, 0.1, -0.68, -0.18, 0.1, 0, 1], [0, 0.12, -0.67, -0.55, 0.1, -0.4, 0.85], [2, 0.12, -0.65, -0.62, 0.1, -0.5, 0.8] /* it is still going when the hand lands */, [7, 0.12, -0.72, -0.5, 0.1, -0.3, 0.9], [14, 0.1, -0.88, -0.2, 0.1, 0.1, 1], [30, 0.1, -0.88, -0.2, 0.1, 0.1, 1]],
    handS: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.45, 0.08, -0.22, 0.22, 0.9, 0.5, -0.9, -0.3], [-0.2, 0.06, -0.12, 0.3, 1, 0.6, -0.8, -0.3], [0, -0.06, 0.02, 0.97, 1, 0.5, -1, 0], [3, -0.06, 0, 0.97, 1, 0.5, -1, 0], [11, 0, -0.25, 0.5, 0.6, 0.4, -1, 0], [17, 0, -0.3, 0.4, 0, 0.3, -1, 0]], handO: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.4, 0.02, -0.04, 0.6, 0.8, 0.5, -1, 0], [0, 0.04, -0.14, 0.3, 0.95, 0.4, -1, 0], [16, 0, -0.3, 0.4, 0, 0.3, -1, 0]] },
  [S.SpinningBackfist]: turnHand({}),
  [S.SpinningElbow]: turnHand({ chest: [[-1, -0.05], [-0.8, -0.2], [-0.66, 0], [-0.46, 1.05], [-0.22, 2.95], [0, 4.7], [3, 5.35], [9, 5.95], [16, TAU]], pel: [[-1, 0], [-0.74, 0.25], [-0.48, 1.35], [-0.22, 3.15], [0, 4.45], [5, 5.15], [11, 5.85], [18, TAU]], fold: [-0.75, 0.1, 0.65],
    handS: [[-1, 0, -0.3, 0.4, 0, 0.3, -1, 0], [-0.55, -0.12, -0.2, 0.34, 0.95, 0.5, -0.9, 0.1], [-0.2, 0, -0.05, 0.36, 1, 1, 0, -0.2], [0, 0.06, 0.02, 0.32, 1, 1, 0.1, -0.3], [4, 0.1, 0, 0.28, 1, 1, -0.1, -0.4], [15, 0, -0.3, 0.4, 0, 0.3, -1, 0]] }),
  [S.SpinningHeelKick]: turnKick({}),
  // straight back like a horse: the chest goes down as the leg goes out, and he looks at it over his shoulder
  [S.SpinningBackKick]: turnKick({
    pel: [[-1, 0], [-0.76, 0.22], [-0.48, 1.35], [-0.2, 2.8], [0, 3.35], [3, 3.6], [9, 4.75], [15, 5.85], [20, TAU]], chest: [[-1, -0.05], [-0.82, -0.12], [-0.7, 0.08], [-0.47, 1.5], [-0.2, 3], [0, 3.5], [3, 3.75], [9, 4.95], [15, 5.95], [20, TAU]], head: [[-1, 0], [-0.7, 0.2], [-0.46, 2.2], [-0.24, 3.9], [0, 4.7], [4, 4.9], [12, 6], [16, TAU]],
    away: [[-1, 0, 0], [-0.4, 0, 0.05], [-0.18, 0.3, 0.45], [0, 0.55, 0.95], [4, 0.5, 0.9], [12, 0.1, 0.25], [20, 0, 0]], foot: [[-1, 0, 0], [-0.74, 0.8, 0], [-0.4, 1.9, 0.6], [0, 3, 3.2], [6, 3.7, 4], [14, 5.5, 5.9], [20, TAU, TAU]],
    legR: [[-0.55, 0.1, -0.86, -0.1, ...UP], [-0.28, 0.1, -0.44, 0.12, 0.15, 0.2, 1], [-0.13, 0.1, -0.24, -0.3, 0.15, -0.5, 0.8], [0, 0.17, 0.12, -0.96, 0.25, -1, 0.1], [2, 0.17, 0.1, -0.95, 0.25, -1, 0.1], [8, 0.16, -0.42, -0.2, 0.3, -0.2, 1], [14, 0.15, -0.82, 0, 0.2, 0.1, 1], [20, 0.1, -0.9, 0, 0.2, 0, 1]], rear: [{ off: -0.5, on: 19, to: 'home', air: true }] }),
  // the heel kick again, but both feet are off when it lands
  [S.TornadoKick]: turnKick({ jump: { at: -0.36, v: 2.2, dip: 0.12 }, lead: [{ off: -0.97, on: -0.7, to: { spot: [-0.05, 0.24] } }, { off: -0.36, on: 0, to: 'home', air: true }], rear: [{ off: -0.46, on: 6, to: 'home', air: true }],
    legL: [[-0.36, 0.05, -0.97, 0, ...UP], [-0.15, 0.06, -0.72, 0.02, 0, 0.3, 1], [0, 0.08, -0.62, -0.06, 0, 0.3, 1], [6, 0.08, -0.74, 0, 0, 0.3, 1], [13, 0.08, -0.9, 0.05, ...UP], [30, 0.08, -0.9, 0.05, ...UP]] }),
};
/** The time of a key in ticks after the press. */ export const when = (at: number, startup: number, slow: number): number => (at <= 0 ? startup * (1 + at) : startup + at * slow);
/** All numbers of a row of keys at tick `t`, on a curve without corners; before the first and after the last key it stays. */
export function read(o: Float64Array, K: Keys<number>, t: number, startup: number, slow: number): Float64Array {
  const n = K.length, T = (i: number): number => when(K[i][0], startup, slow); let i = 0; while (i < n - 2 && t >= T(i + 1)) i++; const a = K[i], b = K[Math.min(n - 1, i + 1)], ta = T(i), tb = T(Math.min(n - 1, i + 1)), h = tb - ta, u = h > 0 ? Math.min(1, Math.max(0, (t - ta) / h)) : 0, u2 = u * u, u3 = u2 * u;
  for (let c = 1; c < a.length; c++) { // slopes from the neighbours; at the ends it starts and stops at rest
    const s = (j: number): number => { if (j <= 0 || j >= n - 1) return 0; const l = (K[j][c] - K[j - 1][c]) / Math.max(1e-6, T(j) - T(j - 1)), r = (K[j + 1][c] - K[j][c]) / Math.max(1e-6, T(j + 1) - T(j)); return l * r <= 0 ? 0 : (2 * l * r) / (l + r); };
    o[c - 1] = (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * s(i) + (3 * u2 - 2 * u3) * b[c] + (u3 - u2) * h * s(i + 1);
  }
  return o;
}
export const G = 9.81;
/** A body in free fall, and the legs that catch it. */
export class Hop {
  /** Hips above where they would be if he stood, metres; upwards speed. */ y = 0; v = 0; /** off the canvas */ free = false;
  /** Stiffness of legs that catch him, 1/s. */ static readonly CATCH = 12.5;
  clear(): void { this.y = this.v = 0; this.free = false; }
  /** One tick on his own: he falls until his legs have him, they give and bring him up again. */
  step(dt: number, floor: number): void {
    if (this.free) { this.v -= G * dt; this.y += this.v * dt; if (this.y <= floor && this.v < 0) this.free = false; return; }
    if (this.y === 0 && this.v === 0) return; const w = Hop.CATCH, h = dt / 4; for (let i = 0; i < 4; i++) { this.v += (-w * w * this.y - 2 * w * this.v) * h; this.y += this.v * h; } if (Math.abs(this.y) < 2e-4 && Math.abs(this.v) < 2e-3) this.clear();
  }
  /** The push: from the bottom of the crouch (at `from`) to the tick he leaves it (`at`) with the speed he then has; afterwards what gravity makes of it. */
  go(t: number, from: number, at: number, dip: number, up: number, v: number, dt: number): void {
    if (t < at) { const low = from, begin = 0, u = Math.max(0, Math.min(1, (t - low) / Math.max(1, at - low))); if (t < low) { const q = Math.max(0, Math.min(1, (t - begin) / Math.max(1, low - begin))), s = q * q * (3 - 2 * q); const y = -dip * s; this.v = (y - this.y) / dt; this.y = y; } else { const h = (at - low) * dt, u2 = u * u, u3 = u2 * u, y = (2 * u3 - 3 * u2 + 1) * -dip + (3 * u2 - 2 * u3) * up + (u3 - u2) * h * v; this.v = (y - this.y) / dt; this.y = y; } this.free = false; return; }
    const s = (t - at) * dt; this.y = up + v * s - (G / 2) * s * s; this.v = v - G * s; this.free = true;
  }
  /** Seconds from take-off until his feet can be down again. */ static flight(up: number, v: number, floor: number): number { return (v + Math.sqrt(v * v + 2 * G * (up - floor))) / G; }
}
