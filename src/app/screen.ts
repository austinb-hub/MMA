import type { NavIntent, Source } from '../input';
import type { MenuShot } from '../shared/renderer';

/** One full-window view. The shell shows exactly one at a time and always disposes the old one. */
export interface Screen {
  readonly el: HTMLElement;
  /** Where the camera goes behind it. Missing: this screen has the picture itself, or needs none. */
  readonly shot?: MenuShot;
  /** After the element is in the page. */
  enter?(): void;
  /** Every animation frame while shown. */
  frame?(nowMs: number, dt: number): void;
  /** Whoever is on show here, turned by hand. */
  turn?(dx: number): void;
  /** Asked before anything else, with whose button it was: two people at one menu. */
  before?(n: NavIntent, repeat: boolean, from: Source): boolean;
  /** Return true if handled. Unhandled directions move focus; unhandled confirm clicks the focused control. */
  nav?(n: NavIntent, repeat: boolean): boolean;
  resize?(w: number, h: number, dpr: number): void;
  /** The player looked away: another window, another tab, out of full screen. */
  away?(): void;
  dispose?(): void;
}
