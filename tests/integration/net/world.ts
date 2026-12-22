/**
 * A world in virtual time: the real server, real clients, and a network between them that can be as bad as we like.
 * Nothing here sleeps, so an hour of terrible internet takes seconds.
 */
import { GameServer, type Client, type GameServerOptions } from '../../../src/server/game';
import { NetLobby, type Link, type LinkEvents } from '../../../src/net/lobby';
import type { OnlineSession } from '../../../src/net/session';
import { Pkt, type S2C } from '../../../src/net/protocol';
import { Prng } from './bots';
import { simFingerprint } from '../../../src/net/authority';
import type { InputFrame } from '../../../src/shared/input';
import type { SimEvent } from '../../../src/shared/state';

export interface NetProfile {
  /** One-way delays in ms. */
  up: number; down: number;
  /** Extra delay, exponential-ish, mean of this many ms per packet. */
  jitter: number;
  loss: number; dup: number; reorder: number;
  /** Chance per packet that a loss burst begins, and how long it lasts (ms). */
  burst: number; burstMs: number;
  /** Bytes per second each way, 0 = unlimited. Includes a queue of 200 ms, then drops. */
  bandwidth: number;
  /** Fast packets also travel in order with retransmission, as over a WebSocket. */
  reliable: boolean;
}
export const net = (rttMs: number, loss = 0, more: Partial<NetProfile> = {}): NetProfile => ({ up: rttMs / 2, down: rttMs / 2, jitter: rttMs / 20, loss, dup: 0, reorder: 0, burst: 0, burstMs: 0, bandwidth: 0, reliable: false, ...more });

/** Typical overhead of one packet on the wire: IP + UDP + DTLS + SCTP. */
const OVERHEAD = 28 + 37 + 28;

interface Job { at: number; seq: number; run(): void }

export class World {
  now = 1000;
  private jobs: Job[] = [];
  private seq = 0;
  readonly rng: Prng;
  server: GameServer;
  /** Connections to a sleeping server are held, not refused, as a free host's proxy does while it starts the machine. */
  asleep = false;
  private serverDue = 0;
  constructor(seed = 1, private options: Partial<GameServerOptions> = {}) { this.rng = new Prng(seed); this.server = this.boot(); }
  private boot(): GameServer { return new GameServer({ minRoundSeconds: 5, intro: false, random32: () => this.rng.int(4294967296), ...this.options }); }
  /** The process is replaced: rooms are gone and every connection breaks. */
  restart(): void { const old = [...this.server.clients]; this.server = this.boot(); this.serverDue = 0; for (const c of old) c.conn.close(1001, 'server restarting'); }

  at(t: number, run: () => void): void {
    const j = { at: Math.max(t, this.now), seq: this.seq++, run };
    let lo = 0, hi = this.jobs.length;
    while (lo < hi) { const m = (lo + hi) >> 1, k = this.jobs[m]; if (k.at < j.at || (k.at === j.at && k.seq < j.seq)) lo = m + 1; else hi = m; }
    this.jobs.splice(lo, 0, j);
  }
  every(ms: number, f: () => void, phase = 0): () => void {
    let on = true; const go = (): void => { if (!on) return; f(); this.at(this.now + ms, go); };
    this.at(this.now + phase, go); return () => { on = false; };
  }
  /** Server stops being scheduled until this time (garbage collection, a busy host). */
  stallUntil = 0;
  private runUntil(t: number): void {
    for (;;) {
      const j = this.jobs[0], jt = j ? j.at : Infinity, st = Math.max(this.serverDue, this.stallUntil);
      if (Math.min(jt, st) > t) break;
      if (st <= jt) { this.now = Math.max(this.now, st); this.server.update(this.now); this.serverDue = Math.max(this.now + 0.5, this.server.nextDue(this.now)); }
      else { this.jobs.shift(); this.now = Math.max(this.now, jt); j.run(); this.serverDue = Math.min(this.serverDue, this.server.nextDue(this.now)); }
    }
    this.now = t;
  }
  /** Runs virtual time, letting promises settle in between. */
  async run(ms: number): Promise<void> { const end = this.now + ms; while (this.now < end) { this.runUntil(Math.min(end, this.now + 10)); await Promise.resolve(); } }
  async until(f: () => boolean, max = 60000, what = 'condition'): Promise<void> {
    const end = this.now + max;
    while (!f()) { if (this.now >= end) throw new Error(`timed out after ${max} ms waiting for ${what}`); this.runUntil(this.now + 5); await Promise.resolve(); }
  }
}

