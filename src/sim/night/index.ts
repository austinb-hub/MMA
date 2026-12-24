/**
 * OWNER: Arena. What the building remembers of the night: every mark on the canvas, how excited the crowd is, how wet
 * the men are. Cosmetic, so it is kept out of MatchState, but both screens must show the same, so it is worked out like
 * the fight itself: a pure function of the confirmed ticks and the match seed. The server keeps one too and sends it to
 * a player who comes back. Never step it with predicted ticks.
 *
 * Blood needs about half a second to fall, so a mark carries the tick it lands on. That is later than the confirmation
 * of the blow that caused it, and so it appears on the same tick on both screens.
 */
import type { FighterState, MatchState, SimEvent } from '../../shared/state';
import { HitResult, MatchPhase, Mode, Pos, Region, Spot } from '../../shared/ids';
import { CAGE_APOTHEM } from '../../shared/constants';
import { TAU, clamp, clamp01, datan2, dcos, dsin, lerp } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { isDown, strikePoint, vec3 } from '../combat/body';
import { HEADS, isRear } from '../grapple/graph';
import { isGround } from '../match/referee';
import { BREAK, GLOVE_OUT, INTRO } from '../match/timing';
import { fenceDistance } from '../cage';
import { In, Out } from './bytes';
import { Wear } from './wear';

export { Wear } from './wear';
export { In, Out } from './bytes';

/** Drip: a drop or two. Spray: flung by a blow, a fan of specks along `angle`. Pool: under a man who lies bleeding. Smear: dragged. Print: a bare foot. Sweat: where a man lay. Crease: the canvas pulled by a fall. */
export enum Mark { Drip = 1, Spray, Pool, Smear, Print, Sweat, Crease }
/** Parts of a body that lie in what is on the floor. */
export enum Part { Head = 0, Back, Hips, KneeL, KneeR, FootL, FootR, COUNT }
export enum Cheer { None = 0, Ooh, Roar, Chant, Boo }

/** How freely each place bleeds once it is open. */
const FREE: readonly number[] = (() => { const t: number[] = new Array(Spot.COUNT).fill(0.2); t[Spot.Nose] = 1; t[Spot.LeftEye] = t[Spot.RightEye] = t[Spot.Forehead] = 0.9; t[Spot.Mouth] = 0.6; t[Spot.LeftCheek] = t[Spot.RightCheek] = 0.5; return t; })();
/** What one wound gives. The runs drawn on the skin use the same rule. */
export const bleedWeight = (f: FighterState, spot: number): number => f.cuts[spot] * FREE[spot] * (0.25 + f.body.bleed);
export const flow = (f: FighterState): number => { let q = 0; for (let i = 0; i < Spot.COUNT; i++) q += bleedWeight(f, i); return q < 1.6 ? q : 1.6; };

/** Nothing lands sooner than this after its cause: at 250 ms of network it is confirmed by then. */
export const LEAST_FALL = 24;
export const MAX_MARKS = 1800;
/** Kept free for what matters late in the night. */
const RESERVE = 300;
/** Wet blood on a grid, so that whatever passes over it can carry it along. */
const CELL = 0.15, N = 64, HALF = (N * CELL) / 2;
const cellOf = (x: number, z: number): number => { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
const hash = (a: number, b: number, c: number): number => { let t = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) + Math.imul(c + 1, 0x27d4eb2f)) | 0; t ^= t >>> 15; t = Math.imul(t, 0x2c1b3c6d); t ^= t >>> 12; t = Math.imul(t, 0x297a2d39); return ((t ^ (t >>> 15)) >>> 0) / 4294967296; };
/** Drops never leave the cage: beyond the fence nobody sees them. */
const REACH = CAGE_APOTHEM - 0.05;

interface Trail { x: number; z: number; load: number; mark: number; sx: number; sz: number; on: number }
const trail = (): Trail => ({ x: 0, z: 0, load: 0, mark: 65535, sx: 0, sz: 0, on: 0 });
const P = vec3();

