/**
 * The last seconds of the fight as confirmed ticks, for showing the finish again. Kept by the session and not by the
 * renderer, because only the session sees every tick: at 30 pictures a second the renderer misses half of them, and
 * two screens that recorded what they happened to draw would replay two different fights.
 */
import type { MatchState } from '../shared/state';
import type { Reel } from '../shared/renderer';
import { createMatch, type MatchConfig } from '../sim';
import { copyState } from './fastState';

/** Seven seconds: the longest replay with room for a slow link and the walk to the replay camera. */
export const REEL_TICKS = 420;

export class ConfirmedReel implements Reel {
  private readonly ring: (MatchState | null)[] = new Array(REEL_TICKS).fill(null);
  last = -1;
  constructor(private readonly config: MatchConfig) {}
  put(s: MatchState): void { copyState(s, (this.ring[s.tick % REEL_TICKS] ??= createMatch(this.config))); this.last = s.tick; }
  at(tick: number): MatchState | null { if (tick < 0 || tick > this.last || tick <= this.last - REEL_TICKS) return null; const s = this.ring[tick % REEL_TICKS]; return s?.tick === tick ? s : null; }
}
