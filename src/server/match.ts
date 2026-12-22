/**
 * One authoritative fight. Runs stepMatch at exactly 60 Hz of server time and never waits for anybody:
 * whatever input is here when a tick is due is what that tick uses.
 */
import { NEUTRAL_INPUT, inputEquals, type InputFrame } from '../shared/input';
import { MatchPhase } from '../shared/ids';
import type { Emit, MatchState } from '../shared/state';
import { ROUND_BREAK_SECONDS } from '../shared/constants';
import { createMatch, type MatchConfig } from '../sim';
import { guessInput, stepTruth } from '../net/authority';
import { Night } from '../sim/night';
import { fastHash } from '../net/fastState';
import { ByteWriter, toBase64 } from '../net/bytes';
import { DirectiveKind, MAX_INPUT_AHEAD, MAX_PREDICT, MAX_RECORDS, TICK_MS, encodeTicks, type Directive, type InputPacket } from '../net/protocol';
import { encodeSnapshot } from '../net/stateWire';

export interface MatchTiming {
  loadTimeoutMs: number; startDelayMs: number; resumeDelayMs: number;
  /** No packet for this long: the player is gone. */
  silenceMs: number;
  /** Connected, but the page has sent no input for this long: as good as gone. Until then a frozen page costs only its owner. */
  stallMs: number;
  graceMs: number;
  /** Added to the grace of a player who is back but still loading the fight. */
  loadGraceMs: number;
  /** All pauses by one player together. Stops pausing from becoming a tactic. */
  graceBudgetMs: number; maxPauses: number;
}
export const DEFAULT_TIMING: MatchTiming = { loadTimeoutMs: 30000, startDelayMs: 1200, resumeDelayMs: 3000, silenceMs: 1200, stallMs: 10000, graceMs: 20000, loadGraceMs: 15000, graceBudgetMs: 45000, maxPauses: 8 };

export interface MatchIo {
  send(player: 0 | 1, packet: Uint8Array): void;
  /** Unpredictable 32-bit numbers. */
  random32(): number;
  /** The fight is over. */
  onEnd(state: MatchState, now: number): void;
}

const RING = 256;
const SALT_EVERY = 15;
/** Salts are announced this far ahead, beyond any client's prediction, so they never cause a rollback. */
const SALT_AHEAD = MAX_PREDICT + 2;
const HASH_EVERY = 6;
/** After a stall of the whole server, replay at most this much; the rest of the stall simply did not happen. */
const MAX_BURST = 12;
/** A press that arrives up to this late still happens, now. It never rewinds the opponent. */
const LATE_PRESS_TICKS = 8;
const HEARTBEAT_MS = 100;
/** Lets the last ticks arrive normally. The room then sends the final state reliably to whoever missed them. */
const LINGER_MS = 300;

class Seat {
  connected = true; ready = false; absent = false;
  /** Took the seat back and is loading the fight again. */
  returning = false;
  frames: (InputFrame | null)[] = new Array(RING).fill(null);
  /** Highest tick such that every input after the epoch base up to it has arrived. */
  contiguous = 0;
  last: InputFrame = NEUTRAL_INPUT; lastTick = 0;
  used: InputFrame[] = new Array(RING).fill(NEUTRAL_INPUT);
  altered = new Uint8Array(RING);
  latePress = 0;
  /** Last packet of any kind, and last one from the page itself. */
  heardAt = 0; inputAt = 0; echo = -1; echoAt = 0; rtt = 0;
  ack = 0;
  marginTick = 0; marginMs = 1e9;
  graceUsed = 0; pauses = 0; goneAt = 0;
  late = 0; total = 0;
}

export class MatchHost {
  readonly state: MatchState;
  /** Everything cosmetic that both screens must agree on; goes out with every snapshot. */
  readonly night: Night;
  readonly seats: [Seat, Seat] = [new Seat(), new Seat()];
  tick = 0;
  epoch = 0;
  ended = false;
  mode: 'loading' | 'live' | 'paused' = 'loading';
  private baseTick = 0;
  private baseTime = 0;
  private startedAt: number;
  private directives: Directive[] = [];
  private hashTick = 0; private hash = 0;
  private w = new ByteWriter();
  private heartbeatAt = 0;
  private updatedAt: number;
  private endedAt = 0; private reported = false;
  private hardLimit: number;
  bytesOut = 0; packetsOut = 0;
  /** Observes authoritative events. The game does not need it; tests compare it with what clients heard. */
  tap: Emit | undefined;

