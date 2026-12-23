/**
 * The whole game server minus the sockets: rooms, connections, limits. Time is passed in, so tests can run it
 * in virtual time against a simulated network.
 */
import { BadPacket, ByteReader, ByteWriter } from '../net/bytes';
import { simFingerprint } from '../net/authority';
import { CODE_ALPHABET, CODE_LENGTH, MAX_BINARY, MAX_TEXT, PROTOCOL, Pkt, RTT_UNKNOWN, decodeInput, encodePong, isRoomCode, normalizeCode, type C2S, type S2C } from '../net/protocol';
import { DEFAULT_TIMING, type MatchTiming } from './match';
import { Room, type Member } from './room';

// The same code runs in Node and, when a player hosts, in a worker of his browser: only what both have.
const random32 = (): number => crypto.getRandomValues(new Uint32Array(1))[0], randomUUID = (): string => crypto.randomUUID();
/** Below `n`, every value equally likely. */
const randomInt = (n: number): number => { const top = Math.floor(2 ** 32 / n) * n; for (;;) { const v = random32(); if (v < top) return v % n; } };

/** What a transport must provide. `sendFast` may drop; `sendText` may not. */
export interface Conn {
  readonly ip: string;
  /** Host header the page's socket was opened with, to build a link a friend can open. */
  readonly host: string;
  sendText(s: string): void;
  sendFast(b: Uint8Array): void;
  close(code: number, reason: string): void;
  /** WebRTC signalling, when the transport supports it. */
  signal?(m: C2S): void;
}
export interface GameServerOptions {
  timing: MatchTiming;
  minRoundSeconds: number;
  /** Walkouts before the first bell. */
  intro: boolean;
  maxRooms: number; maxRoomsPerIp: number; maxConnsPerIp: number;
  /** Seat kept for a player who dropped outside a fight. */
  seatHoldMs: number; waitHoldMs: number;
  idleMs: number; waitIdleMs: number;
  stun: string[]; rtc: boolean;
  /** `npm run host`: a room under this code exists whenever somebody asks for it, so that one link is enough for a whole evening. */
  house: string;
  /** Source of match seeds and dice salts. Must be unpredictable to players. */
  random32(): number;
  onError(message: string): void;
  /** Address to put into invite links, or null to let the client use its own. */
  inviteOrigin(host: string): string | null;
}
export const DEFAULT_OPTIONS: GameServerOptions = {
  timing: DEFAULT_TIMING, minRoundSeconds: 60, intro: true, maxRooms: 400, maxRoomsPerIp: 6, maxConnsPerIp: 32,
  seatHoldMs: 60000, waitHoldMs: 10 * 60000, idleMs: 15 * 60000, waitIdleMs: 60 * 60000, stun: [], rtc: false, house: '', random32, inviteOrigin: () => null, onError: (m) => console.error(m),
};

/** Token bucket. */
class Bucket {
  private level: number; private at = 0;
  constructor(private rate: number, private burst: number) { this.level = burst; }
  take(now: number, cost = 1): boolean {
    this.level = Math.min(this.burst, this.level + ((now - this.at) / 1000) * this.rate); this.at = now;
    if (this.level < cost) return false;
    this.level -= cost; return true;
  }
  full(now: number): boolean { return this.level + ((now - this.at) / 1000) * this.rate >= this.burst; }
}

export class Client implements Member {
  room: Room | null = null;
  ping = 0;
  greeted = false;
  readonly openedAt: number;
  private text = new Bucket(15, 40);
  /** 60 input packets a second plus pings and probes, with room for bursts after a stall. */
  private binary = new Bucket(160, 320);
  /** Misbehaving a little is dropped; persisting is disconnected. Forgiven over time: a long evening on a bad line is no attack. */
  private patience = new Bucket(0.5, 50);
  /** When it last had a room. */
  roomAt: number;
  closed = false;
  constructor(readonly conn: Conn, private server: GameServer, now: number) { this.openedAt = this.roomAt = now; }

  send(m: S2C): void { if (!this.closed) this.conn.sendText(JSON.stringify(m)); }
  sendFast(b: Uint8Array): void { if (!this.closed) this.conn.sendFast(b); }
  release(): void { this.room = null; }
  offence(now: number): void { if (!this.patience.take(now)) this.kill(1008, 'protocol violation'); }
  kill(code: number, reason: string): void { this.conn.close(code, reason); }

