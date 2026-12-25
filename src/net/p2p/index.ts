/**
 * Online play without a server. Whoever opens a room runs the match in a worker of his own browser; his friend's browser
 * calls his directly. To the lobby and the fight both look like the ordinary server.
 *
 * What it costs: the host could cheat with a doctored page, and the room lives as long as his tab. That is the right
 * trade for two friends and a free website. src/server is there for anyone who wants a referee neither player owns.
 */
import type { LobbyView } from '../../shared/lobby';
import { NetLobby, type Link, type LinkEvents, type LobbyEnv } from '../lobby';
import { CODE_ALPHABET, CODE_LENGTH, PROTOCOL, normalizeCode, type S2C } from '../protocol';
import { LOCAL, type FromHost, type ToHost } from './wire';
import { meet, type Line, type Meeting } from './meet';

/**
 * First words on a line. The guest asks to be let in, the host answers; so a guest knows which of the browsers he met is
 * the host. A line opens on one side a moment before the other, and what is said then is lost: so he goes on knocking,
 * each time with the number of this visit, by which the host knows a repeated knock from a new visit.
 */
const KNOCK = '\u0001knock', WELCOME = '\u0001welcome', BYE = '\u0001bye', /** The host has left for good: nobody is coming back to this room. */ GONE = '\u0001gone';
const KNOCK_MS = 250;
/** The direct line gets this long before a guest goes through the relay, ms. When a line has just broken he does not wait as long. */
const DIRECT_FIRST_MS = 3500, SOON_MS = 900;
const HOSTING = 'headkicked.hosting';
const bare: Pick<Link, 'control' | 'transport'> = { control: (_: S2C) => {}, transport: () => 'webrtc' };

/** The worker with the match in it, and everybody connected to it. */
class Host {
  private readonly w = new Worker(new URL('./hostWorker.ts', import.meta.url), { type: 'module' }); private readonly ends = new Map<number, LinkEvents>(); private next = LOCAL + 1; private readonly meeting: Meeting;
  constructor(readonly code: string, short: boolean, trouble: () => void, /** What this game calls itself, and what to do when a guest's calls itself something else. */ private readonly sim: number, private readonly stranger: () => void) {
    this.w.onmessage = (e: MessageEvent<FromHost>) => { const m = e.data, x = this.ends.get(m.id); if (!x) return; if (m.k === 'text') x.text(m.s); else if (m.k === 'fast') x.binary(m.b); else { this.ends.delete(m.id); x.closed(); } };
    this.say({ k: 'start', code, short }); this.meeting = meet(code, (l) => this.greet(l), trouble);
  }
  private say(m: ToHost): void { this.w.postMessage(m); }
  /** The host's own connection. */
  dial(e: LinkEvents): Link { this.ends.set(LOCAL, e); this.say({ k: 'open', id: LOCAL }); setTimeout(() => e.open(), 0); return { ...bare, ...this.sender(LOCAL), close: () => { this.ends.delete(LOCAL); this.say({ k: 'close', id: LOCAL }); } }; }
  private sender(id: number): { sendText(s: string): void; sendFast(b: Uint8Array): void } { return { sendText: (s) => this.say({ k: 'text', id, s }), sendFast: (b) => this.say({ k: 'fast', id, b: b.slice() }) }; }
  get helped(): boolean { return this.meeting.helped; }
  private greet(l: Line): void {
    let id = -1, visit = ''; const out = (): void => { if (id < 0) return; this.ends.delete(id); this.say({ k: 'close', id }); id = -1; };
    l.onText = (s) => {
      if (s.startsWith(KNOCK)) { if (id >= 0 && visit === s) { l.text(WELCOME); return; } out(); visit = s; id = this.next++; this.ends.set(id, { open: () => {}, text: (t) => l.text(t), binary: (b) => l.fast(b), closed: () => { id = -1; l.text(BYE); } }); this.say({ k: 'open', id }); l.text(WELCOME); }
      else if (s === BYE) out(); else if (id >= 0) { if (s.startsWith('{"k":"hello"')) this.compare(s); this.say({ k: 'text', id, s }); }
    };
    l.onFast = (b) => { if (id >= 0) this.say({ k: 'fast', id, b }); }; l.onClosed = out;
  }
  /** The match in the worker turns another version away and tells the guest. Only one of the two pages is old, and it may be this one: say so here as well. */
  private compare(hello: string): void { try { const m = JSON.parse(hello) as { v?: number; sim?: number }; if (m.v !== PROTOCOL || m.sim !== this.sim) this.stranger(); } catch { /* not a greeting */ } }
  /** Tell everybody that it is over. */
  farewell(): void { for (const l of this.meeting.lines.values()) l.text(GONE); }
  close(): void { this.meeting.leave(); this.w.terminate(); this.ends.clear(); }
}