  constructor(readonly config: MatchConfig, readonly tag: number, private io: MatchIo, now: number, private timing: MatchTiming = DEFAULT_TIMING) {
    this.state = createMatch(config); this.night = new Night(config.seed);
    this.startedAt = this.updatedAt = now;
    for (const s of this.seats) s.heardAt = s.inputAt = now;
    // The rules end every fight long before this. It only guarantees that a rules bug cannot leak a room.
    this.hardLimit = config.rounds * (config.roundSeconds + ROUND_BREAK_SECONDS + 60) * 60 + 18000;
  }

  snapshot(): string {
    return toBase64(encodeSnapshot({
      state: this.state, night: this.night.encode(), tick: this.tick, epoch: this.epoch,
      inputs: [this.seats[0].used[this.tick % RING], this.seats[1].used[this.tick % RING]],
      directives: this.directives.filter((d) => d.tick > this.tick),
    }, this.config));
  }

  // ------------------------------------------------------------ players
  onInput(p: 0 | 1, k: InputPacket, now: number): void {
    const s = this.seats[p];
    if (k.tag !== this.tag || !s.connected) return;
    s.heardAt = s.inputAt = now; s.echo = k.time; s.echoAt = now; s.rtt = k.rtt;
    if (k.ready) { s.ready = true; s.returning = false; }
    if (k.ack > s.ack && k.ack <= this.tick) s.ack = k.ack;
    if (k.epoch !== this.epoch || this.mode !== 'live' || this.ended) return;
    for (let i = 0; i < k.frames.length; i++) {
      const t = k.first + i, f = k.frames[i], slot = t % RING;
      if (t <= this.tick) {
        // Too late to change what happened. Keep the press alive if the player tapped inside the gap.
        if (s.altered[slot] === 1 && t > this.tick - LATE_PRESS_TICKS && t > this.baseTick) {
          s.latePress |= f.b & ~s.used[slot].b; s.altered[slot] = 2;
          this.noteMargin(s, t, now);
          if (t > s.lastTick) { s.last = f; s.lastTick = t; }
        }
        continue;
      }
      // First write wins: an input cannot be revised after it was sent.
      if (t > this.tick + MAX_INPUT_AHEAD || s.frames[slot]) continue;
      s.frames[slot] = f; this.noteMargin(s, t, now);
    }
    while (s.contiguous < this.tick + MAX_INPUT_AHEAD && s.frames[(s.contiguous + 1) % RING]) s.contiguous++;
  }
  /** The connection works; the page behind it may not be answering. */
  onAlive(p: 0 | 1, now: number): void { const s = this.seats[p]; if (s.connected) s.heardAt = now; }
  private noteMargin(s: Seat, tick: number, now: number): void {
    const m = this.dueAt(tick) - now;
    if (m < s.marginMs) { s.marginMs = m; s.marginTick = tick; }
  }
  detach(p: 0 | 1, now: number): void {
    const s = this.seats[p];
    if (!s.connected) return;
    s.connected = s.returning = false; s.goneAt = now;
    if (this.mode === 'live' && !s.absent) this.pause(p, now);
  }
  /** Seat taken back. The caller sends a fresh snapshot. */
  attach(p: 0 | 1, now: number): void {
    const s = this.seats[p];
    s.connected = s.returning = true; s.ready = false; s.heardAt = s.inputAt = now; s.echo = -1; s.ack = this.tick;
  }
  needsSnapshot(p: 0 | 1): boolean { return this.tick - this.seats[p].ack > MAX_RECORDS; }
  /** The client was given a snapshot of the current tick. */
  acknowledge(p: 0 | 1): void { this.seats[p].ack = this.tick; }

