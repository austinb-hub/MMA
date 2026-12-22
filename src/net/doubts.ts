/**
 * Blows that look landed but might still turn out stopped.
 *
 * On a slow link the opponent's last tenth of a second is a guess, and a guard he has just raised is the commonest thing
 * the guess misses. Showing the full snap of a clean hit and then taking it back is the worst of both worlds; waiting with
 * everything until the server has spoken would make every blow feel late. So the contact is always answered at once, and
 * the question is asked "could a guard I have not heard of yet have stopped this?". If it could, the first answer is only
 * what is true either way, a dull touch. The rest, the crack and the head going back, follows the moment the answer is no.
 * Nobody's input waits for any of this.
 */
import { Btn, type InputFrame } from '../shared/input';
import { HitResult } from '../shared/ids';
import type { FighterState, MatchState, SimEvent } from '../shared/state';

export type Contact = Extract<SimEvent, { type: 'contact' }>;
export const landed = (r: number): boolean => r === HitResult.Clean || r === HitResult.Partial;
/** What he may have been doing that would have stopped it. */
const GUARDS: readonly InputFrame[] = [{ b: Btn.Guard, mx: 0, mz: 0 }, { b: Btn.Guard | Btn.Body, mx: 0, mz: 0 }];
/** How much of a blow is certain before the answer is in. */
const TOUCH = 0.45;
/** Ticks of delay made up per displayed tick, and the most that is made up: later than that the snap would only confuse. */
const CATCH_UP = 0.35, MOST_LAG = 14;

export interface Oracle { readonly authTick: number; whatIf(tick: number, strike: number, other: InputFrame): number }
interface Doubt { e: Contact; open: boolean; lag: number }

export class Doubts {
  private list: Doubt[] = []; private at = 0;
  /** For measurement: blows that were first shown as a touch, and how many of those were stopped after all. */ softened = 0; saved = 0; private readonly soft: number[] = []; wasSoft(e: Contact): boolean { return this.soft.some((t) => Math.abs(t - e.tick) <= 12); }
  constructor(private readonly me: number) {}

  /** A blow is about to be told for the first time. Returns what may be said about it now. */
  first(e: Contact, o: Oracle): Contact {
    if (e.who !== this.me || !landed(e.result) || e.tick <= o.authTick || !this.unsure(e, o)) return e;
    this.softened++; this.soft.push(e.tick); this.list.push({ e, open: true, lag: 0 }); return { ...e, result: HitResult.Partial, power: e.power * TOUCH, cut: false };
  }
  private unsure(e: Contact, o: Oracle): boolean { return GUARDS.some((g) => !landed(o.whatIf(e.tick, e.strike, g))); }
  /** Once a picture: what has become clear since the last one? Returns blows whose second half is due now. */
  review(o: Oracle, tick: number): Contact[] {
    const due: Contact[] = []; for (const d of this.list) if (d.open && d.e.tick > o.authTick && !this.unsure(d.e, o)) { this.reveal(d, tick); due.push({ ...d.e, late: true }); }
    this.list = this.list.filter((d) => tick - d.e.tick < 60); return due;
  }
  /** The server has spoken. Returns the blow if there is more to tell than was told. `told` is what the player was shown. */
  settled(e: Contact, told: number, tick: number): Contact | null {
    if (e.who !== this.me) return null; const d = this.list.find((x) => x.e.strike === e.strike && Math.abs(x.e.tick - e.tick) <= 12);
    if (d) { if (!d.open) return null; if (!landed(e.result)) { d.open = false; this.saved++; this.list.splice(this.list.indexOf(d), 1); return null; } d.e = e; this.reveal(d, tick); return { ...e, late: true }; }
    // Shown as stopped, and it was not: he let go of his guard in time to be hit. The hit is played when it is known.
    if (landed(e.result) && !landed(told)) { const n: Doubt = { e, open: true, lag: 0 }; this.list.push(n); this.reveal(n, tick); return { ...e, late: true }; } return null;
  }
  private reveal(d: Doubt, tick: number): void { d.open = false; d.lag = Math.min(MOST_LAG, Math.max(0, tick - d.e.tick)); }

  /** The victim's reaction in the picture: held at a touch while in doubt, then played from its beginning and caught up. */
  apply(prev: MatchState, curr: MatchState, tick: number): void {
    const dt = Math.max(0, tick - this.at); this.at = tick;
    for (const d of this.list) {
      if (!d.open && d.lag <= 0) continue; if (!d.open) d.lag = Math.max(0, d.lag - dt * CATCH_UP);
      for (const s of [prev, curr]) { const f = s.fighters[d.e.victim]; if (this.same(f, d, s.tick)) { const r = f.react; if (d.open) { r.result = HitResult.Partial; r.mag *= TOUCH; } else r.t = Math.max(0, r.t - d.lag); } }
    }
  }
  private same(f: FighterState, d: Doubt, tick: number): boolean { return f.react.strike === d.e.strike && Math.abs(tick - f.react.t - d.e.tick) <= 3; }
}
