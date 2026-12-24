/** One private room: two seats, a stage machine and at most one fight. Every field is decided here, never by a client. */
import { Finish, MatchPhase, WeightClass } from '../shared/ids';
import type { LobbyError, LobbyPlayer } from '../shared/lobby';
import type { MatchState } from '../shared/state';
import { PROS, ROSTER } from '../data/roster';
import { freeSlot, takeSlot } from '../data/registry';
import { CLASS_ORDER } from '../shared/custom';
import { readCustom } from '../shared/customBuild';
import type { MatchConfig } from '../sim';
import type { C2S, InputPacket, S2C, WireView } from '../net/protocol';
import { MatchHost, type MatchTiming } from './match';

/** A connected client as the room sees it. */
export interface Member { send(m: S2C): void; sendFast(b: Uint8Array): void; ping: number; /** Forget the room without closing the connection. */ release(): void }
interface Player { name: string; token: string; member: Member | null; fighter: number; ready: boolean; rematch: boolean; goneAt: number }

export interface RoomOptions { timing: MatchTiming; minRoundSeconds: number; intro: boolean; seatHoldMs: number; /** The same for a host still waiting for their friend. */ waitHoldMs: number; idleMs: number; /** The same while waiting for a friend to open the link. */ waitIdleMs: number; random32(): number; newToken(): string }

export class Room {
  players: [Player | null, Player | null] = [null, null];
  weightClass: WeightClass = WeightClass.Lightweight;
  rounds: 1 | 3 | 5 = 3;
  roundSeconds = 300;
  striking = false;
  stage: WireView['stage'] = 'waiting';
  score: [number, number] = [0, 0];
  match: MatchHost | null = null;
  /** The fight just decided, kept while its results are on screen. */
  private decided: MatchHost | null = null;
  lastResult: WireView['lastResult'];
  closed = false;
  private tag = 0;
  private matchCount = 0;
  private activeAt: number;
  private emptyAt: number;
  private viewAt = 0;
  matchesPlayed = 0;
  /** Numbers in ROSTER that fighters somebody made have in this room (data/registry.ts). */
  private readonly slots = new Set<number>();

  constructor(readonly code: string, readonly ownerIp: string, private o: RoomOptions, now: number) { this.activeAt = this.emptyAt = now; }

  /** Nobody connected and no fight: kept only in case its host comes back. */
  get deserted(): boolean { return this.stage !== 'fighting' && !this.players.some((p) => p?.member); }
  /** Since when it has been deserted. */
  get desertedAt(): number { return this.emptyAt; }

  // ------------------------------------------------------------ seats
  private indexOf(m: Member): 0 | 1 | null { return this.players[0]?.member === m ? 0 : this.players[1]?.member === m ? 1 : null; }

  join(m: Member, name: string, token: string | undefined, soft: boolean, now: number): { token: string } | LobbyError {
    this.activeAt = now;
    const held = token ? this.players.findIndex((p) => p?.token === token && !(soft && p.member)) : -1;
    if (held >= 0) {
      const i = held as 0 | 1, p = this.players[i]!;
      // Same seat from a second tab or a connection the server has not yet noticed is dead: the newest wins.
      if (p.member && p.member !== m) { const old = p.member; p.member = null; old.send({ k: 'error', code: 'replaced' }); old.release(); this.match?.detach(i, now); }
      p.member = m; p.goneAt = 0;
      if (name) p.name = this.uniqueName(name, 1 - i as 0 | 1);
      return { token: p.token };
    }
    // A seat whose owner vanished outside a fight can be taken by the next visitor.
    const free = this.stage === 'fighting' ? -1 : !this.players[0] ? 0 : !this.players[1] || !this.players[1].member ? 1 : -1;
    if (free < 0) return 'room-full';
    const t = this.o.newToken();
    this.players[free as 0 | 1] = { name: this.uniqueName(name, 1 - free as 0 | 1), token: t, member: m, fighter: -1, ready: false, rematch: false, goneAt: 0 };
    this.score = [0, 0]; this.lastResult = undefined;
    this.toSelect();
    return { token: t };
  }
  private uniqueName(name: string, other: 0 | 1): string { return this.players[other]?.name === name ? `${name} (2)`.slice(0, 22) : name; }

  rename(m: Member, name: string): void { const i = this.indexOf(m); if (i === null || this.stage === 'fighting') return; this.players[i]!.name = this.uniqueName(name, 1 - i as 0 | 1); this.broadcast(); }

