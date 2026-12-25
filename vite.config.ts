import { copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

const server = `http://localhost:${process.env.HEADKICKED_SERVER_PORT ?? 8080}`;

/** What is in a file, as a short name: the browser keeps every file under it, so an update costs only what has changed (gfx/download.ts). */
const marks: Record<string, string> = {}, mark = (name: string, b: Buffer): void => { marks[name] = createHash('sha256').update(b).digest('hex').slice(0, 10); };
/** File sizes for the loading bar: with compression on, a response does not say how many bytes will come out of it. */
const sizes = Object.fromEntries((readdirSync('public/assets', { recursive: true }) as string[]).map((f) => [f.replaceAll('\\', '/'), statSync(`public/assets/${f}`)] as const).filter(([, s]) => s.isFile()).map(([f, s]) => [f, s.size]));

/**
 * The people package lies untouched in vendor/mmanager-people. Its models, hair and pictures are served and shipped under /people, all but its moves, which this game does not use (its people
 * are moved by our own animation); its licences go along. Its code is imported like any other (src/render/people/load.ts).
 */
const PEOPLE = 'vendor/mmanager-people', files = readdirSync(`${PEOPLE}/people`).filter((f) => !f.endsWith('_moves.glb') && f !== 'woman.glb' /* no women fight here yet */), papers = readdirSync(PEOPLE).filter((f) => /^(CREDITS|LICENSE|VERSION)/.test(f)), MIME: Record<string, string> = { json: 'application/json', avif: 'image/avif', md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8' };
/** Models go over the line packed, a quarter smaller: `x.glb` as `x.glb.gz` (load.ts unpacks them). */
const packed = new Map<string, Buffer>(), pack = (f: string): Buffer => { let b = packed.get(f); if (!b) packed.set(f, (b = gzipSync(readFileSync(`${PEOPLE}/people/${f}`), { level: 9 }))); return b; }, isModel = (f: string): boolean => f.endsWith('.glb');
const measure = (): void => { for (const f of files) { const b = isModel(f) ? pack(f) : readFileSync(`${PEOPLE}/people/${f}`), n = `people/${f}${isModel(f) ? '.gz' : ''}`; sizes[n] = b.length; mark(n, b); } for (const f in sizes) if (!marks[f]) mark(f, readFileSync(`public/assets/${f}`)); };
const from = (f: string): string | null => (files.includes(f) ? `${PEOPLE}/people/${f}` : papers.includes(f) ? `${PEOPLE}/${f}` : null);
const people = (): Plugin => { let out = ''; return {
  name: 'people', configResolved: (c) => { out = c.build.outDir; },
  configureServer: (s) => { s.middlewares.use('/people', (q, r, next) => { const n = decodeURIComponent((q.url ?? '').split('?')[0]).slice(1); if (n.endsWith('.glb.gz') && files.includes(n.slice(0, -3))) { r.setHeader('Content-Type', 'application/octet-stream'); r.setHeader('Cache-Control', 'max-age=600'); r.end(pack(n.slice(0, -3))); return; } const f = from(n); if (!f) { next(); return; } r.setHeader('Content-Type', MIME[f.split('.').pop()!] ?? 'application/octet-stream'); r.setHeader('Cache-Control', 'max-age=600'); createReadStream(f).pipe(r); }); },
  writeBundle: () => { const to = join(out, 'people'); if (!existsSync(to)) mkdirSync(to, { recursive: true }); for (const f of [...files, ...papers]) if (isModel(f)) writeFileSync(join(to, `${f}.gz`), pack(f)); else copyFileSync(from(f)!, join(to, f)); },
}; };

/** `--mode site`: a plain website without a server, for any static host and any folder on it. The match runs in the browser of whoever opens a room. */
export default defineConfig(({ mode }) => { if (!process.env.VITEST) measure(); return {
  base: mode === 'site' ? './' : '/',
  worker: { format: 'es' }, plugins: [people()],
  define: { __ASSET_BYTES__: JSON.stringify(sizes), __ASSET_MARKS__: JSON.stringify(marks) },
  root: '.',
  build: { outDir: mode === 'site' ? 'dist/site' : 'dist/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: {
    port: Number(process.env.PORT ?? 5150),
    // Room and signalling traffic goes to the game server even when the page comes from Vite.
    proxy: { '/ws': { target: server, ws: true }, '/api': { target: server } },
    // Other agents and tests write files constantly; only source changes should reload the page.
    watch: { ignored: ['**/docs/**', '**/tests/**', '**/dist/**', '**/tools/**'] },
  },
}; });
