/** When a limb is heard cutting the air. Read from state, not from the `strike` event: at the press nobody knows yet whether it will be thrown or pulled. */
import type { MatchState } from '../shared/state';
import { ActionKind } from '../shared/ids';

/** The sound takes about three ticks to swell, so it starts just ahead of the strike arriving, and never before the point where it can still be a feint. */
export const swingTick = (startup: number): number => Math.max(Math.round(startup * 0.6) + 1, startup - 4);

export class SwingCues {
  private readonly began = [-1e9, -1e9]; private readonly strike = [0, 0];
  /** Call once per frame. Returns the fighters whose strike should be heard now; each strike is heard once, also after a small network correction. */
  step(s: MatchState): number[] {
    const out: number[] = [];
    for (let i = 0; i < 2; i++) {
      const a = s.fighters[i].action;
      if (a.kind !== ActionKind.Strike || a.t < swingTick(a.startup) || a.t > a.startup + a.active) continue;
      const began = s.tick - a.t;
      if (this.strike[i] === a.strike && Math.abs(began - this.began[i]) < 5) continue;
      this.began[i] = began; this.strike[i] = a.strike; out.push(i);
    }
    return out;
  }
  reset(): void { this.began.fill(-1e9); }
}
