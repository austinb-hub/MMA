// Bundles the server: index.js (production entry) and start.js (the same server as a function, for `npm run host`).
// The first argument is the path of index.js, default dist/server/index.js. Only the native module and ws stay external.
import { dirname } from 'node:path';
import { build } from 'esbuild';
await build({
  entryPoints: ['src/server/index.ts', 'src/server/start.ts'], outdir: dirname(process.argv[2] ?? 'dist/server/index.js'), bundle: true, platform: 'node', target: 'node20', format: 'esm',
  external: ['node-datachannel', 'ws'], sourcemap: true, logLevel: 'warning', legalComments: 'none',
});
