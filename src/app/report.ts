/**
 * What happened to the picture on this computer, for whoever has to find out why. Kept in the browser and sent nowhere:
 * the player copies it and passes it on himself. No names, no room codes.
 */
const STORE = 'headkicked.report.v1', MOST = 70;
export class Report {
  private lines: string[] = []; private readonly from = performance.now();
  constructor() { try { const v = JSON.parse(localStorage.getItem(STORE) ?? '[]') as unknown; if (Array.isArray(v)) this.lines = v.filter((x): x is string => typeof x === 'string').slice(-MOST); } catch { /* none kept */ } }
  /** Written out at once: the next thing that happens may be the end of the page. */
  readonly add = (what: string, more: Record<string, unknown> = {}): void => {
    const k = Object.entries(more).map(([a, b]) => `${a}=${typeof b === 'number' ? Math.round(b * 10) / 10 : String(b)}`).join(' ');
    this.lines.push(`${((performance.now() - this.from) / 1000).toFixed(1)}s ${what}${k ? ` ${k}` : ''}`); if (this.lines.length > MOST) this.lines.splice(0, this.lines.length - MOST);
    try { localStorage.setItem(STORE, JSON.stringify(this.lines)); } catch { /* private mode */ }
  };
  text(): string {
    const n = navigator as Navigator & { deviceMemory?: number };
    return ['Graphics report', `browser: ${n.userAgent}`, `cores ${n.hardwareConcurrency}, memory ${n.deviceMemory ?? '?'} GB, window ${innerWidth}x${innerHeight} at ${devicePixelRatio}, screen ${screen.width}x${screen.height}`, ...this.lines].join('\n');
  }
  async copy(): Promise<boolean> {
    const t = this.text(); try { await navigator.clipboard.writeText(t); return true; } catch { /* only on secure pages: the old way below works everywhere */ }
    const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;left:-99rem'; document.body.append(a); a.select(); try { return document.execCommand('copy'); } catch { return false; } finally { a.remove(); }
  }
}
/** A context with nothing in it, next to the fight. When both are lost at once it was not the fight's own doing alone: the driver or the browser's graphics process went down. */
export class Canary {
  private readonly c = document.createElement('canvas'); private readonly gl: WebGL2RenderingContext | null;
  constructor() { this.c.width = this.c.height = 1; this.gl = this.c.getContext('webgl2', { antialias: false, depth: false }); }
  state(): string { return !this.gl ? 'none' : this.gl.isContextLost() ? 'lost too' : 'alive'; }
  dispose(): void { this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
