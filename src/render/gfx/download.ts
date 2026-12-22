/**
 * Fetches game files over whatever line the player has: counts bytes so the loading bar moves with the download, tries
 * again when a request fails or goes quiet, and gives up only after that. Knows nothing about what is in the files.
 */
/** Size of every file under public/assets, written in by vite.config.ts. Absent in Node and in tests. */
declare const __ASSET_BYTES__: Record<string, number> | undefined;
const SIZES: Record<string, number> = typeof __ASSET_BYTES__ === 'undefined' ? {} : __ASSET_BYTES__;
/** Waits before the second, third and fourth attempt. */
const AGAIN_MS = [400, 1500, 4000];
/** A download that has delivered nothing for this long is dead, whatever the browser thinks. */
const QUIET_MS = 12000;

let want = 0, got = 0, busy = 0;
const watchers = new Set<(share: number) => void>();
const tell = (): void => { const v = want > 0 ? Math.min(1, got / want) : 1; for (const f of watchers) f(v); };
/** Share of everything asked for since the last quiet moment that has arrived. Returns how to stop listening. */
export function watchDownloads(f: (share: number) => void): () => void { watchers.add(f); return () => { watchers.delete(f); }; }

const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
async function once(url: string, size: number): Promise<Uint8Array> {
  const stop = new AbortController(); let timer = setTimeout(() => stop.abort(), QUIET_MS), mine = 0;
  const alive = (): void => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), QUIET_MS); };
  try {
    const r = await fetch(url, { signal: stop.signal }); if (!r.ok) throw new Error(`${url}: ${r.status}`); alive();
    // Any host that answers a missing file with its front page would otherwise be unpacked as a body.
    if (/text\/html/.test(r.headers.get('content-type') ?? '')) throw new Error(`${url}: got a web page instead`);
    if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); got += size; mine = size; tell(); return b; }
    const parts: Uint8Array[] = [], rd = r.body.getReader(); let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); parts.push(value); n += value.length; const add = Math.min(size - mine, value.length); mine += add; got += add; tell(); }
    if (size && n < size) throw new Error(`${url}: ${n} of ${size} bytes`);
    const out = new Uint8Array(n); let o = 0; for (const x of parts) { out.set(x, o); o += x.length; } return out;
  } catch (e) { got -= mine; tell(); throw e; } finally { clearTimeout(timer); }
}
export async function fetchAsset(url: string, name: string): Promise<Uint8Array> {
  const size = SIZES[name] ?? 0; if (busy++ === 0) want = got = 0; want += size; tell();
  try { for (let k = 0; ; k++) try { return await once(url, size); } catch (e) { if (k >= AGAIN_MS.length) throw e; await wait(AGAIN_MS[k]); } } finally { busy--; }
}