export class Night {
  /** Bumped by `load`: whatever was drawn from this log must be drawn again from the start. */ generation = 0;
  // ---- the marks, in millimetres, sixteenths of a degree are nobody's business: 256 steps to a turn
  count = 0;
  readonly kind = new Uint8Array(MAX_MARKS); /** Tick it lands (or was last fed). */ readonly tick = new Uint32Array(MAX_MARKS);
  readonly x = new Int16Array(MAX_MARKS); readonly z = new Int16Array(MAX_MARKS); readonly angle = new Uint8Array(MAX_MARKS);
  readonly length = new Uint16Array(MAX_MARKS); readonly width = new Uint16Array(MAX_MARKS); /** 0..255 how much there is. */ readonly amount = new Uint8Array(MAX_MARKS);
  /** Shape of this one. */ readonly seed = new Uint8Array(MAX_MARKS); /** Goes up whenever the mark has grown. */ readonly rev = new Uint8Array(MAX_MARKS);
  // ---- the men
  /** 0..1, only ever rises: the most each man has sweated so far. */ readonly sweat = [0, 0];
  /** 0..1 blood picked up from the canvas, by Part. */ readonly soak: number[][] = [new Array(Part.COUNT).fill(0), new Array(Part.COUNT).fill(0)];
  readonly wear = new Wear();
  // ---- the house
  /** 0..1 how loud and lively it is. */ heat = 0.12;
  /** The last thing they did together, when it began and how strongly. */ cheer = Cheer.None; cheerTick = 0; cheerPower = 0;
  /** Which corner a chant is for. */ chantFor = 0;

  private readonly wet = new Uint8Array(N * N);
  private readonly drip = [0, 0]; private readonly lain = [0, 0]; private readonly trails: Trail[][] = [0, 1].map(() => Array.from({ length: Part.COUNT }, trail));
  private lull = 0;

  constructor(readonly matchSeed: number) {}

  /** After every confirmed tick, with that tick's events. */
  step(s: MatchState, ev: readonly SimEvent[]): void {
    for (const e of ev) this.event(s, e);
    if (s.phase !== MatchPhase.Over) for (let i = 0; i < 2; i++) { this.bleed(s, i); if (s.tick % 3 === i) this.touch(s, i); this.perspire(s, i); }
    if (s.tick % 90 === 0) for (let i = 0; i < this.wet.length; i++) if (this.wet[i]) this.wet[i]--;
    this.house(s, ev);
    this.wear.step(s, ev);
  }

  // ------------------------------------------------------------------------------------------------ marks
  private put(kind: Mark, tick: number, x: number, z: number, angle: number, length: number, width: number, amount: number, seed: number): number {
    const blood = kind !== Mark.Sweat && kind !== Mark.Crease; if (this.count >= (blood ? MAX_MARKS : MAX_MARKS - RESERVE)) return -1;
    const { dist, panel } = fenceDistance(x, z); if (dist < CAGE_APOTHEM - REACH) { const k = (CAGE_APOTHEM - REACH) - dist, a = (panel * TAU) / 8; x -= dsin(a) * k; z -= dcos(a) * k; }
    const i = this.count++; this.kind[i] = kind; this.tick[i] = tick; this.x[i] = Math.round(x * 1000); this.z[i] = Math.round(z * 1000); this.angle[i] = Math.round((angle / TAU) * 256) & 255;
    this.length[i] = Math.round(length * 1000); this.width[i] = Math.round(width * 1000); this.amount[i] = Math.round(clamp01(amount) * 255); this.seed[i] = Math.floor(seed * 256); this.rev[i] = 1; return i;
  }
  private wetten(x: number, z: number, v: number): void { const c = cellOf(x, z); if (c >= 0) this.wet[c] = Math.min(255, this.wet[c] + Math.round(v * 255)); }
  /** A mark of this kind close by, to feed instead of making another. */
  private near(kind: Mark, x: number, z: number, r: number, back = 400): number {
    const X = x * 1000, Z = z * 1000, R = r * 1000; for (let i = this.count - 1; i >= 0 && i > this.count - back; i--) if (this.kind[i] === kind) { const dx = this.x[i] - X, dz = this.z[i] - Z; if (dx * dx + dz * dz < R * R) return i; } return -1;
  }
  private feed(i: number, tick: number, grow: number, amount: number, most: number): void {
    this.length[i] = Math.min(most * 1000, this.length[i] + Math.round(grow * 1000)); this.width[i] = Math.min(most * 900, this.width[i] + Math.round(grow * 900)); this.amount[i] = Math.min(255, this.amount[i] + Math.round(amount * 255)); this.tick[i] = tick; this.rev[i] = (this.rev[i] % 255) + 1;
  }
  /** Where a man's head is; `low` when it lies on the canvas. */
  head(s: MatchState, i: number, out: { x: number; y: number; z: number }): void {
    const g = s.grapple, f = s.fighters[i]; if (g.pos === Pos.None) { strikePoint(s, i, 0, out); return; }
    const h = HEADS[g.pos * 2 + (g.top === i ? 0 : 1)], k = ROSTER[f.def].physique.heightM / 1.8, sn = dsin(g.yaw), cs = dcos(g.yaw), x = (g.side === 1 ? -h.x : h.x) * k, z = h.z * k;
    out.x = g.x + x * cs + z * sn; out.y = h.y * k; out.z = g.z - x * sn + z * cs;
  }

