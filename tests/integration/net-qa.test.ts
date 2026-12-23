/** Found by multiplayer QA: what goes wrong around a fight, on hosts, links and machines that are not ideal. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { describe, expect, it, vi } from 'vitest';
import { Btn, NEUTRAL_INPUT } from '../../src/shared/input';
import { Finish } from '../../src/shared/ids';
import { hashState } from '../../src/shared/stateCodec';
import { createMatch } from '../../src/sim';
import { Smoother } from '../../src/net/smoothing';
import { GameServer, type Conn } from '../../src/server/game';
import { PROTOCOL, Pkt } from '../../src/net/protocol';
import { clientAddress, isPrivate, limitKey, splitHost } from '../../src/server/address';
import { startServer } from '../../src/server/start';
import { fuzzer } from './net/bots';
import { Machine, World, net, startFight } from './net/world';

vi.setConfig({ testTimeout: 120000 });
/** A connection without a client behind it. */
function raw(s: GameServer, ip = '9.9.9.9'): { client: ReturnType<GameServer['connect']>; said: { k: string; code?: string; view?: { players: ({ name: string } | null)[]; roundSeconds: number; code: string } }[]; closed: number[]; say(m: object, now?: number): void } {
  const said: never[] = [], closed: number[] = [];
  const conn: Conn = { ip, host: 'x', sendText: (t) => { said.push(JSON.parse(t) as never); }, sendFast: () => {}, close: (c) => { closed.push(c); } };
  const client = s.connect(conn, 0);
  return { client, said, closed, say: (m, now = 0) => client?.onText(JSON.stringify(m), now) };
}
const hello = (s: GameServer): object => ({ k: 'hello', v: PROTOCOL, sim: s.fingerprint });

describe('connections are given back', () => {
  it('twenty rooms opened and left one after another leave nothing behind', async () => {
    const w = new World(1), errors: string[] = [];
    for (let i = 0; i < 20; i++) {
      const m = new Machine(w, net(40), `P${i}`, '1.2.3.4'); void m.lobby.create('X').catch((e: { code: string }) => errors.push(e.code)); await w.run(800);
      expect(m.lobby.view?.stage).toBe('waiting'); m.lobby.leave(); await w.run(800); expect(m.connected).toBe(false);
    }
    expect(errors).toEqual([]); expect(w.server.clients.size).toBe(0); expect(w.server.rooms.size).toBe(0);
  });
  it('a failed join gives its connection back, and trying again works', async () => {
    const w = new World(2), a = new Machine(w, net(40), 'Anna'), b = new Machine(w, net(40), 'Benno'), fails: string[] = [];
    void a.lobby.create('Anna'); await w.run(500);
    void b.lobby.join('QQQQQ', 'Benno').catch((e: { code: string }) => fails.push(e.code)); await w.run(1000);
    expect(fails).toEqual(['room-not-found']); expect(b.connected).toBe(false); expect(w.server.clients.size).toBe(1);
    void b.lobby.join(a.lobby.view!.code, 'Benno'); await w.run(1000); expect(b.lobby.view?.stage).toBe('select');
  });
  it('backing out while still connecting leaves neither a connection nor a room', async () => {
    const w = new World(12), a = new Machine(w, net(200), 'Anna'); let fail = ''; void a.lobby.create('Anna').catch((e: { code: string }) => { fail = e.code; });
    await w.run(620); a.lobby.leave(); await w.run(3000); expect(fail).toBe('server-unreachable'); expect(a.lobby.view).toBe(null); expect(a.connected).toBe(false); expect(w.server.clients.size).toBe(0); expect(w.server.rooms.size).toBe(0);
  });
  it('rooms left by closing the tab do not lock their owner out', async () => {
    const w = new World(13); for (let i = 0; i < 12; i++) { const m = new Machine(w, net(20), `P${i}`, '1.2.3.4'); void m.lobby.create('X'); await w.run(500); expect(m.lobby.view?.stage).toBe('waiting'); m.kill(); await w.run(200); } expect(w.server.rooms.size).toBe(6);
  });
  it('a connection without a room is closed after a minute', () => {
    const s = new GameServer(), c = raw(s); c.say(hello(s)); s.update(30000); expect(c.closed).toEqual([]); s.update(70000); expect(c.closed).toEqual([1000]);
  });
});