  /** After join: bring the client up to date. */
  welcome(m: Member, now: number): void {
    const i = this.indexOf(m);
    if (i === null) return;
    this.broadcast();
    if (this.match && this.stage === 'fighting') { this.match.attach(i, now); this.sendMatch(i, this.match); }
    // Refreshed on the results screen: the final state carries everything that screen shows.
    else if (this.decided && this.stage === 'results') this.sendMatch(i, this.decided);
  }
  disconnect(m: Member, now: number): void {
    const i = this.indexOf(m);
    if (i === null) return;
    const p = this.players[i]!;
    p.member = null; p.goneAt = now; p.ready = this.stage === 'fighting' && p.ready;
    if (this.stage === 'confirm') this.toSelect();
    this.match?.detach(i, now);
    if (!this.players.some((x) => x?.member)) this.emptyAt = now;
    this.broadcast();
  }
  leave(m: Member, now: number): void {
    const i = this.indexOf(m);
    if (i === null) return;
    if (this.match && !this.match.ended) { this.match.forfeit(i, now); this.match.detach(i, now); }
    this.remove(i, now);
  }
  private remove(i: 0 | 1, now: number): void {
    const wasFight = this.stage === 'fighting';
    this.players[i] = null; this.tidy();
    if (!this.players[1 - i]) { this.closed = true; return; }
    if (!this.players[1 - i]!.member) this.emptyAt = now;
    if (!wasFight) {
      this.tell(1 - i as 0 | 1, { k: 'error', code: 'opponent-left' });
      if (this.stage !== 'results') this.toSelect();
    }
    this.broadcast();
  }

  /** Gives back the numbers of fighters nobody has any more. A fight that is still running, or on the results screen, keeps its men. */
  private tidy(): void {
    const used = new Set<number>([...this.players.map((p) => p?.fighter ?? -1), ...(this.match?.config.fighters ?? []), ...(this.decided?.config.fighters ?? [])]);
    for (const i of this.slots) if (!used.has(i)) { this.slots.delete(i); freeSlot(i); }
  }
  /** The room is gone, and nothing in it will be stepped again. */
  dispose(): void { this.players = [null, null]; this.match = this.decided = null; this.tidy(); }

  // ------------------------------------------------------------ stages
  private toSelect(): void {
    this.match = null; this.decided = null; this.lastResult = undefined;
    // The host is always seat 0.
    if (!this.players[0] && this.players[1]) { this.players = [this.players[1], null]; this.score = [0, 0]; }
    for (const p of this.players) if (p) { p.ready = false; p.rematch = false; }
    this.stage = this.players[0] && this.players[1] ? 'select' : 'waiting';
  }
  command(m: Member, c: C2S, now: number): void {
    const i = this.indexOf(m);
    if (i === null) return;
    const p = this.players[i]!;
    this.activeAt = now;
    const choosing = this.stage === 'waiting' || this.stage === 'select';
    switch (c.k) {
      case 'configure': {
        if (i !== 0 || !choosing) return;
        if (CLASS_ORDER.includes(c.weightClass as WeightClass)) this.weightClass = c.weightClass as WeightClass;
        if (c.rounds === 1 || c.rounds === 3 || c.rounds === 5) this.rounds = c.rounds;
        if (typeof c.roundSeconds === 'number' && Number.isFinite(c.roundSeconds)) this.roundSeconds = Math.round(Math.min(300, Math.max(this.o.minRoundSeconds, c.roundSeconds)));
        if (typeof c.striking === 'boolean') this.striking = c.striking;
        for (const q of this.players) if (q) { q.ready = false; if (q.fighter >= 0 && ROSTER[q.fighter].weightClass !== this.weightClass) q.fighter = -1; }
        break;
      }
      case 'pick':
        if (!choosing || p.ready) return;
        if (c.custom !== undefined) {
          if (p.fighter >= 0 && ROSTER[p.fighter].code === c.custom) break;
          const d = readCustom(c.custom, this.weightClass); if (typeof d === 'string') { m.send({ k: 'refused', why: d }); return; }
          const at = takeSlot(d); if (at < 0) return;
          this.slots.add(at); p.fighter = at; break;
        }
        // The numbers behind the fighters of the game belong to whoever they were given to.
        if (!Number.isInteger(c.fighter) || c.fighter < 0 || c.fighter >= PROS || ROSTER[c.fighter].weightClass !== this.weightClass) return;
        p.fighter = c.fighter; break;
      case 'ready':
        if (this.stage === 'confirm' && c.on !== true) { this.toSelect(); break; }
        if (!choosing && this.stage !== 'confirm') return;
        if (c.on === true && p.fighter < 0) return;
        p.ready = c.on === true;
        if (this.stage !== 'waiting' && this.players[0]?.ready && this.players[1]?.ready) {
          if (this.stage === 'select') { this.stage = 'confirm'; for (const q of this.players) q!.ready = false; } else this.start(now);
        }
        break;
      case 'rematch':
        // Players see the end before the server closes the fight, by up to their round trip. A quick click must count.
        if (!(this.stage === 'results' || this.match?.state.finish) || !this.players[1 - i]) return;
        p.rematch = true;
        if (this.match?.ended) this.match.conclude(now);
        else if (!this.match && this.players[0]!.rematch && this.players[1]!.rematch) this.start(now);
        break;
      case 'select':
        if (this.match?.ended) this.match.conclude(now);
        if (this.stage === 'results' || this.stage === 'confirm') this.toSelect(); else return; break;
      case 'forfeit': if (this.stage === 'fighting') this.match?.forfeit(i, now); return;
      case 'resync': if (this.match && c.tag === this.match.tag) { this.tell(i, { k: 'snap', tag: this.match.tag, snap: this.match.snapshot() }); this.match.acknowledge(i); } return;
      default: return;
    }
    this.tidy(); this.broadcast();
  }

