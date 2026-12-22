/** OWNER: Agent 2. The pose registry the pair player reads. All authored for side = 0. */
import type { Move, Sub } from '../../../../shared/ids';
import type { PairClip, PairPose } from '../poseSpec';
export { POSES } from './positions';
export interface SubPoses { by: 'top' | 'bottom'; setup: PairPose; locked: PairPose; finishing: PairPose }
export const MOVES: Partial<Record<Move, PairClip>> = {};
export const MOVES_AT: Record<string, PairClip> = {};
export const SUBS: Partial<Record<Sub, SubPoses>> = {};
export const SUBS_AT: Record<string, SubPoses> = {};
