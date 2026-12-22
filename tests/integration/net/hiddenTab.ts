/**
 * Two tabs of one real browser window, so one is always hidden: requestAnimationFrame stops there, and the fight must not.
 *   tools/browser-lock.sh xvfb-run -a npx tsx tests/integration/net/hiddenTab.ts
 */
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { startServer } from '../../../src/server/start';

const dir = mkdtempSync(join(tmpdir(), 'headkicked-'));
await build({ entryPoints: ['tests/integration/net/page.ts'], bundle: true, format: 'esm', outfile: join(dir, 'page.js'), logLevel: 'error' });
writeFileSync(join(dir, 'index.html'), '<!doctype html><link rel="icon" href="data:,"><script type="module" src="/page.js"></script>');
const server = await startServer({ port: 5140, clientDir: dir, stun: [], game: { minRoundSeconds: 5, intro: false } });
// Playwright tells every page that it is visible and focused, which is exactly what must not happen here: speak to the browser directly.
const CDP = 5148, profile = mkdtempSync(join(tmpdir(), 'headkicked-profile-'));
const chrome = spawn('/opt/pw-browsers/chromium', ['--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--no-proxy-server', `--user-data-dir=${profile}`, `--remote-debugging-port=${CDP}`, 'about:blank'], { stdio: 'ignore' });
class Tab {
  private n = 0; private waiting = new Map<number, (v: unknown) => void>();
  private constructor(readonly id: string, private ws: WebSocket) { ws.on('message', (d) => { const m = JSON.parse(String(d)); this.waiting.get(m.id)?.(m.result?.exceptionDetails ? Promise.reject(new Error(JSON.stringify(m.result.exceptionDetails))) : m.result?.result?.value); }); }
  static async open(url: string): Promise<Tab> {
    const t = await (await fetch(`http://127.0.0.1:${CDP}/json/new?${url}`, { method: 'PUT' })).json() as { id: string; webSocketDebuggerUrl: string };
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.once('open', r)); return new Tab(t.id, ws);
  }
  evaluate(expression: string): Promise<unknown> { const id = ++this.n; return new Promise((r) => { this.waiting.set(id, r); this.ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: false } })); }); }
  async waitFor(e: string): Promise<void> { for (let i = 0; i < 200; i++) { if (await this.evaluate(`!!(${e})`)) return; await sleep(50); } throw new Error(`never true: ${e}`); }
  async bringToFront(): Promise<void> { await fetch(`http://127.0.0.1:${CDP}/json/activate/${this.id}`); }
}
let failed = false;
const check = (ok: boolean, what: string, x: unknown = ''): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`, x); if (!ok) failed = true; };
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
try {
  for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${CDP}/json/version`).catch(() => null)); i++) await sleep(100);
  const url = `http://localhost:${server.port}/`, a = await Tab.open(url);
  await a.waitFor('window.net'); await a.evaluate("void net.lobby.create('Anna')"); await a.waitFor('net.view()');
  const code = await a.evaluate('net.view().code') as string; await a.evaluate('net.lobby.configure({ rounds: 1, roundSeconds: 40 })');
  const b = await Tab.open(url); await b.waitFor('window.net'); await b.evaluate(`void net.lobby.join('${code}', 'Ben')`);
  const room = server.game.rooms.get(code)!; await sleep(500);
  check(room.stage === 'select' && !!room.players[1], 'a second tab of the same browser joins as the opponent, not as a copy of the first');
  await a.bringToFront();
  for (const p of [a, b]) await p.evaluate('net.lobby.pickFighter(1), net.lobby.setReady(true)'); await sleep(300); for (const p of [a, b]) await p.evaluate('net.lobby.setReady(true)'); await sleep(300);
  // Both must draw one frame to be ready.
  await b.bringToFront(); await sleep(500); await a.bringToFront(); await sleep(3000);
  const host = room.match!, hidden = await b.evaluate('document.visibilityState');
  check(hidden === 'hidden', 'the other tab is hidden', hidden);
  const f0 = await b.evaluate('net.seen.frames') as number, t0 = host.tick, late0 = host.seats[1].late; await sleep(8000);
  const frames = (await b.evaluate('net.seen.frames') as number) - f0, late = host.seats[1].late - late0;
  check(frames < 20, 'its requestAnimationFrame has stopped', `${frames} frames in 8 s`);
  check(host.mode === 'live' && host.tick - t0 > 460, 'the fight went on at full speed', `${host.tick - t0} ticks`);
  check(late < 30, 'the hidden player still delivered inputs in time', `${late} late of ${host.tick - t0}`);
  await b.bringToFront(); await sleep(1500);
  const lag = host.tick - (await b.evaluate('net.report().tick') as number); check(Math.abs(lag) < 12, 'coming back shows the present at once', `${lag} ticks apart`);
} catch (e) { check(false, 'exception', e); } finally { chrome.kill(); await server.stop(); await sleep(500); for (const d of [dir, profile]) rmSync(d, { recursive: true, force: true }); }
process.exit(failed ? 1 : 0);
