import { ACTIONS, learnKeycap, loadBindings, saveBindings, type Bindings, type Device, type Layout } from './bindings';
import { toFighterFrame } from './direction';
import { Hands, type PadState } from './hands';
import { Seat, sameSource, type Source } from './seat';
import { brandOf, loadPadPrefs, menuButtons, padLook, savePadPrefs, type Brand, type PadPrefs } from './pads';

export * from './bindings';
export * from './pads';
export { Hands } from './hands';
export { Seat, sameSource, type Source } from './seat';
export { toFighterFrame };

/** Menu intents, from either device. */
export type NavIntent = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause' | 'tabPrev' | 'tabNext' | 'erase';

const TRIGGER_ON = 0.35, TRIGGER_OFF = 0.22;
const stick = (x: number, y: number, dead: number): [number, number] => {
  const m = Math.hypot(x, y);
  if (m < dead) return [0, 0];
  const k = Math.min(1, (m - dead) / (0.95 - dead)) / m;
  return [x * k, y * k];
};

/** Pads that do not follow the standard mapping report the d-pad as one axis with eight positions, clockwise from the top. */
const hat = (v: number | undefined, down: Set<string>): void => { if (v === undefined || Math.abs(v) > 1.01) return; const k = Math.round(((v + 1) * 7) / 2); if (k === 7 || k < 2) down.add('b12'); if (k > 0 && k < 4) down.add('b15'); if (k > 2 && k < 6) down.add('b13'); if (k > 4) down.add('b14'); };

/** Arrows and Enter are the right side of a keyboard, W A S D and Space the left one. */
const RIGHT_HAND = /^(Arrow|Enter|Numpad)/;
interface PadMemory extends PadState { nav: Map<NavIntent, number> }

/** Keyboard and gamepads to InputFrame, and to the menus. One instance lives for the whole app. */
export class InputManager extends Hands {
  readonly layouts: Record<Layout, Bindings> = loadBindings();
  get bindings(): Record<Device, Bindings> { return this.layouts; }
  /** Last device touched: control hints show its labels. */
  device: Device = 'keyboard';
  onDevice: (d: Device) => void = () => {};
  /** A controller went away, or came back. */
  onPad: (here: boolean, index: number) => void = () => {};
  prefs: PadPrefs = loadPadPrefs();
  version = 0;
  /** The stick that does not walk through menus: how far a page should be moving, and somebody on show turning, -1..1. */
  scroll = 0; turn = 0;
  /** Every controller there is, and the one used last: with one player it does not matter which he picks up. */
  private readonly pads = new Map<number, PadMemory>(); private readonly lost = new Set<number>(); private active = -1;
  /** Menu navigation. Returns true when the intent was used, so the key's default action is suppressed. */
  onNav: (n: NavIntent, repeat: boolean, from: Source) => boolean = () => false;
  /** Set while the controls screen waits for a new binding. */
  capture: ((device: Device, code: string) => void) | null = null;
  /** When false, keys reach menus and text fields; when true the fight owns them. */
  fighting = false;
  /** Two players on this machine, each with his own keys or controller. */
  seats: readonly [Seat, Seat] | null = null;
  private readonly off: (() => void)[] = [];

  constructor(target: Window = window) {
    super();
    padLook.swapped = this.prefs.swapped; if (this.prefs.icons !== 'auto') padLook.brand = this.prefs.icons;
    const on = <K extends keyof WindowEventMap>(k: K, f: (e: WindowEventMap[K]) => void): void => {
      target.addEventListener(k, f, { capture: true });
      this.off.push(() => target.removeEventListener(k, f, { capture: true }));
    };
    on('keydown', (e) => this.key(e, true));
    on('keyup', (e) => this.key(e, false));
    on('blur', () => this.releaseAll());
    const vis = (): void => { if (document.hidden) this.releaseAll(); };
    document.addEventListener('visibilitychange', vis);
    this.off.push(() => document.removeEventListener('visibilitychange', vis));
  }

