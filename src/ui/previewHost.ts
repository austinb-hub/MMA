import type { FighterPreview, Quality } from '../shared/renderer';
import { makePreview } from '../app/deps';
import { h } from './dom';

/**
 * One WebGL preview shared by the title, select and tale-of-the-tape screens. It moves between them with its
 * canvas, so walking through the menus never rebuilds a context or reloads a body.
 */
export class PreviewHost {
  private canvas: HTMLCanvasElement | null = null;
  private view: FighterPreview | null = null;
  private starting: Promise<void> | null = null;
  private box: HTMLElement | null = null;
  private shown: (number | null)[] = [null, null];
  private gen = 0;
  constructor(private readonly quality: () => Quality, private readonly fail: (e: unknown) => void) {}

  /** Put the picture inside `box`, which decides its size. */
  attach(box: HTMLElement): void {
    this.box = box;
    if (this.canvas) { box.append(this.canvas); this.fit(); return; }
    const canvas = h('canvas', { class: 'preview', 'aria-hidden': 'true' }), gen = ++this.gen;
    this.canvas = canvas; box.append(canvas);
    this.starting = makePreview(canvas, { quality: this.quality() }).then((v) => {
      if (gen !== this.gen) { v?.dispose(); return; }
      this.view = v; this.fit();
      this.shown.forEach((f, i) => { if (f !== null) void this.view?.show(i as 0 | 1, f).catch(this.fail); });
    }).catch(this.fail);
  }
  show(slot: 0 | 1, index: number | null): void {
    if (this.shown[slot] === index) return;
    this.shown[slot] = index;
    void this.view?.show(slot, index).catch(this.fail);
  }
  fit(): void {
    if (!this.box || !this.view) return;
    const r = this.box.getBoundingClientRect();
    if (r.width > 0) this.view.resize(r.width, r.height, Math.min(devicePixelRatio, 2));
  }
  frame(dt: number): void { this.view?.frame(dt); }
  /** Free the GPU before a fight takes it. */
  async release(): Promise<void> {
    this.gen++;
    await this.starting?.catch(() => {});
    this.view?.dispose(); this.canvas?.remove();
    this.view = null; this.canvas = null; this.starting = null; this.shown = [null, null];
  }
}
