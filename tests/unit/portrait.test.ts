/** Whose turn it is in front of the camera that takes the pictures for the fight graphics. */
import { describe, expect, it } from 'vitest';
import { Photographer } from '../../src/render/gfx/portrait';

interface Queue { queue: { who: number; kind: string; into: unknown }[] }
describe('portraits', () => {
  it('get round to everybody, however often the faces change while a slow machine draws', () => {
    const p = new Photographer({} as never, {} as never, {} as never), canvas = ['blue', 'red'].map((n) => ({ n })) as unknown as HTMLCanvasElement[], seen = [0, 0], q = (p as unknown as Queue).queue;
    // Both faces have changed by the time the next picture is drawn: once a second each, one picture a second for both.
    for (let i = 0; i < 20; i++) { p.ask(0, 'face', canvas[0]); p.ask(1, 'face', canvas[1]); expect(q.length).toBeLessThanOrEqual(2); seen[q.shift()!.who]++; }
    expect(Math.min(...seen)).toBeGreaterThanOrEqual(9);
  });
  it('stops after the picture at which the driver stopped, so that the next man does not get the blame', () => {
    const p = new Photographer({} as never, {} as never, {} as never), taken: number[] = []; Object.assign(p, { shoot: (j: { who: number }) => { taken.push(j.who); } });
    const ask = (): void => { for (const who of [0, 1] as const) for (const kind of ['face', 'body'] as const) p.ask(who, kind, { isConnected: true } as HTMLCanvasElement); };
    ask(); p.take([], [], {} as never, {} as never, () => false); expect(taken).toEqual([0]);
    p.clear(); taken.length = 0; ask(); p.take([], [], {} as never, {} as never); expect(taken).toEqual([0, 0, 1, 1]);
  });
});
