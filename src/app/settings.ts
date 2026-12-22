import type { Quality } from '../shared/renderer';

/** Which on-screen options to show in a fight. */
export type HintLevel = 'all' | 'grappling' | 'off';
export interface Settings {
  name: string; quality: Quality; master: number; crowd: number;
  motion: 'system' | 'reduced' | 'full'; units: 'metric' | 'imperial'; hints: HintLevel;
}
const STORE = 'cagework.settings.v1';
const guessUnits = (): Settings['units'] => { try { return /-(US|LR|MM)$/i.test(navigator.language) ? 'imperial' : 'metric'; } catch { return 'metric'; } };
/** Few cores usually means an integrated GPU as well. The player can always raise it. */
const guessQuality = (): Quality => { const c = navigator.hardwareConcurrency || 4; return c <= 4 ? 'low' : c <= 8 ? 'medium' : 'high'; };
const fresh = (): Settings => ({ name: '', quality: guessQuality(), master: 0.8, crowd: 0.7, motion: 'system', units: guessUnits(), hints: 'all' });

export function loadSettings(): Settings {
  const d = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Record<string, unknown>;
    const one = <T>(v: unknown, ok: readonly T[], or: T): T => (ok.includes(v as T) ? (v as T) : or);
    const vol = (v: unknown, or: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : or);
    return {
      name: typeof raw.name === 'string' ? raw.name.slice(0, 18) : '',
      quality: one(raw.quality, ['low', 'medium', 'high'] as const, d.quality),
      master: vol(raw.master, d.master), crowd: vol(raw.crowd, d.crowd),
      motion: one(raw.motion, ['system', 'reduced', 'full'] as const, 'system'),
      units: one(raw.units, ['metric', 'imperial'] as const, d.units), 
      // Saved as yes or no before there were hints on the feet.
      hints: raw.hints === false ? 'off' : one(raw.hints, ['all', 'grappling', 'off'] as const, 'all'),
    };
  } catch { return d; }
}
export function saveSettings(s: Settings): void { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* Private mode: settings last for this visit. */ } }
export const reducedMotion = (s: Settings): boolean => s.motion === 'reduced' || (s.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
