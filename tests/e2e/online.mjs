/**
 * Two browsers, one room: create, join by link, lock in, accept, fight, result, rematch, back to select, leave.
 * Only what a player can see and press. --base=URL --out=DIR --secs=10 --rounds=1
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage } from './lib.mjs';
const base = args.base ?? 'http://localhost:8080', out = args.out ?? '/tmp/online', errors = [];
mkdirSync(out, { recursive: true });
const b = await launch(), size = { width: Number(args.w ?? 960), height: Number(args.h ?? 540) };
const A = await openPage(b, 'host', errors, size), B = await openPage(b, 'guest', errors, size);
/** Pictures are for people to look at. A slow machine failing to take one is not a failed test. */
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => console.log(`  (no picture: ${n})`));
/** Without a GPU one 3D picture takes about half a second, so two pages draw one every few seconds and spend the rest playing. */
const res = `${args.res ?? '0.4'}&drawms=${args.drawms ?? 2500}`;
const button = (p, t) => p.getByRole('button', { name: t }).first();
const step = async (name, f) => { const t = Date.now(); await f(); console.log(`${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };
/** Real key presses, the way a person mashes. */
const brawl = async (p, stop) => { const keys = ['KeyJ', 'KeyK', 'KeyI', 'KeyU', 'KeyH']; let n = 0; await p.keyboard.down('KeyD'); while (!stop()) { await p.keyboard.press(keys[n++ % keys.length], { delay: 40 }); await p.waitForTimeout(60); } await p.keyboard.up('KeyD'); };
const fight = async (tag) => {
  await Promise.all([A, B].map((p) => p.waitForSelector('.hud', { state: 'attached', timeout: 120000 })));
  await A.waitForTimeout(1200); await shot(A, `${tag}-intro-host`);
  let over = false; const stop = () => over;
  const running = [brawl(A, stop), brawl(B, stop)].map((r) => r.catch((e) => { if (!over) errors.push(`keys: ${e.message.split('\n')[0]}`); }));
  await Promise.all([A, B].map((p) => p.waitForSelector('.bug:not(.away)', { timeout: 60000 })));
  await A.waitForTimeout(2500); await Promise.all([shot(A, `${tag}-fight-host`), shot(B, `${tag}-fight-guest`)]);
  try { await Promise.all([A, B].map((p) => p.waitForSelector('.results', { timeout: 240000 }))); } finally { over = true; }
  await Promise.all(running);
  const [x, y] = await Promise.all([A, B].map(async (p) => (await p.locator('.verdict').innerText()).replace(/\n+/g, ' | ')));
  console.log(`  ${x}`); if (x !== y) errors.push(`players saw different results: "${x}" and "${y}"`);
  const tables = await Promise.all([A, B].map((p) => p.locator('.stats').innerText()));
  if (tables[0] !== tables[1]) errors.push('players saw different statistics');
  await A.waitForTimeout(800); await shot(A, `${tag}-results-host`);
};
try {
  await step('create a room', async () => { await A.goto(`${base}/?res=${res}&secs=${args.secs ?? 10}&rounds=${args.rounds ?? 1}`); await button(A, 'Play a friend').click(); await A.getByLabel('Your name').fill('Marit'); await A.keyboard.press('Enter'); await A.waitForSelector('.roomcode', { timeout: 20000 }); await A.waitForTimeout(300); await shot(A, '1-room'); });
  const link = await A.getByLabel('Invite link').inputValue(), code = await A.locator('.roomcode').innerText();
  if (!link.includes(code)) errors.push(`invite link ${link} does not carry code ${code}`);
  await step('join by link', async () => { await B.goto(`${base}/?res=${res}&room=${code}`); await B.getByLabel('Your name').fill('Jonas'); await shot(B, '2-invited'); await B.getByLabel('Your name').press('Enter'); await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 }))); });
  await step('choose and lock in', async () => { await A.keyboard.press('ArrowRight'); await A.waitForTimeout(900); await shot(A, '3-select-host'); await shot(B, '3-select-guest'); await button(A, 'Lock in').click(); await button(B, 'Lock in').click(); await Promise.all([A, B].map((p) => p.waitForSelector('.tape', { timeout: 20000 }))); await A.waitForTimeout(1200); await shot(A, '4-tape'); });
  await step('accept', async () => { await button(A, 'Accept the fight').click(); await button(B, 'Accept the fight').click(); });
  await step('fight', () => fight('5'));
  await step('rematch', async () => { await button(A, 'Rematch').click(); await B.waitForFunction(() => document.body.innerText.includes('wants a rematch'), null, { timeout: 10000 }); await button(B, 'Rematch').click(); });
  await step('second fight', () => fight('6'));
  await step('back to select', async () => { await button(B, 'Change fighters').click(); await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 }))); });
  await step('guest leaves', async () => { await button(B, 'Leave room').click(); await A.waitForSelector('.roomcode', { timeout: 20000 }); await A.waitForTimeout(300); await shot(A, '7-left'); });
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 900)}`); await shot(A, '99-host'); await shot(B, '99-guest'); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
