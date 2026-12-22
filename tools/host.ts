/**
 * `npm run host`: play with a friend from this computer. Builds the game, serves it, prints the addresses that
 * work, and opens a public link through a Cloudflare quick tunnel when cloudflared is installed.
 *   npm run host -- --port 9000 --no-build --no-tunnel
 */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { lanAddresses, startServer } from '../src/server/start';

const args = process.argv.slice(2), has = (f: string): boolean => args.includes(f);
const at = args.indexOf('--port'), port = at >= 0 ? Number(args[at + 1]) : Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Usage: npm run host -- [--port 8080] [--no-build] [--no-tunnel]'); process.exit(1); }
const client = resolve('dist/client');

if (!has('--no-build') || !existsSync(`${client}/index.html`)) {
  console.log('Building the game...');
  const r = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn'], { stdio: 'inherit' });
  if (r.status !== 0) { console.error('The build failed, see above.'); process.exit(1); }
}
const server = await startServer({ port, clientDir: client, /* cloudflared connects from this machine and names the player here */ ipHeader: 'cf-connecting-ip' }).catch((e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Try: npm run host -- --port ${port + 1}` : String(e)); process.exit(1);
});

console.log(`\nCAGEWORK is running.\n  On this computer:      http://localhost:${server.port}`);
for (const ip of lanAddresses()) console.log(`  On your home network:  http://${ip}:${server.port}`);

let tunnel: ChildProcess | null = null;
const noTunnel = `
  No public link: cloudflared is not installed. To play over the internet, either
   - install it (free, no account) and run this again:
       macOS    brew install cloudflared
       Windows  winget install --id Cloudflare.cloudflared
       Linux    https://github.com/cloudflare/cloudflared/releases
   - or forward TCP port ${server.port} on your router to this computer and share http://<your public IP>:${server.port}
   - or put the game on a free host: docs/NETWORKING.md, "Hosting".
  Players on the same home network can already join with the address above.`;
if (!has('--no-tunnel')) {
  tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${server.port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  let url = '', log = '', done = false;
  const read = (b: Buffer): void => {
    log = (log + b.toString()).slice(-4000);
    const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(log);
    if (m && !url && !m[0].includes('//api.')) { url = m[0]; server.setPublicUrl(url); console.log(`\n  PLAY OVER THE INTERNET: ${url}\n  Open it, create a room and send your friend the invite link. The address changes every time you run this.\n`); }
  };
  tunnel.stdout?.on('data', read); tunnel.stderr?.on('data', read);
  tunnel.on('error', (e: NodeJS.ErrnoException) => { done = true; console.log(e.code === 'ENOENT' ? noTunnel : `\n  Could not start cloudflared: ${e.message}`); });
  tunnel.on('exit', (code) => { if (done || stopping) return; done = true; server.setPublicUrl(''); console.log(`\n  The public link has closed (cloudflared exited with ${code}). Its last words:\n${log.split('\n').slice(-6).join('\n')}`); });
  setTimeout(() => { if (!url && !done) console.log('  Still waiting for cloudflared to open a public link...'); }, 15000).unref();
}
console.log('\n  Press Ctrl+C to stop.');
let stopping = false;
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { if (stopping) process.exit(1); stopping = true; tunnel?.kill(); void server.stop().then(() => process.exit(0)); });
