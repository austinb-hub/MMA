/** The automatic step-down against machines that do not exist here: each is a cost per quality, a screen, and some noise. */
import { describe, expect, it } from 'vitest';
import { Governor, type Step } from '../../src/render/gfx/governor';
import type { Quality } from '../../src/shared/renderer';

interface Machine { /** GPU ms at high, medium, low and full resolution */ gpu: [number, number, number]; cpu?: number; hz?: number; vsync?: boolean; spike?: number }
function play(m: Machine, start: Quality, seconds = 60): { at: Step; changes: Step[]; fps: number } {
  const g = new Governor(start), hz = m.hz ?? 60, changes: Step[] = []; let t = 0, n = 0, tail = 0, seed = 1; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  while (t < seconds) {
    const s = g.step, base = m.gpu[s.quality === 'high' ? 0 : s.quality === 'medium' ? 1 : 2] * s.scale * s.scale, ms = Math.max(base, m.cpu ?? 3) * (0.94 + 0.12 * rnd()) + (m.spike && n % 97 === 0 ? m.spike : 0), period = 1000 / hz;
    const dt = (m.vsync === false ? Math.max(ms, period) : Math.ceil(ms / period) * period) / 1000; t += dt; n++; if (t > seconds - 5) tail++;
    const c = g.frame(dt); if (c) changes.push({ ...c });
  }
  return { at: g.step, changes, fps: tail / 5 };
}
describe('automatic quality', () => {
  it('leaves a machine that keeps up alone, at 60, 120 and 144 Hz, hitches included', () => {
    for (const hz of [60, 120, 144]) expect(play({ gpu: [9, 6, 4], hz, spike: 60 }, 'high').changes).toEqual([]);
  });
  it('steps down as far as it must to reach 60 and no further', () => {
    const r = play({ gpu: [26, 13, 7] }, 'high'); expect(r.changes.length).toBe(1); expect(r.at).toEqual({ quality: 'medium', scale: 1 }); expect(r.fps).toBeGreaterThan(55);
    const l = play({ gpu: [40, 24, 12] }, 'high'); expect(l.at.quality).toBe('low'); expect(l.at.scale).toBe(1); expect(l.fps).toBeGreaterThan(55);
    const s = play({ gpu: [60, 40, 24] }, 'medium'); expect(s.at.quality).toBe('low'); expect(s.at.scale).toBeLessThan(1); expect(s.fps).toBeGreaterThan(50);
  });
  it('gets through steps that vsync hides: 45, 35 and 14 ms all look like three, three and one frame', () => {
    const r = play({ gpu: [45, 35, 14] }, 'high'); expect(r.at).toEqual({ quality: 'low', scale: 1 }); expect(r.fps).toBeGreaterThan(55);
  });
  it('keeps the lowest setting on a machine that needed it even though 60 is out of reach', () => {
    const r = play({ gpu: [160, 110, 70] }, 'high', 120); expect(r.at.quality).toBe('low'); expect(r.at.scale).toBeLessThan(0.7);
  });
  it('gives the picture back when the picture was not the problem: 30 Hz screen, battery saver, busy processor', () => {
    for (const m of [{ gpu: [6, 5, 4], hz: 30 }, { gpu: [6, 5, 4], cpu: 30 }] as Machine[]) for (const q of ['high', 'medium', 'low'] as const) { const r = play(m, q, 90); expect(r.at).toEqual({ quality: q, scale: 1 }); }
  });
  it('acts within a few seconds, ignores a hidden tab, and starts again when the player chooses', () => {
    const g = new Governor('high'); let n = 0; while (!g.frame(0.034)) n++; expect(n * 0.034).toBeLessThan(6);
    const h = new Governor('high'); for (let i = 0; i < 400; i++) expect(h.frame(i % 2 ? 2 : 0.0166)).toBeNull();
    g.reset('high'); expect(g.step).toEqual({ quality: 'high', scale: 1 }); expect(g.frame(0.034)).toBeNull();
  });
});
