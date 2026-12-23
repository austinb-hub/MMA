/** Which key poses a movement on the canvas goes through, from the state alone, and its name. Shared by whoever plays it and whoever prepares it. */
import { Move, Pos } from '../../../shared/ids';
import type { GrappleState } from '../../../shared/state';
import { POSITIONS, activeEdge, frameDelta } from '../../../sim/grapple/graph';
import type { Frame } from '../pair';
import type { PairKey, PairPose } from './poseSpec';
import { POSES, clipFor } from './poses';

export interface EdgeRef { id: string; from: PairPose; to: PairPose | null; keys: readonly PairKey[]; top: number; toTop: number; side: number; toSide: number; /** where the pair's frame is at the end, seen from the start */ end: Frame }
export type Going = Pick<GrappleState, 'pos' | 'move' | 'to' | 'top' | 'toTop' | 'side' | 'toSide' | 'mover'>;
/** Standing men walk; the footwork has them. Everything else is a movement: on the canvas, down to it, and up from it as far as the last key. */
export const onMat = (g: Going): boolean => g.move !== Move.None && !(POSITIONS[g.pos].standing && (g.to === Pos.None || POSITIONS[g.to].standing));
/** Everything is laid out for side 0. When the state is on the other side, it wants the mirror image of what this says. */
export function edgeRef(g0: Going): EdgeRef | null {
  const g = g0.side === 1 ? { ...g0, side: 0, toSide: 1 - g0.toSide } : g0;
  if (!onMat(g)) return null; const role = g.mover === g.top ? 0 : 1, e = activeEdge(g.pos, g.move, g.to, role), from = POSES[g.pos as Pos], to = g.to === Pos.None ? null : POSES[g.to as Pos] ?? null, keys = clipFor(g.pos as Pos, g.move as Move, role)?.keys ?? []; if (!e || !from || !to && !keys.length) return null;
  const d = frameDelta(e, role, g.side, g.toSide); return { id: `m${g.pos}:${g.move}:${g.to}:${role}:${g.top}${g.toTop}${g.side}${g.toSide}`, from, to, keys, top: g.top, toTop: g.toTop, side: g.side, toSide: g.toSide, end: { x: d.x, z: d.z, yaw: d.yaw } };
}
