/**
 * What the CPU has worked out about the man in front of it. Fed only by `Sight`s, which are late, and by what its own body feels: whether
 * its strikes landed, whether it got hit. Every fact is a pair of counters, one that forgets within a handful of events and one that
 * remembers a round or two. The quick one lets him change his game; the slow one is why the CPU is wrong for a while when he does.
 */
import type { FighterState, MatchState } from '../../shared/state';
import { ActionKind, HitResult, Mode, Move, Phase, StrikeId as S, Weapon, Zone } from '../../shared/ids';
import { clamp, clamp01, hypot2, rightX, rightZ } from '../../shared/math';
import { STRIKES, isKick } from '../combat/strikes';
import { fenceDistance } from '../cage';
import type { Sight } from './senses';

/** Everything he can come with, sorted by what stops it. */
export enum Kind { Jab, Straight, Hook, Upper, Over, BodyPunch, Low, BodyKick, HeadKick, Teep, Elbow, Knee, Shot, Clinch, COUNT }
const K = Kind.COUNT;
/** Kind of every strike, from the strike table alone. */
export const KIND: readonly Kind[] = STRIKES.map((d) => {
  if (d.zone === Zone.Legs) return Kind.Low;
  if (d.weapon === Weapon.Knee) return Kind.Knee; if (d.weapon === Weapon.Elbow) return Kind.Elbow;
  if (isKick(d)) return d.zone === Zone.Head ? Kind.HeadKick : d.weapon === Weapon.Foot ? Kind.Teep : Kind.BodyKick;
  if (d.zone === Zone.Body) return Kind.BodyPunch;
  if (d.id === S.Jab) return Kind.Jab;
  return d.arcUp >= 0.3 ? Kind.Upper : d.arcUp <= -0.3 ? Kind.Over : d.arcSide > 0.2 ? Kind.Hook : Kind.Straight;
});
const LEGS = [Kind.Low, Kind.BodyKick, Kind.HeadKick, Kind.Teep, Kind.Knee], HANDS = [Kind.Jab, Kind.Straight, Kind.Hook, Kind.Upper, Kind.Over, Kind.Elbow], LEVEL = [Kind.BodyPunch, Kind.Shot, Kind.Clinch, Kind.Upper];
/** 0..1 how much the first half of one looks like the other: a low kick and a head kick leave the floor the same way, a jab and a shot do not. */
export function alike(a: Kind, b: Kind): number {
  if (a === b) return 1; const both = (l: readonly Kind[]): boolean => l.includes(a) && l.includes(b), pair = (p: Kind, q: Kind): boolean => (a === p && b === q) || (a === q && b === p);
  return pair(Kind.Straight, Kind.Over) || both([Kind.Low, Kind.BodyKick, Kind.HeadKick]) ? 0.95 : both(LEVEL) ? 0.8 : both(LEGS) ? 0.7 : both(HANDS) ? 0.6 : pair(Kind.Straight, Kind.Low) || pair(Kind.Over, Kind.Low) || pair(Kind.Straight, Kind.HeadKick) ? 0.5 : 0.3;
}

const BODY = [Kind.BodyPunch, Kind.BodyKick, Kind.Teep, Kind.Knee], LOW = [Kind.Low], HEAD = [Kind.Jab, Kind.Straight, Kind.Hook, Kind.Upper, Kind.Over, Kind.HeadKick, Kind.Elbow];

/** Rows of the table: what he did just before, by kind, then the situations. */
const OPEN = K, HIT = K + 1, MISSED = K + 2, FENCED = K + 3, TIRED = K + 4, BELL = K + 5, ROWS = K + 6;
/** Columns: what came next, and last "nothing did". */
const COLS = K + 1, NONE = K;
/** Ticks after a strike should have landed in which the next one still belongs to it. */
const CHAIN = 34;
const GROUND_ROWS = 2;

/** Everything learned, as plain numbers. Keep it, hand it to `createCpu` next time. */
export interface Learned { v: 1; n: number[] }

