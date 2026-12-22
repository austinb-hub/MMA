// Bundles the server into one file (the first argument, or dist/server/index.js). Only the native module and ws stay external.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/server/index.ts'], outfile: process.argv[2] ?? 'dist/server/index.js', bundle: true, platform: 'node', target: 'node20', format: 'esm',
  external: ['node-datachannel', 'ws'], sourcemap: true, logLevel: 'info', legalComments: 'none',
});
