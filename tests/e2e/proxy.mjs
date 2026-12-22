/**
 * The internet between a browser and the server, as a reverse proxy: TLS, delay and jitter, and links that go dead without
 * saying so. One proxy per player, so that only one of them has a bad day. Same headers as a hosting provider's front door.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function certificate() {
  const key = join(tmpdir(), 'headkicked-test.key'), cert = join(tmpdir(), 'headkicked-test.crt');
  if (!existsSync(cert)) execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '365', '-subj', '/CN=localhost'], { stdio: 'ignore' });
  return { key: readFileSync(key), cert: readFileSync(cert) };
}
export async function proxy(target, { tls = false, delay = 0, jitter = 0, address = '203.0.113.7' } = {}) {
  const p = {
    url: '', delay, jitter,
    /** 'up'; 'dead': bytes vanish both ways and nothing closes; 'asleep': requests are accepted and held; 'refusing': 502 */
    state: 'up',
    /** Host and port for WebSockets only, when another server is to answer those. */
    wsTarget: null, sockets: new Set(),
    /** Every open connection breaks. */
    cut() { for (const s of p.sockets) s.destroy(); },
    close() { p.cut(); server.close(); },
  };
  const to = new URL(target), held = [];
  const front = (req) => ({ ...req.headers, 'x-forwarded-for': [req.headers['x-forwarded-for'], address].filter(Boolean).join(', '), 'x-forwarded-proto': tls ? 'https' : 'http' });
  /** In order, each chunk no earlier than its delay after it arrived. */
  const pipe = (a, b) => {
    const queue = []; let last = 0, busy = false;
    // One timer at a time: two timers a millisecond apart may fire in either order, and TCP never swaps bytes.
    const next = () => { if (!queue.length) { busy = false; return; } busy = true; setTimeout(() => { const { d } = queue.shift(); if (p.state !== 'dead' && !b.destroyed) b.write(d); next(); }, Math.max(0, queue[0].at - Date.now())); };
    a.on('data', (d) => { if (p.state === 'dead') return; last = Math.max(last, Date.now() + p.delay / 2 - Math.log(1 - Math.random()) * p.jitter); queue.push({ at: last, d }); if (!busy) next(); });
  };
  const ready = (f, res) => { if (p.state === 'asleep') held.push(f); else if (p.state === 'dead') { /* nobody answers */ } else if (p.state === 'refusing') res(); else f(); };
  p.wake = () => { p.state = 'up'; for (const f of held.splice(0)) f(); };
  const server = (tls ? https.createServer(certificate()) : http.createServer());
  server.on('request', (req, res) => ready(() => {
    const up = http.request({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers: front(req) }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); }); req.pipe(up);
  }, () => res.writeHead(502).end()));
  server.on('upgrade', (req, sock, head) => ready(() => {
    const w = p.wsTarget ?? { host: to.hostname, port: to.port }, up = net.connect(Number(w.port), w.host, () => {
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(front(req)).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); if (head.length) up.write(head); pipe(sock, up); pipe(up, sock);
    });
    for (const [a, b] of [[sock, up], [up, sock]]) { p.sockets.add(a); a.setNoDelay?.(true); a.on('error', () => a.destroy()); a.on('close', () => { p.sockets.delete(a); if (p.state !== 'dead') setTimeout(() => b.end(), p.delay / 2 + p.jitter * 12 + 5); }); }
  }, () => sock.end('HTTP/1.1 502 Bad Gateway\r\n\r\n')));
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  p.url = `${tls ? 'https' : 'http'}://localhost:${server.address().port}`;
  return p;
}