export class Opponent {
  private readonly slow = new Float64Array(ROWS * COLS); private readonly slowN = new Float64Array(ROWS);
  private readonly fast = new Float64Array(ROWS * COLS); private readonly fastN = new Float64Array(ROWS);
  /** Ticks from the start of one to the start of the next. */
  private readonly lag = new Float64Array(K * K);
  /** Per kind: startup he shows, distance he starts from, and how much that varies. */
  private readonly startup = new Float64Array(K).fill(22); private readonly from = new Float64Array(K).fill(1.25); private readonly fromD = new Float64Array(K).fill(0.2);
  /** Breather between attacks, ticks, and its spread. */
  private readonly beat = new Float64Array([110, 60]);
  /** circle (his right +), press (+) or back off (-), hands high, hands low, ducks when shot at, retreats when shot at, pulls his strikes, bites on feints. */
  private readonly ways = new Float64Array(8);
  /** How the CPU's own kinds have done against him, tries and worth. */
  private readonly mineN = new Float64Array(K); private readonly mine = new Float64Array(K);
  /** On the floor and tied up: his moves by role (0 on top), and how the CPU's own moves have done. */
  private readonly moves = new Float64Array(GROUND_ROWS * Move.COUNT); private readonly myMove = new Float64Array(Move.COUNT); private readonly myMoveN = new Float64Array(Move.COUNT);
  private readonly subs = new Float64Array(16);
  /** Rounds his corner has had to talk about it. */
  private readonly briefed = new Float64Array(1);

  /** Chance of each kind as the next thing, now. Filled by `predict`. */
  readonly p = new Float64Array(COLS);
  /** The likeliest one, and how likely. */
  top: Kind = Kind.Jab; topP = 0;
  /** He is inside a combination, and `top` is what should follow. */
  chain = false;
  /** What `top` and `topP` were just before the strike noticed on this tick. */
  wasTop: Kind = Kind.Jab; wasP = 0;
  /** Absolute ticks of his last attack: when it began and when it lands. */
  began = -999; lands = -999; private last = -1; private pending = false; private lastStrike = 0; private live = false;
  private hitHim = -999; private missT = -999; private round = 0; private roundT = 0; private firstOfRound = false; private rang = 0;
  private myT = -1; private myShot = -999; private feinted = -999; private bit = false; private wasStriking = 0;
  private gMove = 0; private gMover = -1; private gMine = 0; private gPos = 0; private sub = 0; private td = [0, 0];

  /** `learn` 0..1: how fast this level puts two and two together. */
  constructor(private readonly who: 0 | 1, private readonly learn: number, from?: Learned | null) { if (from) this.recall(from); }

  // ---------------------------------------------------------------------------------------------- memory
  private get tables(): Float64Array[] { return [this.slow, this.slowN, this.lag, this.startup, this.from, this.fromD, this.beat, this.ways, this.mineN, this.mine, this.moves, this.myMove, this.myMoveN, this.subs]; }
  remember(): Learned { const n: number[] = []; for (const t of this.tables) for (const v of t) n.push(Math.round(v * 1e4) / 1e4); return { v: 1, n }; }
  /** Half of it comes back: he will not be exactly the same man, and neither was the night. */
  private recall(l: Learned): void {
    let size = 0; for (const t of this.tables) size += t.length;
    if (l.v !== 1 || !Array.isArray(l.n) || l.n.length !== size || !l.n.every((v) => Number.isFinite(v))) return;
    let i = 0; for (const t of this.tables) { const count = t === this.slow || t === this.slowN || t === this.mineN || t === this.mine || t === this.moves || t === this.myMove || t === this.myMoveN || t === this.subs || t === this.ways; for (let k = 0; k < t.length; k++) t[k] = l.n[i++] * (count ? 0.5 : 1); }
  }
  /** A minute on the stool: somebody who watched the whole round says it out loud. */
  corner(): void { this.briefed[0]++; }

