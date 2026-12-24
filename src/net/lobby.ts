/** Lobby client: one connection, one seat, automatic recovery. Transport, time and storage are injected. */
import { isRoomSlot, putFighter } from '../data/registry';
import { PROS, ROSTER } from '../data/roster';
import type { CustomError } from '../shared/custom';
import { readCustom } from '../shared/customBuild';
import type { WeightClass } from '../shared/ids';
import type { LobbyClient, LobbyError, LobbyView } from '../shared/lobby';
import type { MatchSession } from '../shared/session';
import { BadPacket, ByteReader, ByteWriter } from './bytes';
import { PROTOCOL, Pkt, decodeTicks, encodePing, normalizeCode, type C2S, type S2C } from './protocol';
import { OnlineSession } from './session';

export interface LinkEvents { open(): void; text(s: string): void; binary(b: Uint8Array): void; closed(): void }
export interface Link {
  sendText(s: string): void;
  /** Latest-wins traffic: may be dropped. */
  sendFast(b: Uint8Array): void;
  /** Handshake answer and WebRTC signalling. */
  control(m: S2C): void;
  transport(): 'websocket' | 'webrtc';
  close(): void;
}
export interface LobbyEnv {
  now(): number;
  /** Repeats `f` about every `ms`, also in hidden tabs. Returns a stopper. */
  every(ms: number, f: () => void): () => void;
  dial(e: LinkEvents): Link;
  /** Origin for invite links when the server does not suggest a better one. */
  origin: string;
  fingerprint(): number;
  loadSeat(): { code: string; token: string; soft: boolean } | null;
  saveSeat(s: { code: string; token: string } | null): void;
  /** False when this device certainly has no network. */
  online?(): boolean;
  /** Silence after which a connection counts as dead, ms: in a fight, and in the lobby. */
  patience?: [fight: number, lobby: number];
  /** How long create() and join() wait for somebody to answer at all, ms. */
  answerWithin?: number;
}
/** Rejection of create() and join(): `code` is the LobbyError. */
export class LobbyFailure extends Error { constructor(readonly code: LobbyError) { super(code); this.name = 'LobbyFailure'; } }

const REQUEST_TIMEOUT_MS = 12000;
/** Free hosts put an idle server to sleep and take most of a minute to start it again on the first visit. */
const WAKING_AFTER_MS = 2500, WAKE_TIMEOUT_MS = 90000;
const GIVE_UP_MS = 60000;
const PING_MS = 1000;
/** The socket claims to be open but nothing arrives: treat it as dead rather than wait for TCP to notice. */
const DEAD_FIGHT_MS = 2500, DEAD_LOBBY_MS = 7000;

type Listeners = { view: Set<(v: LobbyView) => void>; match: Set<(s: MatchSession) => void>; error: Set<(e: LobbyError) => void>; waking: Set<() => void>; refused: Set<(e: CustomError) => void> };

export class NetLobby implements LobbyClient {
  readonly peer: boolean = false;
  view: LobbyView | null = null;
  session: OnlineSession | null = null;
  private sessionId = '';
  private link: Link | null = null;
  private linkUp = false;
  protected pending: { op: C2S; resolve(v: LobbyView): void; reject(e: LobbyFailure): void; since: number; /** When the question was put to a server that answers. */ askedAt: number; told: boolean } | null = null;
  private seat: { code: string; token: string } | null = null;
  private name = '';
  private origin: string;
  private lostAt = 0; private retryAt = 0; private tries = 0;
  private heardAt = 0; private dialledAt = 0; private pingAt = 0; private polledAt = 0; private rtt = 0;
  private boot = ''; private restarted = false;
  private w = new ByteWriter();
  private stop: (() => void) | null = null;
  private listeners: Listeners = { view: new Set(), match: new Set(), error: new Set(), waking: new Set(), refused: new Set() };

  constructor(private env: LobbyEnv) { this.origin = env.origin; }

  // ------------------------------------------------------------ LobbyClient
  create(name: string): Promise<LobbyView> { this.name = name; this.forget(); return this.request({ k: 'create', name }); }
  join(code: string, name: string): Promise<LobbyView> {
    const c = normalizeCode(code), old = this.seat ? { ...this.seat, soft: false } : this.env.loadSeat();
    this.name = name;
    return this.request({ k: 'join', code: c, name, ...(old?.code === c ? { token: old.token, soft: old.soft } : {}) });
  }
  configure(o: { weightClass?: WeightClass; rounds?: 1 | 3 | 5; roundSeconds?: number; striking?: boolean }): void { this.say({ k: 'configure', ...o }); }
  rename(name: string): void { this.name = name; this.say({ k: 'rename', name }); }
  pickFighter(fighter: number): void { this.say({ k: 'pick', fighter }); }
  pickCustom(custom: string): void { this.say({ k: 'pick', fighter: -1, custom }); }
  setReady(on: boolean): void { this.say({ k: 'ready', on }); }
  requestRematch(): void { this.say({ k: 'rematch' }); }
  backToSelect(): void { this.say({ k: 'select' }); }
  forfeit(): void { this.say({ k: 'forfeit' }); }
  leave(): void {
    this.say({ k: 'leave' });
    const p = this.pending; this.pending = null; p?.reject(new LobbyFailure('server-unreachable'));
    this.forget(); this.rest();
  }
  resumable(): string | null { return this.seat?.code ?? this.env.loadSeat()?.code ?? null; }
  on(ev: 'view', f: (v: LobbyView) => void): () => void;
  on(ev: 'match', f: (s: MatchSession) => void): () => void;
  on(ev: 'error', f: (e: LobbyError) => void): () => void;
  on(ev: 'waking', f: () => void): () => void;
  on(ev: 'refused', f: (e: CustomError) => void): () => void;
  on(ev: keyof Listeners, f: (x: never) => void): () => void { const s = this.listeners[ev] as Set<unknown>; s.add(f); return () => { s.delete(f); }; }