  forfeit(p: 0 | 1, now: number, disconnected = false): void {
    if (this.ended || this.seats[1 - p].absent) return;
    const s = this.seats[p]; s.absent = true;
    this.directives.push({ tick: this.tick + 1, kind: disconnected ? DirectiveKind.Disconnect : DirectiveKind.Forfeit, value: p });
    if (this.mode !== 'live') this.go(now, 0);
  }

  // ------------------------------------------------------------ clock
  private dueAt(tick: number): number { return this.baseTime + (tick - this.baseTick) * TICK_MS; }
  private clockAt(now: number): number { return this.baseTick + (now - this.baseTime) / TICK_MS; }
  nextDue(now: number): number { return this.mode === 'live' && !this.ended ? this.dueAt(this.tick + 1) : now + 20; }

  private newEpoch(): void {
    this.epoch = (this.epoch + 1) & 0xff; this.baseTick = this.tick;
    for (const s of this.seats) { s.frames.fill(null); s.contiguous = this.tick; s.latePress = 0; s.marginTick = 0; s.marginMs = 1e9; s.last = NEUTRAL_INPUT; s.lastTick = this.tick; }
    this.heartbeatAt = 0;
  }
  private pause(p: 0 | 1, now: number): void {
    const s = this.seats[p];
    this.mode = 'paused'; s.goneAt = now; s.pauses++; s.ready = s.returning = false;
    this.newEpoch();
  }
  private go(now: number, delay: number): void {
    for (const s of this.seats) if (s.goneAt) { s.graceUsed += now - s.goneAt; s.goneAt = 0; }
    this.mode = 'live'; this.newEpoch(); this.baseTime = now + delay;
  }
  private graceLeft(p: 0 | 1, now: number): number {
    const s = this.seats[p], t = this.timing;
    if (!s.goneAt) return 0;
    if (s.pauses > t.maxPauses) return 0;
    return Math.max(0, Math.min(t.graceMs, t.graceBudgetMs - s.graceUsed) + (s.returning ? t.loadGraceMs : 0) - (now - s.goneAt));
  }
  private here(p: 0 | 1): boolean { const s = this.seats[p]; return s.absent || (s.connected && s.ready); }

  update(now: number): void {
    if (this.reported) return;
    // If this process was stalled, packets are still waiting to be read: nobody was silent but us.
    if (now - this.updatedAt > 300) for (const s of this.seats) { s.heardAt += now - this.updatedAt; s.inputAt += now - this.updatedAt; }
    this.updatedAt = now;
    const silent = (p: 0 | 1): boolean => { const s = this.seats[p]; return !s.absent && s.connected && (now - s.heardAt > this.timing.silenceMs || now - s.inputAt > this.timing.stallMs); };
    if (this.mode === 'loading') {
      if (this.here(0) && this.here(1)) this.go(now, this.timing.startDelayMs);
      else if (now - this.startedAt > this.timing.loadTimeoutMs) {
        // Someone never finished loading. Start regardless; the usual absence rules take it from there.
        this.go(now, this.timing.startDelayMs);
        for (const p of [0, 1] as const) if (!this.here(p)) { this.pause(p, now); break; }
      }
    } else if (this.mode === 'paused') {
      if (this.here(0) && this.here(1) && !silent(0) && !silent(1)) this.go(now, this.timing.resumeDelayMs);
      else {
        for (const p of [0, 1] as const) {
          const s = this.seats[p];
          if (!s.goneAt && !s.absent && (!s.connected || silent(p))) { s.goneAt = now; s.pauses++; s.ready = false; }
        }
        for (const p of [0, 1] as const) if (this.seats[p].goneAt && this.graceLeft(p, now) <= 0) { this.forfeit(p, now, true); break; }
      }
    } else if (!this.ended) {
      for (const p of [0, 1] as const) if (silent(p)) { this.pause(p, now); return this.flush(now, true); }
      let due = Math.floor(this.clockAt(now)) - this.tick;
      if (due > MAX_BURST) { this.baseTime += (due - MAX_BURST) * TICK_MS; due = MAX_BURST; }
      const stepped = due > 0;
      while (due-- > 0 && !this.ended) this.step(now);
      if (stepped) return this.flush(now, true);
    }
    this.flush(now, false);
    if (this.ended && now - this.endedAt > LINGER_MS) this.conclude(now);
  }
  /** Hand the result to the room, once. */
  conclude(now: number): void { if (this.reported) return; this.reported = true; this.io.onEnd(this.state, now); }

