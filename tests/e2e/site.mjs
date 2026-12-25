/**
 * The public website: files and nothing else. Two separate browsers, one invite link, no game server anywhere.
 * They find each other through a message board on this machine, or with --real through the public ones the website uses.
 * With --relay=ws://127.0.0.1:8799 no direct line can open and everything has to go through the relay (cd relay; npx wrangler dev --port 8799).
 * With --direct as well, the relay is there and must not be used.
 * --out=DIR --secs=30
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { extname, join } from 'node:path';
import { WebSocketServer } from 'ws';
import { args, launch, openPage } from './lib.mjs';
const out = args.out ?? '/tmp/site', errors = [], dir = args.dir ?? '/tmp/headkicked-site'; mkdirSync(out, { recursive: true });
if (!args.dir) execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'site', '--outDir', dir, '--logLevel', 'error'], { stdio: 'inherit' });
/** Served from a folder, as GitHub Pages does. */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const web = createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname.replace(/^\/MMA/, ''), f = join(dir, p.endsWith('/') ? `${p}index.html` : p); if (!q.url.startsWith('/MMA') || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
await new Promise((ok) => web.listen(0, '127.0.0.1', ok)); const base = `http://localhost:${web.address().port}/MMA/`;
/** The least a Nostr relay has to do: pass events on to whoever asked for their kind and topic. */
const board = new WebSocketServer({ port: 0, host: '127.0.0.1' }), subs = new Map(); await new Promise((ok) => board.on('listening', ok));
board.on('connection', (ws) => { const mine = new Map(); subs.set(ws, mine); ws.on('close', () => subs.delete(ws)); ws.on('message', (d) => { const [k, a, ...f] = JSON.parse(d); if (k === 'REQ') { mine.set(a, f); ws.send(JSON.stringify(['EOSE', a])); } else if (k === 'CLOSE') mine.delete(a); else if (k === 'EVENT') { ws.send(JSON.stringify(['OK', a.id, true, ''])); for (const [w, m] of subs) for (const [id, fs] of m) if (fs.some((x) => (!x.kinds || x.kinds.includes(a.kind)) && Object.entries(x).every(([n, v]) => n[0] !== '#' || a.tags.some((t) => t[0] === n[1] && v.includes(t[1]))))) w.send(JSON.stringify(['EVENT', id, a])); } }); });
const browsers = [await launch(), await launch()], ok = (c, what) => { console.log(`${c ? 'pass' : 'FAIL'}  ${what}`); if (!c) errors.push(what); };
const [A, B] = await Promise.all(browsers.map((b, i) => openPage(b, i ? 'guest' : 'host', args.real ? [] : errors, { width: 960, height: 540 }, { permissions: ['clipboard-read', 'clipboard-write'] })));
if (!args.real) for (const p of [A, B]) await p.addInitScript((u) => sessionStorage.setItem('headkicked.boards', u), `ws://127.0.0.1:${board.address().port}`);
if (args.relay) for (const p of [A, B]) await p.addInitScript(([u, direct]) => {
  sessionStorage.setItem('headkicked.relay', u); window.relayed = { sent: 0, bytes: 0 };
  // Only a TURN server may be used and there is none: what two strict routers do to a direct line.
  const R = window.RTCPeerConnection; if (!direct) window.RTCPeerConnection = class extends R { constructor(c) { super({ ...c, iceTransportPolicy: 'relay' }); } };
  const send = WebSocket.prototype.send; WebSocket.prototype.send = function (m) { if (this.url.startsWith(u) && typeof m !== 'string') { window.relayed.sent++; window.relayed.bytes += m.byteLength; } return send.call(this, m); };
}, [args.relay, Boolean(args.direct)]);
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => {}), button = (p, t) => p.getByRole('button', { name: t }).first(), soft = `gfx=lite&res=0.4&drawms=${args.drawms ?? 2500}`;
const since = (t) => `${((Date.now() - t) / 1000).toFixed(1)} s`;
const play = async (tag, trouble) => {
  await Promise.all([A, B].map((p) => p.waitForSelector('.hud', { state: 'attached', timeout: 180000 })));
  let over = false; const mash = async (p) => { const keys = ['KeyJ', 'KeyK', 'KeyI', 'KeyU']; let n = 0; await p.keyboard.down('KeyD'); while (!over) { await p.keyboard.press(keys[n++ % 4], { delay: 40 }); await p.waitForTimeout(60); } await p.keyboard.up('KeyD'); };
  const hands = [A, B].map((p) => mash(p).catch(() => {})); await A.waitForTimeout(9000); await shot(A, `${tag}-host`); await shot(B, `${tag}-guest`); if (trouble) await trouble();
  try { await Promise.all([A, B].map((p) => p.waitForSelector('.results', { timeout: 240000 }))); } finally { over = true; } await Promise.all(hands);
  const [x, y] = await Promise.all([A, B].map(async (p) => [(await p.locator('.verdict').innerText()).replace(/\n+/g, ' | '), await p.locator('.stats').innerText()])); console.log(`      ${x[0]}`);
  ok(x[0] === y[0] && x[1] === y[1], 'both players see the same result and the same numbers'); ok(!/Total strikes landed\s+0\s*$/m.test(x[1]) || !/^0\s+Total strikes landed/m.test(x[1]), 'the keys of both reached the match');
};
try {
  await A.goto(`${base}?${soft}&secs=${args.secs ?? 30}&rounds=1`); let t = Date.now(); await button(A, 'Play online').click(); await A.waitForSelector('.roomcode:not(.busy)', { timeout: 20000 }); console.log(`      one click to a room: ${since(t)}`);
  await button(A, 'Copy invite link').click(); await A.waitForFunction(() => document.body.innerText.includes('Copied'), null, { timeout: 20000, polling: 200 }); const link = await A.evaluate(() => navigator.clipboard.readText()); ok(link.startsWith(`${base.replace(/\/$/, '')}/?room=`), `the link is on the clipboard: ${link}`); await shot(A, '1-room');
  t = Date.now(); await B.goto(`${link}&${soft}`); await Promise.all([A, B].map((p) => p.waitForSelector('.select .roll.red .man.on', { timeout: 100000 }))); ok(true, `the friend is in, ${since(t)} after opening the link, with nothing to fill in`); await A.waitForTimeout(3500); await shot(A, '2-select-host'); await shot(B, '2-select-guest');
  await button(A, 'Ready').click(); await button(B, 'Ready').click(); await play('3-fight');
  if (args.relay) { const n = await Promise.all([A, B].map((p) => p.evaluate(() => window.relayed))); ok(n.every((x) => args.direct ? x.sent === 0 : x.sent > 100), `${args.direct ? 'nothing' : 'all of it'} went through the relay: ${JSON.stringify(n)}`); if (args.direct) { console.log(errors.length ? errors.join('\n') : 'ok'); process.exit(errors.length ? 1 : 0); } }
  await button(A, 'Rematch').click(); await button(B, 'Rematch').click(); ok(true, 'both ask for a rematch'); await play('4-rematch', async () => {
    const says = (p) => p.evaluate(() => { const e = document.querySelector('.linkdown'); return e && !e.hidden ? e.textContent : ''; });
    await A.evaluate(() => { const t = performance.now(); while (performance.now() - t < 4000); }); await A.waitForTimeout(4500); ok((await says(A)) === '' && (await says(B)) === '', 'the host’s page freezing for 4 s does not end or hold up the fight');
    const t1 = Date.now(); await B.reload(); await B.waitForSelector('.hud', { state: 'attached', timeout: 60000 }); ok(true, `the friend reloads in the middle of it and is back in after ${since(t1)}`); });
  await button(A, 'Change fighters').click(); await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 })));
  t = Date.now(); await A.reload(); await A.waitForSelector('.select', { timeout: 100000 }); ok(true, `the host reloads the page and both are back in the room after ${since(t)}`);
  await A.waitForSelector('.roll.red .man.on', { state: 'attached', timeout: 90000 }); await B.waitForSelector('.roll.blue .man.on', { state: 'attached', timeout: 90000 }); await A.waitForTimeout(500); ok(!(await B.innerText('.screen:not(.going)')).includes('Reconnecting') && (await A.locator('.roll.red .man.on').count()) === 1, 'both have a fighter standing there again');
  await button(A, 'Back').click(); await B.waitForSelector('.title', { timeout: 15000 }); ok((await B.innerText('.title')).includes('Your friend left'), 'when the host leaves for good, the friend is told at once'); await shot(B, '5-left');
  t = Date.now(); await B.goto(`${base}?room=QQQQQ&${soft}`); await B.waitForSelector('.alert', { timeout: 60000 }); ok((await B.innerText('.screen:not(.going)')).includes('not answering'), `a link to a room that is closed says so after ${since(t)}`); await shot(B, '6-nobody');
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 700)}`); await shot(A, '99-host'); await shot(B, '99-guest'); }
console.log(errors.length ? errors.join('\n') : 'ok'); await Promise.all(browsers.map((b) => b.close())); process.exit(errors.length ? 1 : 0);