  // ---------------------------------------------------------------------------------------------- watching
  /** Once a tick. Returns the strike just noticed, or 0. */
  observe(s: MatchState, v: Sight): number {
    const me = s.fighters[this.who], now = s.tick; let news = 0;
    if (s.round !== this.round) { this.round = s.round; this.rang = now; this.firstOfRound = true; this.last = -1; this.pending = false; this.chain = false; }
    this.roundT = now - this.rang;
    this.floor(s, v);
    if (v.tick < this.rang) return 0;
    // --- a strike or a shot I had not seen before
    const act = v.kind === ActionKind.Strike || v.kind === ActionKind.Shoot || v.kind === ActionKind.TieUp, start = v.tick - v.t;
    if (act && v.pos === 0 && v.mode === Mode.Standing && (Math.abs(start - this.began) >= 4 || !this.live)) {
      const kind = v.kind === ActionKind.Shoot ? Kind.Shot : v.kind === ActionKind.TieUp ? Kind.Clinch : KIND[v.strike];
      this.wasTop = this.top; this.wasP = this.topP;
      this.note(kind, start, start + v.startup, v, me); this.live = true; this.lastStrike = v.strike; news = v.kind === ActionKind.Strike ? v.strike : 0;
    } else if (!act) {
      // Gone before it got anywhere: he was only showing it.
      if (this.live && this.wasStriking === Phase.Startup && v.tick < this.lands && v.mode === Mode.Standing && v.kind === ActionKind.None) this.sway(6, 1, 0.25); else if (this.live) this.sway(6, 0, 0.12);
      this.live = false;
    }
    this.wasStriking = act ? v.phase : 0;
    if (act && v.phase === Phase.Recovery && (v.resolved === 0 || v.resolved >= HitResult.Checked)) this.missT = v.tick;
    // --- the combination ended with nothing behind it
    if (this.pending && now - this.lands > CHAIN + 14) { this.pending = false; this.add(this.last, NONE); }
    this.feel(me, v, now);
    if (now % 6 === this.who) this.habits(me, v);
    this.predict(now, v, me);
    return news;
  }
  private add(row: number, col: number): void {
    const r = row * COLS; this.fastN[row] = this.fastN[row] * 0.8 + 1; this.slowN[row] = this.slowN[row] * 0.955 + 1;
    for (let c = 0; c < COLS; c++) { this.fast[r + c] = this.fast[r + c] * 0.8 + (c === col ? 1 : 0); this.slow[r + c] = this.slow[r + c] * 0.955 + (c === col ? 1 : 0); }
  }
  private sway(i: number, to: number, rate: number): void { this.ways[i] += (to - this.ways[i]) * rate; }
  private note(kind: Kind, start: number, lands: number, v: Sight, me: FighterState): void {
    const tied = this.last >= 0 && start - this.lands < CHAIN && start > this.began, d = hypot2(v.x - me.x, v.z - me.z);
    this.startup[kind] += (lands - start - this.startup[kind]) * 0.3;
    // What he would have said a moment ago, had he been asked what comes after the last one.
    if (tied) { const w = this.trust(this.last); let b = 0; for (let c = 1; c < K; c++) if (this.share(this.last, c) > this.share(this.last, b)) b = c; this.wasTop = b; this.wasP = w * this.share(this.last, b); }
    if (tied) { this.add(this.last, kind); const l = this.last * K + kind, g = start - this.began; this.lag[l] = this.lag[l] ? this.lag[l] + (g - this.lag[l]) * 0.35 : g; }
    else {
      this.add(OPEN, kind);
      const e = Math.abs(d - this.from[kind]); this.from[kind] += (d - this.from[kind]) * 0.3; this.fromD[kind] += (e - this.fromD[kind]) * 0.25;
      if (this.last >= 0 && start - this.lands < 420) { const g = start - this.lands, x = Math.abs(g - this.beat[0]); this.beat[0] += (g - this.beat[0]) * 0.2; this.beat[1] += (x - this.beat[1]) * 0.2; }
      if (start - this.hitHim < 60) this.add(HIT, kind); if (start - this.missT < 70) this.add(MISSED, kind);
      if (fenceDistance(v.x, v.z).dist < 0.9) this.add(FENCED, kind); if (v.tired > 0) this.add(TIRED, kind);
      if (this.firstOfRound) { this.firstOfRound = false; if (this.roundT < 600) { this.add(BELL, kind); this.add(BELL, kind); } }
    }
    this.last = kind; this.began = start; this.lands = lands; this.pending = true;
  }
  /** What my own fists tell me. */
  private feel(me: FighterState, v: Sight, now: number): void {
    const a = me.action;
    if (a.kind === ActionKind.Strike) {
      if (a.t <= 1) { this.myT = -1; this.myShot = now; }
      if (a.resolved >= 0 && this.myT !== 1) {
        this.myT = 1; const r = a.resolved, k = KIND[a.strike], won = r === HitResult.Clean ? 1 : r === HitResult.Partial ? 0.65 : r === HitResult.Blocked ? 0.12 : r === HitResult.Miss ? 0.05 : -0.35;
        if (won > 0.5) this.hitHim = now; this.pay(k, won);
      }
    }
    // Did he flinch at something that was not coming?
    if (now - this.feinted < 34) { if (v.tick > this.feinted + 4 && !this.bit && (v.guard || v.headMove || v.kind === ActionKind.CheckKick || v.kind === ActionKind.Sprawl)) { this.bit = true; this.sway(7, 1, 0.3); } } else if (this.feinted > 0) { if (!this.bit) this.sway(7, 0, 0.3); this.feinted = -999; }
  }
  private pay(k: Kind, won: number): void { this.mineN[k] = this.mineN[k] * 0.93 + 1; this.mine[k] = this.mine[k] * 0.93 + won; }
  feint(now: number): void { this.feinted = now; this.bit = false; }
  private habits(me: FighterState, v: Sight): void {
    if (v.mode !== Mode.Standing || v.pos) return;
    const dx = v.x - me.x, dz = v.z - me.z, d = hypot2(dx, dz) || 1; if (d > 2.6) return;
    const side = v.vx * rightX(v.yaw) + v.vz * rightZ(v.yaw), away = (v.vx * dx + v.vz * dz) / d;
    this.sway(0, side > 0.25 ? 1 : side < -0.25 ? -1 : 0, 0.012); this.sway(1, away < -0.3 ? 1 : away > 0.3 ? -1 : 0, 0.015);
    if (d < 1.75 && v.kind !== ActionKind.Strike) { this.sway(2, v.guard === 1 ? 1 : 0, 0.02); this.sway(3, v.guard === 2 ? 1 : 0, 0.02); }
    if (v.tick > this.myShot + 5 && v.tick < this.myShot + 36) { this.sway(4, v.hy < -0.2 ? 1 : 0, 0.05); this.sway(5, away > 0.45 ? 1 : 0, 0.05); }
  }
  private floor(s: MatchState, v: Sight): void {
    const me = s.fighters[this.who], g = s.grapple;
    // My own shots: I know whether he went down.
    const t = me.stats.tdAttempts, l = me.stats.tdLanded; if (l > this.td[1]) this.pay(Kind.Shot, 1.6); else if (t > this.td[0]) this.pay(Kind.Shot, -0.2); this.td[0] = t; this.td[1] = l;
    if (g.pos && g.move && g.mover === this.who) { this.gMine = g.move; this.gPos = g.success; } else if (this.gMine) { const k = this.gMine; this.gMine = 0; this.myMoveN[k] = this.myMoveN[k] * 0.9 + 1; this.myMove[k] = this.myMove[k] * 0.9 + (this.gPos >= 1 ? 1 : 0); }
    if (!v.pos) { this.gMove = 0; this.gMover = -1; this.sub = 0; return; }
    if (v.move && v.mover !== this.who && (v.move !== this.gMove || this.gMover !== v.mover)) { const r = (g.top === this.who ? 1 : 0) * Move.COUNT; for (let i = 0; i < Move.COUNT; i++) this.moves[r + i] *= 0.88; this.moves[r + v.move]++; }
    this.gMove = v.move; this.gMover = v.mover;
    if (v.sub && v.sub !== this.sub && g.sub.attacker === 1 - this.who) { for (let i = 0; i < this.subs.length; i++) this.subs[i] *= 0.85; this.subs[v.sub]++; } this.sub = v.sub;
  }