/** One player's machine: browser loop, storage, network. */
export class Machine {
  lobby: NetLobby;
  seat: { code: string; token: string } | null = null;
  profile: NetProfile;
  /** Cable pulled: nothing gets through in either direction, and nobody is told. */
  unplugged = false;
  rendering = true;
  fps = 60;
  /** Until then the page does nothing at all, while the worker that owns the socket keeps saying it is alive. */
  frozenUntil = 0;
  get frozen(): boolean { return this.world.now < this.frozenUntil; }
  session: OnlineSession | null = null;
  sessions = 0;
  events: SimEvent[] = [];
  errors: string[] = [];
  sample: () => InputFrame = () => ({ b: 0, mx: 0, mz: 0 });
  onFrame: (() => void) | null = null;
  bytesUp = 0; bytesDown = 0; packetsUp = 0; packetsDown = 0;
  /** Change bytes on the way, for corruption tests. */
  tamper: ((b: Uint8Array) => Uint8Array) | null = null;
  private burstUntil = [0, 0]; private busy = [0, 0]; private fifo = [0, 0];
  private stops: (() => void)[] = [];
  private link: SimLink | null = null;
  readonly clockSkew: number;

  constructor(readonly world: World, profile: NetProfile, readonly name: string, readonly ip = `10.0.0.${name.length}`) {
    this.profile = profile; this.clockSkew = world.rng.int(100000);
    this.lobby = this.boot();
  }
  now(): number { return this.world.now + this.clockSkew; }
  private boot(): NetLobby {
    const l = new NetLobby({
      now: () => this.now(),
      every: (ms, f) => { const s = this.world.every(ms, () => { if (!this.frozen) f(); }, this.world.rng.int(16)); this.stops.push(s); return s; },
      dial: (e) => (this.link = new SimLink(this, e)), origin: 'http://test', fingerprint: () => simFingerprint(),
      loadSeat: () => this.seat && { ...this.seat, soft: false }, saveSeat: (s) => { this.seat = s; },
    });
    l.on('match', (s) => { this.session = s as OnlineSession; this.sessions++; });
    l.on('error', (e) => this.errors.push(e));
    const frame = (): void => {
      if (!this.frozen && this.rendering && this.session && !this.session.disposed) { this.session.update(this.now(), () => this.sample()); this.session.view(); this.events.push(...this.session.drainEvents()); this.onFrame?.(); }
    };
    let on = true; const loop = (): void => { if (!on) return; frame(); this.world.at(this.world.now + 1000 / this.fps, loop); };
    this.stops.push(this.world.every(250, () => { if (this.frozen) this.link?.sendFast(new Uint8Array([Pkt.Alive])); }));
    this.world.at(this.world.now + this.world.rng.next() * 16, loop); this.stops.push(() => { on = false; });
    return l;
  }
  /** F5. */
  refresh(): void { this.kill(); this.lobby = this.boot(); }
  /** Tab closed: the socket closes properly. */
  kill(): void { for (const s of this.stops.splice(0)) s(); this.lobby.destroy(); this.session = null; }
  /** The connection resets without the page being involved. */
  cut(): void { this.link?.reset(); }

  /** Is there a live connection? */
  get connected(): boolean { return !!this.link?.isOpen; }
  /** Deliver over the simulated network. dir 0 = up, 1 = down. */
  carry(dir: 0 | 1, size: number, fast: boolean, deliver: () => void): void {
    // A frozen page finds everything that arrived meanwhile in its queue.
    const run = dir ? (): void => { if (this.frozen) this.world.at(this.frozenUntil, deliver); else deliver(); } : deliver;
    const w = this.world, p = this.profile, r = w.rng;
    if (dir) { this.bytesDown += size + OVERHEAD; this.packetsDown++; } else { this.bytesUp += size + OVERHEAD; this.packetsUp++; }
    if (this.unplugged) return;
    const lossy = fast && !p.reliable;
    let queue = 0;
    if (p.bandwidth) {
      this.busy[dir] = Math.max(this.busy[dir], w.now) + ((size + OVERHEAD) / p.bandwidth) * 1000; queue = this.busy[dir] - w.now;
      if (lossy && queue > 200) { this.busy[dir] -= ((size + OVERHEAD) / p.bandwidth) * 1000; return; }
    }
    if (p.burst && w.now >= this.burstUntil[dir] && r.next() < p.burst) this.burstUntil[dir] = w.now + p.burstMs;
    const lost = w.now < this.burstUntil[dir] || r.next() < p.loss;
    const base = (dir ? p.down : p.up) + queue, delay = (): number => base - Math.log(1 - r.next()) * p.jitter;
    if (lossy) {
      if (lost) return;
      const d = delay() + (r.next() < p.reorder ? 10 + r.next() * 40 : 0);
      w.at(w.now + d, () => { if (!this.unplugged) run(); });
      if (r.next() < p.dup) w.at(w.now + d + r.next() * 30, () => { if (!this.unplugged) run(); });
    } else {
      // TCP: with 60 packets a second behind it, a lost segment is resent after three duplicate acks (RTT + 50 ms);
      // without traffic behind it, after a timeout of at least 200 ms. Everything sent later waits.
      const rto = fast ? p.up + p.down + 50 : Math.max(200, p.up + p.down + 50);
      let d = delay(); if (lost) d += Math.max(rto, this.burstUntil[dir] - w.now + rto);
      this.fifo[dir] = Math.max(this.fifo[dir] + 0.001, w.now + d); w.at(this.fifo[dir], () => { if (!this.unplugged) run(); });
    }
  }
}

