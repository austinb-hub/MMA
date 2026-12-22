/**
 * The last few seconds of the fight, for showing the finish again. States are kept by tick, so a rollback simply
 * overwrites what never happened. Only drawn moments are recorded: at 30 pictures a second, or after a hitch, ticks are
 * missing, and playback runs from each recorded moment to the next instead of expecting every one.
 */
import type { MatchState } from '../../shared/state';
import { MatchPhase } from '../../shared/ids';
import { cloneState } from '../../shared/stateCodec';

/** Ticks around the finish, and how fast they are shown. */
export const REPLAY = { length: 360, before: 105, after: 60, speed: 0.5 };
/** Less than this is not worth cutting to; a longer hole than this cannot be bridged. */
const SHORTEST = 40, HOLE = 24;

export class Tape {
  private readonly reel: (MatchState | null)[] = new Array(REPLAY.length).fill(null);
  private last = -1; private ended = -1; private head = 0; private from = 0; private tail = 0; playing = false;
  clear(): void { this.reel.fill(null); this.last = this.ended = -1; this.playing = false; }
  private at(t: number): MatchState | null { const s = t >= 0 ? this.reel[t % REPLAY.length] : null; return s?.tick === t ? s : null; }
  record(s: MatchState): void {
    if (s.finish === 0) this.ended = -1; else if (this.ended < 0) this.ended = s.tick;
    if (this.playing || s.tick === this.last || (s.phase !== MatchPhase.Fighting && s.phase !== MatchPhase.Stopped)) return;
    // After a correction the clock may have gone back: whatever was recorded ahead of it did not happen.
    for (let t = s.tick + 1; t <= this.last && t < s.tick + REPLAY.length; t++) this.reel[t % REPLAY.length] = null;
    this.last = s.tick; this.reel[s.tick % REPLAY.length] = cloneState(s);
  }
  /** Goes back to just before the finish. False when there is too little to show. */
  start(): boolean {
    if (this.ended < 0) return false; let to = Math.min(this.last, this.ended + REPLAY.after), t = to, seen = to;
    while (to > 0 && !this.at(to)) to--; seen = t = to;
    for (const first = Math.max(0, this.ended - REPLAY.before); t >= first && seen - t <= HOLE; t--) if (this.at(t)) seen = t;
    if (to - seen < SHORTEST) return false; this.head = this.from = seen; this.tail = to; return (this.playing = true);
  }
  stop(): void { this.playing = false; }
  /** The next picture of the replay, or null when it is over. */
  view(dt: number): { prev: MatchState; curr: MatchState; alpha: number } | null {
    if (!this.playing) return null; this.head += dt * 60 * REPLAY.speed; if (this.head >= this.tail) { this.playing = false; return null; }
    let i = Math.floor(this.head), j = i + 1; while (i > this.from && !this.at(i)) i--; while (j < this.tail && !this.at(j)) j++;
    const a = this.at(i), b = this.at(j); if (!a || !b) { this.playing = false; return null; } return { prev: a, curr: b, alpha: (this.head - i) / (j - i) };
  }
}
