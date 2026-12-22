/** Binds the game server to a port: HTTP, WebSocket and WebRTC in one process. */
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { clientAddress, isLoopback, limitKey, splitHost } from './address';
import { networkInterfaces } from 'node:os';
import { WebSocket, WebSocketServer } from 'ws';
import { MAX_TEXT } from '../net/protocol';
import { GameServer, type Conn, type GameServerOptions } from './game';
import { RtcPeer, loadRtc } from './rtc';
import { staticHandler } from './static';

export interface StartOptions {
  port: number; host?: string;
  /** Folder of the built client; omitted in development, where Vite serves it. */
  clientDir?: string;
  /** Address friends can reach. Can also be set later, once a tunnel is up. */
  publicUrl?: string;
  trustProxy?: boolean;
  /** Header in which the host's proxy puts the player's address, see address.ts. */
  ipHeader?: string;
  /** Code of a room that always exists, see GameServerOptions. */
  house?: string;
  stun?: string[]; udpPorts?: [number, number];
  game?: Partial<GameServerOptions>;
  log?(s: string): void;
}
export interface Running { http: Server; game: GameServer; port: number; rtc: boolean; setPublicUrl(u: string): void; stop(): Promise<void> }

export function lanAddresses(): string[] {
  return Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a!.address);
}
const WS_BACKLOG = 65536;
/** Control messages may not be dropped. Somebody who lets this many bytes of them pile up is not reading. */
const MAX_UNREAD = 1 << 20;

export async function startServer(o: StartOptions): Promise<Running> {
  const log = o.log ?? ((s: string) => console.log(s));
  const rtc = await loadRtc(), stun = o.stun ?? ['stun:stun.l.google.com:19302'];
  let publicUrl = o.publicUrl?.replace(/\/$/, '') || null;
  let port = o.port;
  const game = new GameServer({
    ...o.game, rtc, stun, house: o.house ?? '',
    inviteOrigin: (host) => {
      if (publicUrl) return publicUrl;
      // "localhost" in an invite would open the friend's own computer.
      const { name, port: p } = splitHost(host), lan = lanAddresses()[0];
      return lan && (name === 'localhost' || isLoopback(name)) ? `http://${lan}:${p ?? port}` : null;
    },
  });
  const files = o.clientDir ? staticHandler(o.clientDir) : null;
  const started = Date.now();
  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (path === '/healthz') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, uptime: Math.round((Date.now() - started) / 1000), webrtc: rtc, ...game.stats() })); return; }
    if (!files) { res.writeHead(404).end(); return; }
    files(req, res).catch((e) => { log(`static: ${String(e)}`); if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  http.requestTimeout = 30000; http.headersTimeout = 15000; http.keepAliveTimeout = 65000;

  const clientIp = (req: IncomingMessage): string => limitKey(clientAddress(req, { trustProxy: !!o.trustProxy, header: o.ipHeader }));

  // Control messages carry SDP, binary ones are tiny; 4x leaves room for multi-byte text.
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_TEXT * 4, perMessageDeflate: false });
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if ((req.url ?? '').split('?')[0] !== '/ws') { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => accept(ws, req));
  });
  const accept = (ws: WebSocket, req: IncomingMessage): void => {
    const now = (): number => performance.now();
    let onFast: (b: Uint8Array) => void = () => {};
    const signalOut = (m: object): void => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m)); };
    const conn: Conn & { peer: RtcPeer | null } = {
      ip: clientIp(req),
      // Behind a proxy or a tunnel the page's own address is the one that works, whatever name it goes by.
      host: req.headers['x-forwarded-for'] || req.headers['x-forwarded-proto'] ? '' : String(req.headers.host ?? ''),
      peer: null,
      sendText: (s) => { if (ws.readyState !== WebSocket.OPEN) return; if (ws.bufferedAmount > MAX_UNREAD) { ws.terminate(); return; } ws.send(s); },
      sendFast: (b) => {
        if (conn.peer?.send(b)) return;
        // Every fight packet is cumulative: when TCP is backed up, skipping one loses nothing and saves delay.
        if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < WS_BACKLOG) ws.send(b);
      },
      close: (code, reason) => { ws.close(code, reason); setTimeout(() => ws.terminate(), 1000).unref(); },
      ...(rtc ? { signal: (m) => (conn.peer ??= new RtcPeer({ stun, portBegin: o.udpPorts?.[0], portEnd: o.udpPorts?.[1] }, signalOut, (b) => onFast(b))).handle(m) } : {}),
    };
    const client = game.connect(conn, now());
    if (!client) return;
    onFast = (b) => { client.onBinary(b, now()); wake(); };
    ws.on('message', (data, binary) => {
      const b = data as Buffer;
      if (binary) client.onBinary(new Uint8Array(b.buffer, b.byteOffset, b.byteLength), now()); else client.onText(b.toString('utf8'), now());
      wake();
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { conn.peer?.close(); client.onClose(now()); wake(); });
  };

  // One timer for every fight. Each tick's due time is computed from the fight's start, so lateness never accumulates.
  let timer: NodeJS.Timeout | undefined, dueAt = 0, stopped = false;
  const loop = (): void => {
    if (stopped) return;
    try { game.update(performance.now()); } catch (e) { log(`update failed: ${e instanceof Error ? e.stack : String(e)}`); }
    schedule();
  };
  const schedule = (): void => { const now = performance.now(); dueAt = game.nextDue(now); clearTimeout(timer); timer = setTimeout(loop, Math.max(0, Math.min(100, dueAt - now))); };
  /** A message may have created something due sooner than the timer. */
  const wake = (): void => { if (!stopped && game.nextDue(performance.now()) < dueAt - 1) schedule(); };

  await new Promise<void>((ok, bad) => { http.once('error', bad); http.listen(o.port, o.host, () => { http.off('error', bad); ok(); }); });
  const a = http.address(); if (a && typeof a === 'object') port = a.port;
  schedule();
  return {
    http, game, port, rtc, setPublicUrl: (u) => { publicUrl = u.replace(/\/$/, '') || null; },
    stop: async () => {
      stopped = true; clearTimeout(timer);
      for (const ws of wss.clients) ws.close(1001, 'server restarting');
      await new Promise<void>((ok) => { http.close(() => ok()); setTimeout(() => { for (const ws of wss.clients) ws.terminate(); http.closeAllConnections(); }, 300); });
    },
  };
}
