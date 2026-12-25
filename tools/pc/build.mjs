/** Bundles a Node tool so that it runs in workers of a browser with more processors than this machine. node tools/pc/build.mjs [out] */
import { build } from 'esbuild'; import { fileURLToPath } from 'node:url';
const fs = fileURLToPath(new URL('./fs.ts', import.meta.url)), out = process.argv[2] ?? '/tmp/pc';
await build({ entryPoints: [fileURLToPath(new URL('./ways.worker.ts', import.meta.url))], bundle: true, format: 'iife', minify: true, target: 'es2022', outfile: `${out}/ways.js`, define: { 'import.meta.url': '"file:///x/"' }, plugins: [{ name: 'node', setup(b) { b.onResolve({ filter: /^node:(fs|zlib|url)$/ }, () => ({ path: fs })); } }], logLevel: 'info' });
