/**
 * Steps the picture down when the machine cannot keep up, from nothing but the time between frames. It never steps up
 * again by itself, because that oscillates, with one exception: if going all the way down did not make frames come any
 * faster, the picture was not what was slow (a 30 Hz screen, a battery saver, a busy processor), so the player gets his
 * original quality back and is left alone.
 */
import type { Quality } from '../../shared/renderer';

export interface Step { quality: Quality; scale: number }
/** Slower than this is not 60 a second, with room for ordinary unevenness. */
const SLOW = 1 / 48;
/** Frames ignored after the start and after each change: shaders compile and textures go up in them. */
const SETTLE = 90;
/** Share of slow frames, over about a second, that calls for a step. */
const ENOUGH = 0.55;
/** Finer resolution steps below the lowest setting, down to about 60% of the pixels each way. */
const SHRINK = 0.85, SMALLEST = 0.62;
/** Going all the way down must have saved at least this share of the frame time to be worth keeping. */
const WORTH = 0.12;

export class Governor {
  private slow = 0; private frames = 0; private mean = 0; private at: Step; private first: { step: Step; mean: number } | null = null; private done = false;
  constructor(quality: Quality) { this.at = { quality, scale: 1 }; }
  /** The player chose: start again from there. */
  reset(quality: Quality): void { this.at = { quality, scale: 1 }; this.slow = this.frames = this.mean = 0; this.first = null; this.done = false; }
  get step(): Readonly<Step> { return this.at; }

  /** One frame took `dt` seconds. Returns what to change to, or null. */
  frame(dt: number): Step | null {
    // Half a second is a hidden tab or a breakpoint, not a slow picture.
    if (this.done || dt <= 0 || dt > 0.5 || ++this.frames < SETTLE) return null;
    this.mean = this.mean ? this.mean * 0.97 + dt * 0.03 : dt; this.slow = this.slow * 0.98 + (dt > SLOW ? 0.02 : 0);
    if (this.slow < ENOUGH) return null;
    this.first ??= { step: { ...this.at }, mean: this.mean };
    const { quality, scale } = this.at, next: Step | null = quality === 'high' ? { quality: 'medium', scale } : quality === 'medium' ? { quality: 'low', scale } : /* the light picture shrinks like the lowest */ scale > SMALLEST ? { quality, scale: scale * SHRINK } : null;
    if (!next) {
      this.done = true;
      if (this.mean < this.first.mean * (1 - WORTH)) return null;
      return (this.at = this.first.step);
    }
    this.slow = this.frames = this.mean = 0; return (this.at = next);
  }
}
