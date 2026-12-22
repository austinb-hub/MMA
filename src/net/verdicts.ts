/**
 * Some pictures must not be taken back: a man falling, a referee waving it off. On a slow link about one in seven
 * predicted knockdowns is wrong, because the opponent moved during the round trip. So until the server agrees, a
 * predicted fall is drawn as what it certainly was, a hard hit (the reaction is in state already), and a predicted
 * stoppage as the fight going on. Once confirmed, the fall starts at its beginning and catches up with the state's clock.
 */
import { MatchPhase, Mode } from '../shared/ids';
import type { FighterState, MatchState } from '../shared/state';

const isFall = (m: number): boolean => m === Mode.KnockedDown || m === Mode.Unconscious || m === Mode.Tapped;
/** Ticks of delay recovered per displayed tick. */
const CATCH_UP = 0.35;

export class Verdicts {
  private lag: [number, number] = [0, 0];
  private held: [boolean, boolean] = [false, false];
  private at = 0;
  /** Falls and stoppages that were predicted, held back, and never happened. */
  prevented = 0;

  /** `tick` is the displayed tick; prev and curr are the picture, already copied from the prediction. */
  apply(prev: MatchState, curr: MatchState, conf: MatchState, tick: number): void {
    const dt = Math.max(0, tick - this.at); this.at = tick;
    for (const i of [0, 1] as const) {
      const c = curr.fighters[i], p = prev.fighters[i], t = conf.fighters[i];
      const unsure = isFall(c.mode) && !isFall(t.mode);
      if (unsure) {
        this.held[i] = true; this.lag[i] = c.modeT;
        for (const f of [p, c]) if (isFall(f.mode)) this.stand(f, t, curr);
      } else {
        if (this.held[i]) { this.held[i] = false; if (!isFall(c.mode)) { this.prevented++; this.lag[i] = 0; } }
        if (this.lag[i] > 0) {
          this.lag[i] = Math.max(0, this.lag[i] - dt * CATCH_UP);
          if (isFall(c.mode)) for (const f of [p, c]) { if (isFall(f.mode)) f.modeT = Math.max(0, f.modeT - this.lag[i]); } else this.lag[i] = 0;
        }
      }
    }
    if (curr.finish !== 0 && conf.finish === 0) {
      for (const s of [prev, curr]) { s.finish = 0; s.winner = -1; s.finishStrike = 0; s.finishSub = 0; if (s.phase >= MatchPhase.Stopped) { s.phase = conf.phase; s.phaseT = conf.phaseT; } s.ref.signal = conf.ref.signal; s.ref.t = conf.ref.t; }
    }
  }
  private stand(f: FighterState, truth: FighterState, s: MatchState): void {
    f.mode = s.grapple.pos ? Mode.Grappling : Mode.Standing;
    f.modeT = f.mode === truth.mode ? truth.modeT + f.modeT : f.modeT;
  }
}