  private event(s: MatchState, e: SimEvent): void {
    if (e.type === 'contact') {
      if (e.result !== HitResult.Clean && e.result !== HitResult.Partial || e.region !== Region.Head) return;
      const v = s.fighters[e.victim], open = clamp01(flow(v) * 1.1 + (e.cut ? 0.4 : 0)), p = Math.min(1.6, e.power), k = open * (0.3 + 0.7 * Math.min(1, p)); if (k < 0.05) return;
      const h = (n: number): number => hash(this.matchSeed, e.tick * 2 + e.victim, n), dir = datan2(e.dx, e.dz), y = Math.max(0.15, e.y), fall = Math.max(LEAST_FALL, Math.round(60 * Math.sqrt((2 * y) / 9.81)));
      // A fan of specks that travels with the blow, and a few drops that are worth drawing one by one.
      const reach = (0.35 + 1.3 * Math.min(1.2, p) * (0.5 + 0.5 * h(1))) * (y > 0.6 ? 1 : 0.6), a = dir + (h(2) - 0.5) * 0.7, w = reach * (0.35 + 0.35 * h(3));
      if (k > 0.12) this.put(Mark.Spray, e.tick + fall, e.x + dsin(a) * reach * 0.62, e.z + dcos(a) * reach * 0.62, a, reach, w, 0.25 + 0.75 * k, h(4));
      for (let n = 0, m = Math.floor(k * 6 * h(5) + 0.5 + k); n < m; n++) {
        const b = dir + (h(10 + n) - 0.5) * 1.1, d = 0.12 + reach * 1.25 * h(20 + n), q = 0.007 + 0.013 * h(30 + n) * (0.5 + k), long = 1 + Math.min(2.4, d * 1.5) * (0.4 + h(40 + n)), x = e.x + dsin(b) * d, z = e.z + dcos(b) * d;
        this.put(Mark.Drip, e.tick + fall + Math.round(h(50 + n) * 6), x, z, b, q * long, q, 0.55 + 0.45 * h(60 + n), h(70 + n)); this.wetten(x, z, 0.05);
      }
    } else if (e.type === 'slam' || e.type === 'knockdown') {
      const f = s.fighters[e.who], x = e.type === 'slam' ? e.x : f.x, z = e.type === 'slam' ? e.z : f.z, p = e.type === 'slam' ? e.power : 0.7, i = this.near(Mark.Crease, x, z, 0.5);
      if (i < 0) this.put(Mark.Crease, e.tick + LEAST_FALL, x, z, f.yaw, 1.1 + 0.4 * p, 0.7 + 0.3 * p, 0.35 + 0.4 * p, hash(this.matchSeed, e.tick, 3)); else this.feed(i, e.tick + LEAST_FALL, 0.05, 0.12, 1.7);
    }
  }

  private bleed(s: MatchState, i: number): void {
    const f = s.fighters[i], q = flow(f); if (q < 0.03) return;
    // On the stool somebody is holding a towel to it.
    const seated = s.phase === MatchPhase.RoundBreak && s.phaseT > 240 && s.phaseT < BREAK.clear; this.drip[i] += q * (seated ? 0.004 : 0.02); if (this.drip[i] < 1) return; this.drip[i] -= 1;
    this.head(s, i, P); const h = (n: number): number => hash(this.matchSeed, s.tick * 2 + i, 100 + n), low = P.y < 0.4;
    if (low) {
      const x = P.x + (h(0) - 0.5) * 0.1, z = P.z + (h(1) - 0.5) * 0.1, k = this.near(Mark.Pool, x, z, 0.13); this.wetten(x, z, 0.3);
      if (k < 0) this.put(Mark.Pool, s.tick + LEAST_FALL, x, z, h(2) * TAU, 0.035 + 0.02 * h(3), 0.03 + 0.018 * h(4), 0.7, h(5)); else this.feed(k, s.tick + LEAST_FALL, 0.006 * (0.4 + q), 0.06, 0.24);
      return;
    }
    const fall = Math.max(LEAST_FALL, Math.round(60 * Math.sqrt((2 * P.y) / 9.81))), t = fall / 60, x = P.x + f.vx * t * 0.8 + (h(0) - 0.5) * 0.16, z = P.z + f.vz * t * 0.8 + (h(1) - 0.5) * 0.16, r = 0.006 + 0.008 * h(2), v = Math.sqrt(f.vx * f.vx + f.vz * f.vz), k = this.near(Mark.Drip, x, z, 0.022, 120);
    this.wetten(x, z, 0.09); if (k >= 0) this.feed(k, s.tick + fall, 0.002, 0.1, 0.05); else this.put(Mark.Drip, s.tick + fall, x, z, v > 0.2 ? datan2(f.vx, f.vz) : h(3) * TAU, r * (1 + v * 0.5), r, 0.6 + 0.4 * h(4), h(5));
  }

