/** The loader against a bad line: a dropped request, a truncated file, a host that answers with its front page, one that goes silent. */
import { afterEach, describe, expect, it, vi } from 'vitest';
const real = globalThis.fetch;
const body = (n: number, cut = n): Response => new Response(new ReadableStream({ start(c) { for (let i = 0; i < cut; i += 100) c.enqueue(new Uint8Array(Math.min(100, cut - i)).fill(7)); c.close(); } }), { headers: { 'content-type': 'application/octet-stream' } });
async function loader(sizes: Record<string, number>): Promise<typeof import('../../src/render/gfx/download')> { vi.resetModules(); vi.stubGlobal('__ASSET_BYTES__', sizes); return import('../../src/render/gfx/download'); }
/** Lets timers and the promises between them run. */
const pass = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
afterEach(() => { globalThis.fetch = real; vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('downloads', () => {
  it('report bytes, not files, and end at exactly one', async () => {
    const L = await loader({ big: 900, small: 100 }), seen: number[] = []; L.watchDownloads((v) => seen.push(v));
    globalThis.fetch = (async (u: string) => body(u === 'big' ? 900 : 100)) as typeof fetch;
    const [a, b] = await Promise.all([L.fetchAsset('big', 'big'), L.fetchAsset('small', 'small')]);
    expect(a.length).toBe(900); expect(b.length).toBe(100); expect(seen.at(-1)).toBe(1); expect(seen.some((v) => v > 0.2 && v < 0.8)).toBe(true); expect(Math.max(...seen)).toBeLessThanOrEqual(1);
  });
  it('try again after an error, a short file and a web page in place of a file', async () => {
    vi.useFakeTimers(); const L = await loader({ f: 500 }); let n = 0;
    globalThis.fetch = (async () => { n++; if (n === 1) throw new TypeError('network'); if (n === 2) return body(500, 300); if (n === 3) return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }); return body(500); }) as typeof fetch;
    const got = L.fetchAsset('f', 'f'); await pass(8000); expect((await got).length).toBe(500); expect(n).toBe(4);
  });
  it('give up on a line that stays silent, then succeed when asked again', async () => {
    vi.useFakeTimers(); const L = await loader({ f: 500 }); let dead = true, n = 0;
    globalThis.fetch = (async (_u: string, o: RequestInit) => { n++; if (!dead) return body(500); return new Promise((_ok, bad) => o.signal!.addEventListener('abort', () => bad(new Error('aborted')))); }) as typeof fetch;
    const first = L.fetchAsset('f', 'f').then(() => 'ok', () => 'failed'); await pass(60000); expect(await first).toBe('failed'); expect(n).toBe(4);
    dead = false; expect((await L.fetchAsset('f', 'f')).length).toBe(500);
  });
});
