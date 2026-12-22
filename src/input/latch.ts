/**
 * One control's history since the simulation last looked. A tap that starts and ends between two samples is
 * still two transitions, so it is played back as one tick down and one tick up instead of vanishing.
 */
export class Latch {
  now = false;
  private want = false;
  private queue: boolean[] = [];
  set(down: boolean): void {
    if (down === this.want) return;
    this.want = down;
    this.queue.push(down);
    // Mashing faster than the sim samples: keep the oldest edge and the final state, drop whole taps between.
    if (this.queue.length > 4) this.queue.splice(1, 2);
  }
  sample(): boolean { if (this.queue.length) this.now = this.queue.shift()!; return this.now; }
  clear(): void { this.now = this.want = false; this.queue = []; }
}
