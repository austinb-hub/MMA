/** Whose turn it is in front of the camera that takes the pictures for the fight graphics. */
import { describe, expect, it } from 'vitest';
import { Photographer } from '../../src/render/gfx/portrait';

interface Queue { queue: { who: number; kind: string; into: unknown }[] }
describe('portraits', () => {
  it('get round to everybody, however often the faces change while a slow machine draws', () => {
    const p = new Photographer({} as never, {} as never), canvas = ['blue', 'red'].map((n) => ({ n })) as unknown as HTMLCanvasElement[], seen = [0, 0], q = (p as unknown as Queue).queue;
    // Both faces have changed by the time the next picture is drawn: once a second each, one picture a second for both.
    for (let i = 0; i < 20; i++) { p.ask(0, 'face', canvas[0]); p.ask(1, 'face', canvas[1]); expect(q.length).toBeLessThanOrEqual(2); seen[q.shift()!.who]++; }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(9);
  });
});
