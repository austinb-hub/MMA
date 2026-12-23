/** OnlineSession: the client's half of an online fight. Pure logic: time and transport are passed in, so tests run it in virtual time. */
import { NEUTRAL_INPUT, sanitizeInput, type InputFrame } from '../shared/input';
import type { FightView } from '../shared/renderer';
import type { MatchSession, SessionStatus } from '../shared/session';
import type { SimEvent } from '../shared/state';
import type { MatchConfig } from '../sim';
import type { Night } from '../sim/night';
import { ByteWriter, fromBase64 } from './bytes';
import { NetClock } from './clock';
import { Doubts } from './doubts';
import { EventLedger } from './ledger';
import { MAX_PREDICT, encodeInput, newer8, type TicksPacket } from './protocol';
import { Rollback } from './rollback';
import { Smoother } from './smoothing';
import { decodeSnapshot } from './stateWire';
import { Verdicts } from './verdicts';

export interface SessionPort {
  now(): number;
  sendFast(b: Uint8Array): void;
  /** Ask the server for a full snapshot over the reliable channel. */
  requestSync(): void;
  transport(): 'websocket' | 'webrtc';
}

/** After this long without update(), the page is assumed hidden or starved and pump() takes over. */
const PUMP_AFTER_MS = 40;
/** Longer than this without a rendered frame means nobody is watching: stand still with no buttons held. */
const HIDDEN_AFTER_MS = 400;
/** Most ticks to simulate in one call before giving up on catching up smoothly. */
const MAX_CATCH_UP = 40;
const KEEPALIVE_MS = 100;

export class OnlineSession implements MatchSession {
  readonly clock = new NetClock();
  readonly ledger = new EventLedger();
  rb: Rollback;
  private smooth: Smoother;
  readonly verdicts = new Verdicts();
  readonly doubts: Doubts;
  private w = new ByteWriter();
  private epoch: number;
  private base: number;
  private ready = false;
  private closed = false;
  private finished = false;
  private live = false;
  private nextInput: number;
  private inputAck = 0;
  private carry = 0;
  private sentTo = 0;
  private lastSample: () => InputFrame = () => NEUTRAL_INPUT;
  private lastFrame = 0;
  private lastAdvance = 0;
  private lastSent = -1e9;
  private lastHeard: number;
  private syncAsked = -1e9;
  private packet: TicksPacket | null = null;
  private seenTick = new Int32Array(64).fill(-1);
  private alpha = 1;
  private viewFresh = false;
  private selfState: SessionStatus['self'] = 'ok';
  private statusOut: SessionStatus = { online: true, rttMs: 0, jitterMs: 0, lossPct: 0, rollbackTicks: 0, inputDelay: 1, transport: 'websocket', opponent: 'ok', graceSeconds: 0, self: 'ok', phase: 'loading', countdownSeconds: 0 };
  private received = 0; private expected = 0; private lossAt = 0; private newestSeen = 0;

  constructor(readonly config: MatchConfig, readonly localIndex: 0 | 1, readonly tag: number, snapshot: string, private port: SessionPort) {
    const snap = decodeSnapshot(fromBase64(snapshot), config);
    this.rb = new Rollback(config, snap, localIndex, this.ledger);
    this.smooth = new Smoother(config, snap.state); this.doubts = new Doubts(localIndex); this.ledger.doubts = { of: this.doubts, oracle: this.rb };
    this.epoch = snap.epoch; this.base = snap.tick; this.nextInput = snap.tick + 1; this.inputAck = snap.tick;
    this.clock.restart(snap.tick);
    this.lastHeard = port.now();
  }

  // ------------------------------------------------------------ app side
  update(nowMs: number, sample: () => InputFrame): void {
    if (this.closed) return;
    const real = this.port.now();
    // rAF timestamps are smoother than the time of the call, but only usable if they are on the same clock.
    const now = Math.abs(nowMs - real) < 50 ? nowMs : real;
    this.ready = true; this.lastSample = sample; this.lastFrame = real;
    this.advance(Math.max(now, this.lastAdvance), sample);
  }
  /** Called by a timer that keeps running in hidden tabs. */
  pump(): void {
    if (this.closed || !this.ready) return;
    const now = this.port.now();
    if (now - this.lastAdvance < PUMP_AFTER_MS) return;
    this.advance(now, now - this.lastFrame > HIDDEN_AFTER_MS ? () => NEUTRAL_INPUT : this.lastSample);
  }
  view(): FightView {
    if (!this.viewFresh) { this.smooth.render(this.rb.prev, this.rb.pred); this.verdicts.apply(this.smooth.prev, this.smooth.curr, this.rb.conf, this.rb.predTick); this.doubts.apply(this.smooth.prev, this.smooth.curr, this.rb.predTick); this.viewFresh = true; }
    return { prev: this.smooth.prev, curr: this.smooth.curr, alpha: this.alpha, conf: this.rb.conf, reel: this.rb.reel };
  }
  drainEvents(): SimEvent[] { return this.ledger.drain(); }
  dispose(): void { this.closed = true; }
  get night(): Night { return this.rb.night; }
  get disposed(): boolean { return this.closed; }
  get corrections(): readonly number[] { return this.smooth.corrections; }