describe('free hosting', () => {
  it('a sleeping server: the player is told after a moment, and gets in when it wakes', async () => {
    const w = new World(3), a = new Machine(w, net(40), 'Anna'); let told = 0; a.lobby.on('waking', () => told++);
    w.asleep = true; let fail = ''; void a.lobby.create('Anna').catch((e: { code: string }) => { fail = e.code; });
    await w.run(2000); expect(told).toBe(0); await w.run(1000); expect(told).toBe(1);
    await w.run(47000); w.asleep = false; await w.run(24000); expect(fail).toBe(''); expect(a.lobby.view?.stage).toBe('waiting'); expect(told).toBe(1);
  });
  it('a server that never answers is reported in the end', async () => {
    const w = new World(4), a = new Machine(w, net(40), 'Anna'); w.asleep = true; let fail = ''; void a.lobby.create('Anna').catch((e: { code: string }) => { fail = e.code; });
    await w.run(85000); expect(fail).toBe(''); await w.run(10000); expect(fail).toBe('server-unreachable'); expect(a.connected).toBe(false);
  });
  it('a restart mid-fight is called a restart, not a wrong room code', async () => {
    const w = new World(5), a = new Machine(w, net(40), 'Anna'), b = new Machine(w, net(40), 'Benno'); await startFight(w, a, b); await w.run(3000);
    w.restart(); await w.run(5000); expect(a.errors).toEqual(['server-restarted']); expect(b.errors).toEqual(['server-restarted']);
    void a.lobby.create('Anna'); await w.run(1000); expect(a.lobby.view?.stage).toBe('waiting');
  });
});

