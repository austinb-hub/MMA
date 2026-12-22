/**
 * What two players see when things go wrong, through the page alone: one reloads mid-fight (the other is told, the fight
 * pauses and resumes), then one forfeits from the pause menu (both get the same official result). --out=DIR
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/dropout', errors = [];
mkdirSync(out, { recursive: true });
const b = await launch(), size = { width: 960, height: 540 }, A = await openPage(b, 'host', errors, size), B = await openPage(b, 'guest', errors, size);
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png`, timeout: 60000 }).catch(() => console.log(`  (no picture: ${n})`));
const res = `${args.res ?? '0.4'}&drawms=${args.drawms ?? 2500}`, button = (p, t) => p.getByRole('button', { name: t }).first();
const step = async (name, f) => { const t = Date.now(); await f(); console.log(`${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };
const clock = (p) => p.locator('.bug').innerText().catch(() => '');
try {
  await step('into a fight', async () => {
    await A.goto(`${base}/?res=${res}&secs=120&rounds=1`); await button(A, 'Play a friend').click(); await A.getByLabel('Your name').fill('Marit'); await A.keyboard.press('Enter'); await A.waitForSelector('.roomcode', { timeout: 20000 });
    const code = await A.locator('.roomcode').innerText(); await B.goto(`${base}/?res=${res}&room=${code}`); await B.getByLabel('Your name').fill('Jonas'); await B.getByLabel('Your name').press('Enter');
    await Promise.all([A, B].map((p) => p.waitForSelector('.select', { timeout: 20000 }))); await A.waitForTimeout(600); await button(A, 'Lock in').click(); await button(B, 'Lock in').click();
    await Promise.all([A, B].map((p) => p.waitForSelector('.tape', { timeout: 20000 }))); await button(A, 'Accept the fight').click(); await button(B, 'Accept the fight').click();
    await Promise.all([A, B].map((p) => p.waitForSelector('.hud', { state: 'attached', timeout: 120000 })));
    // Both say they are ready, so the introductions are cut short.
    for (let i = 0; i < 40 && !(await A.locator('.bug:not(.away)').count()); i++) { await A.keyboard.press('KeyJ'); await B.keyboard.press('KeyJ'); await A.waitForTimeout(250); }
    await A.waitForSelector('.bug:not(.away)', { timeout: 60000 });
  });
  await step('guest reloads the page mid-fight', async () => {
    await A.waitForTimeout(1500); const reload = B.reload();
    await A.waitForFunction(() => { const e = document.querySelector('.linkdown'); return e && !e.hidden && /lost connection/.test(e.textContent); }, null, { timeout: 15000 });
    await shot(A, '1-host-told'); const frozen = await clock(A); await A.waitForTimeout(900); if ((await clock(A)) !== frozen) errors.push('the clock kept running while the opponent was gone');
    await reload; await B.waitForSelector('.hud', { state: 'attached', timeout: 120000 });
    await A.waitForFunction(() => document.querySelector('.linkdown')?.hidden, null, { timeout: 60000 }); await B.waitForFunction(() => document.querySelector('.linkdown')?.hidden !== false, null, { timeout: 60000 });
    const t0 = await clock(A); await A.waitForFunction((was) => document.querySelector('.bug')?.innerText !== was, t0, { timeout: 20000 }); await shot(B, '2-guest-back');
  });
  await step('host forfeits from the pause menu', async () => {
    await A.keyboard.press('Escape'); await button(A, 'Forfeit the fight').click(); await shot(A, '3-forfeit-asked'); await button(A, 'Forfeit').click();
    await Promise.all([A, B].map((p) => p.waitForSelector('.results', { timeout: 60000 })));
    const [x, y] = await Promise.all([A, B].map(async (p) => (await p.locator('.verdict').innerText()).replace(/\n+/g, ' | '))); console.log(`  ${x}`);
    if (x !== y) errors.push(`players saw different results: "${x}" and "${y}"`); if (!/forfeit/i.test(x) || !/Achterberg|Quintanal/.test(x)) errors.push(`not a forfeit result: ${x}`);
    await A.waitForTimeout(900); await shot(B, '4-results-guest');
  });
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 900)}`); await shot(A, '99-host'); await shot(B, '99-guest'); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