  // ---------------------------------------------------------------------------------------------- expecting
  /** Events before a row is believed. A good eye needs three, a slow one ten; after a talk in the corner, fewer. */
  private get doubt(): number { return (1.6 + 7 * (1 - this.learn)) / (1 + 0.35 * Math.min(3, this.briefed[0])); }
  private trust(row: number): number { return this.slowN[row] / (this.slowN[row] + this.doubt); }
  private share(row: number, col: number): number { const f = this.fastN[row], w = 0.6 * (f / (f + 0.8)), i = row * COLS + col; return w * (f ? this.fast[i] / f : 0) + (1 - w) * (this.slowN[row] ? this.slow[i] / this.slowN[row] : 0); }
  private predict(now: number, v: Sight, me: FighterState): void {
    const p = this.p; this.chain = this.pending && this.last >= 0 && now - this.lands < CHAIN - 6;
    const base = this.chain ? this.last : OPEN, t = this.trust(base);
    const f = this.fastN[base], m = this.slowN[base], w = 0.6 * (f / (f + 0.8)), r = base * COLS, fast = this.fast, slow = this.slow; // share(), once per tick for a whole row
    for (let c = 0; c < COLS; c++) p[c] = t * (w * (f ? fast[r + c] / f : 0) + (1 - w) * (m ? slow[r + c] / m : 0));
    if (!this.chain) {
      const mix = (row: number, k: number): void => { const w = Math.max(0, this.trust(row) - 0.25) * k; if (w > 0) for (let c = 0; c < COLS; c++) p[c] = p[c] * (1 - w) + w * this.share(row, c); };
      if (this.roundT < 600 && this.firstOfRound) mix(BELL, 1.25); if (now - this.hitHim < 60) mix(HIT, 0.7); if (now - this.missT < 60) mix(MISSED, 0.6); if (fenceDistance(v.x, v.z).dist < 0.9) mix(FENCED, 0.6); if (v.tired > 0) mix(TIRED, 0.5);
    }
    void me; this.top = Kind.Jab; for (let c = 1; c < K; c++) if (p[c] > p[this.top]) this.top = c; this.topP = p[this.top];
  }
  /** 0..1 how far this CPU would bet on something that comes with chance `p`. Nobody bets on one in three. */
  bet(p: number): number { return clamp01((p - 0.34) / 0.38) * (0.35 + 0.65 * this.learn) * (this.learn > 0 ? 1 : 0); }
  /** How sure it is of `top`. Somebody who keeps pulling his strikes is believed less. */
  get sure(): number { return this.bet(this.topP) * (1 - 0.5 * this.ways[6]); }
  get wasSure(): number { return this.bet(this.wasP) * (1 - 0.5 * this.ways[6]); }
  /** 0..1: whatever it is, it goes where this kind goes. Three different ways to the ribs are still the ribs. Heads are aimed at by everybody, so that takes more. */
  height(k: Kind): number {
    const g = BODY.includes(k) ? BODY : k === Kind.Low ? LOW : k === Kind.Shot || k === Kind.Clinch ? null : HEAD; if (!g) return 0;
    let v = 0; for (const c of g) v += this.share(OPEN, c); const t = this.trust(OPEN);
    return clamp01((v * t - (g === HEAD ? 0.62 : 0.34)) / 0.3) * (0.35 + 0.65 * this.learn);
  }
  /** 0/1: he has thrown the last one of his combination, if he does what he does. */
  get over(): boolean { return this.chain && this.p[NONE] > 0.5 && this.p[NONE] > this.topP; }
  get lastKind(): Kind { return this.last; }
  /** When the next strike of the combination should start and land. */
  nextStart(): number { const l = this.lag[this.last * K + this.top]; return this.began + (l || 26); }
  nextLands(): number { return this.nextStart() + this.startup[this.top]; }
  startupOf(k: Kind): number { return this.startup[k]; }
  /** How far away he usually is when he starts this. */
  fromOf(k: Kind): number { return this.from[k]; }
  /** 0..1: about now is when he goes. From where he stands, and from how long he usually waits. */
  due(now: number, dist: number, closing: number): number {
    const far = Math.abs(dist - this.from[this.top]), near = far < 0.1 + 1.3 * this.fromD[this.top] ? 1 : dist < this.from[this.top] ? 0.6 : 0;
    const w = now - this.lands, early = this.beat[0] - 1.3 * this.beat[1] - 6, late = this.beat[0] + 2 * this.beat[1] + 20, time = w < early ? 0.1 : w < late ? 1 : 0.5;
    return near * time * (closing > 0.35 ? 1 : 0.55);
  }
  /** Ticks he usually still takes before he goes again. */
  breather(now: number): number { return this.beat[0] - 0.6 * this.beat[1] - (now - this.lands); }
  /** 0/1: his breather is nearly over, by his own clock, and he has not gone yet. Starting something now is swinging into the middle of his. */
  loaded(now: number, need: number): boolean { return this.breather(now) < need && now - this.lands < this.beat[0] + 2 * this.beat[1] + 40; }
  /** Width of the moment in which he goes, ticks: a metronome is easier to time than a man who waits. */
  get window(): number { return clamp(14 + 2.4 * this.beat[1], 16, 130); }
  shots(): number { return this.trust(OPEN) * this.share(OPEN, Kind.Shot); }
  get attacks(): number { return this.slowN[OPEN]; }

