/**
 * `npm run host`, or a double click on one of the "Play" files: play with a friend from this computer. Needs Node and
 * nothing else: installs the game's packages, builds it, serves it, opens a public address and prints ONE link to send.
 *   --port 9000   --no-build   --no-tunnel   --no-open   --yes (download cloudflared without asking)
 * Plain JavaScript on purpose: it has to run before anything is installed.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), cache = join(root, '.cache/host'), win = process.platform === 'win32', args = process.argv.slice(2), has = (f) => args.includes(f);
const say = (s = '') => console.log(s ? s.replace(/^(?=.)/gm, '  ') : ''), stop = (...lines) => { say(); for (const l of lines) say(l); say(); process.exit(1); };
const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22)) stop(`This needs a newer Node. You have ${process.version}; it takes 20.19 or later, 22.12 or later, or 24.`, 'Get the version marked LTS from https://nodejs.org and start this again.');
process.chdir(root);
const at = args.indexOf('--port'), wanted = at >= 0 ? Number(args[at + 1]) : Number(process.env.PORT ?? 8080);
if (!Number.isInteger(wanted) || wanted < 1 || wanted > 65535) stop('Usage: npm run host -- [--port 8080] [--no-build] [--no-tunnel] [--no-open] [--yes]');

// ------------------------------------------------------------------ packages and build, only when something changed
const memo = join(cache, 'state.json'), known = (() => { try { return JSON.parse(readFileSync(memo, 'utf8')); } catch { return {}; } })(), remember = (k, v) => { known[k] = v; mkdirSync(cache, { recursive: true }); writeFileSync(memo, JSON.stringify(known)); };
const lock = createHash('sha1').update(readFileSync('package-lock.json')).update(process.versions.modules + process.arch).digest('hex');
const ready = ['vite', 'esbuild', 'ws', 'three'].every((m) => existsSync(`node_modules/${m}/package.json`));
if (!ready || (known.lock && known.lock !== lock)) {
  say(); say(ready ? 'The game was updated: getting its new packages...' : 'First start: getting the packages the game is built from. This takes a minute or two.');
  // Through a shell, because on Windows npm is a script and not a program.
  const r = spawnSync('npm ci --include=dev --no-audit --no-fund --loglevel=error', { stdio: 'inherit', shell: true });
  if (r.status !== 0) stop('The packages could not be installed (see above).', 'Most often that is the internet connection, or a virus scanner or another program holding on to the node_modules folder.', 'Close editors, check the connection and start this again.');
}
remember('lock', lock);
const sources = () => { const h = createHash('sha1'), walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = `${d}/${e.name}`; if (e.isDirectory()) walk(p); else { const s = statSync(p); h.update(`${p}:${s.size}:${Math.round(s.mtimeMs)};`); } } }; for (const d of ['src', 'public']) walk(d); for (const f of ['index.html', 'vite.config.ts', 'tools/build-server.mjs']) h.update(readFileSync(f)); return h.digest('hex'); };
const built = existsSync('dist/client/index.html') && existsSync('dist/server/start.js'), key = sources();
if (!built || (!has('--no-build') && known.source !== key)) {
  say(); say('Building the game...');
  for (const step of [['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'], ['tools/build-server.mjs'], ['tools/precompress.mjs']]) {
    const r = spawnSync(process.execPath, step, { stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status !== 0) stop(`The build failed at ${step[0]} (see above).`, 'If you have not changed the game yourself: delete the folders node_modules and dist, then start this again.');
  }
  remember('source', key);
}

// ------------------------------------------------------------------ the server
const { startServer, lanAddresses } = await import(pathToFileURL(join(root, 'dist/server/start.js')).href);
/** One room that always exists under this code, so that one link is all anybody needs. */
const code = Array.from({ length: 5 }, () => 'ACDEFGHJKMNPQRTUVWXY34679'[randomInt(25)]).join('');
let server = null;
for (let port = wanted; !server; port++) server = await startServer({ port, clientDir: join(root, 'dist/client'), house: code, ipHeader: 'cf-connecting-ip', log: () => {} }).catch((e) => {
  if (e.code === 'EADDRINUSE' && at < 0 && port < wanted + 10) return null; stop(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the game already running in another window? Otherwise: npm run host -- --port ${port + 1}` : e.code === 'EACCES' ? `This computer does not allow port ${port}. Try: npm run host -- --port 8080` : String(e)); return null;
});
const local = `http://localhost:${server.port}`, invite = (base) => `${base}/?room=${code}`, likely = (a) => (/^192\.168\.(?!56\.)/.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 3), lans = lanAddresses().sort((a, b) => likely(a) - likely(b)), /** The rest are mostly virtual machines and VPNs. */ lan = lans[0];
const run = (cmd, a, input) => new Promise((ok) => { const c = spawn(cmd, a, { stdio: [input === undefined ? 'ignore' : 'pipe', 'ignore', 'ignore'], detached: input === undefined, windowsHide: true }); c.on('error', () => ok(false)); c.on('exit', (n) => ok(n === 0)); if (input !== undefined) { c.stdin.on('error', () => {}); c.stdin.end(input); } else { c.unref(); setTimeout(() => ok(true), 1500).unref(); } });
async function copy(text) { for (const [c, ...a] of win ? [['clip']] : process.platform === 'darwin' ? [['pbcopy']] : [['wl-copy'], ['xclip', '-selection', 'clipboard'], ['xsel', '-ib']]) if (await run(c, a, text)) return true; return false; }
let opened = false;
async function openGame() { if (opened || has('--no-open') || process.env.CODESPACES || process.env.SSH_CONNECTION) return; opened = true; const u = invite(local); await (win ? run('rundll32', ['url.dll,FileProtocolHandler', u]) : run(process.platform === 'darwin' ? 'open' : 'xdg-open', [u])); }
const line = '-'.repeat(72);
async function show(link, note) {
  const copied = await copy(link); say(); say(line); say(`SEND THIS LINK TO YOUR FRIEND${copied ? '   (already copied: just paste it)' : ''}`); say(); say(`    ${link}`); say(); for (const n of note) say(n);
  say(`You play in your own browser: ${process.env.CODESPACES ? link : invite(local)}`); say('Keep this window open and the computer awake while you play. Ctrl+C ends it.'); say(line); await openGame();
}

// ------------------------------------------------------------------ the way in from outside
const { MANUAL, findCloudflared, offer, fetchCloudflared } = await import('./host/cloudflared.mjs');
const LINK = new RegExp(process.env.HEADKICKED_TUNNEL_LINK ?? 'https://(?!api\\.)[a-z0-9-]+\\.trycloudflare\\.com'), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ask = (q) => new Promise((ok) => { if (has('--yes')) return ok(true); if (!process.stdin.isTTY) return ok(null); const r = createInterface({ input: process.stdin, output: process.stdout }); r.on('close', () => ok(null)); r.question(q, (a) => { ok(/^\s*(y|yes|)\s*$/i.test(a)); r.close(); }); });
const elsewhere = (why) => [why, '', `Without a public address your friend can still play from the same home network${lan ? ', with the link above' : ''}.`, 'To play over the internet, one of these:', `  - install cloudflared yourself and start this again:  ${MANUAL[process.platform] ?? MANUAL.linux}`, '  - put the game on a free host, no program needed: PLAY.md, "Without your computer"'];
async function program() {
  const here = findCloudflared(cache); if (here) return here;
  say(); say('To let a friend in from another place, the game needs a public address. A small free program from'); say('Cloudflare, "cloudflared", provides one: no account, no change to your router. While this window is open'); say('it passes visitors of that address on to this game, and to nothing else on your computer.');
  const o = await offer(); say(`It would be fetched from ${new URL(o.url).host} (Cloudflare's release ${o.version}, ${Math.max(1, Math.round(o.size / 1e6))} MB), checked against its published`); say('checksum, and kept in the .cache folder of this game. Delete that folder and it is gone.'); say();
  const yes = await ask('  Download it now? [Y/n] '); if (!yes) throw new Error(yes === null ? 'cloudflared is not installed, and there is nobody here to ask. Add --yes to download it.' : 'No public address, as you wish.');
  let last = -1; const file = await fetchCloudflared(o, cache, (p) => { const d = Math.floor(p * 10); if (d > last && process.stdout.isTTY) { last = d; process.stdout.write(`\r  Downloading ${d * 10}%`); } }); if (last >= 0) process.stdout.write('\r'); say('Downloaded and checked.'); return file;
}
/**
 * A fresh address takes a few seconds to exist everywhere. Asking the computer's own name service too early makes it
 * remember "no such name" for minutes, so Cloudflare's is asked first, and the link is shown only once the game answers on it.
 */
async function answers(url) {
  const host = new URL(url).hostname, end = Date.now() + 60000;
  if (/[a-z]/.test(host)) for (const till = Date.now() + 25000; Date.now() < till;) { const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${host}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) }).then((x) => x.json(), () => null); if (r === null || r.Answer?.length) break; await wait(1000); }
  while (Date.now() < end) { const ok = await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(6000), redirect: 'error' }).then(async (r) => r.ok && (await r.json()).ok === true, () => false); if (ok) return true; await wait(1500); }
  return false;
}
let tunnel = null, stopping = false;
/** Resolves with the address, or throws with what went wrong. */
function dig(file, protocol) {
  return new Promise((ok, bad) => {
    // An address without an account is refused while a config file of an existing tunnel is in the way.
    const own = ['config.yml', 'config.yaml'].some((f) => existsSync(join(homedir(), '.cloudflared', f))), blank = join(cache, 'empty.yml'); if (own) { mkdirSync(cache, { recursive: true }); writeFileSync(blank, ''); }
    const c = spawn(file, ['tunnel', ...(own ? ['--config', blank] : []), '--no-autoupdate', ...(protocol ? ['--protocol', protocol] : []), '--url', `http://localhost:${server.port}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let log = '', url = ''; tunnel = c;
    const slow = setTimeout(() => { c.removeAllListeners('exit'); c.kill(); bad(new Error('Cloudflare did not give out an address in time.')); }, 45000);
    const read = (b) => { log = (log + b).slice(-6000); const m = LINK.exec(log); if (m && !url) { url = m[0]; clearTimeout(slow); ok(url); } }; c.stdout.on('data', read); c.stderr.on('data', read);
    c.on('error', (e) => { clearTimeout(slow); bad(new Error(`cloudflared could not be started: ${e.message}`)); });
    c.on('exit', () => { clearTimeout(slow); if (stopping || tunnel !== c) return; tunnel = null; if (!url) { const why = log.split('\n').filter((l) => /ERR|error|failed/i.test(l)).slice(-3).join('\n'); bad(new Error(/429|Too Many/i.test(log) ? 'Cloudflare is giving out no more addresses to you for the moment. Wait a few minutes and start this again.' : `cloudflared stopped before it had an address.${why ? `\n${why}` : ''}`)); } else void lost(); });
  });
}
let falls = 0;
async function lost() {
  server.setPublicUrl(''); if (++falls > 3) { say(); say('The public address was lost again and again. Check your connection and start this again.'); return; }
  say(); say('The public address was lost. Getting a new one: your friend will need the new link.'); await wait(3000 * falls); await outside();
}
/** Friends in the same home. */
async function indoors(note) {
  const base = lan ? `http://${lan}:${server.port}` : local; server.setPublicUrl(base); await show(invite(base), [...note, ...(lans.length > 1 ? [`If it does not open there, try  ${lans.slice(1, 4).map((a) => invite(`http://${a}:${server.port}`)).join('  or  ')}`, ''] : [])]);
}
async function outside() {
  if (has('--no-tunnel')) { await indoors(['This link works on your home network only (--no-tunnel).']); return; }
  let why = '';
  try {
    const file = await program(); say(); say('Opening a public address...');
    for (const protocol of [null, 'http2']) {
      let url; try { url = await dig(file, protocol); } catch (e) { why = e.message; if (protocol || /giving out no more/.test(why)) break; say('That did not work. Trying another way...'); continue; }
      if (await answers(url)) { server.setPublicUrl(url); await show(invite(url), ['It works from anywhere, for as long as this window stays open. Next time the address will be a new one.']); return; }
      why = 'An address was given out, but the game cannot be reached through it. A company, school or hotel network may block it.'; const c = tunnel; tunnel = null; c?.kill();
      if (!protocol) say('The address does not answer. Trying another way...');
    }
  } catch (e) { why = e.message; }
  await indoors(['THIS LINK WORKS ON YOUR HOME NETWORK ONLY.', ...elsewhere(why), '']);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { if (stopping) process.exit(1); stopping = true; tunnel?.kill(); say(); say('Stopped. The link no longer works.'); void server.stop().then(() => process.exit(0)); });
say(); say(`The game runs on this computer at ${local}`);
await outside();
