import { InputManager } from '../input';
import { ROSTER } from '../data/roster';
import { DEFAULT_CONFIG } from '../sim';
import { NEUTRAL_INPUT } from '../shared/input';
import type { MatchState } from '../shared/state';
import { makeAudio, makeRenderer } from './deps';
import { FightRunner } from './fight';
import { LocalSession } from './localSession';
import type { Screen } from './screen';

/** First bootable shell: menu, select, fight. */
export class App {
  private readonly input = new InputManager();
  private screen: Screen | null = null;
  private last = 0;
  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    this.root.style.cssText = 'position:fixed;inset:0;font:16px system-ui;background:#c4c8c5;color:#182334';
    addEventListener('resize', () => this.screen?.resize?.(innerWidth, innerHeight, Math.min(devicePixelRatio, 2)));
    const tick = (now: number): void => { requestAnimationFrame(tick); const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.input.poll(now); this.screen?.frame?.(now, dt); };
    requestAnimationFrame(tick);
    const cpu = new URLSearchParams(location.search).get('cpu');
    if (cpu) { const [a, b] = cpu.split(',').map(Number); await this.fight(a, b); } else this.menu();
  }
  private show(s: Screen): void { this.screen?.dispose?.(); this.root.replaceChildren(s.el); this.screen = s; s.enter?.(); s.resize?.(innerWidth, innerHeight, Math.min(devicePixelRatio, 2)); }
  private list(title: string, items: [string, () => void][]): Screen {
    const el = document.createElement('div'); el.style.padding = '48px';
    const h = document.createElement('h1'); h.textContent = title; el.append(h);
    for (const [t, f] of items) { const b = document.createElement('button'); b.textContent = t; b.onclick = f; b.style.cssText = 'display:block;margin:8px 0;padding:8px 16px;font:inherit'; el.append(b); }
    return { el };
  }
  private menu(): void { this.input.setFighting(false); this.show(this.list('CAGEWORK', [['Practice', () => this.pick()]])); }
  private pick(a?: number): void {
    this.show(this.list(a === undefined ? 'Your fighter' : 'Opponent', ROSTER.map((f, i): [string, () => void] => [`${f.first} ${f.last}, ${f.style.archetype}`, () => { if (a === undefined) this.pick(i); else void this.fight(a, i); }]).filter((_, i) => a === undefined || (i !== a && ROSTER[i].weightClass === ROSTER[a].weightClass))));
  }
  private async fight(a: number, b: number): Promise<void> {
    const canvas = document.createElement('canvas'), hud = document.createElement('pre'), el = document.createElement('div');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; hud.style.cssText = 'position:absolute;left:12px;top:0'; el.append(canvas, hud);
    const renderer = await makeRenderer(canvas, { quality: 'medium' });
    await renderer.load([a, b]);
    const session = new LocalSession({ ...DEFAULT_CONFIG, seed: 7, weightClass: ROSTER[a].weightClass, fighters: [a, b] }, { opponent: () => NEUTRAL_INPUT });
    const run = new FightRunner(session, renderer, this.input, await makeAudio(), {
      onFrame: (s: MatchState) => { hud.textContent = `R${s.round} ${Math.floor(s.clock / 60)}  stamina ${s.fighters.map((f) => f.stamina.toFixed(2)).join(' / ')}  pos ${s.grapple.pos}`; },
      onOver: () => this.menu(),
    });
    this.input.onNav = (n) => { if (n === 'pause') { this.menu(); return true; } return false; };
    this.show({ el, frame: (n, dt) => run.frame(n, dt), resize: (w, h, d) => renderer.resize(w, h, d), dispose: () => { run.dispose(); renderer.dispose(); } });
    this.input.setFighting(true);
  }
}