describe('a slow machine costs only its owner', () => {
  it('a page frozen for 5 s with a working connection does not stop the fight; its fighter stands still', async () => {
    const w = new World(6), a = new Machine(w, net(60), 'Anna'), b = new Machine(w, net(60), 'Benno'), code = await startFight(w, a, b, { roundSeconds: 40 });
    a.sample = fuzzer(1); b.sample = fuzzer(2); const host = w.server.rooms.get(code)!.match!, sa = a.session!, sb = b.session!; await w.run(5000);
    const t = host.tick; b.frozenUntil = w.now + 5000; await w.run(4900);
    expect(host.mode).toBe('live'); expect(host.tick - t).toBeGreaterThan(285); expect(host.seats[1].used[host.tick % 256]).toEqual(NEUTRAL_INPUT); expect(sa.status.opponent).toBe('unstable'); expect(sa.status.phase).toBe('live');
    await w.until(() => a.lobby.view?.stage === 'results' && b.lobby.view?.stage === 'results', 120000, 'results');
    expect(hashState(sa.rb.conf)).toBe(hashState(host.state)); expect(hashState(sb.rb.conf)).toBe(hashState(host.state)); expect(host.seats[1].pauses).toBe(0);
  });
  it('waking up from it is not a divergence: what lay in the queue is played as it was, however long it was', async () => {
    for (const [seed, ms] of [[21, 5500], [22, 6000], [23, 7000], [24, 8000]] as const) {
      const w = new World(seed), a = new Machine(w, net(60, 0.02), 'Anna'), b = new Machine(w, net(60, 0.02), 'Benno'), code = await startFight(w, a, b, { roundSeconds: 25 }); a.sample = fuzzer(seed); b.sample = fuzzer(seed + 50);
      const host = w.server.rooms.get(code)!.match!, sb = b.session!; await w.run(4000); b.frozenUntil = w.now + ms; await w.run(ms + 3000); expect(sb.rb.stats.desyncs, `${ms} ms`).toBe(0); expect(host.tick - sb.rb.confTick, `${ms} ms`).toBeLessThan(40);
      a.kill(); b.kill();
    }
  });
  it('frozen for good, it does count as gone', async () => {
    const w = new World(7), a = new Machine(w, net(60), 'Anna'), b = new Machine(w, net(60), 'Benno'); await startFight(w, a, b, { roundSeconds: 120 }); await w.run(3000);
    b.frozenUntil = w.now + 1e9; await w.run(12000); expect(a.session!.status.opponent).toBe('gone');
    await w.until(() => a.lobby.view?.stage === 'results', 60000, 'result'); expect(a.lobby.view!.lastResult).toMatchObject({ finish: Finish.Disconnect, winner: 0 });
  });
  it('a pulled cable still pauses at once, worker or not', async () => {
    const w = new World(8), a = new Machine(w, net(60), 'Anna'), b = new Machine(w, net(60), 'Benno'), code = await startFight(w, a, b, { roundSeconds: 60 }); await w.run(3000);
    b.frozenUntil = w.now + 8000; b.unplugged = true; await w.run(1700); expect(w.server.rooms.get(code)!.match!.mode).toBe('paused');
  });
  it('somebody whose line is dead gets the plain 20 s, not the extra time for loading', async () => {
    const w = new World(14), a = new Machine(w, net(60), 'Anna'), b = new Machine(w, net(60), 'Benno'), code = await startFight(w, a, b, { roundSeconds: 60 }), host = w.server.rooms.get(code)!.match!; await w.run(3000);
    b.unplugged = true; await w.run(1600); expect(a.session!.status.graceSeconds).toBeLessThanOrEqual(20); expect(host.state.finish).toBe(0); await w.run(20500); expect(host.state.finish).toBe(Finish.Disconnect);
  });
  it('a player who is back but still loading is not timed out at 20 s', async () => {
    const w = new World(9), a = new Machine(w, net(60), 'Anna'), b = new Machine(w, net(60), 'Benno'), code = await startFight(w, a, b, { roundSeconds: 60 }); await w.run(3000);
    b.refresh(); b.rendering = false; void b.lobby.join(code, 'Benno'); await w.run(26000);
    expect(w.server.rooms.get(code)!.match!.mode).toBe('paused'); b.rendering = true; await w.run(6000); expect(w.server.rooms.get(code)!.match!.mode).toBe('live');
  });
});

describe('waiting for a friend', () => {
  it('the room is still there after 40 minutes, and after the host laptop slept for 5', async () => {
    const w = new World(10), a = new Machine(w, net(40), 'Anna'); void a.lobby.create('Anna'); await w.run(40 * 60000); expect(a.lobby.view?.stage).toBe('waiting');
    a.unplugged = true; a.frozenUntil = w.now + 5 * 60000; await w.run(5 * 60000); a.unplugged = false; await w.run(15000);
    expect(a.errors).toEqual([]); const b = new Machine(w, net(40), 'Benno'); void b.lobby.join(a.lobby.view!.code, 'Benno'); await w.run(1000); expect(a.lobby.view?.stage).toBe('select');
  });
});

