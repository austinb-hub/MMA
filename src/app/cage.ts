/** The one 3D picture of the game. It is behind every menu, and a fight begins in it without anything being taken down: the camera only moves. */
import { ROSTER } from '../data/roster';
import { shotMatrix } from '../shared/menuShots';
import type { MatchRenderer, MenuShot, Quality, StudioView } from '../shared/renderer';
import { h } from '../ui/dom';

export interface Stage { canvas: HTMLCanvasElement; renderer: MatchRenderer }
export interface CageHooks {
  /** A canvas with these two loaded, or null when nobody wants it any more. */ build(f: [number, number], host: HTMLElement, stale: () => boolean, q: Quality, /** make these as well */ who: readonly number[], onProgress: (p: number) => void): Promise<Stage | null>;
  quality(): Quality; dpr(): number; /** Least time between two pictures, ms. */ gap(): number;
  /** Something went wrong at this level: the next one to try, or null. */ demote(q: Quality): Quality | null;
  /** The browser gives 3D, and this card is not one that has failed again and again. */ allowed(): boolean;
  /** This failure is the card's or the driver's, not a missing file. */ cards(e: unknown): boolean;
  /** The driver took the picture away behind a menu. */ lost(q: Quality): void;
}
export type Got = 'ok' | 'left' | 'card' | 'files';
const same = (a: number | null, b: number | null, id: string | undefined): boolean => a === b && (a === null || ROSTER[a]?.id === id);

export class Cage {
  /** What it looks like before there is a picture is in the style sheet: the empty mat from above. */
  readonly el = h('div', { class: 'cage' }); private readonly ghost = h('canvas', { class: 'ghost', 'aria-hidden': 'true' });
  stage: Stage | null = null;
  /** A fight, or what is left of one, draws it. */ held = false;
  /** The creator draws on it. */ parked = false;
  /** Everything is still being made: nothing is drawn, and nothing shown. */ private hushed = false; set hush(on: boolean) { this.hushed = on; this.el.classList.toggle('hush', on); }
  private at: MenuShot = 'top'; get now(): MenuShot { return this.at; } private readonly want: (number | null)[] = [0, 1]; private readonly ids: (string | undefined)[] = [ROSTER[0].id, ROSTER[1].id];
  private opening: Promise<Got> | null = null; private readonly moving: (Promise<unknown> | null)[] = [null, null]; private trouble: unknown = null;
  private owed = 0; private drawn = -1e9; private losses = 0; private off = (): void => {};
  /** What lies on the mat. */ flat: readonly HTMLElement[] = []; private laid = ''; private readonly m = new Array<number>(16).fill(0);
  constructor(private readonly d: CageHooks) { this.el.append(this.ghost); }