  /** Whatever part of him is on the floor picks blood up, drags it along and leaves it somewhere else. */
  private touch(s: MatchState, i: number): void {
    const f = s.fighters[i], g = s.grapple, T = this.trails[i], H = ROSTER[f.def].physique.heightM, fx = dsin(f.yaw), fz = dcos(f.yaw), rx = -fz, rz = fx, floor = g.pos !== Pos.None && isGround(g.pos), down = g.pos === Pos.None && isDown(f), under = floor && g.top !== i, supine = down || (under && !isRear(g.pos));
    this.head(s, i, P); const hx = P.x, hz = P.z, lowHead = P.y < 0.4 && (floor || down);
    const at = (p: Part, on: boolean, x: number, z: number): void => this.rub(s, i, T[p], p, on, x, z);
    at(Part.Head, lowHead, hx, hz); at(Part.Back, supine, lerp(f.x, hx, 0.62), lerp(f.z, hz, 0.62)); at(Part.Hips, supine || (floor && g.pos === Pos.SeatedFence && under), f.x, f.z);
    const kneel = floor && !supine; for (const [p, d] of [[Part.KneeL, -1], [Part.KneeR, 1]] as const) at(p, kneel, f.x + rx * 0.17 * d + fx * 0.12, f.z + rz * 0.17 * d + fz * 0.12);
    // Feet: planted until the body has moved on, like a man's.
    const stand = !floor && !down && f.mode !== Mode.KnockedDown; for (const [p, d] of [[Part.FootL, -1], [Part.FootR, 1]] as const) {
      const lead = (f.stance === 0) === (d < 0), fw = lead ? 0.24 : -0.26, tx = f.x + fx * fw * (H / 1.8) + rx * 0.12 * d, tz = f.z + fz * fw * (H / 1.8) + rz * 0.12 * d, t = T[p]; if (!stand) { t.on = 0; continue; }
      const dx = tx - t.x, dz = tz - t.z, far = t.on === 0 || dx * dx + dz * dz > 0.26 * 0.26, c = cellOf(t.x, t.z); if (!far) { if (c >= 0 && t.on) t.load = Math.max(t.load, Math.floor(this.wet[c] * 0.8)); continue; }
      t.x = tx + f.vx * 0.12; t.z = tz + f.vz * 0.12; t.on = 1; const q = t.load / 255; this.soak[i][p] = Math.max(this.soak[i][p], q);
      if (q > 0.09) { this.put(Mark.Print, s.tick + LEAST_FALL, t.x, t.z, f.yaw + d * -0.25, 0.27 * (H / 1.8), 0.1, q * 0.9, hash(this.matchSeed, s.tick * 2 + i, 200 + p)); this.wetten(t.x, t.z, q * 0.05); t.load = Math.floor(t.load * 0.66); }
    }
    // Where a wet man has lain, the canvas shows it.
    if (supine) { const v = f.vx * f.vx + f.vz * f.vz; this.lain[i] += this.sweat[i] * (v < 0.04 ? 1 : 0.4); if (this.lain[i] > 60) { this.lain[i] = 0; const x = lerp(f.x, hx, 0.5), z = lerp(f.z, hz, 0.5), k = this.near(Mark.Sweat, x, z, 0.28); if (k < 0) this.put(Mark.Sweat, s.tick + LEAST_FALL, x, z, datan2(hx - f.x, hz - f.z), 0.62, 0.4, 0.25 + 0.3 * this.sweat[i], hash(this.matchSeed, s.tick, 5)); else this.feed(k, s.tick + LEAST_FALL, 0.004, 0.05, 0.8); } }
  }
  private rub(s: MatchState, i: number, t: Trail, p: Part, on: boolean, x: number, z: number): void {
    if (!on) { t.on = 0; t.mark = 65535; t.load = Math.floor(t.load * 0.98); return; }
    const c = cellOf(x, z), w = c >= 0 ? this.wet[c] : 0; if (t.on === 0) { t.on = 1; t.x = t.sx = x; t.z = t.sz = z; t.mark = 65535; }
    if (w > t.load) t.load = Math.min(255, t.load + Math.ceil((w - t.load) * 0.35)); this.soak[i][p] = Math.max(this.soak[i][p], t.load / 255);
    const dx = x - t.x, dz = z - t.z, d = Math.sqrt(dx * dx + dz * dz); if (d < 0.05) return; if (d > 0.5) { t.x = t.sx = x; t.z = t.sz = z; t.mark = 65535; return; } // a jump, not a drag
    if (t.load > 14) {
      const ax = x - t.sx, az = z - t.sz, l = Math.sqrt(ax * ax + az * az), dir = datan2(ax, az), wide = p === Part.Back ? 0.24 : p === Part.Hips ? 0.2 : p === Part.Head ? 0.1 : 0.08, m = t.mark, straight = l > 1e-6 && (ax * dx + az * dz) / (l * d) > 0.93;
      if (m !== 65535 && straight && l < 0.9) { this.x[m] = Math.round((x + t.sx) * 500); this.z[m] = Math.round((z + t.sz) * 500); this.length[m] = Math.round((l + wide * 0.5) * 1000); this.angle[m] = Math.round((dir / TAU) * 256) & 255; this.tick[m] = s.tick + LEAST_FALL; this.rev[m] = (this.rev[m] % 255) + 1; }
      else { t.sx = t.x; t.sz = t.z; const k = this.put(Mark.Smear, s.tick + LEAST_FALL, (x + t.x) / 2, (z + t.z) / 2, datan2(dx, dz), d + wide * 0.5, wide, (t.load / 255) * 0.75, hash(this.matchSeed, s.tick * 2 + i, 300 + p)); t.mark = k < 0 ? 65535 : k; }
      this.wetten(x, z, (t.load / 255) * 0.04);
    }
    t.load = Math.floor(t.load * (1 - Math.min(0.5, d * 0.8))); t.x = x; t.z = z;
  }

