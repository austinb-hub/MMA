/**
 * Real sockets, real browser: two Chromium pages fight through the real server over WebRTC and over WebSocket.
 *   tools/browser-lock.sh npx tsx tests/integration/net/realBrowser.ts
 */
import { build } from 'esbuild';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { startServer } from '../../../src/server/start';
import { hashState } from '../../../src/shared/stateCodec';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Net = any;
const dir = mkdtempSync(join(tmpdir(), 'headkicked-'));
await build({ entryPoints: ['tests/integration/net/page.ts'], bundle: true, format: 'esm', outfile: join(dir, 'page.js'), logLevel: 'error' });
writeFileSync(join(dir, 'index.html'), '<!doctype html><link rel="icon" href="data:,"><title>net test</title><script type="module" src="/page.js"></script>');
const server = await startServer({ port: 5140, clientDir: dir, stun: [], game: { minRoundSeconds: 5, intro: false } });
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox', '--disable-gpu'] });
let blockUdp = false;
let failures = 0;
const check = (ok: boolean, what: string, extra: unknown = ''): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`, extra); if (!ok) failures++; };
const wait = (p: Page, f: string, ms = 40000): Promise<unknown> => p.waitForFunction(f, undefined, { timeout: ms, polling: 50 });
const ev = <T>(p: Page, f: (n: Net) => T): Promise<T> => p.evaluate(`(${String(f)})(window.net)`) as Promise<T>;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function open(query: string): Promise<Page> {
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  // Neither side ever learns an address of the other that works.
  if (blockUdp) await p.addInitScript(() => { RTCPeerConnection.prototype.addIceCandidate = async () => {}; });
  p.on('pageerror', (e) => check(false, 'page error', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('  console:', m.text()); });
  await p.goto(`http://localhost:${server.port}/${query}`); await wait(p, '!!window.net'); return p;
}
async function setup(query: string, seconds: number): Promise<[Page, Page, string]> {
  const a = await open(query), b = await open(query);
  await ev(a, (n) => { void n.lobby.create('Anna'); }); await wait(a, '!!net.view()');
  const code = await ev(a, (n) => n.view().code as string);
  await a.evaluate(`net.lobby.configure({ rounds: 1, roundSeconds: ${seconds} })`);
  await b.evaluate(`void net.lobby.join('${code.toLowerCase()}', 'Ben')`); await wait(b, "net.view()?.stage === 'select'");
  await ev(a, (n) => { n.lobby.pickFighter(1); n.lobby.setReady(true); }); await ev(b, (n) => { n.lobby.pickFighter(3); n.lobby.setReady(true); });
  for (const p of [a, b]) await wait(p, "net.view().stage === 'confirm'"); for (const p of [a, b]) await ev(p, (n) => { n.lobby.setReady(true); });
  for (const p of [a, b]) await wait(p, "net.view().stage === 'fighting'");
  return [a, b, code];
}
const agree = async (name: string, a: Page, b: Page, truth: { tick: number; hash: number }): Promise<void> => {
  const [x, y] = [await ev(a, (n) => n.report()), await ev(b, (n) => n.report())];
  check(x.hash === y.hash && x.hash === truth.hash && x.tick === truth.tick, `${name}: both pages and server end identical`, `tick ${truth.tick}, rtt ${x.status.rttMs} ms, lead ${x.lead.toFixed(1)} ms, rollbacks ${x.stats.rollbacks}, desyncs ${x.stats.desyncs}`);
};
/** Remember the final server state; the room drops the match when it ends. */
function truthOf(code: string): { tick: number; hash: number } {
  const m = server.game.rooms.get(code)!.match!, t = { tick: 0, hash: 0 };
  const id = setInterval(() => { t.tick = m.tick; t.hash = hashState(m.state); if (m.ended) clearInterval(id); }, 5); return t;
}
try {
  check(server.rtc, 'native WebRTC module loads');
  for (const [name, query, want] of [['webrtc', '', 'webrtc'], ['websocket', '?rtc=0', 'websocket']] as const) {
    const [a, b, code] = await setup(query, 15), truth = truthOf(code);
    await sleep(6000);
    const st = await ev(a, (n) => n.report().status);
    check(st.transport === want, `${name}: transport in use`, st.transport);
    if (want === 'webrtc') {
      // UDP dies without telling anyone: the fight must move to the WebSocket without a pause.
      await a.evaluate('{ const l = net.lobby.link, d = l.dc; d.send = () => {}; d.onmessage = null; }'); await sleep(2000);
      const s = await ev(a, (n) => ({ t: n.report().status.transport, p: n.seen.phases.paused ?? 0 }));
      check(s.t === 'websocket' && s.p === 0, 'webrtc: silent UDP failure falls back to WebSocket mid-fight without pausing', s);
    }
    for (const p of [a, b]) await wait(p, "net.view().stage === 'results'", 90000);
    await agree(name, a, b, truth);
    // Rematch straight away.
    for (const p of [a, b]) await ev(p, (n) => n.lobby.requestRematch());
    for (const p of [a, b]) await wait(p, "net.view().stage === 'fighting'");
    const t2 = truthOf(code); await sleep(4000);
    // Refresh one page mid-fight: same seat, same fight.
    await b.reload(); await wait(b, '!!window.net');
    await b.evaluate(`void net.lobby.join('${code}', 'Ben')`);
    await wait(b, "net.report()?.status.phase === 'live'", 15000);
    check(true, `${name}: resumed after page refresh`);
    await a.evaluate('net.desync()'); await sleep(1500);
    check(await ev(a, (n) => n.report().stats.desyncs === 1), `${name}: forced divergence detected and healed`);
    for (const p of [a, b]) await wait(p, "net.view().stage === 'results'", 90000);
    await agree(`${name} rematch`, a, b, t2);
    await a.context().close(); await sleep(100);
    check(await ev(b, (n) => n.view().players[0]?.connected === false), `${name}: closing a tab is noticed at once`);
    await b.context().close();
  }
  // A network that swallows UDP, as behind most HTTPS proxies: WebRTC is attempted, fails, and nobody notices.
  blockUdp = true;
  const [a, b, code] = await setup('', 10), truth = truthOf(code); await sleep(3000);
  check((await ev(a, (n) => n.report().status.transport)) === 'websocket', 'UDP blocked: falls back to WebSocket by itself');
  check(await a.evaluate('!!net.lobby.link.pc && net.lobby.link.dc === null') as boolean, 'UDP blocked: WebRTC really was attempted');
  for (const p of [a, b]) await wait(p, "net.view().stage === 'results'", 60000);
  await agree('UDP blocked', a, b, truth);
} catch (e) { check(false, 'exception', e); }
finally { await browser.close(); await server.stop(); rmSync(dir, { recursive: true }); }
console.log(failures ? `${failures} FAILED` : 'all passed'); process.exit(failures ? 1 : 0);
