import { defineConfig } from 'vite';

const server = `http://localhost:${process.env.CAGEWORK_SERVER_PORT ?? 8080}`;

export default defineConfig({
  root: '.',
  build: { outDir: 'dist/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: {
    port: Number(process.env.PORT ?? 5150),
    // Room and signalling traffic goes to the game server even when the page comes from Vite.
    proxy: { '/ws': { target: server, ws: true }, '/api': { target: server } },
    // Other agents and tests write files constantly; only source changes should reload the page.
    watch: { ignored: ['**/docs/**', '**/tests/**', '**/dist/**', '**/tools/**'] },
  },
});