  private perspire(s: MatchState, i: number): void {
    const f = s.fighters[i], q = 0.12 + (1 - f.stamina) * 0.5 + (1 - f.staminaMax) * 0.9 + (s.round - 1) * 0.25 + f.body.wind * 0.2; if (q > this.sweat[i]) this.sweat[i] = q > 1 ? 1 : q;
  }

  // ------------------------------------------------------------------------------------------------ the house
  private react(s: MatchState, kind: Cheer, power: number): void {
    const age = s.tick - this.cheerTick, now = this.cheer === Cheer.None ? 0 : this.cheerPower * clamp01(1 - age / (this.cheer === Cheer.Ooh ? 60 : 240)); if (power < now) return;
    this.cheer = kind; this.cheerTick = s.tick; this.cheerPower = power;
  }
  private house(s: MatchState, ev: readonly SimEvent[]): void {
    let up = 0, busy = false; const fighting = s.phase === MatchPhase.Fighting;
    for (const e of ev) switch (e.type) {
      case 'contact': { const hit = e.result === HitResult.Clean || e.result === HitResult.Partial; busy = busy || hit; up += hit ? 0.04 + 0.15 * Math.min(1.5, e.power) : 0.02; if (hit && e.power > 0.95) this.react(s, Cheer.Ooh, clamp(0.2 + 0.3 * e.power, 0, 0.8)); else if (e.result === HitResult.Slipped && e.power > 0.8) this.react(s, Cheer.Ooh, 0.3); break; }
      case 'rocked': up += 0.45; busy = true; this.react(s, Cheer.Roar, 0.6); break;
      case 'knockdown': up += 1; busy = true; this.react(s, Cheer.Roar, 0.95); break;
      case 'slam': up += 0.25 + 0.4 * e.power; busy = true; if (e.power > 0.6) this.react(s, Cheer.Ooh, 0.65); break;
      case 'grapple': if (e.outcome === 'success') { up += 0.05; } break;
      case 'sub': busy = true; up += e.outcome === 'finish' ? 1 : 0.2; if (e.outcome === 'finish') this.react(s, Cheer.Roar, 0.95); else if (e.outcome === 'escaped') this.react(s, Cheer.Ooh, 0.5); break;
      case 'bell': up += e.kind === 'tenSeconds' ? 0.18 : 0.4; if (e.kind !== 'tenSeconds') this.react(s, Cheer.Roar, e.kind === 'start' ? 0.6 : 0.4); break;
      case 'finish': up += 1; busy = true; this.react(s, Cheer.Roar, 1); break;
      default: break;
    }
    // Names called out on the walk.
    if (s.phase === MatchPhase.Intro && (s.phaseT === 60 || s.phaseT === 360)) { up += 0.35; this.react(s, Cheer.Roar, 0.55); }
    if (s.phase === MatchPhase.Intro) { const [g, h] = s.rules.gloves, r = s.rules; if (r.gloveT === s.tick && r.glove) { up += 0.1; this.react(s, r.glove === 1 ? Cheer.Roar : Cheer.Ooh, r.glove === 1 ? 0.35 : 0.5); } else if (Math.min(g, h) === 0 && Math.max(g, h) === GLOVE_OUT && s.phaseT === INTRO.marks - 10) { up += 0.2; this.react(s, Cheer.Boo, 0.45); } } // a glove taken; taken away; left hanging
    const stalling = fighting && s.grapple.pos !== 0 ? Math.min(1, s.grapple.stall / 1200) : 0, rest = fighting ? 0.05 + 0.12 * (1 - stalling) : s.phase === MatchPhase.Stopped ? 0.55 : 0.1;
    this.heat = Math.min(1, this.heat + up); this.heat += (rest - this.heat) * (1 / 300);
    // A lull after something good gets a chant; a long one gets whistles.
    this.lull = busy || !fighting ? 0 : this.lull + 1;
    if (this.lull === 420 && hash(this.matchSeed, s.tick, 7) < 0.6) { this.chantFor = hash(this.matchSeed, s.tick, 8) < 0.5 ? 0 : 1; this.react(s, Cheer.Chant, 0.45); this.heat = Math.min(1, this.heat + 0.12); }
    if (this.lull === 1300) { this.react(s, Cheer.Boo, 0.4); this.lull = 421; }
  }