  // ------------------------------------------------------------ internals
  protected emit(ev: 'error', x: LobbyError): void;
  protected emit(ev: 'view', x: LobbyView): void;
  protected emit(ev: 'match', x: MatchSession): void;
  protected emit(ev: 'waking'): void;
  protected emit(ev: 'refused', x: CustomError): void;
  protected emit(ev: keyof Listeners, x?: unknown): void { for (const f of [...this.listeners[ev]]) (f as (y: unknown) => void)(x); }

  private say(m: C2S): void { if (this.link && this.linkUp) this.link.sendText(JSON.stringify(m)); }
  private request(op: C2S): Promise<LobbyView> {
    this.pending?.reject(new LobbyFailure('server-unreachable'));
    return new Promise((resolve, reject) => {
      this.pending = { op, resolve, reject, since: this.env.now(), askedAt: this.linkUp ? this.env.now() : 0, told: false };
      this.stop ??= this.env.every(16, () => this.poll());
      if (this.linkUp) this.say(op); else if (!this.link) this.dial();
    });
  }
  private dial(): void {
    this.linkUp = false; this.dialledAt = this.heardAt = this.env.now();
    // Late events from a connection already given up on must not touch its successor.
    let mine: Link | null = null, dead = false;
    const alive = (): boolean => !dead && (mine === null || this.link === mine);
    mine = this.env.dial({
      open: () => { if (alive()) this.link!.sendText(JSON.stringify({ k: 'hello', v: PROTOCOL, sim: this.env.fingerprint() } satisfies C2S)); },
      text: (s) => { if (alive()) { this.heardAt = this.env.now(); this.onControl(JSON.parse(s) as S2C); } },
      binary: (b) => { if (alive()) { this.heardAt = this.env.now(); this.onBinary(b); } },
      closed: () => { if (!alive()) return; dead = true; this.link = null; this.lost(); },
    });
    if (!dead) this.link = mine;
  }
  private lost(): void {
    const now = this.env.now();
    this.linkUp = false;
    if (!this.seat && !this.pending) return;
    if (!this.lostAt) { this.lostAt = now; this.tries = 0; this.session?.setSelf('reconnecting'); }
    this.retryAt = now + Math.min(3000, 150 * 2 ** this.tries++);
  }
  protected drop(): void { const l = this.link; this.link = null; this.linkUp = false; l?.close(); }
  /** Nothing to hold on to: give the connection and its timer back. The next request dials again. */
  private rest(): void { if (this.seat || this.pending) return; this.stop?.(); this.stop = null; this.drop(); this.lostAt = 0; this.boot = ''; this.restarted = false; }
  protected forget(): void {
    this.seat = null; this.env.saveSeat(null); this.lostAt = 0; this.view = null;
    this.session?.setSelf('closed'); this.session = null; this.sessionId = '';
  }
  protected fail(code: LobbyError): void {
    const p = this.pending; this.pending = null; this.lostAt = 0;
    if (p) p.reject(new LobbyFailure(code)); else this.emit('error', code);
    this.rest();
  }

  /**
   * Puts the other man's fighter, and one's own, where the simulation looks for them. The authority has checked them, but it may be
   * the other player's browser: here they are checked again, and what they can do is worked out from the code, never taken on trust.
   */
  private meet(at: readonly (number | undefined)[], codes: readonly (string | null | undefined)[], room: WeightClass): boolean {
    for (const i of [0, 1]) { const n = at[i], code = codes[i]; if (n === undefined || n < 0) continue; if (n < PROS && !code) continue; if (code && ROSTER[n]?.code === code) continue; const d = readCustom(code, room); if (typeof d === 'string' || !isRoomSlot(n)) { this.forget(); this.drop(); this.fail('bad-fighter'); return false; } putFighter(n, d); }
    return true;
  }

