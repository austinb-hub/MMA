import type { NavIntent } from '../input';

/** One full-window view. The shell shows exactly one at a time and always disposes the old one. */
export interface Screen {
  readonly el: HTMLElement;
  /** After the element is in the page. */
  enter?(): void;
  /** Every animation frame while shown. */
  frame?(nowMs: number, dt: number): void;
  /** Return true if handled. Unhandled directions move focus; unhandled confirm clicks the focused control. */
  nav?(n: NavIntent, repeat: boolean): boolean;
  resize?(w: number, h: number, dpr: number): void;
  /** The player looked away: another window, another tab, out of full screen. */
  away?(): void;
  dispose?(): void;
}