describe('abuse', () => {
  it('rounds shorter than a minute are refused by a production server', () => {
    const s = new GameServer(), c = raw(s); c.say(hello(s)); c.say({ k: 'create', name: 'A' });
    for (const roundSeconds of [5, -1, 0, 1e-9]) { c.say({ k: 'configure', roundSeconds }); expect(c.said.at(-1)!.view!.roundSeconds).toBe(60); }
    c.say({ k: 'configure', roundSeconds: 1e9 }); expect(c.said.at(-1)!.view!.roundSeconds).toBe(300);
  });
  it('names: no control or bidi characters, no towers of accents, and no taking the name of the other player', () => {
    const s = new GameServer(), a = raw(s, '1.1.1.1'), b = raw(s, '2.2.2.2'); a.say(hello(s)); b.say(hello(s));
    a.say({ k: 'create', name: '\u202e<img src=x onerror=alert(1)>\u0000' }); const code = a.said.at(-1)!.view!.code; expect(a.said.at(-1)!.view!.players[0]!.name).toBe('<img src=x onerror');
    b.say({ k: 'join', code, name: `Z${'\u0310'.repeat(60)}o` }); expect(b.said.at(-1)!.view!.players[1]!.name.length).toBeLessThanOrEqual(4);
    const token = (b.said.find((m) => m.k === 'joined') as unknown as { token: string }).token, c = raw(s, '3.3.3.3'); c.say(hello(s));
    c.say({ k: 'join', code, token, name: '<img src=x onerror' }); const [x, y] = c.said.at(-1)!.view!.players; expect(x!.name).not.toBe(y!.name);
  });
  it('connecting over and over is cut off per address, others are not affected', () => {
    const s = new GameServer(); let refused = 0; for (let i = 0; i < 100; i++) { const c = raw(s, '6.6.6.6'); if (c.client) c.client.onClose(0); else refused++; }
    expect(refused).toBe(60); expect(raw(s, '7.7.7.7').client).not.toBe(null);
  });
  it('a long evening of small mishaps does not add up to a ban, a burst does', () => {
    const s = new GameServer(), c = raw(s); c.say(hello(s)); c.say({ k: 'create', name: 'A' });
    for (let i = 0; i < 400; i++) c.client!.onBinary(new Uint8Array([99]), i * 5000); expect(c.closed).toEqual([]);
    for (let i = 0; i < 60; i++) c.client!.onBinary(new Uint8Array([99]), 2e6); expect(c.closed[0]).toBe(1008);
  });
  it('an alive packet is not an input: it neither moves a fighter nor readies a player', async () => {
    const w = new World(11), a = new Machine(w, net(20), 'Anna'), b = new Machine(w, net(20), 'Benno'); b.rendering = false; const code = await startFight(w, a, b);
    const link = (b.lobby as unknown as { link: { raw(x: Uint8Array): void } }).link; for (let i = 0; i < 20; i++) { link.raw(new Uint8Array([Pkt.Alive])); await w.run(100); }
    expect(w.server.rooms.get(code)!.match!.mode).toBe('loading');
  });
});

describe('who is connecting', () => {
  const from = (remoteAddress: string, headers: Record<string, string>, o: { trustProxy?: boolean; header?: string } = {}): string => clientAddress({ headers, socket: { remoteAddress } }, { trustProxy: o.trustProxy ?? false, header: o.header });
  it('a claim in front of X-Forwarded-For is ignored, and so is a header from nowhere', () => {
    expect(from('10.1.2.3', { 'x-forwarded-for': '1.1.1.1, 8.8.4.4, 10.0.0.7' })).toBe('8.8.4.4');
    expect(from('10.1.2.3', { 'x-forwarded-for': '8.8.4.4', 'cf-connecting-ip': '1.1.1.1' })).toBe('8.8.4.4');
    expect(from('::ffff:10.1.2.3', { 'fly-client-ip': '8.8.4.4', 'x-forwarded-for': '1.1.1.1' }, { header: 'Fly-Client-IP' })).toBe('8.8.4.4');
    expect(from('8.8.8.8', { 'x-forwarded-for': '1.1.1.1' })).toBe('8.8.8.8');
    expect(from('8.8.8.8', { 'x-forwarded-for': '1.1.1.1' }, { trustProxy: true })).toBe('1.1.1.1');
    expect(from('192.168.1.5', {})).toBe('192.168.1.5');
  });
  it('IPv6 is counted by network, IPv4 by address', () => {
    expect(limitKey('2001:DB8:0:1::5')).toBe(limitKey('2001:db8:0:1:ffff::9')); expect(limitKey('2001:db8:0:1::5')).not.toBe(limitKey('2001:db8:0:2::5'));
    expect(limitKey('::ffff:1.2.3.4')).toBe('1.2.3.4'); expect(isPrivate('fd12::1')).toBe(true); expect(isPrivate('172.32.0.1')).toBe(false);
    expect(splitHost('[::1]:8080')).toEqual({ name: '[::1]', port: '8080' }); expect(splitHost('localhost')).toEqual({ name: 'localhost', port: null });
  });
});

