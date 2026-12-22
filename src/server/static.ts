/** Serves the built client. Files compressed by the build (tools/precompress.mjs) are sent as they are; without them each is compressed once and kept. */
import { createReadStream, promises as fs } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.wasm': 'application/wasm',
  '.ktx2': 'image/ktx2', '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.glb', '.bin', '.wasm', '.hdr', '.txt', '.webmanifest']);
const MAX_COMPRESS = 24 * 1024 * 1024;
const br = promisify(brotliCompress), gz = promisify(gzip);

export function staticHandler(root: string): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const cache = new Map<string, Promise<Buffer | null>>();
  const compressed = (file: string, enc: 'br' | 'gzip', mtime: number): Promise<Buffer | null> => {
    const key = `${enc}:${mtime}:${file}`;
    let p = cache.get(key);
    if (!p) cache.set(key, p = fs.readFile(file).then(async (b) => {
      const out = enc === 'br' ? await br(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : await gz(b);
      return out.length < b.length * 0.92 ? out : null; // not worth the client's time
    }));
    return p;
  };
  return async (req, res) => {
    const fail = (code: number): void => { res.writeHead(code, { 'content-type': 'text/plain' }).end(code === 404 ? 'Not found' : 'Bad request'); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(400);
    let path: string;
    try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { return fail(400); }
    if (path.includes('\0')) return fail(400);
    let file = normalize(join(root, path));
    if (file !== root && !file.startsWith(root + sep)) return fail(404);
    let st = await fs.stat(file).catch(() => null);
    if (st?.isDirectory() || (!st && !extname(path))) { file = join(root, 'index.html'); st = await fs.stat(file).catch(() => null); }
    if (!st) return fail(404);
    const ext = extname(file), etag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const head: Record<string, string | number> = {
      'content-type': TYPES[ext] ?? 'application/octet-stream', etag, vary: 'accept-encoding', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin',
      // Vite puts a content hash in every name under /assets/*.js|css; everything else revalidates.
      'cache-control': /-[\w-]{8,}\.(js|css|woff2|wasm)$/.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, head).end(); return; }
    const accept = String(req.headers['accept-encoding'] ?? '');
    const enc = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null;
    const ready = enc && COMPRESSIBLE.has(ext) ? await fs.stat(`${file}.${enc === 'br' ? 'br' : 'gz'}`).catch(() => null) : null;
    if (ready && ready.mtimeMs >= st.mtimeMs) {
      res.writeHead(200, { ...head, 'content-encoding': enc!, 'content-length': ready.size });
      if (req.method === 'HEAD') { res.end(); return; }
      createReadStream(`${file}.${enc === 'br' ? 'br' : 'gz'}`).on('error', () => res.destroy()).pipe(res); return;
    }
    if (enc && COMPRESSIBLE.has(ext) && st.size > 1024 && st.size < MAX_COMPRESS) {
      const body = await compressed(file, enc, st.mtimeMs);
      if (body) { res.writeHead(200, { ...head, 'content-encoding': enc, 'content-length': body.length }); res.end(req.method === 'HEAD' ? undefined : body); return; }
    }
    res.writeHead(200, { ...head, 'content-length': st.size });
    if (req.method === 'HEAD') { res.end(); return; }
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}
