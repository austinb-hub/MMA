/** OWNER: Agent 2. The pose registry the pair player reads. All authored for side = 0. */
import { Move, type Pos } from '../../../../shared/ids';
import { LANDING } from '../../../../sim/grapple';
import type { PairClip } from '../poseSpec';
import { flip, spin } from './dsl';
import { EXTRA_AT } from './extra';
import { GROUND, GROUND_AT } from './ground';
import { TAKEDOWNS } from './moves';
export { POSES } from './positions';
export { POSES_UP } from './ground';
/** SUBS_AT key: `${Sub}:${Pos}:${'top'|'bottom'}` first (some can be done by either man), then `${Sub}:${Pos}`, then SUBS[Sub]. */
export { SUBS, SUBS_AT } from './submissions';
export type { SubPoses } from './submissions';
const FALLS = new Set<number>([Move.FinishDouble, Move.FinishSingle, Move.RunThePipe, Move.BodyLockTakedown, Move.OutsideTrip, Move.InsideTrip, Move.HipThrow, Move.LateralDrop, Move.SuplexThrow, Move.MatReturn, Move.Foot_Sweep, Move.CatchKickSweep]);
/** The last key of a takedown is the landing. It is put on the moment the simulation has him land, and he arrives there falling, not gliding. */
const falls = (move: number, c: PairClip): PairClip => { const n = c.keys.length, last = c.keys[n - 1]; if (!FALLS.has(move) || n < 2) return c; const k = LANDING / last.t; return { ...c, keys: c.keys.map((q, i) => (i === n - 1 ? { ...q, t: LANDING, ease: 'fall' as const } : { ...q, t: q.t * k })) }; };
export const MOVES: Partial<Record<Move, PairClip>> = Object.fromEntries(Object.entries({ ...TAKEDOWNS, ...GROUND }).map(([m, c]) => [m, falls(+m, c)]));
/** Where the same move is a different movement: key `${Move}:${Pos}`, looked up first. */
export const MOVES_AT: Record<string, PairClip> = Object.fromEntries(Object.entries({ ...GROUND_AT, ...EXTRA_AT }).map(([k, c]) => [k, falls(parseInt(k), c)]));

const turned = new Map<PairClip, PairClip>();
/**
 * The keys for a move from a position. In neutral positions either fighter may do it; the keys are written for the
 * top one, so when the other does it (moverRole 1) the whole picture is turned half round and the roles swapped.
 */
export function clipFor(from: Pos, move: Move, moverRole: number): PairClip | undefined {
  const c = MOVES_AT[`${move}:${from}`] ?? MOVES[move];
  if (!c || c.by === (moverRole === 0 ? 'top' : 'bottom')) return c;
  let t = turned.get(c);
  if (!t) { t = { by: c.by === 'top' ? 'bottom' : 'top', keys: c.keys.map((k) => ({ ...k, pose: flip({ top: spin(k.pose.top), bottom: spin(k.pose.bottom) }) })) }; turned.set(c, t); }
  return t;
}
