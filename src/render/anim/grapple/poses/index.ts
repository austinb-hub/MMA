/** OWNER: Agent 2. The pose registry the pair player reads. All authored for side = 0. */
import type { Move, Pos } from '../../../../shared/ids';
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
export const MOVES: Partial<Record<Move, PairClip>> = { ...TAKEDOWNS, ...GROUND };
/** Where the same move is a different movement: key `${Move}:${Pos}`, looked up first. */
export const MOVES_AT: Record<string, PairClip> = { ...GROUND_AT, ...EXTRA_AT };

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
