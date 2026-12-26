import type { CameraMode, MatchRenderer } from '../shared/renderer';
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { HitResult, MatchPhase, Mode } from '../shared/ids';
import { secs } from '../shared/constants';
import { cloneState } from '../shared/stateCodec';
import { BREAK, INTRO } from '../sim/match';
import { Lag } from '../shared/lag';
import type { Hands } from '../input';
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
  private readonly lag = new Lag(); private drawn = -1e9; private undrawn: SimEvent[] = []; private owed = 0;
  constructor(readonly session: MatchSession, /** Null while a lost picture is being rebuilt: the fight goes on without one. */ public renderer: MatchRenderer | null, /** One player, or two at the same screen. */ private readonly input: Hands, private readonly second: Hands | null, private readonly audio: () => GameAudio | null, private readonly hooks: FightHooks) {}

  frame(nowMs: number, dt: number): void {
    const { session, renderer, input } = this, me = session.localIndex;
    const before = session.view().curr;
    if (renderer) renderer.night = session.night;
    // The camera of an introduction or a break may look from anywhere: directions count once the round has been on the screen.
    if (before.phase !== MatchPhase.Fighting) this.shown = false;
    for (const p of this.second ? [input, this.second] : [input]) {
      const who = p === input ? me : 1 - me, f = before.fighters[who]; if (renderer) p.cameraYaw = renderer.cameraYaw; p.live = this.shown; p.fighterYaw = f.yaw; p.grappling = f.mode === Mode.Grappling;
      // In a submission both move something on the same little display, and there right is right for everybody.
      p.mirror = p !== input;
    }
    session.update(nowMs, input.sample);
    const v = session.view(), fresh = session.drainEvents(), late = this.lag.take(v), events = this.lag.events(fresh, v.curr), cam = cameraFor(late.curr); v.late = late;
    if (!renderer) this.camera = null; else if (cam !== this.camera) { this.camera = cam; renderer.setCamera(cam); }
    this.owed += dt;
    if (!renderer) { this.owed = 0; this.undrawn = []; }
    // A frame's own time can lie before the end of the last, slow one. Without a gap to keep, every frame is drawn.
    else if (!this.drawGap || nowMs - this.drawn >= this.drawGap) { const early = this.waits(v.curr); this.shown = v.curr.phase === MatchPhase.Fighting; if (early && renderer.waiting) renderer.idle(this.owed); else renderer.frame(v, this.undrawn.length ? this.undrawn.concat(events) : events, this.owed, me); this.drawn = performance.now(); this.owed = 0; this.undrawn = []; }
    else this.undrawn.push(...events);
    const waits = this.waits(v.curr); if (waits !== this.waited) { this.waited = waits; this.hooks.onWait?.(waits); }
    const audio = this.audio(); if (audio) audio.night = session.night;
    audio?.update(late.prev, late.curr, events, dt, me);
    this.feel(events, me, input); if (this.second) this.feel(events, 1 - me, this.second); this.hooks.onFrame(v.curr, fresh, dt);
    if (!this.over && v.curr.phase === MatchPhase.Over) { this.over = true; this.hooks.onOver(cloneState(v.curr)); }
  }
  /** What a blow is like in the hands: taking one is heavy, landing one is a tick. Only the strongest thing of a moment. */
  private feel(events: SimEvent[], me: number, hands: Hands): void {
    let heavy = 0, light = 0, ms = 0; const add = (h: number, l: number, t: number): void => { if (h + l > heavy + light) { heavy = h; light = l; ms = t; } };
    for (const e of events) {
      if (e.type === 'contact') { const p = Math.min(1.4, e.power), hit = e.result === HitResult.Clean || e.result === HitResult.Partial; if (e.result === HitResult.Miss || e.result === HitResult.Slipped) continue; if (e.victim === me) add(hit ? 0.25 + p * 0.6 : 0.12, hit ? 0.3 + p * 0.4 : 0.3, hit ? 90 + p * 130 : 60); else add(0, hit ? 0.15 + p * 0.35 : 0.1, 50); }
      else if (e.type === 'knockdown' || e.type === 'slam') add(e.who === me ? 1 : 0.4, 0.8, e.who === me ? 420 : 200); else if (e.type === 'rocked' && e.who === me) add(0.8, 0.8, 320); else if (e.type === 'guardBreak' && e.who === me) add(0.7, 0.5, 200);
    }
    if (ms) hands.rumble(heavy, light, ms);
  }
  private waited = false;
  private waits(s: MatchState): boolean { const st = this.session.status; return st.online && s.tick === 0 && (st.phase === 'loading' || st.phase === 'countdown') && st.opponent === 'ok'; }
  dispose(): void { this.session.dispose(); }
}
