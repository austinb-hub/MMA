/**
 * Two pages of different age, as after an update of the website: somebody has kept his page open since before it. Whoever
 * has the old one must get the new one, and both must end up in the same room without being told to do something useless.
 */
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { args, launch, openPage } from './lib.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), tmp = args.dir ?? '/tmp/headkicked-versions', errors = [], ok = (c, what) => { console.log(`${c ? 'pass' : 'FAIL'}  ${what}`); if (!c) errors.push(what); };
const build = (from, to) => execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--mode', 'site', '--outDir', to, '--emptyOutDir', '--logLevel', 'error'], { cwd: from, stdio: 'inherit' });
rmSync(tmp, { recursive: true, force: true }); mkdirSync(join(tmp, 'tree'), { recursive: true }); for (const f of ['src', 'public', 'index.html', 'vite.config.ts', 'package.json', 'tsconfig.json']) cpSync(join(root, f), join(tmp, 'tree', f), { recursive: true }); symlinkSync(join(root, 'node_modules'), join(tmp, 'tree/node_modules'));
build(root, join(tmp, 'old')); { const p = join(tmp, 'tree/src/net/protocol.ts'), t = readFileSync(p, 'utf8'), n = t.replace(/PROTOCOL = (\d+)/, (_, v) => `PROTOCOL = ${+v + 1}`); if (n === t) throw new Error('no protocol number found'); writeFileSync(p, n); } build(join(tmp, 'tree'), join(tmp, 'new'));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
let live = 'old';
/** A browser with the cookie `aged` still has the old page in its own store: it gets that one unless it asks for a fresh one, as a reload and the game's own question do. */
const web = createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname.replace(/^\/MMA/, ''), page = p.endsWith('/'), aged = /aged/.test(q.headers.cookie ?? ''), kept = aged && (!page || !/no-cache|max-age=0/.test(q.headers['cache-control'] ?? '')), f = (kept ? ['old', live] : [live]).map((v) => join(tmp, v, page ? `${p}index.html` : p)).find((x) => existsSync(x) && !statSync(x).isDirectory()); if (!q.url.startsWith('/MMA') || !f) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
await new Promise((go) => web.listen(0, '127.0.0.1', go)); const base = `http://localhost:${web.address().port}/MMA/`;
const board = new WebSocketServer({ port: 0, host: '127.0.0.1' }), subs = new Map(); await new Promise((go) => board.on('listening', go));
board.on('connection', (ws) => { const mine = new Map(); subs.set(ws, mine); ws.on('close', () => subs.delete(ws)); ws.on('message', (d) => { const [k, a, ...f] = JSON.parse(d); if (k === 'REQ') { mine.set(a, f); ws.send(JSON.stringify(['EOSE', a])); } else if (k === 'CLOSE') mine.delete(a); else if (k === 'EVENT') { ws.send(JSON.stringify(['OK', a.id, true, ''])); for (const [w, m] of subs) for (const [id, fs] of m) if (fs.some((x) => (!x.kinds || x.kinds.includes(a.kind)) && Object.entries(x).every(([n, v]) => n[0] !== '#' || a.tags.some((t) => t[0] === n[1] && v.includes(t[1]))))) w.send(JSON.stringify(['EVENT', id, a])); } }); });
const mainOf = (dir) => readdirSync(join(tmp, dir, 'assets')).filter((f) => readFileSync(join(tmp, dir, 'index.html'), 'utf8').includes(f) && f.endsWith('.js'))[0], soft = 'gfx=lite&res=0.3&drawms=4000', button = (p, t) => p.getByRole('button', { name: t }).first(), runs = (p) => p.evaluate(() => [...document.scripts].map((s) => s.src).join());
const b = [await launch(), await launch()];
for (const [who, hostOld] of [['the host', true], ['the friend', false]]) {
  const [A, B] = [await openPage(b[0], 'host', [], { width: 1000, height: 600 }), await openPage(b[1], 'guest', [], { width: 1000, height: 600 })]; for (const p of [A, B]) await p.addInitScript((u) => sessionStorage.setItem('headkicked.boards', u), `ws://127.0.0.1:${board.address().port}`);
  try {
    live = hostOld ? 'old' : 'new'; await A.goto(`${base}?${soft}`); await button(A, 'Play online').click(); await A.waitForSelector('.roomcode:not(.busy)', { timeout: 30000 }); const link = await A.locator('.roomcode').getAttribute('data-url'), code = await A.locator('.roomcode').innerText();
    // the friend's page: new, or an old one out of his browser's own store
    live = 'new'; if (!hostOld) await B.context().addCookies([{ name: 'aged', value: '1', url: base }]); const t = Date.now(); await B.goto(`${link}&${soft}`);
    await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 90000 }))); ok(true, `${who} had the old page: both are in the room after ${((Date.now() - t) / 1000).toFixed(0)} s`);
    ok((await runs(A)).includes(mainOf('new')) && (await runs(B)).includes(mainOf('new')), 'and both have the new version'); ok(new URL(A.url()).searchParams.get('room') === code, 'the room kept its code, so the link stays good');
  } catch (e) { errors.push(`${who}: ${e.message.slice(0, 300)}`); for (const p of [A, B]) console.log('   ', (await p.innerText('body')).replace(/\n+/g, ' | ').slice(0, 300)); }
  await A.context().close(); await B.context().close();
}
console.log(errors.length ? errors.join('\n') : 'ok'); await Promise.all(b.map((x) => x.close())); rmSync(tmp, { recursive: true, force: true }); process.exit(errors.length ? 1 : 0);
