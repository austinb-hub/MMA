/**
 * What is drawn runs `AHEAD` ticks behind the simulation, because the bodies are drawn on the smooth road through where they are wanted now
 * and in the next ticks (render/anim/road.ts). Whatever has to meet the picture, a thud, a spark, blood, the camera, is held back as long.
 */
import type { FightView } from './renderer';
import type { MatchState, SimEvent } from './state';
import { MatchPhase } from './ids';
import { cloneState } from './stateCodec';

export const AHEAD = 2;
export class Lag {
  private ring: MatchState[] = []; private held: SimEvent[] = [];
  /** The two states the picture stands between, for the newest two. */
  take(view: FightView): { prev: MatchState; curr: MatchState } {
    const r = this.ring, c = view.curr, last = r[r.length - 1]; if (last && (c.tick < last.tick - 8 || c.tick > last.tick + 40)) r.length = 0; while (r.length && r[r.length - 1].tick >= c.tick) r.pop();
    if (view.prev !== c && view.prev.tick < c.tick && (!r.length || r[r.length - 1].tick < view.prev.tick)) r.push(cloneState(view.prev)); r.push(cloneState(c)); while (r.length > AHEAD + 6) r.shift();
    let i = r.length - 1; while (i > 0 && r[i].tick > c.tick - AHEAD) i--; return { curr: r[i], prev: r[Math.max(0, i - 1)] };
  }
  /** What the picture has come to by now. */
  events(now: SimEvent[], c: MatchState): SimEvent[] {
    if (now.length) this.held.push(...now); if (!this.held.length) return NONE; const due = this.held.filter((e) => e.tick <= c.tick - AHEAD || e.tick > c.tick + 8 || c.phase === MatchPhase.Over); if (due.length) this.held = this.held.filter((e) => !due.includes(e)); return due;
  }
}
const NONE: SimEvent[] = [];
