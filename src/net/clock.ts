/**
 * Decides which tick the player should be seeing right now.
 *
 * The client runs ahead of the server by just enough that its inputs arrive before they are needed.
 * "Enough" is measured, not assumed: the server reports how early inputs arrived, which accounts for
 * one-way asymmetry, jitter, packet loss and frame-rate quantisation in one number.
 */
import { TICK_MS } from './protocol';

const OFFSET_WINDOW_MS = 4000;
const NEED_WINDOW = 240;
/** Share of inputs allowed to be late. Chasing the last few would deepen every rollback for their sake. */
const LATE_SHARE = 0.015;
const SAFETY_MS = 2;
const MAX_LEAD_MS = 420;
/** Beyond this error, slewing would take too long: jump. */
const SNAP_TICKS = 14;
const MAX_SLEW = 0.05;

export class NetClock {
  rtt = 0; jitter = 0;
  inputDelay = 1;
  /** Displayed position in ticks, fractional. */
  position = 0;
  /** ms ahead of the server the displayed input tick runs. */
  lead = 0;
  private offsets: { at: number; rtt: number; offset: number }[] = [];
  /** Measured travel time of recent inputs, creation to arrival, on the estimated server clock. */
  private transits: number[] = [];
  private bornAt = new Float64Array(256);
  private frameMs = TICK_MS;
  private synced = false;
  private lastDelayChange = -1e9;
  private lastAt = 0;

  /** The server's clock restarted: old measurements of where it stands are void, what we know of the link is not. */
  restart(position: number): void { this.offsets.length = 0; this.synced = false; this.position = position; }

  onRtt(sample: number): void {
    if (this.rtt === 0) { this.rtt = sample; this.jitter = sample / 8; return; }
    this.jitter += (Math.abs(sample - this.rtt) - this.jitter) / 16;
    this.rtt += (sample - this.rtt) / 12;
  }
  /** `serverTicks`: server clock at the moment the packet left. */
  onClock(now: number, serverTicks: number, rttSample: number): void {
    while (this.offsets.length && this.offsets[0].at < now - OFFSET_WINDOW_MS) this.offsets.shift();
    this.offsets.push({ at: now, rtt: rttSample, offset: serverTicks * TICK_MS + rttSample / 2 - now });
  }
  /** Input for `tick` is being created now. */
  noteInput(tick: number, now: number): void { this.bornAt[tick & 255] = this.ready ? now + this.offset() : NaN; }
  onMargin(tick: number, marginMs: number): void {
    const transit = tick * TICK_MS - marginMs - this.bornAt[tick & 255];
    if (!Number.isFinite(transit)) return;
    this.transits.push(transit);
    if (this.transits.length > NEED_WINDOW) this.transits.shift();
  }

  private offset(): number { let best = this.offsets[0]; for (const o of this.offsets) if (o.rtt < best.rtt) best = o; return best.offset; }
  private wantedLead(): number {
    // Until the server has reported on real inputs, assume a symmetric link and leave room for jitter.
    let travel = this.rtt / 2 + 2 * this.jitter + 8;
    if (this.transits.length >= 20) { const sorted = this.transits.slice().sort((a, b) => b - a); travel = sorted[Math.floor(sorted.length * LATE_SHARE)]; }
    // Inputs are born on frames, up to one frame after the moment their tick is reached.
    return Math.max(0, Math.min(MAX_LEAD_MS, travel + this.frameMs + SAFETY_MS));
  }
  private adaptDelay(now: number): void {
    // A little input delay buys a shallower rollback. It only pays on slower links, and changing it is felt, so rarely.
    const want = this.rtt < 45 ? 1 : this.rtt < 110 ? 2 : 3, rtt = this.rtt;
    const clear = want > this.inputDelay ? rtt > (this.inputDelay === 1 ? 55 : 120) : rtt < (this.inputDelay === 3 ? 95 : 35);
    if (want !== this.inputDelay && (!this.synced || (clear && now - this.lastDelayChange > 5000))) { this.inputDelay = want; this.lastDelayChange = now; }
  }

  get ready(): boolean { return this.offsets.length >= 1; }
  /** Server clock now, in ticks. */
  serverNow(now: number): number { return (now + this.offset()) / TICK_MS; }

  /** Advance `position` to `now`. */
  update(now: number): void {
    const dt = Math.max(0, now - this.lastAt); this.lastAt = now;
    if (dt > 0) this.frameMs += (Math.min(50, dt) - this.frameMs) * 0.05;
    if (!this.ready) return;
    this.adaptDelay(now);
    const want = this.wantedLead();
    this.lead = this.synced ? this.lead + Math.max(-dt * 0.05, Math.min(dt * 0.1, want - this.lead)) : want;
    const target = (now + this.offset() + this.lead) / TICK_MS - this.inputDelay;
    if (!this.synced) { this.position = target; this.synced = true; return; }
    const next = this.position + dt / TICK_MS, err = target - next;
    if (Math.abs(err) > SNAP_TICKS) this.position = target;
    else this.position = next + Math.max(-MAX_SLEW, Math.min(MAX_SLEW, err * 0.03)) * (dt / TICK_MS);
  }
}
