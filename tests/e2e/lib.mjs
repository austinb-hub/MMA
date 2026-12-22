/** Shared by the browser scripts. Run them through tools/browser-lock.sh. */
import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
export const launch = () => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
/** A page that records every console error and uncaught exception under its name. */
export async function openPage(browser, name, errors, size = { width: 1280, height: 720 }, context = {}) {
  const ctx = await browser.newContext({ viewport: size, ...context }), page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${name}: uncaught ${e.message}\n${e.stack ?? ''}`));
  return page;
}
export const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
/**
 * The address to test. With --base=URL that server is used as it is. Otherwise the game is built from the current
 * source and served on a free port for as long as this script lives, so a script never tests a stale build or
 * somebody else's server.
 */
export async function serve() {
  if (args.base) return args.base;
  execFileSync('npm', ['run', 'build', '--silent'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  const child = spawn(process.execPath, ['dist/server/index.js'], { cwd: root, env: { ...process.env, PORT: '0', CAGEWORK_SERVER_PORT: '0', CAGEWORK_DEV: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const stop = () => { child.kill('SIGTERM'); };
  process.on('exit', stop); for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
  return new Promise((ok, bad) => {
    let text = '';
    child.stdout.on('data', (d) => { text += d; const m = /on (http:\/\/localhost:\d+)/.exec(text); if (m) ok(m[1]); });
    child.on('exit', (c) => bad(new Error(`the game server stopped (${c}) before it was ready: ${text}`)));
    setTimeout(() => bad(new Error('the game server did not start in 20 s')), 20000).unref();
  });
}