  private setDevice(d: Device): void { if (d !== this.device) { this.device = d; this.onDevice(d); } }

  private key(e: KeyboardEvent, down: boolean): void {
    if (down && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey && !e.isComposing) learnKeycap(e.code, e.key);
    if (down && this.capture) {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) this.capture('keyboard', e.code);
      return;
    }
    const typing = e.target instanceof HTMLElement && (e.target.matches('input:not([type=range]):not([type=checkbox]), textarea, select') || e.target.isContentEditable);
    if (down) {
      this.setDevice('keyboard');
      if (!typing || e.code === 'Escape' || e.code === 'Enter') {
        const nav = this.navFromKey(e);
        if (nav && this.onNav(nav, e.repeat, { kind: 'keys', side: RIGHT_HAND.test(e.code) ? 'right' : 'left' })) { e.preventDefault(); e.stopPropagation(); return; }
      }
    }
    if (typing || !this.fighting) { if (!down) this.lift(e.code); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) { if (!down) this.lift(e.code); return; }
    if (this.seats) { const his = this.seats.find((x) => x.owns(e.code)); if (his) e.preventDefault(); if (!e.repeat) his?.key(e.code, down); return; }
    if (ACTIONS.some((a) => this.bindings.keyboard[a].includes(e.code))) e.preventDefault();
    if (e.repeat) return;
    if (down) this.keysDown.add(e.code); else this.keysDown.delete(e.code);
    this.refresh();
  }
  private lift(code: string): void { this.seats?.forEach((x) => x.key(code, false)); if (this.keysDown.delete(code)) this.refresh(); }

  private navFromKey(e: KeyboardEvent): NavIntent | null {
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    if (e.code === 'Escape') return this.fighting ? 'pause' : 'back';
    if (this.fighting) return null;
    switch (e.code) {
      case 'ArrowUp': case 'KeyW': return 'up';
      case 'ArrowDown': case 'KeyS': return 'down';
      case 'ArrowLeft': case 'KeyA': return 'left';
      case 'ArrowRight': case 'KeyD': return 'right';
      case 'Enter': case 'Space': return 'confirm';
      case 'KeyQ': return 'tabPrev';
      case 'KeyE': return 'tabNext';
      default: return null;
    }
  }

  /** Call once per rendered frame, before the session samples. */
  poll(nowMs: number): void {
    const here = new Map<number, Gamepad>();
    try { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.buttons.length >= 10) here.set(p.index, p); } catch { /* Blocked by permissions policy: keyboard still works. */ }
    for (const i of [...this.pads.keys()]) if (!here.has(i)) { this.pads.delete(i); this.lost.add(i); this.onPad(false, i); }
    const all: [number, string[]][] = [];
    for (const [i, pad] of here) {
      const was = this.pads.get(i), down = new Set<string>();
      pad.buttons.forEach((b, k) => { const c = `b${k}`; if (k === 6 || k === 7 ? b.value > (was?.down.has(c) ? TRIGGER_OFF : TRIGGER_ON) : b.pressed) down.add(c); });
      if (pad.mapping !== 'standard') hat(pad.axes[9], down);
      const l = stick(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), this.prefs.dead), r = stick(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0), this.prefs.dead), fresh = [...down].filter((c) => !was?.down.has(c));
      this.pads.set(i, { pad, down, l, r, nav: was?.nav ?? new Map() }); all.push([i, fresh]); if (!was && this.lost.delete(i)) this.onPad(true, i);
      // A worn stick that never quite rests must not take the hints away from somebody at the keyboard.
      if (fresh.length || Math.hypot(...(this.prefs.swapped ? r : l)) > 0.5) { this.active = i; this.setDevice('gamepad'); }
      // His came back in another socket, or he took a third one.
      if (fresh.length && this.seats && !this.seats.some((x) => x.source.kind === 'pad' && x.source.index === i)) { const empty = this.seats.find((x) => x.source.kind === 'pad' && !here.has(x.source.index)); if (empty) empty.source = { kind: 'pad', index: i }; }
    }
    if (!this.pads.has(this.active)) this.active = this.pads.keys().next().value ?? -1;
    const mine = this.pads.get(this.active) ?? null;
    if (mine && this.prefs.icons === 'auto') { const b = brandOf(mine.pad.id); if (b !== padLook.brand) { padLook.brand = b; this.version++; this.onDevice(this.device); } }
    this.scroll = !mine || this.fighting ? 0 : mine.r[1]; this.turn = !mine || this.fighting ? 0 : mine.r[0];
    this.take(mine, this.fighting && !this.seats); if (this.seats && this.fighting) for (const x of this.seats) if (x.source.kind === 'pad') x.feed(this.pads.get(x.source.index) ?? null);
    for (const [i, fresh] of all) { if (this.capture) { if (fresh[0]) { this.capture('gamepad', fresh[0]); return; } } else this.padNav(i, fresh, nowMs); }
  }
  /** The controller used last. */
  get last(): number { return this.active; }
  /** Is it still there? */
  hasPad(index: number): boolean { return this.pads.has(index); }
  brandAt(index: number): Brand { const p = this.pads.get(index); return this.prefs.icons !== 'auto' ? this.prefs.icons : p ? brandOf(p.pad.id) : padLook.brand; }

  private padNav(index: number, fresh: string[], now: number): void {
    const s = this.pads.get(index)!, from: Source = { kind: 'pad', index }, go = (n: NavIntent, repeat = false): void => { this.onNav(n, repeat, from); };
    if (fresh.includes('b9')) go('pause');
    if (this.fighting) return;
    const m = menuButtons(this.brandAt(index));
    if (fresh.includes(m.yes)) go('confirm');
    if (fresh.includes(m.no)) go('back');
    if (fresh.includes('b2')) go('erase');
    if (fresh.includes('b4')) go('tabPrev');
    if (fresh.includes('b5')) go('tabNext');
    const [x, y] = s.l, d = s.down;
    const dirs: [NavIntent, boolean][] = [['up', d.has('b12') || y > 0.6], ['down', d.has('b13') || y < -0.6], ['left', d.has('b14') || x < -0.6], ['right', d.has('b15') || x > 0.6]];
    for (const [n, on] of dirs) {
      const t = s.nav.get(n);
      if (!on) s.nav.delete(n);
      else if (t === undefined) { s.nav.set(n, now + 380); go(n); }
      else if (now > t) { s.nav.set(n, now + 110); go(n, true); }
    }
  }

  /** What is held on the controller now, for the picture of it. */
  get padButtons(): ReadonlySet<string> { return this.padDown; }
  setPrefs(p: Partial<PadPrefs>): void {
    this.prefs = { ...this.prefs, ...p }; savePadPrefs(this.prefs); padLook.swapped = this.prefs.swapped; padLook.brand = this.prefs.icons === 'auto' ? (this.pad ? brandOf(this.pad.id) : 'xbox') : this.prefs.icons;
    this.version++; this.onDevice(this.device); if (p.rumble) this.rumble(0.6, 0.6, 160);
  }
  setBindings(d: Layout, b: Bindings): boolean { this.version++; this.layouts[d] = b; return saveBindings(this.layouts); }
  /** Two players sit down. One of them alone at the keyboard has all of it. */
  seat(a: Source, b: Source): readonly [Seat, Seat] { const alone = !(a.kind === 'keys' && b.kind === 'keys'); return (this.seats = [new Seat(this, 0, a, alone), new Seat(this, 1, b, alone)]); }
  /** Hand control to the fight or back to menus. Anything held is dropped so it cannot leak across. */
  setFighting(on: boolean): void { this.fighting = on; this.releaseAll(); }
  override releaseAll(): void { super.releaseAll(); this.seats?.forEach((x) => x.releaseAll()); }
  dispose(): void { this.off.forEach((f) => f()); this.off.length = 0; }
}
