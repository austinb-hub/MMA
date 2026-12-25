/** One of two players on this machine: a controller of his own, or a side of the keyboard. */
import type { Bindings, Device, Layout } from './bindings';
import { Hands, type PadState } from './hands';
import { brandOf, type Brand, type PadPrefs } from './pads';

/** Two keyboards on one machine cannot be told apart by a browser, so it is the side of the keyboard that counts, on one or on two. */
export type Source = { kind: 'keys'; side: 'left' | 'right' } | { kind: 'pad'; index: number };
export const sameSource = (a: Source | null, b: Source): boolean => !!a && (a.kind === 'pad' ? b.kind === 'pad' && a.index === b.index : b.kind === 'keys' && a.side === b.side);

export interface SeatHome { readonly layouts: Record<Layout, Bindings>; readonly prefs: PadPrefs; readonly version: number }
export class Seat extends Hands {
  readonly device: Device; private own = 0; private numpad = false; private who_: Brand | undefined;
  /** `alone`: nobody else is on the keyboard, so he has all of it, with the keys he always uses. */
  constructor(private readonly home: SeatHome, readonly who: 0 | 1, public source: Source, private readonly alone: boolean) { super(); this.device = source.kind === 'pad' ? 'gamepad' : 'keyboard'; this.mirror = who === 1; }
  protected get prefs(): PadPrefs { return this.home.prefs; }
  get version(): number { return this.own + this.home.version; }
  override get brand(): Brand | undefined { return this.who_; }
  private get layout(): Layout { return this.source.kind === 'pad' ? (this.who ? 'second' : 'gamepad') : this.alone ? 'keyboard' : this.source.side; }
  get bindings(): Record<Device, Bindings> {
    const b = this.home.layouts[this.layout]; if (this.source.kind === 'pad') return { keyboard: NONE, gamepad: b };
    // On a keyboard with a number pad the hints name the keys his hand is on.
    return { gamepad: NONE, keyboard: this.numpad ? (Object.fromEntries(Object.entries(b).map(([a, c]) => [a, [...c].reverse()])) as Bindings) : b };
  }
  /** Is this key one of his? */
  owns(code: string): boolean { return this.source.kind === 'keys' && Object.values(this.home.layouts[this.layout]).some((c) => c.includes(code)); }
  key(code: string, down: boolean): void {
    if (this.source.kind !== 'keys') return; const pad = code.startsWith('Numpad'); if (down && !this.alone && !code.startsWith('Arrow') && this.owns(code) && pad !== this.numpad) { this.numpad = pad; this.own++; }
    if (down) this.keysDown.add(code); else if (!this.keysDown.delete(code)) return; this.refresh();
  }
  feed(s: PadState | null): void { const b = s ? (this.home.prefs.icons === 'auto' ? brandOf(s.pad.id) : this.home.prefs.icons) : this.who_; if (b !== this.who_) { this.who_ = b; this.own++; } this.take(s, true); }
}
const NONE = new Proxy({}, { get: () => [] }) as Bindings;