  get status(): SessionStatus {
    const s = this.statusOut, p = this.packet, now = this.port.now(), silent = now - this.lastHeard;
    s.rttMs = Math.round(this.clock.rtt); s.jitterMs = Math.round(this.clock.jitter); s.inputDelay = this.clock.inputDelay;
    s.rollbackTicks = Math.max(0, this.rb.predTick - this.rb.authTick); s.transport = this.port.transport();
    s.self = this.selfState === 'ok' && silent > 1500 && !this.finished ? 'reconnecting' : this.selfState;
    if (p) {
      s.opponent = p.opponentGone ? 'gone' : p.opponentUnstable ? 'unstable' : 'ok'; s.graceSeconds = p.opponentGone ? p.graceSeconds : 0;
      const untilStart = p.paused || p.loading || !this.clock.ready ? 0 : (this.base - this.clock.serverNow(now)) / 60;
      s.phase = p.ended && this.rb.predTick >= p.tick ? 'ended' : p.loading ? 'loading' : p.paused ? 'paused' : untilStart > 0 ? 'countdown' : 'live';
      s.countdownSeconds = Math.max(0, untilStart);
    }
    if (this.finished) { s.phase = 'ended'; s.countdownSeconds = 0; }
    return s;
  }

  // ------------------------------------------------------------ network side
  /** The room has moved on to the results: no more packets will come, and that is fine. */
  finish(): void { this.finished = true; }
  setSelf(s: SessionStatus['self']): void { this.selfState = s; }

  /** Reliable snapshot: on (re)joining or after a divergence. */
  onSnapshot(b64: string): void {
    const snap = decodeSnapshot(fromBase64(b64), this.config);
    this.syncAsked = -1e9;
    this.correct(() => { this.rb.restore(snap); if (snap.epoch !== this.epoch) this.enterEpoch(snap.epoch, snap.tick); this.rb.reconcile(); });
  }

  onTicks(p: TicksPacket): void {
    if (this.closed || p.tag !== this.tag) return;
    const now = this.port.now(), rb = this.rb;
    this.lastHeard = now;
    // The newest record a packet carries doubles as its sequence number.
    if (p.tick > this.newestSeen) { this.expected += Math.min(60, p.tick - this.newestSeen); this.newestSeen = p.tick; }
    if (this.seenTick[p.tick & 63] !== p.tick) { this.seenTick[p.tick & 63] = p.tick; this.received++; }
    if (now - this.lossAt > 2000) {
      const l = this.expected ? Math.max(0, 1 - this.received / this.expected) * 100 : 0;
      this.statusOut.lossPct = this.lossAt ? Math.round(this.statusOut.lossPct * 0.5 + l * 0.5) : 0; this.lossAt = now; this.expected = this.received = 0;
    }
    let rtt = -1;
    if (p.echo >= 0) { rtt = ((Math.round(now) - p.echo) & 0xffff) - p.hold; if (rtt >= 0 && rtt < 5000) this.clock.onRtt(rtt); else rtt = -1; }

    // Old epochs still carry valid history, but nothing about the present.
    const current = p.epoch === this.epoch || newer8(p.epoch, this.epoch);
    if (p.epoch !== this.epoch && current) this.correct(() => this.enterEpoch(p.epoch, p.base));
    if (current) {
      if (!this.packet || p.tick >= this.packet.tick || p.epoch !== this.packet.epoch) this.packet = p;
      if (!p.paused && !p.loading && !p.ended && rtt >= 0) this.clock.onClock(now, p.clock, rtt);
      if (p.marginTick) this.clock.onMargin(p.marginTick, p.marginMs);
      if (p.inputAck > this.inputAck) this.inputAck = p.inputAck;
    }
    for (const d of p.directives) rb.addDirective(d);
    if (p.opp.length) {
      if (p.first > rb.authTick + 1) this.askSync(now);
      // "As you sent them" is only an answer for somebody who still knows what he sent.
      let own = p.own; if (!own) { own = []; for (let i = 0; i < p.opp.length && (p.first + i <= rb.authTick || rb.hasLocal(p.first + i)); i++) own.push(rb.getLocal(p.first + i)); if (own.length < p.opp.length) this.askSync(now); }
      const me = this.localIndex === 0, opp = p.opp.slice(0, own.length);
      rb.addRecords(p.first, me ? own : opp, me ? opp : own);
    }
    if (p.hashTick) rb.expectHash(p.hashTick, p.hash);
    // The prediction is repaired once per picture, in advance(): a slow machine finds a dozen packets waiting, and rebuilding for each
    // of them would make it slower still.
  }

