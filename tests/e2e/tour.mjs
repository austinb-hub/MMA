/** Walk through every offline screen with real keys and take a picture of each. --base=URL --out=DIR --w= --h= */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage } from './lib.mjs';
const base = args.base ?? 'http://localhost:5150', out = args.out ?? '/tmp/tour', errors = [];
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
  await click('Controls'); await shot('03-controls'); await click('Change keys'); await shot('04-bindings'); await p.keyboard.press('Escape');
  await click('Play a friend'); await shot('05-friend'); await p.keyboard.press('Escape');
  await click('Learn to fight'); await shot('06-lessons'); await p.keyboard.press('Escape');
  await click('Fight the CPU'); await shot('07-cpu'); await click('Choose fighters'); await shot('08-select', settle);
  await p.keyboard.press('ArrowRight'); await shot('09-select-next', settle);
  await p.keyboard.press('Enter'); await shot('10-select-opponent', settle);
  await p.keyboard.press('Enter'); await shot('11-tape', settle);
  await p.keyboard.press('Enter'); await p.waitForTimeout(150); await shot('12-loading', 0);
  await p.waitForSelector('.hud', { timeout: 90000 }); await shot('13-intro-blue', 1500);
} catch (e) { errors.push(`tour stopped: ${e.message}`); await p.screenshot({ path: `${out}/99-stuck.png` }); }
await b.close();
console.log(errors.length ? errors.join('\n') : 'no console errors'); process.exit(errors.length ? 1 : 0);
