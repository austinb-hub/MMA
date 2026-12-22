/**
 * Bad days online, through the real page and with production timing: a sleeping server, HTTPS and WSS behind a proxy, hostile names, a
 * frozen page, a link that dies and comes back, one that does not, a restarted server, an outdated page. --out=DIR --only=word
 */
import { mkdirSync } from 'node:fs';
import { WebSocketServer } from 'ws';
import { args, launch, openPage, serve } from './lib.mjs';
import { proxy } from './proxy.mjs';
const out = args.out ?? '/tmp/net-e2e', errors = [], failed = [];
mkdirSync(out, { recursive: true });
const game = await serve({ CAGEWORK_DEV: '0' });
const PA = await proxy(game, { tls: true, delay: 40, jitter: 3, address: '203.0.113.7' }), PB = await proxy(game, { tls: true, delay: 90, jitter: 5, address: '198.51.100.9' });
const b = await launch(), size = { width: 960, height: 540 }, ctx = { ignoreHTTPSErrors: true };
const res = `res=0.3&drawms=${args.drawms ?? 2500}&rtc=0`, button = (p, t) => p.getByRole('button', { name: t }).first();
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => console.log(`  (no picture: ${n})`));
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed.push(what); };
const link = (p) => p.evaluate(() => { const e = document.querySelector('.linkdown'); return e && !e.hidden ? e.textContent : ''; });
const linkSays = (p, re, ms) => p.waitForFunction((s) => { const e = document.querySelector('.linkdown'); return e && !e.hidden && new RegExp(s).test(e.textContent); }, re.source, { timeout: ms, polling: 50 });
const linkClear = (p, ms = 60000) => p.waitForFunction(() => document.querySelector('.linkdown')?.hidden, null, { timeout: ms });
const clock = (p) => p.locator('.bug').innerText().catch(() => '');
const step = async (name, f) => { if (args.only && !name.includes(args.only)) return; console.log(name); const t = Date.now(); try { await f(); } catch (e) { failed.push(`${name}: ${e.message.slice(0, 500)}`); console.log(`  FAIL ${e.message.slice(0, 500)}`); } console.log(`  (${((Date.now() - t) / 1000).toFixed(1)} s)`); };

/** Two fresh pages in a running fight. */
async function fight(nameB = 'Jonas') {
  const A = await openPage(b, 'host', errors, size, ctx), B = await openPage(b, 'guest', errors, size, ctx);
  await A.goto(`${PA.url}/?${res}`); await button(A, 'Play a friend').click(); await A.getByLabel('Your name').fill('Marit'); await A.keyboard.press('Enter'); await A.waitForSelector('.roomcode', { timeout: 20000 });
  const code = await A.locator('.roomcode').innerText(), invite = await A.getByLabel('Invite link').inputValue();
  await B.goto(`${PB.url}/?${res}&room=${code}`); await B.getByLabel('Your name').fill(nameB); await B.getByLabel('Your name').press('Enter');
  await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 }))); await A.waitForTimeout(700); await button(A, 'Lock in').click(); await button(B, 'Lock in').click();
  await Promise.all([A, B].map((p) => p.waitForSelector('.tape', { timeout: 20000 }))); await button(A, 'Accept the fight').click(); await button(B, 'Accept the fight').click();
  await Promise.all([A, B].map((p) => p.waitForSelector('.hud', { state: 'attached', timeout: 120000 })));
  for (let i = 0; i < 80 && !(await A.locator('.bug:not(.away)').count()); i++) { await A.keyboard.press('KeyJ'); await B.keyboard.press('KeyJ'); await A.waitForTimeout(250); }
  await Promise.all([A, B].map((p) => p.waitForSelector('.bug:not(.away)', { timeout: 60000 }))); await A.waitForTimeout(1500);
  return { A, B, code, invite, close: () => Promise.all([A, B].map((p) => p.context().close())) };
}

await step('sleeping server', async () => {
  const A = await openPage(b, 'sleeper', errors, size, ctx); await A.goto(`${PA.url}/?${res}`); await button(A, 'Play a friend').click(); await A.getByLabel('Your name').fill('Marit');
  PA.state = 'asleep'; await A.keyboard.press('Enter'); await A.waitForFunction(() => /Waking the server/.test(document.body.innerText), null, { timeout: 8000 }); check(true, 'says that the server is waking'); await shot(A, 'waking');
  await A.waitForTimeout(15000); check(/Waking the server/.test(await A.locator('body').innerText()), 'still waiting after 15 s, no error'); PA.wake();
  await A.waitForSelector('.roomcode', { timeout: 30000 }); check(true, 'the room opens once it is awake');
  // Leaving and opening again, more often than one address may hold connections.
  for (let i = 0; i < 40; i++) { await A.locator('[data-back]').first().click(); await button(A, 'Play a friend').click(); await A.waitForSelector('#name'); await button(A, 'Create a room').click(); await A.waitForSelector('.roomcode', { timeout: 15000 }); await A.waitForTimeout(900); }
  const h = await (await fetch(`${game}/healthz`)).json(); check(h.players === 1 && h.rooms === 1, `40 rooms opened and left: ${h.players} connection and ${h.rooms} room on the server`); await A.context().close();
});

