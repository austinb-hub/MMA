/**
 * Showing the finish again. What is on screen follows from the fight's own clock and from confirmed ticks alone, so both
 * players see the same frame of the same take at the same moment, whatever their machines or lines are like, and a
 * player who comes back in the middle of it walks into the right frame.
 */
import type { MatchState } from '../../shared/state';
import type { Reel } from '../../shared/renderer';
import { MatchPhase } from '../../shared/ids';
import { cloneState } from '../../shared/stateCodec';

/** One showing: begins `start` ticks after the stoppage, runs for `ticks`, and shows the fight from `from` (counted from the finish) at `speed`. */
export interface Take { start: number; ticks: number; from: number; speed: number }
/** Seconds 2 to 6.5 after the stoppage belong to the replay camera (`cameraFor` in app/fight.ts). */
export const TAKES: readonly Take[] = [{ start: 120, ticks: 140, from: -72, speed: 0.6 }, { start: 260, ticks: 130, from: -14, speed: 0.28 }];
/** Fewer ticks than this are not worth cutting to; a longer hole than this cannot be bridged. */
const SHORTEST = 40, HOLE = 24;
/** Ticks kept when nobody hands over a reel. */
const OWN = 420;

/** Stands in for the session's reel in the offline tools: whatever was drawn, holes and all. */
class Drawn implements Reel {
  private readonly ring: (MatchState | null)[] = new Array(OWN).fill(null); last = -1;
  put(s: MatchState): void { if (s.tick === this.last) return; for (let t = s.tick + 1; t <= this.last && t < s.tick + OWN; t++) this.ring[t % OWN] = null; this.last = s.tick; this.ring[s.tick % OWN] = cloneState(s); }
  at(t: number): MatchState | null { const s = t >= 0 ? this.ring[t % OWN] : null; return s?.tick === t ? s : null; }
}
const shown = (s: MatchState | null): s is MatchState => s !== null && (s.phase === MatchPhase.Fighting || s.phase === MatchPhase.Stopped);

export interface Showing { prev: MatchState; curr: MatchState; alpha: number; /** Index into TAKES: a change of it is a cut. */ take: number }

export class Tape {
  private own: Drawn | null = null; private first = -1; private ended = -1;
  /** For callers without a reel: every drawn state. */
  record(s: MatchState): void { (this.own ??= new Drawn()).put(s); }
  /** What the replay camera sees at this moment of the stoppage, or null when there is nothing to show. */
  view(s: MatchState, alpha: number, reel: Reel | undefined = this.own ?? undefined): Showing | null {
    if (s.phase !== MatchPhase.Stopped || !reel) return null;
    const now = s.phaseT - 1 + alpha, take = TAKES.findIndex((k) => now >= k.start && now < k.start + k.ticks); if (take < 0) return null;
    const k = TAKES[take], end = s.tick - s.phaseT; if (end !== this.ended) { this.ended = end; this.first = this.reach(reel, end, Math.min(...TAKES.map((q) => q.from))); }
    if (end - this.first < SHORTEST) return null;
    // A fight stopped at once, or a player who was not there yet: the first picture there is stands still until its time comes.
    const head = Math.max(this.first, end + k.from + (now - k.start) * k.speed); let i = Math.floor(head), j = i + 1; while (i > this.first && !reel.at(i)) i--; while (j < i + HOLE && !reel.at(j)) j++;
    const a = reel.at(i), b = reel.at(j); return a && b ? { prev: a, curr: b, alpha: Math.min(1, (head - i) / (j - i)), take } : null;
  }
  /** The earliest tick that can be reached backwards from the finish. */
  private reach(reel: Reel, end: number, from: number): number { let seen = end; for (let t = end; t >= Math.max(1, end + from) && seen - t <= HOLE; t--) if (shown(reel.at(t))) seen = t; return seen; }
}