describe('the real front door', () => {
  it('sends what the build compressed, stays inside its folder, and drops a reader who never reads', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'headkicked-')), text = 'const x = 1;\n'.repeat(400), br = brotliCompressSync(`${text}// from the build`); mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<p>game'); writeFileSync(join(dir, 'assets/a.js'), text); writeFileSync(join(dir, 'assets/b.js'), text); writeFileSync(join(dir, 'assets/a.js.br'), br); writeFileSync(join(tmpdir(), 'headkicked-secret.txt'), 'secret');
    const s = await startServer({ port: 0, host: '127.0.0.1', clientDir: dir, log: () => {} });
    const get = (path: string, headers: Record<string, string> = {}): Promise<{ code: number; enc?: string; etag?: string; size: number; text: string }> => new Promise((ok, bad) => http.get({ port: s.port, host: '127.0.0.1', path, headers }, (r) => { const b: Buffer[] = []; r.on('data', (d: Buffer) => b.push(d)); r.on('end', () => ok({ code: r.statusCode!, enc: r.headers['content-encoding'], etag: r.headers.etag, size: Buffer.concat(b).length, text: Buffer.concat(b).toString() })); }).on('error', bad));
    try {
      const a = await get('/assets/a.js', { 'accept-encoding': 'gzip, br' }); expect(a).toMatchObject({ code: 200, enc: 'br', size: br.length });
      expect(await get('/assets/b.js', { 'accept-encoding': 'gzip, br' })).toMatchObject({ code: 200, enc: 'br' }); expect((await get('/assets/a.js')).text).toBe(text); expect((await get('/assets/a.js', { 'if-none-match': a.etag! })).code).toBe(304);
      for (const p of ['/../headkicked-secret.txt', '/..%2fheadkicked-secret.txt', '/%2e%2e/headkicked-secret.txt', '/assets/..%5c..%5cheadkicked-secret.txt', '/%00', '/%']) expect((await get(p)).text).not.toContain('secret');
      // A modified client that keeps asking for snapshots and never reads one.
      const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`); await new Promise((ok) => ws.once('open', ok)); ws.send(JSON.stringify(hello(s.game))); ws.send('{"k":"create","name":"A"}'); await vi.waitFor(() => expect(s.game.rooms.size).toBe(1));
      (ws as unknown as { _socket: { pause(): void } })._socket.pause(); const c = [...s.game.clients][0], big = { k: 'snap', tag: 0, snap: 'x'.repeat(100000) } as const;
      for (let i = 0; i < 200 && s.game.clients.size; i++) { c.send(big); await new Promise((ok) => setTimeout(ok, 2)); } expect(s.game.clients.size).toBe(0); ws.terminate();
    } finally { await s.stop(); rmSync(dir, { recursive: true, force: true }); rmSync(join(tmpdir(), 'headkicked-secret.txt'), { force: true }); }
  });
});

describe('corrections', () => {
  it('a metre of error is closed at a walking man\'s speed, not in a jump', () => {
    const cfg = { seed: 1, weightClass: 0, fighters: [0, 1] as [number, number], rounds: 1, roundSeconds: 60 }, s = createMatch(cfg), sm = new Smoother(cfg, s);
    sm.before(s, s, 1); s.fighters[1].x += 1.3; sm.after(s, s, 1); let was = NaN, ms = 0;
    for (; ms < 1000; ms += 16.7) { sm.render(s, s); const x = sm.curr.fighters[1].x; if (!Number.isNaN(was)) expect(Math.abs(x - was)).toBeLessThan(0.07); was = x; if (Math.abs(x - s.fighters[1].x) < 0.02) break; sm.decay(16.7); }
    expect(ms).toBeLessThan(700); void Btn;
  });
});