  onText(s: string, now: number): void {
    if (this.closed) return;
    if (s.length > MAX_TEXT || !this.text.take(now)) return this.offence(now);
    let m: C2S;
    try { m = JSON.parse(s) as C2S; } catch { return this.offence(now); }
    if (typeof m !== 'object' || m === null || typeof m.k !== 'string') return this.offence(now);
    this.server.handle(this, m, now);
  }
  onBinary(b: Uint8Array, now: number): void {
    if (this.closed) return;
    if (b.length > MAX_BINARY || b.length === 0 || !this.binary.take(now)) return this.offence(now);
    try {
      const r = new ByteReader(b), type = r.u8();
      if (type === Pkt.Input) { const p = decodeInput(r); this.ping = p.rtt; this.room?.onInput(this, p, now); }
      else if (type === Pkt.Alive) this.room?.onAlive(this, now);
      else if (type === Pkt.Ping) { const time = r.u16(), rtt = r.u16(); if (rtt !== RTT_UNKNOWN && !this.room?.match) this.ping = rtt; this.sendFast(encodePong(this.server.writer, time)); }
      else this.offence(now);
    } catch (e) { if (!(e instanceof BadPacket)) throw e; this.offence(now); }
  }
  onClose(now: number): void {
    if (this.closed) return;
    this.closed = true;
    this.room?.disconnect(this, now); this.room = null;
    this.server.dropped(this);
  }
}

const cleanName = (v: unknown): string => {
  const s = typeof v === 'string' ? v.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim() : '';
  // At most two marks on a letter: more is not a name, it is a tower of accents over the scoreboard.
  return [...s.replace(/(\p{M}{2})\p{M}+/gu, '$1')].slice(0, 18).join('') || 'Fighter';
};

export class GameServer {
  readonly rooms = new Map<string, Room>();
  readonly clients = new Set<Client>();
  readonly writer = new ByteWriter();
  readonly fingerprint = simFingerprint();
  private o: GameServerOptions;
  /** What one address may do. Joins are limited so that codes cannot be guessed, the others because each costs memory. */
  private limits = new Map<string, { join: Bucket; connect: Bucket; rtc: Bucket }>();
  /** Names this run of the server, so that clients can tell a restart from a lost connection. */
  readonly boot = randomUUID();
  private sweepAt = 0;
  matches = 0;

  constructor(o: Partial<GameServerOptions> = {}) { this.o = { ...DEFAULT_OPTIONS, ...o }; }

  private limit(ip: string): { join: Bucket; connect: Bucket; rtc: Bucket } {
    let l = this.limits.get(ip);
    if (!l) this.limits.set(ip, l = { join: new Bucket(0.5, 20), connect: new Bucket(1, 40), rtc: new Bucket(0.5, 24) });
    return l;
  }
  connect(conn: Conn, now: number): Client | null {
    if (!this.limit(conn.ip).connect.take(now)) { conn.close(1013, 'connecting too often'); return null; }
    let same = 0; for (const c of this.clients) if (c.conn.ip === conn.ip) same++;
    if (same >= this.o.maxConnsPerIp) { conn.close(1013, 'too many connections'); return null; }
    const c = new Client(conn, this, now); this.clients.add(c); return c;
  }
  dropped(c: Client): void { this.clients.delete(c); }

