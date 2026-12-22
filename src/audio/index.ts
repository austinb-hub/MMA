/**
 * OWNER: Arena. createAudio(): the only thing other modules use. Safe to construct and call anywhere, including without
 * WebAudio and before the first user gesture: until resume() succeeds every call is a cheap no-op.
 */
import type { MatchState, SimEvent } from '../shared/state';
import type { Night } from '../sim/night';
import { type Bus, Mix } from './mix';
import type { Made } from './soundWorker';

export type AudioChannel = Bus;
export interface GameAudio {
  /** Call from a click or key press. Resolves once sound can play (or at once when it never can). */
  resume(): Promise<void>;
  /** The session's log of the night, so that both players' crowds do the same. Without it the crowd listens to this screen's events. */
  night?: Night | null;
  /** Once per rendered frame, with the events drained since the last one. */
  update(prev: MatchState, curr: MatchState, events: readonly SimEvent[], dt: number, localIndex?: 0 | 1): void;
  /** 0..1, perceptual (squared). */
  setVolume(channel: AudioChannel, v: number): void;
  ui(kind: 'move' | 'confirm' | 'back'): void;
  /** Silence the fight (leaving the arena) without tearing the graph down. */
  stop(): void;
  dispose(): void;
}
/** Fills the desk with sounds, off the page's thread where that is possible. Returns how to stop. */
function fill(mix: Mix): () => void {
  let off = false; const here = (): void => { void import('./soundWorker').then(({ everything }) => { const it = everything(), next = (): void => { if (off) return; const n = it.next(); if (n.done) return; mix.add(n.value); setTimeout(next, 30); }; next(); }); };
  try { const w = new Worker(new URL('./soundWorker.ts', import.meta.url), { type: 'module' }); let any = false; w.onmessage = (e: MessageEvent<Made | null>) => { any = true; if (off || !e.data) w.terminate(); else mix.add(e.data); }; w.onerror = () => { w.terminate(); if (!any && !off) here(); }; w.postMessage(0); return () => { off = true; w.terminate(); }; } catch { here(); return () => { off = true; }; }
}
export function createAudio(): GameAudio {
  const Ctor = typeof window === 'undefined' ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext, vol: Record<AudioChannel, number> = { master: 0.8, crowd: 0.7, effects: 1, ui: 0.6 }; let ctx: AudioContext | null = null, mix: Mix | null = null, quit: (() => void) | null = null, dead = false;
  const live = (): Mix | null => (mix && !dead && ctx!.state === 'running' ? mix : null);
  return {
    night: null,
    async resume() { if (dead || !Ctor) return; try { if (!ctx) { ctx = new Ctor({ latencyHint: 'interactive' }); mix = new Mix(ctx, vol); quit = fill(mix); } if (ctx.state !== 'running') await ctx.resume(); } catch { ctx = null; mix = null; } },
    update(_prev, curr, events, dt, localIndex = 0) { const m = live(); if (!m) return; m.night = this.night ?? null; m.update(curr, events, dt, localIndex, ctx!.currentTime + 0.005); },
    setVolume(channel, v) { vol[channel] = Math.max(0, Math.min(1, v)); if (mix) mix.gains[channel].gain.setTargetAtTime(vol[channel] ** 2, ctx!.currentTime, 0.03); },
    ui(kind) { live()?.ui(kind, ctx!.currentTime + 0.003); },
    stop() { if (mix) mix.hush(ctx!.currentTime); },
    dispose() { dead = true; quit?.(); const c = ctx; ctx = null; mix = null; if (c && c.state !== 'closed') void c.close(); },
  };
}
