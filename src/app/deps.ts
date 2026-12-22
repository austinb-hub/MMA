/**
 * Doors to the other folders. Heavy modules (three.js, the lobby client) load on demand, so the title
 * screen appears before the renderer has been downloaded.
 */
import type { FighterPreview, MatchRenderer, Quality } from '../shared/renderer';
import type { LobbyClient } from '../shared/lobby';
import type { MatchState, SimEvent } from '../shared/state';
import { PlaceholderRenderer } from './placeholderRenderer';

export interface GameAudio {
  resume(): Promise<void>;
  update(prev: MatchState, curr: MatchState, events: SimEvent[], dt: number, localIndex?: 0 | 1): void;
  setVolume(channel: 'master' | 'crowd' | 'effects' | 'ui', v: number): void;
  ui(kind: 'move' | 'confirm' | 'back'): void;
  dispose(): void;
}
interface RenderModule {
  createRenderer(canvas: HTMLCanvasElement, o: { quality: Quality; reducedMotion?: boolean }): MatchRenderer;
  createPreview(canvas: HTMLCanvasElement, o: { quality: Quality }): FighterPreview;
}
const render = import.meta.glob<RenderModule>('../render/index.ts');
const net = import.meta.glob<{ createLobby(o?: { url?: string }): LobbyClient }>('../net/index.ts');
const audio = import.meta.glob<{ createAudio(): GameAudio }>('../audio/index.ts');
const first = async <T>(g: Record<string, () => Promise<T>>): Promise<T | null> => { const f = Object.values(g)[0]; return f ? f() : null; };

export async function makeRenderer(canvas: HTMLCanvasElement, o: { quality: Quality; reducedMotion?: boolean }): Promise<MatchRenderer> {
  const m = await first(render);
  return m?.createRenderer ? m.createRenderer(canvas, o) : new PlaceholderRenderer(canvas);
}
export async function makePreview(canvas: HTMLCanvasElement, o: { quality: Quality }): Promise<FighterPreview | null> {
  const m = await first(render);
  return m?.createPreview ? m.createPreview(canvas, o) : null;
}
export async function makeLobby(): Promise<LobbyClient | null> { return (await first(net))?.createLobby?.() ?? null; }
export async function makeAudio(): Promise<GameAudio | null> { return (await first(audio))?.createAudio?.() ?? null; }
