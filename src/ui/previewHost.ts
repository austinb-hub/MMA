import { PREVIEW_STAGE, type FighterPreview, type Quality } from '../shared/renderer';
import { ROSTER } from '../data/roster';
import { makePreview } from '../app/deps';
import type { Screen } from '../app/screen';
import { h } from './dom';

/** Share of the picture above the taller fighter's crown. */
const CROWN = 0.055, { stand: STAND, headroom: HEADROOM, shortest: SHORTEST } = PREVIEW_STAGE;

/**
 * One WebGL preview shared by the title, select and tale-of-the-tape screens. It moves between them with its
 * canvas, so walking through the menus never rebuilds a context or reloads a body.
 * On the select screen it is shown as it is. The posters cut the two fighters out and hang each in his own corner.
 */
export class PreviewHost {
  private canvas: HTMLCanvasElement | null = null;
  private view: FighterPreview | null = null;
  private starting: Promise<void> | null = null;
  private box: HTMLElement | null = null;
  private cutouts: { box: HTMLElement; c: HTMLCanvasElement }[] = [];
  private zoom = 1;
  private shown: (number | null)[] = [null, null];
  /** Who that was. A number that belongs to somebody of one's own can stand for another man after a visit to the workshop. */ private readonly names: (string | null)[] = [null, null];
  private gen = 0;
  private owed = 0; private drawn = -1e9;
  constructor(private readonly quality: () => Quality, private readonly dpr: () => number, private readonly fail: (e: unknown) => void, private readonly drawGap: () => number = () => 0,
    /** The driver took the picture. Says whether to try once more. */ private readonly lost: (q: Quality) => boolean = () => true, /** False: no pictures on the menus at all. */ private readonly allowed: () => boolean = () => true) {}

  /** Both fighters together, filling `box`. */
  attach(box: HTMLElement): void { this.cutouts = []; this.box = box; this.late.forEach((on, i) => box.classList.toggle(i ? 'late1' : 'late0', on)); this.open(); box.append(this.canvas!); this.fit(); }
  /** One fighter per box, cropped from the head down. `zoom` 1 shows the whole body; more cuts him off lower. */
  hang(left: HTMLElement, right: HTMLElement, zoom: number): void {
    this.box = null; this.zoom = zoom; this.open(); this.canvas!.remove();
    this.cutouts = [left, right].map((box) => { const c = h('canvas', { class: 'preview', 'aria-hidden': 'true' }); box.append(c); return { box, c }; });
    this.fit();
  }
  /** One fighter standing beside what a plain screen has to say. */
  beside(s: Screen, fighter: number): Screen {
    const box = h('div'); s.el.querySelector('.mat')?.after(h('div', { class: 'beside', 'aria-hidden': 'true' }, box));
    return { ...s, enter: () => { this.attach(box); this.show(0, fighter); this.show(1, null); s.enter?.(); }, frame: (n, dt) => { this.frame(dt); s.frame?.(n, dt); }, resize: (w, hh, d) => { this.fit(); s.resize?.(w, hh, d); } };
  }
  private open(): void {
    if (this.canvas) return;
    const canvas = (this.canvas = h('canvas', { class: 'preview', 'aria-hidden': 'true' })), gen = ++this.gen, quality = this.quality();
    if (!this.allowed()) { this.starting = null; return; }
    // Lost to the graphics driver: build it again in the same place. After release() the count has moved on and this is ours.
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (gen === this.gen && this.lost(quality)) setTimeout(() => { if (gen === this.gen) this.reopen(); }, 800); });
    this.starting = makePreview(canvas, { quality }).then((v) => {
      if (gen !== this.gen) { v.dispose(); return; }
      this.view = v; this.fit();
      this.shown.forEach((f, i) => { if (f !== null) this.bring(v, i as 0 | 1, f); });
    }).catch(this.fail);
  }
  private readonly turn = [0, 0]; private readonly late = [false, false];
  /** Somebody of his own is built and painted first, and that takes a slow computer seconds: an empty corner says so. */
  private bring(v: FighterPreview, slot: 0 | 1, index: number | null): void {
    const k = ++this.turn[slot], mark = (on: boolean): void => { if (k !== this.turn[slot]) return; this.late[slot] = on; this.box?.classList.toggle(slot ? 'late1' : 'late0', on); }; mark(false); const t = setTimeout(() => mark(true), 450);
    void v.show(slot, index).catch(this.fail).finally(() => { clearTimeout(t); mark(false); });
  }
  private reopen(): void {
    const box = this.box; this.gen++; this.view?.dispose(); this.canvas?.remove(); this.view = null; this.canvas = null; this.open(); if (box) box.append(this.canvas!);
  }
  show(slot: 0 | 1, index: number | null): void {
    const name = index === null ? null : ROSTER[index]?.id ?? null; if (this.shown[slot] === index && this.names[slot] === name) return; this.names[slot] = name;
    this.shown[slot] = index;
    if (this.view) this.bring(this.view, slot, index);
  }
  fit(): void {
    if (!this.view) return;
    const dpr = this.dpr();
    if (this.box) { const r = this.box.getBoundingClientRect(); if (r.width > 0) this.view.resize(r.width, r.height, dpr); return; }
    const r = this.cutouts[0]?.box.getBoundingClientRect(); if (!r || r.width === 0) return;
    for (const { c } of this.cutouts) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    this.view.resize(r.height * this.zoom * 1.3, r.height * this.zoom, dpr);
  }
  frame(dt: number): void {
    const src = this.canvas;
    this.owed += dt;
    if (!this.view || !src || performance.now() - this.drawn < this.drawGap()) return;
    this.view.frame(this.owed); this.owed = 0; this.drawn = performance.now();
    if (!this.cutouts.length) return;
    // Copied in the same task as the render, while the drawing buffer is still there to be read.
    const tall = Math.max(SHORTEST, ...this.shown.map((i) => (i === null ? 0 : ROSTER[i].physique.heightM))), perM = src.height / (tall * HEADROOM);
    const k = src.height / ((this.cutouts[0].c.height || 1) * this.zoom);
    this.cutouts.forEach(({ c }, i) => {
      const g = c.getContext('2d'); if (!g) return;
      g.clearRect(0, 0, c.width, c.height);
      const w = c.width * k, x = src.width / 2 + (i ? 1 : -1) * STAND * perM - w / 2;
      // Start just above the hair: empty air over his head is wasted poster.
      g.drawImage(src, x, src.height * CROWN, w, c.height * k, 0, 0, c.width, c.height);
    });
  }
  /** Free the GPU before a fight takes it. */
  async release(): Promise<void> {
    this.gen++;
    await this.starting?.catch(() => {});
    this.view?.dispose(); this.canvas?.remove();
    this.view = null; this.canvas = null; this.starting = null; this.cutouts = []; this.box = null; this.shown = [null, null];
  }
}
