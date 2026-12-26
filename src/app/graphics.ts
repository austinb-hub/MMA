/**
 * How rich a picture this computer gets. Nobody has to choose: the game starts modestly, times the card on its own
 * scene, and climbs only as far as that is comfortable. When a graphics driver gives up, the next picture is a lighter
 * one, and that is remembered, so the same thing does not happen twice.
 *
 * It used to be guessed from the number of processor cores, which says nothing about the graphics card: a fast
 * processor with a plain card was handed the heaviest picture, and after the driver stopped, the same one again.
 */
import type { Quality } from '../shared/renderer';

export const ORDER: readonly Quality[] = ['lite', 'low', 'medium', 'high'];
export const lower = (q: Quality): Quality | null => ORDER[ORDER.indexOf(q) - 1] ?? null;
const least = (a: Quality, b: Quality): Quality => (ORDER.indexOf(a) < ORDER.indexOf(b) ? a : b);

export interface Card { ok: boolean; /** What the browser says is drawing, or why it is not. */ name: string; software: boolean }
/** Asks the browser for a 3D context and gives it straight back. */
export function readCard(): Card {
  const c = document.createElement('canvas'); let why = '';
  c.addEventListener('webglcontextcreationerror', (e) => { why = (e as WebGLContextEvent).statusMessage; });
  const gl = c.getContext('webgl2'); if (!gl) return { ok: false, name: why || 'The browser refused a WebGL 2 context', software: false };
  const x = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { ok: true, name, software: /swiftshader|llvmpipe|softpipe|basic render|\bwarp\b|software/i.test(name) };
}

interface Memory {
  /** Has drawn a fight without trouble. */ best: Quality | null;
  /** Never go above this again: something above it failed. */ cap: Quality;
  /** Being tried right now. Still here at the next visit means that the tab or the browser went down with it. */ trying: Quality | null;
  /** Times a level that had worked before was lost. Once can be a driver update or a laptop waking up. */ strikes: number;
  /** Failures at the lightest level. */ hopeless: number;
  /** Things in the picture that stopped this driver, and are left out since. */ skip: string[];
}
const STORE = 'headkicked.graphics.v2', FRESH: Memory = { best: null, cap: 'high', trying: null, strikes: 0, hopeless: 0, skip: [] };
export interface Shelf { getItem(k: string): string | null; setItem(k: string, v: string): void }

export class Graphics {
  private m: Memory = { ...FRESH }; private card: Card | null = null;
  /** Ceiling until the page is reloaded. */
  private today: Quality = 'high';
  constructor(private readonly shelf: Shelf | null, private readonly look: () => Card = readCard) {
    try {
      const v = JSON.parse(shelf?.getItem(STORE) ?? '{}') as Partial<Memory>, q = (x: unknown): Quality | null => (ORDER.includes(x as Quality) ? (x as Quality) : null);
      this.m = { best: q(v.best), cap: q(v.cap) ?? 'high', trying: q(v.trying), strikes: Number(v.strikes) || 0, hopeless: Number(v.hopeless) || 0, skip: Array.isArray(v.skip) ? v.skip.filter((x) => typeof x === 'string' && x !== 'hall-boards' /* stopped many a driver, and is drawn another way since */) : [] };
    } catch { /* unreadable: start afresh */ }
    if (this.m.trying) this.failed(this.m.trying);
  }
  private save(): void { try { this.shelf?.setItem(STORE, JSON.stringify(this.m)); } catch { /* private mode: remembered for this visit */ } }
  /** `again` looks once more, after the player has changed something in his browser. */
  read(again = false): Card { if (!this.card || again) this.card = this.look(); return this.card; }
  /** Level to begin with when the player has not chosen one himself. */
  start(): Quality { return least(this.m.best ?? (this.read().software ? 'lite' : 'low'), this.cap); }
  get cap(): Quality { return least(this.m.cap, this.today); }
  /** How far the next picture may climb while it loads: nowhere, until this card has got through part of a real fight. A quick test says how fast a card is, not whether its driver survives. */
  get climb(): Quality | null { return this.m.best ? this.cap : null; }
  /** Has not drawn a fight for a while yet. */
  get unproven(): boolean { return !this.m.best; }
  get skip(): readonly string[] { return this.m.skip; }
  /** The driver stopped at one thing. It was not the level, so the level stays. */
  leaveOut(label: string): void { this.m.trying = null; if (!this.m.skip.includes(label)) this.m.skip = [...this.m.skip, label]; this.save(); }
  get memory(): string { return JSON.stringify(this.m); }
  trying(q: Quality): void { this.m.trying = q; this.save(); }
  /** Whatever was being tried is over and nothing went wrong. With a level: it has drawn a fight for a while. */
  safe(q?: Quality): void { this.m.trying = null; if (q) { this.m.best = q; this.m.hopeless = 0; } this.save(); }
  /** The driver stopped, or the card could not keep up. Returns the next level to try, or null when there is none. */
  failed(q: Quality): Quality | null {
    const next = lower(q), once = this.m.best === q && this.m.strikes === 0; this.m.trying = null; this.today = next ?? 'lite';
    if (once) this.m.strikes = 1; else { this.m.cap = least(this.m.cap, this.today); this.m.best = this.m.best && least(this.m.best, this.m.cap); }
    if (!next) this.m.hopeless++; this.save(); return next;
  }
  /** Too many failures at the lightest level to go on decorating the menus. */
  get weary(): boolean { return this.m.hopeless >= 2; }
  /** The player wants to choose, or to start over. */
  forget(): void { this.m = { ...FRESH, skip: this.m.skip }; this.today = 'high'; this.save(); }
}
