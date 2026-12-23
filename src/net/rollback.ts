/**
 * Client-side prediction with rollback.
 *
 * Two copies of the fight: `conf` is stepped only with the server's records, `pred` runs ahead of it to the
 * displayed tick with this player's own inputs and a guess at the opponent's. When a record contradicts what
 * was guessed, `pred` is thrown away and rebuilt from `conf`. No per-tick save states are needed.
 */
import { NEUTRAL_INPUT, inputEquals, type InputFrame } from '../shared/input';
import type { MatchState, SimEvent } from '../shared/state';
import { createMatch, stepMatch, type MatchConfig } from '../sim';
import { copyState, fastHash } from './fastState';
import { applyDirective, guessInput, stepTruth } from './authority';
import { Night } from '../sim/night';
import type { EventLedger } from './ledger';
import { ConfirmedReel } from './reel';
import type { Directive } from './protocol';
import type { Snapshot } from './stateWire';

const RING = 256;
export const MAX_DEPTH = 40;
export interface RollbackStats { rollbacks: number; resimulated: number; depth: number[]; desyncs: number; confirmedTicks: number }

export class Rollback {
  readonly conf: MatchState;
  readonly pred: MatchState;
  /** State one tick before `pred`, for interpolation. */
  readonly prev: MatchState;
  /** What stays on the canvas, on the men and in the hall. Stepped with confirmed ticks only, so nothing in it is ever taken back. */
  readonly night: Night;
  /** Confirmed ticks, for replays. */
  readonly reel: ConfirmedReel;
  confTick: number;
  predTick: number;
  /** Newest tick for which every record up to it is held. May be ahead of confTick when the display lags. */
  authTick: number;
  readonly stats: RollbackStats = { rollbacks: 0, resimulated: 0, depth: new Array(MAX_DEPTH + 1).fill(0), desyncs: 0, confirmedTicks: 0 };
  /** Set when a server hash disagreed; cleared by a snapshot. */
  desynced = false;

  private auth: InputFrame[][] = [new Array(RING).fill(NEUTRAL_INPUT), new Array(RING).fill(NEUTRAL_INPUT)];
  private used: InputFrame[][] = [new Array(RING).fill(NEUTRAL_INPUT), new Array(RING).fill(NEUTRAL_INPUT)];
  private local: InputFrame[] = new Array(RING).fill(NEUTRAL_INPUT); private localAt = new Int32Array(RING).fill(-1);
  private last: [InputFrame, InputFrame];
  private directives: Directive[] = [];
  private hashes = new Map<number, number>();
  private dirty = false;

  constructor(private readonly config: MatchConfig, snap: Snapshot, private me: 0 | 1, private ledger: EventLedger) {
    this.conf = createMatch(config); this.pred = createMatch(config); this.prev = createMatch(config);
    for (const s of [this.conf, this.pred, this.prev]) copyState(snap.state, s);
    this.confTick = this.predTick = this.authTick = snap.tick;
    this.reel = new ConfirmedReel(config); this.reel.put(this.conf);
    this.night = new Night(config.seed); this.night.load(snap.night);
    this.last = [snap.inputs[0], snap.inputs[1]];
    this.directives = snap.directives.slice();
    ledger.settle(snap.tick);
  }

  setLocal(tick: number, f: InputFrame): void { this.local[tick % RING] = f; this.localAt[tick % RING] = tick; }
  getLocal(tick: number): InputFrame { return this.local[tick % RING]; }
  /** False: too long ago. After a page was frozen for some seconds its own inputs of before are gone from the ring by the time it reads the old packets. */
  hasLocal(tick: number): boolean { return this.localAt[tick % RING] === tick; }

  /** Records for first..first+n-1, both players. Ignores what is already held; refuses to leave a gap. */
  addRecords(first: number, a: readonly InputFrame[], b: readonly InputFrame[]): void {
    for (let i = 0; i < a.length; i++) {
      const t = first + i;
      if (t !== this.authTick + 1) continue;
      // A page that was frozen reads seconds of packets before it steps once. More than the ring holds would write over what has not been played yet:
      // the rest is left for later, and the server, told how far we are, sends it again or sends a snapshot.
      if (t - this.confTick >= RING) return;
      this.auth[0][t % RING] = a[i]; this.auth[1][t % RING] = b[i];
      this.last = [a[i], b[i]];
      this.authTick = t;
    }
  }
  addDirective(d: Directive): void {
    if (d.tick <= this.confTick || this.directives.some((x) => x.tick === d.tick && x.kind === d.kind)) return;
    this.directives.push(d);
    if (d.tick <= this.predTick) this.dirty = true;
  }
  expectHash(tick: number, hash: number): void {
    if (tick > this.confTick) { this.hashes.set(tick, hash); return; }
    if (tick === this.confTick && fastHash(this.conf) !== hash) this.fail();
  }
  private fail(): void { if (!this.desynced) { this.desynced = true; this.stats.desyncs++; } }

