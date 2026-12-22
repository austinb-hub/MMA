import type { InputFrame } from './input';
import type { FightView } from './renderer';
import type { SimEvent } from './state';
import type { MatchConfig } from '../sim';
import type { Night } from '../sim/night';
/**
 * What the app layer plays through. LocalSession (practice vs CPU, src/app) and OnlineSession
 * (src/net) both implement it, so rendering and HUD never know which one is running.
 */
export interface MatchSession {
  readonly config: MatchConfig;
  /** Which fighter this client controls. */
  readonly localIndex: 0 | 1;
  /** Advance to wall-clock `nowMs`. Called once per rendered frame. `sample` is polled once per sim tick. */
  update(nowMs: number, sample: () => InputFrame): void;
  /** Render between prev and curr at alpha 0..1. Online: already smoothed after corrections. Also carries what is confirmed. */
  view(): FightView;
  /** What stays: blood on the canvas and on the men, sweat, the crowd's mood. Confirmed ticks only, the same on both screens. */
  readonly night: Night;
  /** Confirmed-enough one-shots since the last call. Each is delivered exactly once. */
  drainEvents(): SimEvent[];
  readonly status: SessionStatus;
  dispose(): void;
}
export interface SessionStatus {
  online: boolean;
  rttMs: number; jitterMs: number; lossPct: number;
  rollbackTicks: number; inputDelay: number;
  transport: 'local' | 'websocket' | 'webrtc';
  /** Opponent link: 'ok' | 'unstable' | 'gone' with seconds left to come back */
  opponent: 'ok' | 'unstable' | 'gone'; graceSeconds: number;
  self: 'ok' | 'reconnecting' | 'closed';
  /** Online only. 'loading': someone has not called update() yet. 'countdown': about to start or resume. 'paused': a player is missing. */
  phase?: 'loading' | 'countdown' | 'live' | 'paused' | 'ended';
  /** Seconds until the fight (re)starts while phase = 'countdown'. */
  countdownSeconds?: number;
}
