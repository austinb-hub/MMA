/**
 * Own fighters against each other, the way two people do it: two browsers, one invite link, each with his own saved men.
 * As the website (no server: the host's browser is the authority) or, with --server=1, through the game server.
 * --out=DIR --secs=30 --lobby=1 (stops before the fight)
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { extname, join } from 'node:path';
import { WebSocketServer } from 'ws';
import { args, launch, openPage, serve } from './lib.mjs';
const out = args.out ?? '/tmp/creator/online', errors = [], ok = (c, what) => { console.log(`${c ? 'pass' : 'FAIL'}  ${what}`); if (!c) errors.push(what); }; mkdirSync(out, { recursive: true });
const [short, thin, , , quick] = JSON.parse(execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'tests/e2e/men.ts'], { encoding: 'utf8' }));
let base, board = null;
if (args.server) base = `${await serve()}/`;
else {
  const dir = args.dir ?? '/tmp/creator/site'; if (!args.dir) execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--mode', 'site', '--outDir', dir, '--emptyOutDir', '--logLevel', 'error'], { stdio: 'inherit' });
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
  const web = createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname.replace(/^\/MMA/, ''), f = join(dir, p.endsWith('/') ? `${p}index.html` : p); if (!q.url.startsWith('/MMA') || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' }).end(readFileSync(f)); });
  await new Promise((go) => web.listen(0, '127.0.0.1', go)); base = `http://localhost:${web.address().port}/MMA/`;
  board = new WebSocketServer({ port: 0, host: '127.0.0.1' }); const subs = new Map(); await new Promise((go) => board.on('listening', go)); // the least a public message board does: see site.mjs
  board.on('connection', (ws) => { const mine = new Map(); subs.set(ws, mine); ws.on('close', () => subs.delete(ws)); ws.on('message', (d) => { const [k, a, ...f] = JSON.parse(d); if (k === 'REQ') { mine.set(a, f); ws.send(JSON.stringify(['EOSE', a])); } else if (k === 'CLOSE') mine.delete(a); else if (k === 'EVENT') { ws.send(JSON.stringify(['OK', a.id, true, ''])); for (const [w, m] of subs) for (const [id, fs] of m) if (fs.some((x) => (!x.kinds || x.kinds.includes(a.kind)) && Object.entries(x).every(([n, v]) => n[0] !== '#' || a.tags.some((t) => t[0] === n[1] && v.includes(t[1]))))) w.send(JSON.stringify(['EVENT', id, a])); } }); });
}
const browsers = [await launch(), await launch()], size = { width: +(args.w ?? 1280), height: +(args.h ?? 720) }, perm = { permissions: ['clipboard-read', 'clipboard-write'] };
const [A, B] = [await openPage(browsers[0], 'host', errors, size, perm), await openPage(browsers[1], 'guest', errors, size, perm)];
for (const [p, men] of [[A, [short, thin]], [B, [quick, thin]]]) await p.addInitScript(([u, m]) => { if (u) sessionStorage.setItem('headkicked.boards', u); if (!localStorage.getItem('headkicked.fighters')) localStorage.setItem('headkicked.fighters', JSON.stringify(m)); }, [board ? `ws://127.0.0.1:${board.address().port}` : '', men]);
const shot = async (p, n) => { await p.screenshot({ path: `${out}/${n}.png`, timeout: 120000 }).catch((e) => console.log('no picture', n, e.message.slice(0, 60))); }, button = (p, t) => p.getByRole('button', { name: t }).first(), tile = (p, t) => p.locator('.tile', { hasText: t }).first(), soft = `gfx=${args.gfx ?? 'lite'}&res=${args.res ?? 0.5}&drawms=${args.drawms ?? 2500}`, both = (f) => Promise.all([A, B].map(f)), since = (t) => `${((Date.now() - t) / 1000).toFixed(1)} s`;
const play = async (tag, trouble) => {
  await both((p) => p.waitForSelector('.hud', { state: 'attached', timeout: 180000 }));
  let over = false; const mash = async (p) => { const keys = ['KeyJ', 'KeyK', 'KeyI', 'KeyU']; let n = 0; await p.keyboard.down('KeyD'); while (!over) { await p.keyboard.press(keys[n++ % 4], { delay: 40 }); await p.waitForTimeout(60); } await p.keyboard.up('KeyD'); }, hands = [A, B].map((p) => mash(p).catch(() => {}));
  await A.waitForTimeout(9000); await shot(A, `${tag}-host`); await shot(B, `${tag}-guest`); if (trouble) await trouble();
  try { await both((p) => p.waitForSelector('.results', { timeout: 240000 })); } finally { over = true; } await Promise.all(hands);
  const [x, y] = await both(async (p) => [(await p.locator('.verdict').innerText()).replace(/\n+/g, ' | '), await p.locator('.stats').innerText()]); console.log(`      ${x[0]}`); ok(x[0] === y[0] && x[1] === y[1], 'both players see the same result and the same numbers');
};
try {
  await A.goto(`${base}?${soft}&secs=${args.secs ?? 30}&rounds=1`); await button(A, 'Play online').click(); await A.waitForSelector('.roomcode:not(.busy)', { timeout: 20000 }); const link = args.server ? `${base}?room=${await A.locator('.roomcode').innerText()}` : await A.locator('.roomcode').getAttribute('data-url');
  await B.goto(`${link}&${soft}`); await both((p) => p.waitForSelector('.select', { timeout: 100000 })); ok(true, 'both are in the room');
  await tile(A, 'Brackenridge').click(); await B.waitForFunction(() => document.querySelector('.select')?.textContent.includes('Brackenridge'), null, { timeout: 15000 }); ok((await B.innerText('.select')).includes('The Kettle'), 'the friend sees who the host has made: name, nickname, numbers');
  ok((await tile(B, 'Asante-Bohl').isDisabled()) && (await tile(B, 'Asante-Bohl').innerText()).includes('Fights at welterweight'), 'a man for another weight is there with the reason why not'); await tile(B, 'Farnesi').click(); await A.waitForFunction(() => document.querySelector('.select')?.textContent.includes('Farnesi'), null, { timeout: 15000 }); ok(true, 'and the host sees the friend’s'); await A.waitForTimeout(9000); await shot(A, '1-select-host'); await shot(B, '1-select-guest');
  // somebody who changes his page to send a man the class does not allow
  const cheat = await B.evaluate(() => { const t = [...document.querySelectorAll('.tile')].find((x) => x.textContent.includes('Asante')); t.disabled = false; t.click(); return true; }); await B.waitForTimeout(1200); ok(cheat && (await A.innerText('.select')).includes('Farnesi') && !(await A.locator('.corner, .panel, .select').first().innerText()).includes('Long Division'), 'pressing him all the same changes nothing on the other side'); ok(/weighs 77\.1 kg|weighs 170 lb/.test(await B.locator('.toast').innerText()), `he is told why, with the numbers: ${await B.locator('.toast').innerText()}`); await B.waitForTimeout(600); await shot(B, '1-refused'); if (args.lobby) throw new Error('lobby only');
  await tile(B, 'Farnesi').click(); await B.waitForTimeout(600); await button(A, 'Ready').click(); await button(B, 'Ready').click(); await play('2-fight');
  ok((await A.innerText('.results')).toUpperCase().includes('BRACKENRIDGE') && (await A.innerText('.results')).toUpperCase().includes('FARNESI'), 'the card names both'); await shot(A, '3-results');
  await button(A, 'Rematch').click(); await button(B, 'Rematch').click(); await play('4-rematch', async () => { const t = Date.now(); await B.reload(); await B.waitForSelector('.hud', { state: 'attached', timeout: 90000 }); ok(true, `the friend reloads in the middle of the rematch and is back after ${since(t)}`); });
  await button(A, 'Change fighters').click(); await both((p) => p.waitForSelector('.select', { timeout: 20000 })); await button(A, 'Welterweight').click(); await B.waitForFunction(() => document.querySelector('.select')?.textContent.includes('Szalai'), null, { timeout: 15000 }); ok(!(await tile(B, 'Asante-Bohl').isDisabled()) && (await tile(B, 'Farnesi').isDisabled()), 'at welterweight it is the other way round');
  await tile(A, 'Asante-Bohl').click(); await tile(B, 'Asante-Bohl').click(); await A.waitForTimeout(2000); await button(A, 'Ready').click(); await button(B, 'Ready').click(); await play('5-same-man');
} catch (e) { if (!args.lobby || !e.message.includes('lobby only')) errors.push(`stopped: ${e.message.slice(0, 700)}`); await shot(A, '99-host'); await shot(B, '99-guest'); }
console.log(errors.length ? errors.join('\n') : 'ok'); await Promise.all(browsers.map((b) => b.close())); process.exit(errors.length ? 1 : 0);
