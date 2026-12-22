import type { MatchRenderer } from '../shared/renderer';
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { MatchPhase, Mode } from '../shared/ids';
import type { InputManager } from '../input';
import type { GameAudio } from './deps';

export interface FightHooks {
  onFrame(curr: MatchState, events: SimEvent[], dt: number): void;
  onOver(final: MatchState): void;
}
/** Drives one fight: session, renderer and sound in step. Owns the session, borrows the rest. */
export class FightRunner {
  private over = false;
  constructor(readonly session: MatchSession, private readonly renderer: MatchRenderer, private readonly input: InputManager, private readonly audio: GameAudio | null, private readonly hooks: FightHooks) {}

  frame(nowMs: number, dt: number): void {
    const { session, renderer, input } = this, me = session.localIndex;
    const before = session.view().curr;
    input.cameraYaw = renderer.cameraYaw;
    input.fighterYaw = before.fighters[me].yaw;
    input.grappling = before.fighters[me].mode === Mode.Grappling;
    session.update(nowMs, input.sample);
    const v = session.view(), events = session.drainEvents();
    renderer.frame(v, events, dt, me);
    this.audio?.frame(v.curr, events, dt, me);
    this.hooks.onFrame(v.curr, events, dt);
    if (!this.over && v.curr.phase === MatchPhase.Over) { this.over = true; this.hooks.onOver(v.curr); }
  }
  dispose(): void { this.session.dispose(); this.audio?.stop(); }
}
