/**
 * Turns two overlapping event streams (predicted and authoritative) into one where everything happens once.
 *
 * Predictable events (a thud, a whoosh, a scramble starting) are played the moment the local simulation
 * thinks they happened, because sound that lags the picture feels broken. If the prediction turns out wrong
 * the sound was a phantom; nothing that matters hangs on it. Decisive events wait for the server.
 */
import type { SimEvent } from '../shared/state';
import type { Doubts, Oracle } from './doubts';

/** Same event within this many ticks = the same occurrence, moved slightly by a correction. */
const MATCH_WINDOW = 12;
/** A late correction may still reveal a sound worth playing; older than this it would only confuse. */
const STALE = 40;

export const isPredictable = (e: SimEvent): boolean => {
  switch (e.type) {
    case 'strike': case 'contact': case 'fence': case 'slam': return true;
    case 'grapple': return e.outcome === 'start';
    case 'sub': return e.outcome === 'attempt';
    default: return false;
  }
};
const keyOf = (e: SimEvent): string => {
  switch (e.type) {
    case 'strike': case 'contact': return `${e.type}|${e.who}|${e.strike}`;
    case 'grapple': return `g|${e.who}|${e.move}|${e.outcome}`;
    case 'sub': return `s|${e.who}|${e.sub}|${e.outcome}`;
    default: return `${e.type}|${'who' in e ? e.who : ''}`;
  }
};
interface Entry { key: string; tick: number; confirmed: boolean; /** Result the player was told, for blows. */ told: number }

export class EventLedger {
  private entries: Entry[] = [];
  private out: SimEvent[] = [];
  private confirmedTo = 0;
  /** For measurement: predicted events delivered, and those the server never agreed with, in total and by kind. */
  delivered = 0; phantoms = 0;
  readonly deliveredBy: Record<string, number> = {}; readonly phantomsBy: Record<string, number> = {};

  /** What may be said about blows that are still a guess. Set by the session. */
  doubts: { of: Doubts; oracle: Oracle } | null = null;

  predicted(e: SimEvent, now: number): void {
    if (!isPredictable(e)) return;
    const key = keyOf(e);
    if (this.entries.some((x) => x.key === key && Math.abs(x.tick - e.tick) <= MATCH_WINDOW)) return;
    const say = e.type === 'contact' && this.doubts ? this.doubts.of.first(e, this.doubts.oracle) : e;
    this.entries.push({ key, tick: e.tick, confirmed: false, told: e.type === 'contact' ? e.result : -1 });
    if (now - e.tick <= STALE) { this.out.push(say); this.delivered++; this.deliveredBy[e.type] = (this.deliveredBy[e.type] ?? 0) + 1; }
  }
  confirmed(e: SimEvent, now: number): void {
    // Re-stepping after a resync replays ticks already accounted for.
    if (e.tick <= this.confirmedTo) return;
    if (!isPredictable(e)) { this.out.push(e); return; }
    const key = keyOf(e);
    const x = this.entries.find((y) => !y.confirmed && y.key === key && Math.abs(y.tick - e.tick) <= MATCH_WINDOW);
    if (x) { x.confirmed = true; x.tick = e.tick; if (e.type === 'contact' && now - e.tick <= STALE) { const more = this.doubts?.of.settled(e, x.told, now); if (more) this.out.push(more); } return; }
    this.entries.push({ key, tick: e.tick, confirmed: true, told: e.type === 'contact' ? e.result : -1 });
    if (now - e.tick <= STALE) this.out.push(e);
  }
  /** Say something outside the count of events: the second half of a blow. */
  add(e: SimEvent): void { this.out.push(e); }
  /** The confirmed simulation has finished `tick`. */
  settle(tick: number): void {
    if (tick <= this.confirmedTo) return;
    this.confirmedTo = tick;
    if (this.entries.length && this.entries[0].tick < tick - 60) {
      this.entries = this.entries.filter((x) => { const keep = x.tick >= tick - 60; if (!keep && !x.confirmed) { this.phantoms++; const k = x.key.split('|')[0], t = k === 'g' ? 'grapple' : k === 's' ? 'sub' : k; this.phantomsBy[t] = (this.phantomsBy[t] ?? 0) + 1; } return keep; });
    }
  }
  drain(): SimEvent[] { const o = this.out; this.out = []; return o; }
}
