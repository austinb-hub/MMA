import { Btn, type InputFrame } from '../shared/input';
import { ACTIONS, ACTION_BIT, type Action, type Bindings, type Device } from './bindings';
import { HeldFrame, toFighterFrame } from './direction';
import { Latch } from './latch';
import type { Brand, PadPrefs } from './pads';

/** One controller as it is right now. */
export interface PadState { pad: Gamepad; down: ReadonlySet<string>; l: [number, number]; r: [number, number] }

/** One player's keys or controller, turned into what the simulation wants to know. */
export abstract class Hands {
  /** What he holds: hints show its buttons. */
  abstract device: Device;
  abstract readonly bindings: Record<Device, Bindings>;
  /** Goes up whenever a key or a button changes its meaning or its look. */
  abstract readonly version: number;
  protected abstract readonly prefs: PadPrefs;
  /** Whose controller it is, if it may be another than the one the menus show. */
  get brand(): Brand | undefined { return undefined; }
  /** A round is on. Before the bell a held direction means nothing yet. */
  live = false;
  cameraYaw = 0; fighterYaw = 0;
  /**
   * While grappling, "toward the opponent" would jump around with the bodies, so the frame is fixed instead:
   * right = advance, left = back out, down = own right. The same way round as standing on screen-left.
   */
  grappling = false;
  /** He is the one on the right of the picture, so left is forward for him. */
  mirror = false;
  protected pad: Gamepad | null = null;
  private readonly held = new HeldFrame();
  private readonly latches = Object.fromEntries(ACTIONS.map((a) => [a, new Latch()])) as Record<Action, Latch>;
  protected keysDown = new Set<string>(); protected padDown: ReadonlySet<string> = new Set();
  private padMove: [number, number] = [0, 0]; private padHead: [number, number] = [0, 0];

  protected refresh(): void {
    const k = this.bindings.keyboard, g = this.bindings.gamepad;
    for (const a of ACTIONS) this.latches[a].set(k[a].some((c) => this.keysDown.has(c)) || g[a].some((c) => this.padDown.has(c)));
  }
  /** The controller's state for this frame. Null: there is none. */
  protected take(s: PadState | null, fighting: boolean): void {
    this.pad = s?.pad ?? null; this.padDown = s?.down ?? new Set(); [this.padMove, this.padHead] = s ? (this.prefs.swapped ? [s.r, s.l] : [s.l, s.r]) : [[0, 0], [0, 0]];
    if (this.padHead[0] || this.padHead[1]) this.padDown = new Set([...this.padDown, 'rs']);
    if (fighting) this.refresh();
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
    const ahead = this.mirror ? -Math.PI / 2 : Math.PI / 2, facing = this.grappling ? this.cameraYaw - ahead : this.fighterYaw;
    return { b, ...toFighterFrame(sx, sy, this.held.yaw(sx, sy, this.cameraYaw, facing, this.live, ahead), facing, digital) };
  };

  /** Shake what he holds: the heavy motor, the light one, 0..1. */
  rumble(heavy: number, light: number, ms: number): void {
    if (!this.prefs.rumble || this.device !== 'gamepad') return; const a = this.pad?.vibrationActuator as { playEffect?(k: string, o: object): Promise<unknown> } | undefined;
    try { void a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, heavy), weakMagnitude: Math.min(1, light) })?.catch?.(() => {}); } catch { /* Not on this one. */ }
  }
  releaseAll(): void {
    this.keysDown.clear(); this.padMove = [0, 0]; this.padHead = [0, 0];
    for (const a of ACTIONS) this.latches[a].clear();
  }
}
