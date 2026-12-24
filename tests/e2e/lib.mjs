/** Shared by the browser scripts. Run them through tools/browser-lock.sh. */
import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
const press = (p, t) => p.getByRole('button', { name: t, exact: true }).first().click();
/** Type a name into the room or the fighter screen, the way a player does it: afterwards, and only if he wants one. */
export const nameIs = async (p, n) => { const f = p.getByLabel('Your name'); await f.fill(n); await f.press('Enter'); };
/** From two fresh pages to both players ready: one click, one link. Returns the room code and the invite link. */
export async function together(A, B, urlA, urlB, names = ['Marit', 'Jonas']) {
  await A.goto(urlA); await A.getByRole('button', { name: 'Play online' }).click(); await A.waitForSelector('.roomcode:not(.busy)', { timeout: 20000 }); await nameIs(A, names[0]);
  const code = await A.locator('.roomcode').innerText(), invite = await A.locator('.roomcode').getAttribute('data-url'); await B.goto(urlB(code));
  await Promise.all([A, B].map((p) => p.waitForSelector('.select .roll.red .man.on', { timeout: 30000 }))); await nameIs(B, names[1]); await A.waitForTimeout(700); return { code, invite };
}
export const bothReady = async (A, B) => { await press(A, 'Ready'); await press(B, 'Ready'); };
export const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? '1']));

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
/** Everything a build depends on, as one short name. */
function sourceKey() {
  const h = createHash('sha1');
  const walk = (d) => { for (const e of readdirSync(join(root, d), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else { const st = statSync(join(root, p)); h.update(`${p}:${st.size}:${Math.round(st.mtimeMs)};`); } } };
  for (const d of ['src', 'public']) walk(d);
  for (const f of ['index.html', 'vite.config.ts', 'package-lock.json', 'tools/build-server.mjs']) h.update(readFileSync(join(root, f)));
  return h.digest('hex').slice(0, 12);
}
/**
 * Builds the current source into a folder of its own, never into dist/, so several people can test one checkout at
 * once without testing each other's builds. An unchanged tree is built once: a full pass of every script shares it.
 */
export function buildGame() {
  const store = join(root, 'node_modules/.cache/headkicked-e2e'), dir = join(store, sourceKey());
  if (existsSync(join(dir, 'ready'))) return dir;
  mkdirSync(store, { recursive: true });
  for (const old of readdirSync(store)) if (Date.now() - statSync(join(store, old)).mtimeMs > 6 * 3600e3) rmSync(join(store, old), { recursive: true, force: true });
  const tmp = `${dir}.${process.pid}`;
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', join(tmp, 'client'), '--logLevel', 'error'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync(process.execPath, ['tools/build-server.mjs', join(tmp, 'server/index.js')], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  writeFileSync(join(tmp, 'ready'), '');
  // Whoever finishes first wins; both built the same thing.
  try { renameSync(tmp, dir); } catch { rmSync(tmp, { recursive: true, force: true }); }
  return dir;
}
/**
 * The address to test. With --base=URL that server is used as it is. Otherwise the game is built from the current
 * source and served on a free port for as long as this script lives, so a script never tests a stale build or
 * somebody else's server.
 * `serve.child` is the process, for tests that take it away.
 */
export async function serve(env = {}) {
  if (args.base) return args.base;
  const child = spawn(process.execPath, [join(buildGame(), 'server/index.js')], { cwd: root, env: { ...process.env, PORT: '0', HEADKICKED_SERVER_PORT: '0', HEADKICKED_DEV: '1', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  serve.child = child;
  const stop = () => { child.kill('SIGTERM'); };
  process.on('exit', stop); for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
  return new Promise((ok, bad) => {
    let text = '';
    child.stdout.on('data', (d) => { text += d; const m = /on (http:\/\/localhost:\d+)/.exec(text); if (m) ok(m[1]); });
    child.on('exit', (c) => bad(new Error(`the game server stopped (${c}) before it was ready: ${text}`)));
    setTimeout(() => bad(new Error('the game server did not start in 20 s')), 20000).unref();
  });
}
