/** Walk through every offline screen with real keys and take a picture of each. --out=DIR --w= --h= */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage, serve } from './lib.mjs';
const base = await serve(), out = args.out ?? '/tmp/tour', errors = [];
mkdirSync(out, { recursive: true });
const b = await launch(), p = await openPage(b, 'tour', errors, { width: Number(args.w ?? 1280), height: Number(args.h ?? 720) });
const shot = async (n, wait = 500) => { await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${n}.png` }); };
const click = (t) => p.getByRole('button', { name: t, exact: false }).first().click();
const settle = Number(args.settle ?? 900);
/** The first picture waits for the bodies; software rendering needs a while. */
const drawn = (ms) => p.waitForTimeout(ms);
try {
  await p.goto(base); await drawn(settle * 3); await shot('01-title');
  await click('Settings'); await shot('02-settings'); await p.keyboard.press('Escape');
  await click('Controls'); await shot('03-controls'); await click('Keys'); await shot('04-bindings'); await p.keyboard.press('Escape');
  await click('Play online'); await p.waitForSelector('.roomcode:not(.busy)'); await shot('05-friend'); await p.keyboard.press('Escape');
  await click('Learn to fight'); await shot('06-lessons'); await p.keyboard.press('Escape');
  await click('Play CPU'); await shot('08-select', settle * 3);
  await p.locator('.roll.red .men .man').nth(1).click(); await shot('10-select-opponent', settle * 3);
  await p.getByRole('button', { name: 'Fight', exact: true }).click(); await p.waitForTimeout(300); await shot('12-loading', 0);
  await p.waitForSelector('.hud', { timeout: 90000 }); await shot('13-intro-blue', 1500);
} catch (e) { errors.push(`tour stopped: ${e.message}`); await p.screenshot({ path: `${out}/99-stuck.png` }); }
await b.close();
console.log(errors.length ? errors.join('\n') : 'no console errors'); process.exit(errors.length ? 1 : 0);
