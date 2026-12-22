/**
 * Every menu screen at awkward window sizes. A control that is off the screen, or covered by something else, fails.
 * --base=URL --out=DIR
 */
import { mkdirSync } from 'node:fs';
import { args, launch, openPage } from './lib.mjs';
const base = args.base ?? 'http://localhost:8080', out = args.out ?? '/tmp/sizes', errors = [];
mkdirSync(out, { recursive: true });
const SIZES = (args.sizes ?? '1280x720,1366x650,800x450,1024x768,3440x1440,3840x2160').split(',').map((s) => s.split('x').map(Number));
const b = await launch(), p = await openPage(b, 'sizes', errors), button = (t) => p.getByRole('button', { name: t }).first();
/** Buttons that cannot be clicked where they are, on a screen that does not scroll. */
const hidden = () => p.evaluate(() => {
  const root = document.querySelector('.screen'); if (!root) return ['no screen'];
  const scrolls = root.classList.contains('scroll');
  const bad = [...root.querySelectorAll('button, input')].filter((e) => {
    const r = e.getBoundingClientRect(); if (r.width === 0) return true;
    if (scrolls && (r.bottom > innerHeight || r.top < 0)) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1 || !(hit === e || e.contains(hit));
  }).map((e) => e.textContent || e.id);
  // Words running out of the box they are in.
  const over = [...root.querySelectorAll('.corner, .centre, .tile, .btn, .options')].filter((e) => e.scrollHeight > e.clientHeight + 3 || e.scrollWidth > e.clientWidth + 3).map((e) => `overflow in ${e.className}`);
  return [...bad, ...over];
});
const check = async (name) => {
  for (const [w, h] of SIZES) {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(900);
    const bad = await hidden(); if (bad.length) errors.push(`${name} at ${w}x${h}: ${[...new Set(bad)].join(', ')}`);
    await p.screenshot({ path: `${out}/${name}-${w}x${h}.png`, timeout: 60000 }).catch(() => {});
  }
  await p.setViewportSize({ width: 1280, height: 720 }); await p.waitForTimeout(200);
};
try {
  await p.goto(`${base}/?res=0.3&drawms=3000`); await p.waitForTimeout(2500); await check('title');
  for (const [name, text] of [['settings', 'Settings'], ['controls', 'Controls'], ['friend', 'Play a friend'], ['lessons', 'Learn to fight']]) { await button(text).click(); await check(name); await button('Back').click(); }
  await button('Fight the CPU').click(); await check('cpu');
  await button('Choose fighters').click(); await button('Heavyweight').click(); await button('Lock in').click(); await p.getByRole('button', { name: /Rawhiti/ }).click(); await check('select');
  await button('Lock in').click(); await p.waitForSelector('.tape'); await check('tape');
} catch (e) { errors.push(`stopped: ${e.message.slice(0, 600)}`); }
console.log(errors.length ? errors.join('\n') : 'ok'); await b.close(); process.exit(errors.length ? 1 : 0);