await step('fight over HTTPS and WSS', async () => {
  const { A, B, invite, code, close } = await fight('<img src=x onerror');
  check(invite === `${PA.url}/?room=${code}`, `invite link uses the address the page came from: ${invite}`);
  check((await A.evaluate(() => document.querySelectorAll('img[src=x]').length)) === 0 && /<img src=x onerror/i.test(await A.locator('.bug').innerText()), 'a name made of HTML is shown as text');
  const t0 = await clock(A); await A.waitForTimeout(2500); check((await clock(A)) !== t0, 'the clock runs'); await shot(A, 'https-host');

  // A page that does nothing for four seconds.
  let told = ''; const spin = B.evaluate(() => { const t = performance.now(); while (performance.now() - t < 4000); });
  for (let i = 0; i < 18; i++) { told ||= await link(A); await A.waitForTimeout(200); } await spin; check(told === '', `the other page freezing for 4 s does not stop the fight here${told ? `: ${told}` : ''}`);
  await B.waitForTimeout(1500); check((await link(B)) === '', 'and it carries on by itself afterwards');

  // The guest's line dies without a sound, and comes back.
  PB.state = 'dead'; const [ta, tb] = await Promise.all([A, B].map(async (p, i) => { const t = Date.now(); await linkSays(p, i ? /Your connection dropped/ : /Your opponent lost connection/, 15000); return Date.now() - t; }));
  check(true, `both are told: the host after ${ta} ms, the guest after ${tb} ms`); check(ta < 3500 && tb < 4500, 'and soon'); await shot(A, 'dead-host'); await shot(B, 'dead-guest');
  const frozen = await clock(A); await A.waitForTimeout(2500); check((await clock(A)) === frozen, 'the clock stands still'); check(/They have 1?\d seconds/.test(await link(A)), `the host sees how long: ${await link(A)}`);
  PB.state = 'up'; await linkSays(A, /Back on/, 15000).then(() => check(true, 'a countdown before it goes on'), () => check(false, 'a countdown before it goes on')); await Promise.all([linkClear(A), linkClear(B)]);
  const t1 = await clock(A); await A.waitForTimeout(2500); check((await clock(A)) !== t1 && (await clock(B)) !== t1, 'the same fight continues on both screens');

  // It dies again, for good.
  PB.state = 'dead'; await A.waitForSelector('.results', { timeout: 45000 }); const v = (await A.locator('.verdict').innerText()).replace(/\n+/g, ' | '); check(/lost connection|disconnected/i.test(v), `the host wins: ${v}`); await shot(A, 'gone-host');
  check(/Your connection dropped/.test(await link(B)), 'the guest still sees that it is their own line'); PB.state = 'up';
  await B.waitForSelector('.results', { timeout: 30000 }); const u = (await B.locator('.verdict').innerText()).replace(/\n+/g, ' | '); check(u === v, `back again, the guest is shown the same result: ${u}`); await shot(B, 'gone-guest');
  await button(A, 'Rematch').click(); await B.waitForFunction(() => document.body.innerText.includes('wants a rematch'), null, { timeout: 10000 }); check(true, 'and can be asked for a rematch'); await close();
});

await step('restarted server', async () => {
  const { A, B, close } = await fight(); process.kill(serve.child.pid, 'SIGTERM'); await new Promise((r) => serve.child.once('exit', r)); await linkSays(A, /Your connection dropped/, 10000); await A.waitForTimeout(1500); await serve({ CAGEWORK_DEV: '0', PORT: new URL(game).port, CAGEWORK_SERVER_PORT: new URL(game).port });
  for (const [n, p] of [['host', A], ['guest', B]]) { await p.waitForFunction(() => /server was restarted/.test(document.body.innerText), null, { timeout: 20000 }); check(true, `the ${n} is told that the server was restarted`); } await shot(A, 'restarted');
  await button(A, 'Create a room').click(); await A.waitForSelector('.roomcode', { timeout: 15000 }); check(true, 'and can open a new room at once'); await close();
});

await step('outdated page', async () => {
  const old = new WebSocketServer({ port: 0, host: '127.0.0.1' }); await new Promise((r) => old.once('listening', r)); old.on('connection', (w) => w.on('message', () => { w.send('{"k":"error","code":"version-mismatch"}'); w.close(4000); }));
  const A = await openPage(b, 'outdated', errors, size, ctx); let loads = 0; A.on('load', () => loads++); await A.goto(`${PA.url}/?${res}&room=QQQQQ`); await A.getByLabel('Your name').fill('Marit');
  PA.wsTarget = { host: '127.0.0.1', port: old.address().port }; await A.keyboard.press('Enter'); await A.waitForFunction(() => /newer version/.test(document.body.innerText), null, { timeout: 30000 }).catch(() => {});
  check(loads === 2, `reloads by itself, once (${loads - 1})`); check(/room=QQQQQ/.test(A.url()), 'still on its way to the same room'); check(/newer version/.test(await A.locator('body').innerText()), 'then says why it cannot join'); PA.wsTarget = null; old.close(); await A.context().close();
});

const loud = errors.filter((e) => !/WebSocket connection to|Failed to load resource|ERR_/.test(e)); console.log(loud.join('\n'));
console.log(failed.length || loud.length ? `${failed.length} failed, ${loud.length} page errors` : 'ok'); PA.close(); PB.close(); await b.close(); process.exit(failed.length || loud.length ? 1 : 0);