  // ---------------------------------------------------------------------------------------------- where he is open
  /** What a kind of attack is worth against this man, about 0.4..2.5, 1 = nothing known. */
  worth(k: Kind): number {
    let n = 0, w = 0; for (let i = 0; i < K; i++) if (i !== Kind.Shot) { n += this.mineN[i]; w += this.mine[i]; } const all = (w + 1.5 * 0.35) / (n + 1.5), prior = k === Kind.Shot ? 0.6 : all;
    return clamp(1 + 2.4 * this.learn * ((this.mine[k] + 2.5 * prior) / (this.mineN[k] + 2.5) - prior), 0.35, k === Kind.Shot || k === Kind.Clinch ? 1.6 : 2.6); // he knows by himself that he can wrestle
  }
  get circling(): number { return this.ways[0]; } get pressing(): number { return this.ways[1]; }
  get handsHigh(): number { return this.ways[2]; } get handsLow(): number { return this.ways[3]; }
  get ducks(): number { return this.ways[4]; } get retreats(): number { return this.ways[5]; }
  get fakes(): number { return this.ways[6]; } get bites(): number { return this.ways[7]; }

  // ---------------------------------------------------------------------------------------------- the floor
  /** Of the moves he could make here, the one he makes and how surely. `can` are Move ids. */
  expectMove(imOnTop: boolean, can: readonly number[]): { move: number; sure: number } {
    const r = (imOnTop ? 1 : 0) * Move.COUNT; let best = 0, n = 0, m = 0; for (const c of can) { const v = this.moves[r + c]; n += v; if (v > best) { best = v; m = c; } }
    return { move: m, sure: n > 0 ? this.bet((best / n) * (n / (n + this.doubt * 0.8))) : 0 };
  }
  expectSub(id: number): number { let n = 0; for (const v of this.subs) n += v; return n > 0 ? this.bet(((this.subs[id] ?? 0) / n) * (n / (n + this.doubt * 0.6))) : 0; }
  /** What one of my own moves has been worth on him, 0.6..1.5. */
  moveWorth(id: number): number { return 1 + this.learn * clamp((this.myMove[id] + 0.8) / (this.myMoveN[id] + 2) - 0.4, -0.4, 0.5); }
  /** For the summary: opener share by kind, believed. */
  opener(k: Kind): number { return this.trust(OPEN) * this.share(OPEN, k); }
  follower(a: Kind, b: Kind): number { return this.trust(a) * this.share(a, b); }
}