  private take(p: 0 | 1, tick: number): InputFrame {
    const s = this.seats[p], slot = tick % RING, got = s.frames[slot];
    s.total++;
    let f: InputFrame;
    if (s.absent) f = NEUTRAL_INPUT;
    else if (got) { f = got; s.last = got; s.lastTick = tick; }
    else { f = guessInput(s.last, tick - s.lastTick); s.late++; }
    if (s.latePress) { f = { b: f.b | s.latePress, mx: f.mx, mz: f.mz }; s.latePress = 0; }
    s.used[slot] = f; s.altered[slot] = got && inputEquals(got, f) && !s.absent ? 0 : 1;
    return f;
  }

  private step(now: number): void {
    const t = ++this.tick;
    if (t % SALT_EVERY === 0) this.directives.push({ tick: t + SALT_AHEAD, kind: DirectiveKind.Salt, value: this.io.random32() });
    const inputs: [InputFrame, InputFrame] = [this.take(0, t), this.take(1, t)];
    stepTruth(this.state, this.night, inputs, this.directives, t, this.tap);
    for (const s of this.seats) { s.frames[t % RING] = null; if (s.contiguous < t) { s.contiguous = t; while (s.frames[(s.contiguous + 1) % RING]) s.contiguous++; } }
    // Directives stay listed until every client must have them: they are only sent with records.
    if (this.directives[0]?.tick < t - RING) this.directives.shift();
    if (t % HASH_EVERY === 0) { this.hashTick = t; this.hash = fastHash(this.state); }
    if (this.state.phase === MatchPhase.Over || t >= this.hardLimit) { this.ended = true; this.endedAt = now; }
  }

  private flush(now: number, force: boolean): void {
    if (!force && now - this.heartbeatAt < HEARTBEAT_MS) return;
    this.heartbeatAt = now;
    for (const p of [0, 1] as const) {
      const s = this.seats[p], o = this.seats[1 - p];
      if (!s.connected || s.absent && this.reported) continue;
      const first = Math.max(s.ack, this.tick - MAX_RECORDS) + 1;
      const opp: InputFrame[] = [], own: InputFrame[] = []; let altered = false;
      for (let t = first; t <= this.tick; t++) { const k = t % RING; opp.push(o.used[k]); own.push(s.used[k]); if (s.altered[k]) altered = true; }
      const packet = encodeTicks(this.w, {
        tag: this.tag, epoch: this.epoch, paused: this.mode === 'paused', loading: this.mode === 'loading', ended: this.ended,
        opponentUnstable: !o.absent && this.mode === 'live' && now - o.inputAt > 250, opponentGone: this.mode === 'paused' && !this.here(1 - p as 0 | 1) && o.goneAt > 0,
        graceSeconds: this.graceLeft(1 - p as 0 | 1, now) / 1000,
        echo: s.echo, hold: now - s.echoAt, clock: this.mode === 'live' ? this.clockAt(now) : this.tick,
        tick: this.tick, base: this.baseTick, inputAck: s.contiguous,
        marginTick: s.marginTick, marginMs: s.marginMs, hashTick: this.hashTick > this.tick - HASH_EVERY ? this.hashTick : 0, hash: this.hash,
        first, opp, own: altered ? own : null,
        // Directives the client may not have: issued since its last acknowledged tick.
        directives: this.directives.filter((d) => (d.kind === DirectiveKind.Salt ? d.tick - SALT_AHEAD > s.ack : d.tick > s.ack)),
      });
      s.marginTick = 0; s.marginMs = 1e9;
      // An echo older than this says nothing about the link any more.
      if (now - s.echoAt > 250) s.echo = -1;
      this.bytesOut += packet.length; this.packetsOut++;
      this.io.send(p, packet);
    }
  }
}