  private askSync(now: number): void { if (now - this.syncAsked > 500) { this.syncAsked = now; this.port.requestSync(); } }

  private enterEpoch(epoch: number, base: number): void {
    this.epoch = epoch; this.base = base; this.live = false;
    this.rb.truncate(base);
    this.nextInput = base + 1; this.inputAck = base; this.carry = 0; this.sentTo = base;
    this.clock.restart(Math.min(base, this.rb.predTick));
  }

  /** Run something that may change the predicted state, and hide how far bodies moved. */
  private correct(f: () => unknown): void {
    this.smooth.before(this.rb.prev, this.rb.pred, this.alpha);
    f();
    this.smooth.after(this.rb.prev, this.rb.pred, this.alpha);
    this.viewFresh = false;
  }

  private advance(now: number, sample: () => InputFrame): void {
    const dt = now - this.lastAdvance; this.lastAdvance = now;
    const rb = this.rb, p = this.packet;
    this.smooth.decay(dt); this.viewFresh = false;
    const stopped = !p || p.paused || p.loading;
    this.correct(() => rb.reconcile());
    if (rb.desynced) this.askSync(now);
    if (!stopped && this.clock.ready) {
      this.clock.update(now);
      let target = Math.floor(this.clock.position);
      if (p.ended) target = Math.min(target, p.tick);
      // Too little news from the server: hold the picture rather than invent the fight.
      target = Math.min(target, rb.authTick + MAX_PREDICT);
      if (target > rb.predTick) this.live = true;
      if (target - rb.predTick > MAX_CATCH_UP) this.skipTo(target - 1);
      while (rb.predTick < target) { this.fillInputs(rb.predTick + 1, sample); rb.advance(); }
      this.alpha = rb.predTick >= this.clock.position ? 1 : Math.min(1, this.clock.position - rb.predTick);
      if (!this.live || (p.ended && rb.predTick >= p.tick)) { rb.settleView(); this.alpha = 1; }
      this.correct(() => rb.reconcile());
    } else if (this.live || stopped) { this.correct(() => { rb.reconcile(); rb.settleView(); }); this.alpha = 1; }
    for (const e of this.doubts.review(rb, rb.predTick)) this.ledger.add(e);
    this.send(now);
  }

  /** The page was frozen for a while. The missed ticks were played without us; join at the present. */
  private skipTo(tick: number): void {
    const rb = this.rb;
    this.correct(() => { while (rb.predTick < tick) { if (rb.predTick + 1 >= this.nextInput) { rb.setLocal(this.nextInput, NEUTRAL_INPUT); this.nextInput++; } rb.advance(); } });
  }

  /** Make sure this player's input exists for `tick` and for the input delay beyond it. */
  private fillInputs(tick: number, sample: () => InputFrame): void {
    const i = sanitizeInput(sample());
    const until = tick + this.clock.inputDelay;
    // When the delay shrinks there is one sample too many: keep its presses for the next slot.
    if (this.nextInput > until) { this.carry |= i.b; return; }
    while (this.nextInput <= until) {
      this.rb.setLocal(this.nextInput, { b: i.b | this.carry, mx: i.mx, mz: i.mz });
      this.carry = 0; this.clock.noteInput(this.nextInput, this.lastAdvance); this.nextInput++;
    }
  }

  private send(now: number): void {
    const newest = this.nextInput - 1;
    const news = this.live && newest > this.sentTo;
    if (!news && now - this.lastSent < KEEPALIVE_MS) return;
    // Everything the server has not acknowledged, and always whatever is new: even if it is already too late to
    // use, the server's report of how late it was is what teaches the clock to run further ahead.
    const first = Math.max(this.base, newest - 60, Math.min(this.sentTo, Math.max(this.inputAck, this.rb.authTick))) + 1, frames: InputFrame[] = [];
    this.lastSent = now; this.sentTo = newest;
    for (let t = first; t <= newest; t++) frames.push(this.rb.getLocal(t));
    this.port.sendFast(encodeInput(this.w, { tag: this.tag, epoch: this.epoch, time: Math.round(this.port.now()), ack: this.rb.authTick, rtt: this.clock.rtt, ready: this.ready, first, frames }));
  }
}