  private newCode(): string {
    for (;;) { let s = ''; for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]; if (!this.rooms.has(s)) return s; }
  }

  handle(c: Client, m: C2S, now: number): void {
    if (m.k === 'hello') {
      if (m.v !== PROTOCOL || m.sim !== this.fingerprint) { c.send({ k: 'error', code: 'version-mismatch' }); c.kill(4000, 'version'); return; }
      c.greeted = true; c.send({ k: 'hello', stun: this.o.stun, rtc: this.o.rtc && !!c.conn.signal, boot: this.boot }); return;
    }
    if (!c.greeted) return c.offence(now);
    if (m.k === 'create') {
      if (c.room) this.exit(c, now);
      const mine = [...this.rooms.values()].filter((r) => r.ownerIp === c.conn.ip);
      // A room somebody walked away from by closing the tab must not stand in the way of their next one.
      if (mine.length >= this.o.maxRoomsPerIp) { const old = mine.filter((r) => r.deserted).sort((a, b) => a.desertedAt - b.desertedAt)[0]; if (old) { this.close(old); mine.splice(mine.indexOf(old), 1); } }
      if (this.rooms.size >= this.o.maxRooms || mine.length >= this.o.maxRoomsPerIp) { c.send({ k: 'error', code: 'server-full' }); return; }
      const room = this.open(this.newCode(), c, now); this.enter(c, room, cleanName(m.name), undefined, false, now);
    } else if (m.k === 'join') {
      if (typeof m.code !== 'string') return c.offence(now);
      const code = normalizeCode(m.code);
      // Codes are guessable by brute force only if guessing is free.
      if (!this.limit(c.conn.ip).join.take(now)) { c.send({ k: 'error', code: 'room-not-found' }); return; }
      let room = isRoomCode(code) ? this.rooms.get(code) : undefined;
      if (this.o.house && code === this.o.house && (!room || room.closed)) { room?.dispose(); room = this.open(code, c, now); }
      if (!room || room.closed) { c.send({ k: 'error', code: 'room-not-found' }); return; }
      if (c.room && c.room !== room) this.exit(c, now);
      this.enter(c, room, cleanName(m.name), typeof m.token === 'string' ? m.token : undefined, m.soft === true, now);
    } else if (m.k === 'leave') this.exit(c, now);
    else if (m.k === 'rtc-want' && !this.limit(c.conn.ip).rtc.take(now)) return;
    else if (m.k === 'rtc-want' || m.k === 'rtc-answer' || m.k === 'rtc-ice') c.conn.signal?.(m);
    else if (m.k === 'rename') c.room?.rename(c, cleanName(m.name));
    else c.room?.command(c, m, now);
  }
  private open(code: string, c: Client, now: number): Room {
    const room = new Room(code, c.conn.ip, {
      timing: this.o.timing, minRoundSeconds: this.o.minRoundSeconds, intro: this.o.intro, seatHoldMs: this.o.seatHoldMs, waitHoldMs: this.o.waitHoldMs, idleMs: this.o.idleMs, waitIdleMs: this.o.waitIdleMs,
      random32: this.o.random32, newToken: () => randomUUID(),
    }, now);
    this.rooms.set(code, room); return room;
  }
  private enter(c: Client, room: Room, name: string, token: string | undefined, soft: boolean, now: number): void {
    const r = room.join(c, name, token, soft, now);
    if (typeof r === 'string') { c.send({ k: 'error', code: r }); return; }
    c.room = room;
    c.send({ k: 'joined', token: r.token, origin: this.o.inviteOrigin(c.conn.host) });
    room.welcome(c, now);
  }
  private exit(c: Client, now: number): void { const r = c.room; c.room = null; r?.leave(c, now); if (r?.closed) this.close(r); }
  private close(r: Room): void { r.dispose(); if (this.rooms.get(r.code) === r) this.rooms.delete(r.code); }

  update(now: number): void {
    for (const [code, r] of this.rooms) {
      // One broken fight must not take the others with it.
      try { r.update(now); } catch (e) { this.o.onError(`room ${code}: ${e instanceof Error ? e.stack : String(e)}`); r.abort(); }
      if (r.closed) this.close(r);
    }
    if (now - this.sweepAt > 5000) {
      this.sweepAt = now;
      for (const c of this.clients) if (!c.greeted && now - c.openedAt > 10000) c.kill(1008, 'no hello');
      // Somebody in the menus needs no connection: the client opens a new one when it wants a room.
      for (const c of this.clients) { if (c.room) c.roomAt = now; else if (c.greeted && now - c.roomAt > 60000) c.kill(1000, 'no room'); }
      for (const [ip, l] of this.limits) if (l.join.full(now) && l.connect.full(now) && l.rtc.full(now)) this.limits.delete(ip);
    }
  }
  /** When update() next has something to do. */
  nextDue(now: number): number { let d = now + 100; for (const r of this.rooms.values()) d = Math.min(d, r.nextDue(now)); return d; }
  stats(): { rooms: number; fights: number; players: number } { let fights = 0; for (const r of this.rooms.values()) if (r.match) fights++; return { rooms: this.rooms.size, fights, players: this.clients.size }; }
}
