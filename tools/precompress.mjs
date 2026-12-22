// Writes a .br and .gz next to every built file worth compressing. A free host has a tenth of a core: compressing there makes the
// first visitor wait ten seconds, and a fight in progress stutter meanwhile. Argument: the client folder, default dist/client.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
const TYPES = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.bin', '.wasm', '.hdr', '.txt', '.webmanifest']);
let from = 0, to = 0;
(function walk(d) {
  for (const n of readdirSync(d)) {
    const f = join(d, n);
    if (statSync(f).isDirectory()) { walk(f); continue; }
    if (!TYPES.has(extname(n)) || statSync(f).size <= 1024) continue;
    const b = readFileSync(f), br = brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } });
    if (br.length > b.length * 0.92) continue;
    writeFileSync(`${f}.br`, br); writeFileSync(`${f}.gz`, gzipSync(b, { level: 9 })); from += b.length; to += br.length;
  }
})(process.argv[2] ?? 'dist/client');
console.log(`compressed ${(from / 1e6).toFixed(1)} MB to ${(to / 1e6).toFixed(1)} MB`);