class SimLink implements Link {
  private client: Client | null = null; private open = true;
  constructor(private m: Machine, private e: LinkEvents) {
    const w = m.world;
    w.at(w.now + m.profile.up * 2 + m.profile.down, () => {
      if (!this.open || m.unplugged || w.asleep) return;
      this.client = w.server.connect({
        ip: m.ip, host: 'test',
        sendText: (s) => m.carry(1, s.length, false, () => { if (this.open) e.text(s); }),
        sendFast: (b) => { const c = m.tamper ? m.tamper(b.slice()) : b.slice(); m.carry(1, c.length, true, () => { if (this.open) e.binary(c); }); },
        close: () => { const c = this.client; w.at(w.now, () => c?.onClose(w.now)); m.carry(1, 0, false, () => { if (this.open) { this.open = false; e.closed(); } }); },
      }, w.now);
      m.carry(1, 0, false, () => { if (this.open) e.open(); });
    });
  }
  get isOpen(): boolean { return this.open; }
  sendText(s: string): void { this.m.carry(0, s.length, false, () => this.client?.onText(s, this.m.world.now)); }
  sendFast(b: Uint8Array): void { const c = b.slice(); this.m.carry(0, c.length, true, () => this.client?.onBinary(c, this.m.world.now)); }
  /** For attackers. */
  raw(b: Uint8Array | string): void { this.m.carry(0, b.length, false, () => (typeof b === 'string' ? this.client?.onText(b, this.m.world.now) : this.client?.onBinary(b, this.m.world.now))); }
  control(_m: S2C): void {}
  transport(): 'websocket' | 'webrtc' { return this.m.profile.reliable ? 'websocket' : 'webrtc'; }
  close(): void { if (!this.open) return; this.open = false; const c = this.client; this.m.carry(0, 0, false, () => c?.onClose(this.m.world.now)); }
  reset(): void { if (!this.open) return; this.open = false; this.client?.onClose(this.m.world.now); this.e.closed(); }
}

/** Gets two machines into a running fight. */
export async function startFight(w: World, a: Machine, b: Machine, o: { weightClass?: 0 | 1; rounds?: 1 | 3 | 5; roundSeconds?: number; fighters?: [number, number] } = {}): Promise<string> {
  const pa = a.lobby.create(a.name); await w.until(() => a.lobby.view !== null, 20000, 'create'); await pa;
  const code = a.lobby.view!.code;
  const wc = o.weightClass ?? 0;
  a.lobby.configure({ weightClass: wc, rounds: o.rounds ?? 1, roundSeconds: o.roundSeconds ?? 20 });
  const pb = b.lobby.join(code, b.name); await w.until(() => b.lobby.view !== null, 20000, 'join'); await pb;
  await pickAndConfirm(w, a, b, o.fighters ?? (wc ? [4, 6] : [0, 2]));
  return code;
}
export async function pickAndConfirm(w: World, a: Machine, b: Machine, f: [number, number]): Promise<void> {
  const both = (p: (v: NonNullable<NetLobby['view']>) => boolean): (() => boolean) => () => p(a.lobby.view!) && p(b.lobby.view!);
  await w.until(both((v) => v.stage === 'select'), 20000, 'select');
  a.lobby.pickFighter(f[0]); b.lobby.pickFighter(f[1]); a.lobby.setReady(true); b.lobby.setReady(true);
  await w.until(both((v) => v.stage === 'confirm'), 20000, 'confirm');
  a.lobby.setReady(true); b.lobby.setReady(true);
  await w.until(both((v) => v.stage === 'fighting'), 20000, 'fighting');
  await w.until(() => !!a.session && !!b.session, 20000, 'sessions');
}