  private onControl(m: S2C): void {
    switch (m.k) {
      case 'hello':
        this.linkUp = true; this.link?.control(m);
        this.restarted = this.boot !== '' && this.boot !== m.boot; this.boot = m.boot;
        if (this.pending) { this.pending.askedAt = this.env.now(); this.say(this.pending.op); }
        else if (this.seat) this.say({ k: 'join', code: this.seat.code, name: this.name, token: this.seat.token });
        break;
      case 'joined': {
        if (m.origin) this.origin = m.origin;
        const op = this.pending?.op;
        this.seat = { code: op?.k === 'join' ? op.code : this.seat?.code ?? '', token: m.token };
        this.lostAt = 0; this.tries = 0; this.session?.setSelf('ok');
        break;
      }
      case 'view': {
        if (!this.meet(m.view.players.map((p) => p?.fighter), m.view.players.map((p) => p?.custom), m.view.weightClass)) break;
        this.view = { ...m.view, inviteUrl: `${this.origin}/?room=${m.view.code}` };
        if (this.seat && this.seat.code !== m.view.code || this.pending) { this.seat = { code: m.view.code, token: this.seat?.token ?? '' }; this.env.saveSeat(this.seat); }
        if (m.view.stage !== 'fighting' && this.session) { this.session.finish(); this.session = null; this.sessionId = ''; }
        const p = this.pending; this.pending = null; p?.resolve(this.view);
        this.emit('view', this.view);
        break;
      }
      case 'match':
        if (this.session && this.sessionId === m.id && !this.session.disposed) { this.session.setSelf('ok'); this.session.onSnapshot(m.snap); break; }
        if (!this.meet(m.config.fighters, m.customs ?? [], m.config.weightClass)) break;
        this.sessionId = m.id;
        this.session = new OnlineSession(m.config, m.you, m.tag, m.snap, {
          now: () => this.env.now(),
          sendFast: (b) => { if (this.linkUp) this.link?.sendFast(b); },
          requestSync: () => this.say({ k: 'resync', tag: m.tag }),
          transport: () => this.link?.transport() ?? 'websocket',
        });
        this.emit('match', this.session);
        break;
      case 'refused': this.emit('refused', m.why); break;
      case 'snap': if (this.session?.tag === m.tag) this.session.onSnapshot(m.snap); break;
      case 'error':
        if (m.code === 'opponent-left') { this.emit('error', m.code); break; }
        if (m.code === 'kicked-idle' || m.code === 'replaced' || m.code === 'version-mismatch' || (m.code === 'room-not-found' && !this.pending)) { this.forget(); if (m.code !== 'room-not-found') this.drop(); }
        this.fail(m.code === 'room-not-found' && this.restarted && !this.pending ? 'server-restarted' : m.code);
        break;
      case 'rtc-offer': case 'rtc-ice': this.link?.control(m); break;
    }
  }
  private onBinary(b: Uint8Array): void {
    try {
      const r = new ByteReader(b), type = r.u8();
      if (type === Pkt.Ticks) this.session?.onTicks(decodeTicks(r));
      else if (type === Pkt.Pong) { const d = (Math.round(this.env.now()) - r.u16()) & 0xffff; if (d < 10000) this.rtt = this.rtt ? this.rtt + (d - this.rtt) / 4 : d; }
    } catch (e) { if (!(e instanceof BadPacket)) throw e; }
  }
  private poll(): void {
    const now = this.env.now();
    // After the page itself was blocked, messages are still queued behind this call: the silence was ours, not the server's.
    if (now - this.polledAt > 300) this.heardAt += now - this.polledAt;
    this.polledAt = now;
    this.session?.pump();
    const q = this.pending;
    if (q) {
      const offline = this.env.online?.() === false;
      if (!this.linkUp && !offline && !q.told && now - q.since > WAKING_AFTER_MS) { q.told = true; this.emit('waking'); }
      if (q.askedAt && this.linkUp ? now - q.askedAt > REQUEST_TIMEOUT_MS : now - q.since > (offline ? WAKING_AFTER_MS : this.env.answerWithin ?? WAKE_TIMEOUT_MS)) { this.drop(); this.fail('server-unreachable'); return; }
    }
    if (!q && this.lostAt && now - this.lostAt > GIVE_UP_MS) { this.session?.setSelf('closed'); this.session = null; this.fail('server-unreachable'); return; }
    if (!this.link) { if (this.lostAt && now >= this.retryAt) this.dial(); return; }
    if (!this.linkUp) { if (now - this.dialledAt > (this.seat ? 6000 : 20000)) { this.drop(); this.lost(); } return; }
    if (now - this.pingAt >= PING_MS) { this.pingAt = now; this.link.sendFast(encodePing(this.w, Math.round(now), this.rtt)); }
    if ((this.seat || this.pending) && now - this.heardAt > (this.env.patience ?? [DEAD_FIGHT_MS, DEAD_LOBBY_MS])[this.session ? 0 : 1]) { this.drop(); this.lost(); }
  }
  /** Close for good (page teardown, tests). */
  destroy(): void { this.stop?.(); this.stop = null; this.drop(); this.lostAt = 0; }
}