  // ------------------------------------------------------------------------------------------------ for whoever comes back
  encode(): Uint8Array {
    const w = new Out(), n = this.count; w.u16(n); for (let i = 0; i < n; i++) { w.u8(this.kind[i]); w.u32(this.tick[i]); w.i16(this.x[i]); w.i16(this.z[i]); w.u8(this.angle[i]); w.u16(this.length[i]); w.u16(this.width[i]); w.u8(this.amount[i]); w.u8(this.seed[i]); w.u8(this.rev[i]); }
    for (let i = 0; i < 2; i++) { w.f64(this.sweat[i]); w.f64(this.drip[i]); w.f64(this.lain[i]); for (const v of this.soak[i]) w.f64(v); for (const t of this.trails[i]) { w.f64(t.x); w.f64(t.z); w.f64(t.sx); w.f64(t.sz); w.u8(t.load); w.u16(t.mark); w.u8(t.on); } }
    w.f64(this.heat); w.u8(this.cheer); w.u32(this.cheerTick); w.f64(this.cheerPower); w.u8(this.chantFor); w.u32(this.lull); w.sparse(this.wet); this.wear.write(w); return w.done();
  }
  load(b: Uint8Array): void {
    const r = new In(b), n = r.u16(); this.count = n; for (let i = 0; i < n; i++) { this.kind[i] = r.u8(); this.tick[i] = r.u32(); this.x[i] = r.i16(); this.z[i] = r.i16(); this.angle[i] = r.u8(); this.length[i] = r.u16(); this.width[i] = r.u16(); this.amount[i] = r.u8(); this.seed[i] = r.u8(); this.rev[i] = r.u8(); }
    for (let i = 0; i < 2; i++) { this.sweat[i] = r.f64(); this.drip[i] = r.f64(); this.lain[i] = r.f64(); for (let k = 0; k < Part.COUNT; k++) this.soak[i][k] = r.f64(); for (const t of this.trails[i]) { t.x = r.f64(); t.z = r.f64(); t.sx = r.f64(); t.sz = r.f64(); t.load = r.u8(); t.mark = r.u16(); t.on = r.u8(); } }
    this.heat = r.f64(); this.cheer = r.u8(); this.cheerTick = r.u32(); this.cheerPower = r.f64(); this.chantFor = r.u8(); this.lull = r.u32(); r.sparse(this.wet); this.wear.read(r); this.generation++;
  }
}
