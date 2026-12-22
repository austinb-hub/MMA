/** The two places where the rules hand a fighter to another system. */
import type { Emit, MatchState } from '../../shared/state';
import { Mode, Pos } from '../../shared/ids';
import { MARK_Z, placeAt, settle } from './staging';

/** Referee's separation: both on their feet, apart. */
export function standUp(s: MatchState, _emit: Emit): void {
  s.grapple.pos = Pos.None; s.grapple.stall = 0;
  for (let i = 0; i < 2; i++) { settle(s.fighters[i], Mode.Standing); placeAt(s.fighters[i], i, MARK_Z); }
}
