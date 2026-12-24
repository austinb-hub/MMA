/**
 * Two browsers, one room: create, join by link, lock in, accept, fight, result, rematch, back to select, leave.
 * Only what a player can see and press. --out=DIR --secs=45 --rounds=1
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve, together } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/online', errors = [];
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
  let over = false; const stop = () => over;
  const running = [brawl(A, stop), brawl(B, stop)].map((r) => r.catch((e) => { if (!over) errors.push(`keys: ${e.message.split('\n')[0]}`); }));
  // A picture can take longer than a short round here, so nobody waits for one: the hands keep moving.
  const pictures = A.waitForSelector('.bug:not(.away)', { timeout: 90000 }).then(() => A.waitForTimeout(2500)).then(() => shot(A, `${tag}-fight-host`)).then(() => shot(B, `${tag}-fight-guest`)).catch((e) => { errors.push(`the fight never came on screen: ${e.message.split('\n')[0]}`); });
  try { await Promise.all([A, B].map((p) => p.waitForSelector('.results', { timeout: 240000 }))); } finally { over = true; }
  await Promise.all([...running, pictures]);
  const [x, y] = await Promise.all([A, B].map(async (p) => (await p.locator('.verdict').innerText()).replace(/\n+/g, ' | ')));
  console.log(`  ${x}`); if (x !== y) errors.push(`players saw different results: "${x}" and "${y}"`);
  const tables = await Promise.all([A, B].map((p) => p.locator('.stats').innerText()));
  if (tables[0] !== tables[1]) errors.push('players saw different statistics'); if (/Total strikes landed\s+0\s*$/m.test(tables[0]) && /^0\s+Total strikes landed/m.test(tables[0])) errors.push('two people mashing keys landed nothing: the keys did not reach the fight');
  await A.waitForTimeout(800); await shot(A, `${tag}-results-host`);
};
try {
  await step('one click to a room, one link to a friend', async () => { const { code, invite } = await together(A, B, `${base}/?res=${res}&secs=${args.secs ?? 45}&rounds=${args.rounds ?? 1}`, (c) => `${base}/?res=${res}&room=${c}`); if (!invite.includes(code)) errors.push(`invite link ${invite} does not carry code ${code}`); });
  await step('names reach the other side', () => Promise.all([[A, 'Jonas'], [B, 'Marit']].map(([p, n]) => p.waitForFunction((x) => document.querySelector('.select').innerText.includes(x), n, { timeout: 40000, polling: 250 }))));
  await step('choose and be ready', async () => { const pick = async (p, side, n) => { await p.locator(`.roll.${side} button.man`).nth(n).click(); }; await pick(B, 'red', 3); await A.waitForFunction(() => document.querySelector('.roll.red .man.on span')?.textContent === 'Valadão', null, { timeout: 40000, polling: 250 }); await pick(A, 'blue', 2); await B.waitForFunction(() => document.querySelector('.roll.blue .man.on span')?.textContent === 'Varnhagen', null, { timeout: 40000, polling: 250 }); await A.waitForTimeout(6000); await shot(A, '3-select-host'); await shot(B, '3-select-guest'); await button(A, 'Ready').click(); await B.waitForSelector('.roll.blue.ready', { state: 'attached', timeout: 40000 }); await button(B, 'Ready').click(); await A.waitForSelector('.locked', { state: 'attached', timeout: 40000 }); await A.waitForSelector('.wheel:not([hidden])', { state: 'attached', timeout: 40000 }); await shot(A, '4-loading-host'); });
  await step('fight', () => fight('5'));
  await step('rematch', async () => { await button(A, 'Rematch').click(); await B.waitForFunction(() => document.body.innerText.includes('wants a rematch'), null, { timeout: 40000, polling: 250 }); await button(B, 'Rematch').click(); });
  await step('second fight', () => fight('6'));
  await step('back to select', async () => { await button(B, 'Change fighters').click(); await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 }))); });
  await step('guest leaves', async () => { await button(B, 'Back').click(); await A.waitForSelector('.roomcode', { timeout: 20000 }); await A.waitForTimeout(300); await shot(A, '7-left'); });
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 900)}`); await shot(A, '99-host'); await shot(B, '99-guest'); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
