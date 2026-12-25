/**
 * Fetches game files over whatever line the player has: counts bytes so the loading bar moves with the download, tries
 * again when a request fails or goes quiet, and gives up only after that. Knows nothing about what is in the files.
 *
 * What has arrived is kept by the browser under a name made from what is in it. A second visit asks nobody for anything, and an update fetches only what is new.
 */
/** Size of every file under public/assets, written in by vite.config.ts. Absent in Node and in tests. */
declare const __ASSET_BYTES__: Record<string, number> | undefined;
const SIZES: Record<string, number> = typeof __ASSET_BYTES__ === 'undefined' ? {} : __ASSET_BYTES__;
declare const __ASSET_MARKS__: Record<string, string> | undefined;
const MARKS: Record<string, string> = typeof __ASSET_MARKS__ === 'undefined' ? {} : __ASSET_MARKS__;
/** Bytes of a file. */ export const sizeOf = (name: string): number => SIZES[name] ?? 0;
/** Every file there is, by name. */ export const fileNames = (): string[] => Object.keys(SIZES);
const SHELF = 'headkicked-files', label = (name: string): string => `${location.origin}/kept/${name}?${MARKS[name]}`;
let shelf: Promise<Cache | null> | null = null;
/** Where files are kept, or null where the browser keeps nothing (private windows, no https). Throws out what no longer belongs to the game. */
function kept(): Promise<Cache | null> {
  return (shelf ??= (async () => { try { if (typeof caches === 'undefined') return null; const c = await caches.open(SHELF); setTimeout(() => { void (async () => { const good = new Set(Object.keys(MARKS).map(label)); for (const k of await c.keys()) if (!good.has(k.url)) await c.delete(k); })().catch(() => undefined); }, 20000); return c; } catch { return null; } })());
}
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
  const size = SIZES[name] ?? 0, mark = MARKS[name], box = mark ? await kept() : null; if (busy++ === 0) want = got = 0; want += size; tell();
  try {
    if (box) try { const had = await box.match(label(name)); if (had) { const b = new Uint8Array(await had.arrayBuffer()); if (b.length === size) { got += size; tell(); return b; } } } catch { /* a shelf that broke is as good as none */ }
    const b = await fresh(mark ? `${url}?${mark}` : url, size); if (box) void box.put(label(name), new Response(b as Uint8Array<ArrayBuffer>)).catch(() => undefined); return b;
  } finally { busy--; }
}
async function fresh(url: string, size: number): Promise<Uint8Array> { for (let k = 0; ; k++) try { return await once(url, size); } catch (e) { if (k >= AGAIN_MS.length) throw e; await wait(AGAIN_MS[k]); } }
