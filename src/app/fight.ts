import type { CameraMode, MatchRenderer } from '../shared/renderer';
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { MatchPhase, Mode } from '../shared/ids';
import { secs } from '../shared/constants';
import { cloneState } from '../shared/stateCodec';
import { BREAK, INTRO } from '../sim/match';
import type { InputManager } from '../input';
import type { GameAudio } from './deps';

export interface FightHooks {
  onFrame(curr: MatchState, events: SimEvent[], dt: number): void;
  onOver(final: MatchState): void;
  /** Online: the other side is not there yet, and the two stand as the menu had them. */ onWait?(on: boolean): void;
}
/** Which shot the broadcast would be on. */
export function cameraFor(s: MatchState): CameraMode {
  switch (s.phase) {
    case MatchPhase.Intro: return s.phaseT < INTRO.centre ? 'intro' : 'broadcast';
    case MatchPhase.RoundBreak: return s.phaseT > secs(1.5) && s.phaseT < BREAK.cut ? 'corner' : 'broadcast';
    case MatchPhase.Stopped: return s.phaseT <= secs(2) ? 'broadcast' : s.phaseT < secs(6.5) ? 'replay' : 'winner';
    case MatchPhase.Decision: return s.phaseT > secs(3.2) ? 'winner' : 'broadcast';
    default: return 'broadcast';
  }
}
/** Drives one fight: session, renderer and sound in step. Owns the session, borrows the rest. */
export class FightRunner {
  private over = false;
  /** A picture of the running round has been drawn. */
  private shown = false;
  private camera: CameraMode | null = null;
  /** Milliseconds between 3D pictures. 0 draws every frame. Raised only by tests on machines that draw in software. */
  drawGap = 0;
  private drawn = -1e9; private undrawn: SimEvent[] = []; private owed = 0;
  constructor(readonly session: MatchSession, /** Null while a lost picture is being rebuilt: the fight goes on without one. */ public renderer: MatchRenderer | null, private readonly input: InputManager, private readonly audio: () => GameAudio | null, private readonly hooks: FightHooks) {}

  frame(nowMs: number, dt: number): void {
    const { session, renderer, input } = this, me = session.localIndex;
    const before = session.view().curr;
    if (renderer) { input.cameraYaw = renderer.cameraYaw; renderer.night = session.night; }
    // The camera of an introduction or a break may look from anywhere: directions count once the round has been on the screen.
    if (before.phase !== MatchPhase.Fighting) this.shown = false; input.live = this.shown;
    input.fighterYaw = before.fighters[me].yaw;
    input.grappling = before.fighters[me].mode === Mode.Grappling;
    session.update(nowMs, input.sample);
    const v = session.view(), events = session.drainEvents(), cam = cameraFor(v.curr);
    if (!renderer) this.camera = null; else if (cam !== this.camera) { this.camera = cam; renderer.setCamera(cam); }
    this.owed += dt;
    if (!renderer) { this.owed = 0; this.undrawn = []; }
    // A frame's own time can lie before the end of the last, slow one. Without a gap to keep, every frame is drawn.
    else if (!this.drawGap || nowMs - this.drawn >= this.drawGap) { const early = this.waits(v.curr); this.shown = v.curr.phase === MatchPhase.Fighting; if (early && renderer.waiting) renderer.idle(this.owed); else renderer.frame(v, this.undrawn.length ? this.undrawn.concat(events) : events, this.owed, me); this.drawn = performance.now(); this.owed = 0; this.undrawn = []; }
    else this.undrawn.push(...events);
    const waits = this.waits(v.curr); if (waits !== this.waited) { this.waited = waits; this.hooks.onWait?.(waits); }
    const audio = this.audio(); if (audio) audio.night = session.night;
    audio?.update(v.prev, v.curr, events, dt, me);
    this.hooks.onFrame(v.curr, events, dt);
    if (!this.over && v.curr.phase === MatchPhase.Over) { this.over = true; this.hooks.onOver(cloneState(v.curr)); }
  }
  private waited = false;
  private waits(s: MatchState): boolean { const st = this.session.status; return st.online && s.tick === 0 && (st.phase === 'loading' || st.phase === 'countdown') && st.opponent === 'ok'; }
  dispose(): void { this.session.dispose(); }
}
