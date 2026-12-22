/**
 * `npm run host` as a person meets it, on a copy of the game: a stand-in for GitHub's release page and a stand-in for
 * cloudflared, everything else real. Downloads only after a yes, refuses a wrong file, one link lets two people in, and
 * every way it can fail ends in a sentence that says what to do.
 * The real cloudflared and the real internet are not part of this.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { args, launch, openPage } from './lib.mjs';
import { assetName } from '../../tools/host/cloudflared.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), dir = mkdtempSync(join(tmpdir(), 'cagework-host-')), errors = [], fail = (t) => { errors.push(t); console.log(`  FAILED: ${t}`); };
cpSync(join(root, 'tools'), join(dir, 'tools'), { recursive: true, filter: (s) => !/tools\/(assets|probe|perf|audio-check)/.test(s) }); for (const f of ['package.json', 'package-lock.json', 'index.html', 'vite.config.ts', 'tsconfig.json']) cpSync(join(root, f), join(dir, f)); for (const f of ['src', 'public']) cpSync(join(root, f), join(dir, f), { recursive: true }); symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
/** Stands in for cloudflared: prints what it prints and passes visitors on. FAKE=die|limit|quicdies|mute */
const program = `#!${process.execPath}
import http from 'node:http'; import net from 'node:net'; const a = process.argv.slice(2); if (a[0] === '--version') { console.log('cloudflared version 2099.1.0 (built for a test)'); process.exit(0); }
const mode = process.env.FAKE ?? '', to = new URL(a[a.indexOf('--url') + 1]);
if (mode === 'die') { console.error('ERR failed to request quick Tunnel: dial tcp: lookup api.trycloudflare.com: no such host'); process.exit(1); }
if (mode === 'limit') { console.error('ERR Error unmarshaling QuickTunnel response: error code: 1015 status_code="429 Too Many Requests"'); process.exit(1); }
if (mode === 'quicdies' && !a.includes('http2')) { console.error('ERR failed to dial to edge with quic: timeout: no recent network activity'); process.exit(1); }
const head = { 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https' };
const s = http.createServer((q, r) => { const o = http.request({ host: to.hostname, port: to.port, path: q.url, method: q.method, headers: { ...q.headers, ...head } }, (x) => { r.writeHead(x.statusCode, x.headers); x.pipe(r); }); o.on('error', () => { r.writeHead(502); r.end(); }); q.pipe(o); });
s.on('upgrade', (q, k) => { const c = net.connect(to.port, to.hostname, () => { c.write(q.method + ' ' + q.url + ' HTTP/1.1\\r\\n' + Object.entries({ ...q.headers, ...head }).map(([h, v]) => h + ': ' + v).join('\\r\\n') + '\\r\\n\\r\\n'); c.pipe(k); k.pipe(c); }); for (const [x, y] of [[c, k], [k, c]]) { x.on('error', () => y.destroy()); x.on('close', () => y.destroy()); } });
s.listen(0, '127.0.0.1', () => { console.error('INF Requesting new quick Tunnel on trycloudflare.com...'); console.error('INF |  http://127.0.0.1:' + s.address().port + '  |'); });
`;
const body = Buffer.from(program), sha = (b) => createHash('sha256').update(b).digest('hex'), name = assetName(); let release = {}, fetched = 0;
const shop = http.createServer((q, r) => { if (q.url === '/api') { r.writeHead(release.status ?? 200, { 'content-type': 'application/json' }); r.end(JSON.stringify(release)); } else { fetched++; r.writeHead(200); r.end(body); } }); await new Promise((ok) => shop.listen(0, '127.0.0.1', ok)); const store = `http://127.0.0.1:${shop.address().port}`;
const asset = (x = {}) => ({ tag_name: '2099.1.0', body: '', assets: [{ name, size: body.length, browser_download_url: `${store}/file`, digest: `sha256:${sha(body)}`, ...x }] });
const own = join(dir, '.cache/host/cloudflared');
/** Starts it and collects what it says until `until` shows up. */
async function host(flags, { env = {}, until = /Ctrl\+C ends it/, ms = 90000, pty = '' } = {}) {
  const cmd = [join(dir, 'tools/host.mjs'), '--no-open', ...flags], e = { ...process.env, CAGEWORK_CLOUDFLARED_API: `${store}/api`, CAGEWORK_TUNNEL_LINK: 'http://127\\.0\\.0\\.1:\\d+', HOME: dir, SSH_CONNECTION: '', CODESPACES: '', ...env };
  // `script` gives it a terminal, so that it asks.
  const c = pty ? spawn('script', ['-qec', [process.execPath, ...cmd].map((x) => `'${x}'`).join(' '), '/dev/null'], { env: e, cwd: dir }) : spawn(process.execPath, cmd, { env: e, cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  const h = { text: '', c, code: null, said: (re, t = ms) => new Promise((ok, bad) => { const go = () => { if (re.test(h.text)) ok(); else if (h.code !== null || (t -= 100) < 0) bad(new Error(`never said ${re}; it said:\n${h.text}`)); else setTimeout(go, 100); }; go(); }), stop: () => new Promise((ok) => { if (h.code !== null) return ok(); c.on('exit', ok); c.kill('SIGTERM'); }) };
  const on = (b) => { h.text += b; if (pty && /\[Y\/n\]/.test(h.text) && !h.answered) { h.answered = true; c.stdin.write(pty); } }; c.stdout.on('data', on); c.stderr.on('data', on); c.on('exit', (n) => { h.code = n ?? 1; }); if (until) await h.said(until); return h;
}
const link = (h) => /^ {6}(http\S+)$/m.exec(h.text)?.[1] ?? '', want = (h, re, what) => { if (!re.test(h.text)) fail(`${what}: expected ${re} in\n${h.text}`); };
const step = async (n, f) => { const t = Date.now(); try { await f(); } catch (e) { fail(`${n}: ${e.message.slice(0, 1500)}`); } console.log(`${n} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };
try {
  await step('nobody to ask, nothing downloaded', async () => { release = asset(); const h = await host([]); want(h, /HOME NETWORK ONLY/, 'fallback'); want(h, /Add --yes/, 'reason'); if (fetched || existsSync(own)) fail('downloaded without a yes'); await h.stop(); });
  await step('answering no', async () => { const h = await host([], { pty: 'n\n' }); want(h, /as you wish/, 'reason'); if (fetched) fail('downloaded after a no'); await h.stop(); });
  await step('a file that is not the published one', async () => { release = asset({ digest: `sha256:${'0'.repeat(64)}` }); const h = await host(['--yes']); want(h, /does not match its published checksum/, 'refusal'); if (existsSync(own) || existsSync(`${own}.part`)) fail('kept a file that failed its checksum'); await h.stop(); });
  await step('no checksum anywhere', async () => { release = asset({ digest: null }); fetched = 0; const h = await host(['--yes']); want(h, /No checksum is published/, 'refusal'); if (fetched) fail('downloaded a file nobody vouches for'); await h.stop(); });
  await step('GitHub refuses or is not there', async () => { release = { status: 403 }; let h = await host(['--yes']); want(h, /refusing requests/, 'limit'); await h.stop(); h = await host(['--yes'], { env: { CAGEWORK_CLOUDFLARED_API: 'http://127.0.0.1:9/api' } }); want(h, /could not be reached/, 'offline'); await h.stop(); });
  await step('yes: downloaded, checked, opened', async () => {
    release = asset({ digest: null }); release.body = `SHA256 Checksums:\n\`\`\`\nother: ${'1'.repeat(64)}\n${name}: ${sha(body)}\n\`\`\``; fetched = 0; const h = await host([], { pty: 'y\n' }); want(h, /Downloaded and checked/, 'download'); want(h, /works from anywhere/, 'link'); const u = link(h), code = new URL(u).searchParams.get('room'); if (!/^[A-Z0-9]{5}$/.test(code ?? '')) fail(`no room in the link ${u}`);
    // One link, two people. The host's own browser uses localhost; the friend comes in through the tunnel.
    const b = await launch(), A = await openPage(b, 'host', errors), B = await openPage(b, 'friend', errors), local = /own browser: (\S+)/.exec(h.text)[1];
    try {
      for (const [p, to, who] of [[A, local, 'Marit'], [B, u, 'Jonas']]) { await p.goto(`${to}&res=0.05&drawms=60000`); await p.getByLabel('Your name').fill(who); await p.keyboard.press('Enter'); if (p === A) { await A.waitForSelector('.roomcode', { timeout: 20000 }); const shown = await A.getByLabel('Invite link').inputValue(); if (shown !== u) fail(`the room shows ${shown}, the window ${u}`); if (args.out) await A.screenshot({ path: `${args.out}/host-room.png` }); } }
      await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 30000 })));
      // Everybody leaves and comes back an hour later: same link.
      for (const p of [A, B]) await p.getByRole('button', { name: 'Leave room' }).first().click({ timeout: 120000 }); // the first picture of two bodies takes a processor half a minute
      const C = await openPage(b, 'later', errors); await C.goto(`${u}&res=0.05&drawms=60000`); await C.getByLabel('Your name').fill('Later'); await C.keyboard.press('Enter'); await C.waitForSelector('.roomcode', { timeout: 20000 }); if ((await C.locator('.roomcode').innerText()) !== code) fail('another room under the same link');
    } finally { await b.close(); }
    await h.stop(); });
  await step('second start: nothing asked, nothing downloaded, nothing built', async () => { fetched = 0; release = { status: 500 }; const t = Date.now(), h = await host([]); want(h, /works from anywhere/, 'link'); if (fetched || /Building|Download/.test(h.text)) fail(`did it all again:\n${h.text}`); console.log(`  link after ${((Date.now() - t) / 1000).toFixed(1)} s`); await h.stop(); });
  await step('the address is lost and replaced', async () => { const h = await host([]), first = link(h); const pid = Number(spawnSync('pgrep', ['-P', String(h.c.pid)], { encoding: 'utf8' }).stdout.trim().split('\n')[0]); if (!(pid > 1)) throw new Error('no tunnel process'); process.kill(pid); await h.said(/was lost[\s\S]*works from anywhere/, 40000); const all = [...h.text.matchAll(/^ {6}(http\S+)$/gm)].map((m) => m[1]); if (all.length < 2 || all.at(-1) === first) fail(`no new link: ${all}`); if (new URL(all.at(-1)).searchParams.get('room') !== new URL(first).searchParams.get('room')) fail('the room changed with the address'); if (!(await fetch(all.at(-1))).ok) fail('new link does not answer'); await h.stop(); });
  await step('one way blocked, the other works', async () => { const h = await host([], { env: { FAKE: 'quicdies' } }); want(h, /Trying another way/, 'retry'); want(h, /works from anywhere/, 'link'); await h.stop(); });
  await step('no address to be had', async () => { for (const [FAKE, re] of [['die', /no such host/], ['limit', /Wait a few minutes/]]) { const h = await host([], { env: { FAKE } }); want(h, re, FAKE); want(h, /HOME NETWORK ONLY/, FAKE); want(h, /PLAY\.md/, FAKE); await h.stop(); } });
  await step('port taken', async () => { const s = net.createServer(); await new Promise((ok) => s.listen(18321, ok)); let h = await host(['--no-tunnel'], { env: { PORT: '18321' } }); want(h, /localhost:18322/, 'next port'); await h.stop(); h = await host(['--no-tunnel', '--port', '18321'], { until: null }); await h.said(/already in use/, 20000); await h.stop(); s.close(); });
  await step('an old Node', async () => { const src = readFileSync(join(dir, 'tools/host.mjs'), 'utf8'); writeFileSync(join(dir, 'tools/old.mjs'), src.replace('process.versions.node.split', "'18.20.1'.split")); const c = spawn(process.execPath, [join(dir, 'tools/old.mjs')]); let t = ''; c.stdout.on('data', (d) => { t += d; }); const n = await new Promise((ok) => c.on('exit', ok)); if (n !== 1 || !/newer Node/.test(t) || !/nodejs\.org/.test(t)) fail(`old Node: ${n} ${t}`); });
} finally { shop.close(); rmSync(dir, { recursive: true, force: true }); }
console.log(errors.length ? errors.join('\n') : 'ok'); process.exit(errors.length ? 1 : 0);