  private start(now: number): void {
    const [a, b] = this.players as [Player, Player];
    const config: MatchConfig = { seed: this.o.random32(), weightClass: this.weightClass, fighters: [a.fighter, b.fighter], rounds: this.rounds, roundSeconds: this.roundSeconds, intro: this.o.intro, striking: this.striking };
    this.tag = (this.tag + 1) & 0xff; this.matchCount++;
    for (const p of [a, b]) { p.ready = false; p.rematch = false; }
    this.lastResult = undefined; this.decided = null; this.stage = 'fighting';
    this.match = new MatchHost(config, this.tag, {
      send: (i, bytes) => this.players[i]?.member?.sendFast(bytes),
      random32: this.o.random32,
      onEnd: (s, at) => this.finish(s, at),
    }, now, this.o.timing);
    this.broadcast();
    for (const i of [0, 1] as const) { if (this.players[i]!.member) this.sendMatch(i, this.match); else this.match.detach(i, now); }
  }
  private sendMatch(i: 0 | 1, m: MatchHost): void {
    this.tell(i, { k: 'match', id: `${this.code}-${this.matchCount}`, tag: m.tag, you: i, config: m.config, snap: m.snapshot(), customs: m.config.fighters.map((f) => ROSTER[f]?.code ?? null) as [string | null, string | null] });
  }
  private finish(s: MatchState, now: number): void {
    // Hitting the safety limit without a result is a draw.
    if (!s.finish) { s.finish = Finish.Draw; s.winner = -1; }
    s.phase = MatchPhase.Over;
    const { finish, winner } = s;
    if (winner === 0 || winner === 1) this.score[winner]++;
    this.matchesPlayed++;
    // Whatever the last packets did, both players leave the fight from exactly this state.
    for (const i of [0, 1] as const) this.tell(i, { k: 'snap', tag: this.match!.tag, snap: this.match!.snapshot() });
    this.decided = this.match; this.match = null; this.stage = 'results';
    this.lastResult = { finish, winner, round: s.round, clock: s.clock };
    this.broadcast();
    if (this.players[0]?.rematch && this.players[1]?.rematch) this.start(now);
  }

  /** The simulation threw. Nobody wins; the room survives. */
  abort(): void { if (!this.match) { this.closed = true; return; } this.toSelect(); this.broadcast(); }

  // ------------------------------------------------------------ traffic
  onInput(m: Member, p: InputPacket, now: number): void {
    const i = this.indexOf(m);
    if (i === null || !this.match) return;
    this.match.onInput(i, p, now);
    if (this.match.needsSnapshot(i)) { this.match.acknowledge(i); this.tell(i, { k: 'snap', tag: this.match.tag, snap: this.match.snapshot() }); }
  }
  onAlive(m: Member, now: number): void { const i = this.indexOf(m); if (i !== null) this.match?.onAlive(i, now); }
  private tell(i: 0 | 1, m: S2C): void { this.players[i]?.member?.send(m); }
  view(you: 0 | 1): WireView {
    const p = (x: Player | null): LobbyPlayer | null => x && { name: x.name, connected: !!x.member, fighter: x.fighter, ready: x.ready, rematch: x.rematch, ping: Math.round(x.member?.ping ?? 0), ...(x.fighter >= PROS ? { custom: ROSTER[x.fighter].code } : {}) };
    return { code: this.code, you, players: [p(this.players[0]), p(this.players[1])], weightClass: this.weightClass, rounds: this.rounds, roundSeconds: this.roundSeconds, striking: this.striking, stage: this.stage, score: this.score, lastResult: this.lastResult };
  }
  broadcast(): void { for (const i of [0, 1] as const) if (this.players[i]?.member) this.tell(i, { k: 'view', view: this.view(i) }); }

  update(now: number): void {
    if (this.match) { this.match.update(now); if (!this.match) this.activeAt = now; }
    if (this.stage === 'fighting') { this.activeAt = now; return; }
    for (const i of [0, 1] as const) {
      const p = this.players[i];
      if (p && !p.member && now - p.goneAt > (this.stage === 'waiting' ? this.o.waitHoldMs : this.o.seatHoldMs)) { this.remove(i, now); if (this.closed) return; }
    }
    // A friend may take a while to find the link. The room stays open as long as somebody sits in it.
    if (now - this.activeAt > (this.stage === 'waiting' && this.players[0]?.member ? this.o.waitIdleMs : this.o.idleMs)) {
      for (const i of [0, 1] as const) { const m = this.players[i]?.member; if (m) { m.send({ k: 'error', code: 'kicked-idle' }); m.release(); } }
      this.closed = true; return;
    }
    // Keeps the pings on the lobby screen alive.
    if (now - this.viewAt > 2000) { this.viewAt = now; this.broadcast(); }
  }
  nextDue(now: number): number { return this.match ? this.match.nextDue(now) : now + 250; }
}