/** The friend's side: keeps looking for the host, and hands the lobby a connection whenever there is one. */
class Guest {
  private readonly meeting: Meeting; private e: LinkEvents | null = null; private host: Line | null = null; private visits = 0;
  constructor(readonly code: string, trouble: () => void, private readonly gone: () => void) { this.meeting = meet(code, (l) => this.knock(l), trouble); }
  get connected(): boolean { return this.host !== null; } get helped(): boolean { return this.meeting.helped; }
  private knock(l: Line): void {
    const e = this.e; if (!e) return;
    l.onText = (s) => { if (s === WELCOME) { if (this.host || this.e !== e) return; this.host = l; this.e.open(); } else if (this.host !== l) return; else if (s === GONE) this.gone(); else if (s === BYE) this.lost(l); else this.e?.text(s); };
    l.onFast = (b) => { if (this.host === l) this.e?.binary(b); }; l.onClosed = () => this.lost(l);
    const again = (): void => { if (this.e !== e || this.host || !l.open) return; l.text(`${KNOCK}${this.visits}`); setTimeout(again, KNOCK_MS); }; if (l.relayed) setTimeout(again, this.visits > 1 ? SOON_MS : DIRECT_FIRST_MS); else again();
  }
  private lost(l: Line): void { if (this.host !== l) return; const e = this.e; this.host = null; this.e = null; e?.closed(); }
  dial(e: LinkEvents): Link {
    this.e = e; this.host = null; this.visits++; for (const l of this.meeting.lines.values()) if (l.open) this.knock(l);
    return { ...bare, sendText: (s) => { if (this.e === e) this.host?.text(s); }, sendFast: (b) => { if (this.e === e) this.host?.fast(b); }, close: () => { if (this.e !== e) return; this.host?.text(BYE); this.host = null; this.e = null; } };
  }
  close(): void { this.meeting.leave(); }
}

const newCode = (): string => { const r = crypto.getRandomValues(new Uint32Array(CODE_LENGTH)); return Array.from(r, (v) => CODE_ALPHABET[v % CODE_ALPHABET.length]).join(''); };
const hosted = (): string | null => { try { return sessionStorage.getItem(HOSTING); } catch { return null; } };
const remember = (c: string | null): void => { try { if (c) sessionStorage.setItem(HOSTING, c); else sessionStorage.removeItem(HOSTING); } catch { /* private mode: a reload then loses the room */ } };

/** Browsers that met but could not connect get this long to find another way before the host is told. */
const BLOCKED_MS = 10000;
/** How long a guest goes on trying once the two browsers have found each other. */
const MET_MS = 900000;

export class PeerLobby extends NetLobby {
  override readonly peer = true;
  private readonly desk: { end: Host | Guest | null; met: boolean }; private readonly finger: () => number;
  constructor(env: LobbyEnv, private readonly short: boolean) {
    // There is no address to dial: whichever end is open right now is the connection.
    const desk: { end: Host | Guest | null; met: boolean } = { end: null, met: false };
    super({ ...env, dial: (e) => desk.end!.dial(e), patience: [7000, 20000], get answerWithin() { return desk.met ? MET_MS : 45000; } }); this.desk = desk; this.finger = () => env.fingerprint();
  }
  private use(code: string, host: boolean): void {
    const end = this.desk.end; if (end?.code === code && host === end instanceof Host) return;
    end?.close(); this.desk.met = false; remember(host ? code : null);
    this.desk.end = host ? new Host(code, this.short, () => this.blocked(), this.finger(), () => this.emit('error', 'friend-version')) : new Guest(code, () => this.blocked(), () => this.hostLeft());
  }
  /**
   * No direct line. The relay does the rest, and if it cannot be reached right now (an address that is new, a router that has
   * to be asked twice) both keep trying: whoever is waiting for a friend would only press the same button again.
   */
  private blocked(): void {
    const end = this.desk.end; if (!end || end.helped) return; if (end instanceof Guest) { this.desk.met = true; return; }
    setTimeout(() => { if (this.desk.end === end && !end.helped && this.view && !this.view.players[1]) this.emit('error', 'path-blocked'); }, BLOCKED_MS);
  }
  private hostLeft(): void { this.shut(); this.forget(); this.drop(); this.fail('opponent-left'); }
  private shut(): void { const e = this.desk.end; this.desk.end = null; remember(null); if (e instanceof Host) e.farewell(); /* let the last words out */ if (e) setTimeout(() => e.close(), 200); }
  override create(name: string): Promise<LobbyView> { this.forget(); this.use(newCode(), true); return super.join(this.desk.end!.code, name); }
  override join(code: string, name: string): Promise<LobbyView> { const c = normalizeCode(code); this.use(c, hosted() === c); return super.join(c, name); }
  override leave(): void { super.leave(); this.shut(); }
  override destroy(): void { super.destroy(); this.desk.end?.close(); this.desk.end = null; }
}