// ================================================================================================ in words, for his corner
/** One thing the CPU has worked out about the person it is fighting. */
export interface Insight {
  /** What he does too often, or 'forward' | 'circle' | 'shell'. */
  habit: string;
  /** 0..1 how sure it is. Above 0.5 it acts on it all the time: worth a word between rounds. */
  sure: number;
  /** What a corner man would tell the person. */
  text: string;
}
const TOLD: Partial<Record<Kind, [string, string]>> = {
  [Kind.Low]: ['lowKick', 'He is waiting for your low kick. Show it, then throw the right hand or shoot.'],
  [Kind.Jab]: ['jab', 'He has your jab timed. Double it up, or start with something else.'],
  [Kind.Straight]: ['cross', 'He knows the right hand is coming. Feint it and hook round the side.'],
  [Kind.Hook]: ['hook', 'He sees the hook every time. Go straight down the middle, or to the body.'],
  [Kind.Over]: ['overhand', 'He is stepping out of the overhand. Hide it behind the jab.'],
  [Kind.Upper]: ['uppercut', 'He leans back from the uppercut. Follow it with something long.'],
  [Kind.HeadKick]: ['headKick', 'He has his hand up for the head kick. Same leg, lower.'],
  [Kind.BodyKick]: ['bodyKick', 'He is waiting to catch that kick. Low, or up top.'],
  [Kind.BodyPunch]: ['body', 'His hands are down by his ribs. Now go to the head.'],
  [Kind.Teep]: ['teep', 'He is catching the front kick. Leave it for a round.'],
  [Kind.Elbow]: ['elbow', 'He expects the elbow in close. Hit the body there instead.'],
  [Kind.Knee]: ['knee', 'He expects the knee. Uppercut from there, or step off.'],
  [Kind.Shot]: ['shot', 'His hips are gone before you shoot. Hit him first, then change levels.'],
  [Kind.Clinch]: ['clinch', 'He hits you every time you reach for him. Punch your way in.'],
};
/** Best known first, at most three. Pure: asking changes nothing. */
export function insights(o: Opponent): Insight[] {
  const out: Insight[] = [], add = (sure: number, t: [string, string]): void => { if (sure > 0.25) out.push({ habit: t[0], sure, text: t[1] }); };
  for (let k = 0; k < K; k++) { const t = TOLD[k as Kind]; if (t) add(o.bet(o.opener(k)), t); }
  let best = 0, a = 0, b = 0; for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) { const v = o.follower(i, j); if (v > best) { best = v; a = i; b = j; } }
  if (TOLD[a as Kind] && TOLD[b as Kind]) add(o.bet(best) * 0.9, [`${TOLD[a as Kind]![0]}>${TOLD[b as Kind]![0]}`, 'He knows what comes second. Change how the combination ends.']);
  add(clamp01(o.pressing * 1.6 - 0.25), ['forward', 'He is hitting you as you walk in. Stop short, make him miss, then go.']);
  add(clamp01(Math.abs(o.circling) * 1.6 - 0.35), ['circle', 'You always go the same way round and he is throwing at where you will be. Go back the other way.']);
  add(clamp01(o.handsHigh * 2 - 1.1), ['shell', 'He is going round your guard to the body and the legs. Move your feet, do not just cover.']);
  return out.sort((x, y) => y.sure - x.sure).slice(0, 3);
}
