import { Btn, type InputFrame } from '../shared/input';
import { ACTIONS, ACTION_BIT, learnKeycap, loadBindings, saveBindings, type Action, type Bindings, type Device } from './bindings';
import { HeldFrame, toFighterFrame } from './direction';
import { Latch } from './latch';

export * from './bindings';
export { toFighterFrame };

/** Menu intents, from either device. */
export type NavIntent = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'pause' | 'tabPrev' | 'tabNext';

const STICK_DEAD = 0.22, TRIGGER_ON = 0.35, TRIGGER_OFF = 0.22;
const stick = (x: number, y: number): [number, number] => {
  const m = Math.hypot(x, y);
  if (m < STICK_DEAD) return [0, 0];
  const k = Math.min(1, (m - STICK_DEAD) / (0.95 - STICK_DEAD)) / m;
  return [x * k, y * k];
};

/** Keyboard and gamepad to InputFrame. One instance lives for the whole app. */
export class InputManager {
  bindings: Record<Device, Bindings> = loadBindings();
  /** Last device touched: control hints show its labels. */
  device: Device = 'keyboard';
  onDevice: (d: Device) => void = () => {};
  /** Menu navigation. Returns true when the intent was used, so the key's default action is suppressed. */
  onNav: (n: NavIntent, repeat: boolean) => boolean = () => false;
  /** Set while the controls screen waits for a new binding. */
  capture: ((device: Device, code: string) => void) | null = null;
  /** When false, keys reach menus and text fields; when true the fight owns them. */
  fighting = false;
  /** A round is on. Before the bell a held direction means nothing yet. */
  live = false;
  cameraYaw = 0;
  private readonly held = new HeldFrame();
  fighterYaw = 0;
  /**
   * While grappling, "toward the opponent" would jump around with the bodies, so the frame is fixed instead:
   * right = advance, left = back out, down = own right. The same way round as standing on screen-left.
   */
  grappling = false;

  private latches = Object.fromEntries(ACTIONS.map((a) => [a, new Latch()])) as Record<Action, Latch>;
  private keysDown = new Set<string>();
  private padDown = new Set<string>();
  private padMove: [number, number] = [0, 0];
  private padHead: [number, number] = [0, 0];
  private navHeld = new Map<NavIntent, number>();
  private readonly off: (() => void)[] = [];

  constructor(target: Window = window) {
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
        if (nav && this.onNav(nav, e.repeat)) { e.preventDefault(); e.stopPropagation(); return; }
      }
    }
    if (typing || !this.fighting) { if (!down) this.lift(e.code); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) { if (!down) this.lift(e.code); return; }
    if (ACTIONS.some((a) => this.bindings.keyboard[a].includes(e.code))) e.preventDefault();
    if (e.repeat) return;
    if (down) this.keysDown.add(e.code); else this.keysDown.delete(e.code);
    this.refresh();
  }
  private lift(code: string): void { if (this.keysDown.delete(code)) this.refresh(); }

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

  private refresh(): void {
    for (const a of ACTIONS) {
      this.latches[a].set(this.bindings.keyboard[a].some((c) => this.keysDown.has(c)) || this.bindings.gamepad[a].some((c) => this.padDown.has(c)));
    }
  }

  /** Call once per rendered frame, before the session samples. */
  poll(nowMs: number): void {
    let pad: Gamepad | null = null;
    try {
      for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.buttons.length >= 12 && (!pad || p.timestamp > pad.timestamp)) pad = p;
    } catch { /* Blocked by permissions policy: keyboard still works. */ }
    if (!pad) {
      if (this.padDown.size || this.padMove[0] || this.padMove[1]) { this.padDown.clear(); this.padMove = [0, 0]; this.padHead = [0, 0]; this.refresh(); }
      return;
    }
    const down = new Set<string>();
    pad.buttons.forEach((b, i) => {
      const c = `b${i}`, was = this.padDown.has(c);
      if (i === 6 || i === 7 ? b.value > (was ? TRIGGER_OFF : TRIGGER_ON) : b.pressed) down.add(c);
    });
    this.padMove = stick(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0));
    this.padHead = stick(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0));
    if (this.padHead[0] || this.padHead[1]) down.add('rs');
    const fresh = [...down].filter((c) => !this.padDown.has(c));
    if (fresh.length || this.padMove[0] || this.padMove[1]) this.setDevice('gamepad');
    this.padDown = down;
    if (this.capture) { const c = fresh.find((x) => x !== 'rs'); if (c) this.capture('gamepad', c); return; }
    this.padNav(down, fresh, nowMs);
    if (this.fighting) this.refresh();
  }

  private padNav(down: Set<string>, fresh: string[], now: number): void {
    if (fresh.includes('b9')) this.onNav('pause', false);
    if (this.fighting) return;
    if (fresh.includes('b0')) this.onNav('confirm', false);
    if (fresh.includes('b1')) this.onNav('back', false);
    if (fresh.includes('b4')) this.onNav('tabPrev', false);
    if (fresh.includes('b5')) this.onNav('tabNext', false);
    const [x, y] = this.padMove;
    const dirs: [NavIntent, boolean][] = [['up', down.has('b12') || y > 0.6], ['down', down.has('b13') || y < -0.6], ['left', down.has('b14') || x < -0.6], ['right', down.has('b15') || x > 0.6]];
    for (const [n, on] of dirs) {
      const t = this.navHeld.get(n);
      if (!on) this.navHeld.delete(n);
      else if (t === undefined) { this.navHeld.set(n, now + 380); this.onNav(n, false); }
      else if (now > t) { this.navHeld.set(n, now + 110); this.onNav(n, true); }
    }
  }

  /** One simulation tick's worth of input. Safe to call outside a frame: online play samples from a timer when the tab is hidden. */
  sample = (): InputFrame => {
    const on = {} as Record<Action, boolean>;
    let b = 0;
    for (const a of ACTIONS) { on[a] = this.latches[a].sample(); if (on[a]) b |= ACTION_BIT[a] ?? 0; }
    let sx = (on.right ? 1 : 0) - (on.left ? 1 : 0), sy = (on.up ? 1 : 0) - (on.down ? 1 : 0);
    let digital = sx !== 0 || sy !== 0;
    if (!digital) [sx, sy] = (b & Btn.Head) !== 0 && (this.padHead[0] || this.padHead[1]) ? this.padHead : this.padMove;
    // A stick at full deflection is as deliberate as a key.
    if (!digital && Math.hypot(sx, sy) > 0.9) digital = true;
    // Screen right is right(cameraYaw); a fighter facing that way has yaw = cameraYaw - 90 degrees.
    const facing = this.grappling ? this.cameraYaw - Math.PI / 2 : this.fighterYaw;
    return { b, ...toFighterFrame(sx, sy, this.held.yaw(sx, sy, this.cameraYaw, facing, this.live), facing, digital) };
  };

  setBindings(d: Device, b: Bindings): boolean { this.bindings[d] = b; return saveBindings(this.bindings); }
  /** Hand control to the fight or back to menus. Anything held is dropped so it cannot leak across. */
  setFighting(on: boolean): void { this.fighting = on; this.releaseAll(); }
  releaseAll(): void {
    this.keysDown.clear(); this.padMove = [0, 0]; this.padHead = [0, 0];
    for (const a of ACTIONS) this.latches[a].clear();
  }
  dispose(): void { this.off.forEach((f) => f()); this.off.length = 0; }
}