  /** Replace the confirmed state with the server's. */
  restore(snap: Snapshot): void {
    if (snap.tick + RING <= this.authTick) return;
    copyState(snap.state, this.conf);
    this.confTick = snap.tick; this.reel.put(this.conf); this.night.load(snap.night);
    if (snap.tick >= this.authTick) { this.authTick = snap.tick; this.last = [snap.inputs[0], snap.inputs[1]]; }
    for (const d of snap.directives) if (!this.directives.some((x) => x.tick === d.tick && x.kind === d.kind)) this.directives.push(d);
    this.hashes.clear();
    this.desynced = false; this.dirty = true;
    if (this.predTick < snap.tick) this.predTick = snap.tick;
  }

  /** The server clock stopped at `tick`: anything predicted beyond it never happened. */
  truncate(tick: number): void {
    if (this.predTick <= tick || tick < this.confTick) return;
    this.predTick = tick; this.dirty = true;
  }

  private predict(s: MatchState, tick: number, i0: InputFrame, i1: InputFrame): void {
    const now = this.predTick, emit = (e: SimEvent): void => this.ledger.predicted(e, now);
    // A directive acts before the tick is stepped, so its events would carry the previous, already settled tick.
    for (const d of this.directives) if (d.tick === tick) applyDirective(s, d, (e) => emit({ ...e, tick }));
    stepMatch(s, [i0, i1], emit);
  }

  private stepPred(tick: number): void {
    const k = tick % RING, foe = 1 - this.me;
    const inp: [InputFrame, InputFrame] = [NEUTRAL_INPUT, NEUTRAL_INPUT];
    if (tick <= this.authTick) { inp[0] = this.auth[0][k]; inp[1] = this.auth[1][k]; }
    else { inp[this.me] = this.local[k]; inp[foe] = guessInput(this.last[foe], tick - this.authTick); }
    this.used[0][k] = inp[0]; this.used[1][k] = inp[1];
    this.predict(this.pred, tick, inp[0], inp[1]);
  }

  private spare: MatchState | null = null;
  /**
   * The same moments again with the opponent doing something else from the first tick he is not known for: what becomes of
   * the blow that lands at `tick`? Returns its HitResult, or -1 when there is no such blow then.
   */
  whatIf(tick: number, strike: number, other: InputFrame): number {
    const s = (this.spare ??= createMatch(this.config)), foe = 1 - this.me; let found = -1; copyState(this.conf, s);
    const see = (e: SimEvent): void => { if (e.type === 'contact' && e.who === this.me && e.strike === strike && Math.abs(e.tick - tick) <= 2) found = e.result; };
    for (let t = this.confTick + 1; t <= tick + 2 && found < 0; t++) {
      const k = t % RING, known = t <= this.authTick, inp: [InputFrame, InputFrame] = [NEUTRAL_INPUT, NEUTRAL_INPUT]; inp[this.me] = known ? this.auth[this.me][k] : this.local[k]; inp[foe] = known ? this.auth[foe][k] : other;
      for (const d of this.directives) if (d.tick === t) applyDirective(s, d); stepMatch(s, inp, see);
    }
    return found;
  }

  /** Bring `conf` up to date and repair `pred` if it was wrong. Returns true if the picture changed. */
  reconcile(): boolean {
    const to = Math.min(this.authTick, this.predTick);
    while (this.confTick < to) {
      const t = this.confTick + 1, k = t % RING;
      if (!this.dirty && !(inputEquals(this.auth[0][k], this.used[0][k]) && inputEquals(this.auth[1][k], this.used[1][k]))) this.dirty = true;
      const now = this.predTick; stepTruth(this.conf, this.night, [this.auth[0][k], this.auth[1][k]], this.directives, t, (e) => this.ledger.confirmed(e, now));
      this.confTick = t; this.stats.confirmedTicks++; this.reel.put(this.conf);
      this.ledger.settle(t);
      const want = this.hashes.get(t);
      if (want !== undefined) { this.hashes.delete(t); if (fastHash(this.conf) !== want) this.fail(); }
    }
    if (this.directives.some((d) => d.tick <= this.confTick)) this.directives = this.directives.filter((d) => d.tick > this.confTick);
    if (!this.dirty) return false;
    this.dirty = false;
    const target = this.predTick, depth = target - this.confTick;
    this.stats.rollbacks++; this.stats.resimulated += depth; this.stats.depth[Math.min(MAX_DEPTH, depth)]++;
    copyState(this.conf, this.pred);
    if (depth === 0) copyState(this.conf, this.prev);
    for (let t = this.confTick + 1; t <= target; t++) { if (t === target) copyState(this.pred, this.prev); this.stepPred(t); }
    return true;
  }

  /** Predict one more tick. */
  advance(): void {
    copyState(this.pred, this.prev);
    this.predTick++;
    this.stepPred(this.predTick);
  }
  /** Nothing is moving: stop interpolating. */
  settleView(): void { copyState(this.pred, this.prev); }
}
