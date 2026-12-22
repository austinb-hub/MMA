import { readdirSync, statSync } from 'node:fs';
import { defineConfig } from 'vite';

const server = `http://localhost:${process.env.HEADKICKED_SERVER_PORT ?? 8080}`;

/** File sizes for the loading bar: with compression on, a response does not say how many bytes will come out of it. */
const sizes = Object.fromEntries((readdirSync('public/assets', { recursive: true }) as string[]).map((f) => [f.replaceAll('\\', '/'), statSync(`public/assets/${f}`)] as const).filter(([, s]) => s.isFile()).map(([f, s]) => [f, s.size]));

/** `--mode site`: a plain website without a server, for any static host and any folder on it. The match runs in the browser of whoever opens a room. */
export default defineConfig(({ mode }) => ({
  base: mode === 'site' ? './' : '/',
  worker: { format: 'es' },
  define: { __ASSET_BYTES__: JSON.stringify(sizes) },
  root: '.',
  build: { outDir: mode === 'site' ? 'dist/site' : 'dist/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: {
    port: Number(process.env.PORT ?? 5150),
    // Room and signalling traffic goes to the game server even when the page comes from Vite.
    proxy: { '/ws': { target: server, ws: true }, '/api': { target: server } },
    // Other agents and tests write files constantly; only source changes should reload the page.
    watch: { ignored: ['**/docs/**', '**/tests/**', '**/dist/**', '**/tools/**'] },
  },
}));
