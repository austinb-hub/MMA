/** Shared by the browser scripts. Run them through tools/browser-lock.sh. */
import { chromium } from 'playwright-core';
export const launch = () => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
/** A page that records every console error and uncaught exception under its name. */
export async function openPage(browser, name, errors, size = { width: 1280, height: 720 }, context = {}) {
  const ctx = await browser.newContext({ viewport: size, ...context }), page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: uncaught ${e.message}\n${e.stack ?? ''}`));
  return page;
}
export const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));
