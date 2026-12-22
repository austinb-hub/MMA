/**
 * OWNER: Fighters. What the night leaves on the men themselves: blood on gloves, shorts and the other man.
 * Called by Night on confirmed ticks only. `write` and `read` must round-trip exactly.
 */
import type { MatchState, SimEvent } from '../../shared/state';
import type { In, Out } from './bytes';

export class Wear {
  step(_s: MatchState, _ev: readonly SimEvent[]): void { /* filled in by its owner */ }
  write(_w: Out): void { /* nothing yet */ }
  read(_r: In): void { /* nothing yet */ }
}
