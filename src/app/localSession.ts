import type { InputFrame } from '../shared/input';
import type { FightView } from '../shared/renderer';
import type { MatchSession, SessionStatus } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { TICK_RATE } from '../shared/constants';
import { cloneState } from '../shared/stateCodec';
import { createMatch, stepMatch, type MatchConfig } from '../sim';
import { Night } from '../sim/night';
import { ConfirmedReel } from '../net/reel';

/** Whoever controls the other fighter: the CPU, a practice dummy, a replay. */
export type Opponent = (s: MatchState) => InputFrame;

export interface LocalOptions {
  localIndex?: 0 | 1;
  opponent: Opponent;
  /** Plays the local side instead of the player. Used by tests and demos. */
  self?: Opponent;
  /** Sim seconds per wall second. Tests speed fights up; practice slows them down. */
  speed?: number;
  /** Runs after every tick. Practice uses it for resets and drills. */
  afterTick?: (s: MatchState, events: SimEvent[]) => void;
}

const TICK_MS = 1000 / TICK_RATE;
/** Longest wall time one frame may try to catch up. A background tab must not replay a minute of fighting. */
const MAX_CATCHUP_MS = 100;

/** A fight that runs entirely in this browser. */
export class LocalSession implements MatchSession {
  readonly localIndex: 0 | 1;
  readonly status: SessionStatus = {
    online: false, rttMs: 0, jitterMs: 0, lossPct: 0, rollbackTicks: 0, inputDelay: 0,
    transport: 'local', opponent: 'ok', graceSeconds: 0, self: 'ok',
  };
  speed: number;
  paused = false;
  private prev: MatchState;
  private curr: MatchState;
  private acc = 0;
  private last = -1;
  private events: SimEvent[] = [];
  private closed = false;
  private readonly reel: ConfirmedReel;
  readonly night: Night;

  constructor(readonly config: MatchConfig, private readonly opts: LocalOptions) {
    this.localIndex = opts.localIndex ?? 0;
    this.speed = opts.speed ?? 1;
    this.curr = createMatch(config);
    this.prev = cloneState(this.curr);
    this.reel = new ConfirmedReel(config);
    this.night = new Night(config.seed);
  }

  update(nowMs: number, sample: () => InputFrame): void {
    const wall = this.last < 0 ? 0 : Math.min(MAX_CATCHUP_MS, nowMs - this.last);
    this.last = nowMs;
    if (this.closed || this.paused) return;
    this.acc += wall * this.speed;
    let ticks = Math.floor(this.acc / TICK_MS);
    this.acc -= ticks * TICK_MS;
    for (; ticks > 0; ticks--) {
      if (ticks === 1) this.prev = cloneState(this.curr);
      const mine = this.opts.self ? this.opts.self(this.curr) : sample(), theirs = this.opts.opponent(this.curr);
      const from = this.events.length;
      stepMatch(this.curr, this.localIndex === 0 ? [mine, theirs] : [theirs, mine], (e) => this.events.push(e));
      this.opts.afterTick?.(this.curr, this.events.slice(from));
      this.reel.put(this.curr); this.night.step(this.curr, this.events.slice(from));
    }
  }
  /** Practice: replace the situation outright. The caller hands over ownership of `s`. */
  replace(s: MatchState): void { this.curr = s; this.prev = cloneState(s); this.acc = 0; }
  view(): FightView { return { prev: this.prev, curr: this.curr, alpha: this.acc / TICK_MS, conf: this.curr, reel: this.reel }; }
  drainEvents(): SimEvent[] { const e = this.events; this.events = []; return e; }
  dispose(): void { this.closed = true; this.events = []; }
}