  /** Who stands there. Null: nobody yet. */
  put(slot: 0 | 1, i: number | null): void {
    const id = i === null ? undefined : ROSTER[i]?.id; if (same(this.want[slot], i, this.ids[slot]) && this.ids[slot] === id) return; this.want[slot] = i; this.ids[slot] = id; this.follow(slot);
  }
  shot(s: MenuShot): void { this.at = s; if (this.stage && !this.held) this.stage.renderer.shot(s); this.lay(true); }
  /** Back from a fight: the two stand there again as if nothing had happened, in a picture that fades over from the last one. */
  release(): void { if (!this.held) return; this.held = false; if (this.stage) { this.fade(420); this.stage.renderer.shot(this.at); for (const s of [0, 1] as const) this.follow(s); } else this.open(); }
  /** Fades out of the picture as it is now. */
  fade(ms = 260): void { const r = this.stage?.renderer; if (!r || document.documentElement.classList.contains('calm')) return; r.still(this.ghost); this.ghost.getAnimations().forEach((a) => a.cancel()); this.ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' }); }
  private follow(slot: 0 | 1): void {
    const s = this.stage; if (!s || this.held) return; const i = this.want[slot]; if (i !== null && !ROSTER[i]) return; const p = s.renderer.put(slot, i, () => this.fade()); this.moving[slot] = p; p.catch((e: unknown) => { console.warn('this fighter did not arrive', e); this.trouble = e; });
  }
  /** Starts the picture if there is none. */
  open(): Promise<Got> { return this.stage ? Promise.resolve('ok' as const) : (this.opening ??= this.begin().finally(() => { this.opening = null; })); }
  private async begin(): Promise<Got> {
    while (!this.stage) {
      if (!this.d.allowed()) return 'card'; const q = this.d.quality(), some = this.want.map((w, i) => w ?? this.want[1 - i] ?? i).map((w, i) => (ROSTER[w] ? w : i));
      try { const s = await this.d.build([some[0], some[1]], this.el, () => false, q, this.all, this.told); if (!s) return 'left'; this.take(s); } catch (e) {
        if (!this.d.cards(e)) { console.error(e); return 'files'; } console.warn(`picture "${q}" did not work:`, e); const next = this.d.demote(q);
        // The browser refuses a new picture for a moment after a driver has gone down.
        await new Promise((ok) => setTimeout(ok, 1200)); if (!next) return 'card';
      }
    }
    return 'ok';
  }
  /** A picture that is ready to be drawn. */
  take(s: Stage): void {
    this.stage = s; s.renderer.resize(innerWidth, innerHeight, this.d.dpr()); const lost = (e: Event): void => { e.preventDefault(); if (this.held || this.stage !== s) return; this.d.lost(s.renderer.quality); this.drop(); const all = this.all; this.all = []; /* first a picture; the others are made again behind it */ if (++this.losses < 4) setTimeout(() => { if (!this.held) void this.open().then(() => { this.all = all; void this.stage?.renderer.stock(all, undefined, true).catch(() => undefined); }); }, 800); };
    s.canvas.addEventListener('webglcontextlost', lost); this.off = () => s.canvas.removeEventListener('webglcontextlost', lost); if (this.held) { this.el.classList.add('live'); return; } s.renderer.shot(this.at); if (!this.parked) s.renderer.idle(0); this.el.classList.add('live'); for (const k of [0, 1] as const) this.follow(k);
  }
  drop(): void { this.off(); this.off = () => {}; this.stage?.renderer.dispose(); this.stage?.canvas.remove(); this.stage = null; this.el.classList.remove('live'); }
  /** The creator's picture takes over the canvas, out of what is there now. */
  async bench(): Promise<StudioView> { if (!this.parked) { this.fade(320); this.parked = true; } const got = await this.open(), s = this.stage; if (got !== 'ok' || !s) throw new Error(`no picture: ${got}`); return s.renderer.studio(); }
  unpark(): void { if (!this.parked) return; this.fade(320); this.stage?.renderer.studio().leave(); this.parked = false; if (!this.stage) void this.open(); else for (const k of [0, 1] as const) this.follow(k); }
  /** Makes everybody before anybody asks. */
  stock(who: readonly number[], onProgress: (p: number) => void): Promise<Got> { this.all = who; this.told = onProgress; return this.open().finally(() => { this.told = () => {}; }); }
  private all: readonly number[] = []; private told: (p: number) => void = () => {};
  /** Everything a fight between the two needs. They go on moving meanwhile. */
  async ready(): Promise<Got> {
    for (let n = 0; n < 3; n++) {
      const got = await this.open(); if (got !== 'ok') return got; const s = this.stage; if (!s) continue; this.trouble = null; if (!this.held) for (const k of [0, 1] as const) this.follow(k);
      try { await Promise.all(this.moving); await s.renderer.rest(); } catch (e) { console.error(e); return 'files'; } if (this.stage === s && !s.canvas.getContext('webgl2')?.isContextLost()) return this.trouble ? 'files' : 'ok';
    }
    return 'card';
  }
  resize(w: number, hh: number): void { this.stage?.renderer.resize(w, hh, this.d.dpr()); this.lay(true); }
  frame(dt: number): void {
    this.owed += dt; if (!this.held && !this.parked && !this.hushed && this.stage && performance.now() - this.drawn >= this.d.gap()) { this.stage.renderer.idle(this.owed); this.owed = 0; this.drawn = performance.now(); } this.lay(false);
  }
  /** Keeps what is painted on the mat on the mat while the camera moves. */
  private lay(anew: boolean): void {
    if (!this.flat.length) return; const r = this.stage?.renderer; if (r?.waiting) r.floor(this.m); else shotMatrix(this.at, innerWidth, innerHeight, this.m); const s = `matrix3d(${this.m.map((v) => +v.toFixed(9)).join()})`; if (s === this.laid && !anew) return; this.laid = s; for (const e of this.flat) e.style.transform = s;
  }
}
