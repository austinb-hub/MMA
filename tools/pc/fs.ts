/** Files for a program that thinks it runs on Node and runs in a browser: fetched before it starts. */
export const FILES = new Map<string, Uint8Array>();
const key = (p: unknown): string => String(p).replace(/^file:\/\//, '').replace(/^.*\/assets\//, '').replace(/\/+/g, '/');
class Buf extends Uint8Array { override toString(): string { return new TextDecoder().decode(this); } }
export const existsSync = (p: unknown): boolean => FILES.has(key(p));
export function readFileSync(p: unknown, enc?: string): Buf | string { const f = FILES.get(key(p)); if (!f) throw new Error('no file ' + key(p)); return enc ? new TextDecoder().decode(f) : new Buf(f.buffer as ArrayBuffer, f.byteOffset, f.byteLength); }
export const gunzipSync = (b: Uint8Array): Uint8Array => b; // unpacked while they were fetched
export const fileURLToPath = (u: unknown): string => String(u);
export async function load(base: string, names: string[]): Promise<void> { await Promise.all(names.map(async (n) => { const r = await fetch(base + n); if (!r.ok) throw new Error(n + ' ' + r.status); let b = new Uint8Array(await r.arrayBuffer()); if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); FILES.set(n, b); })); }
