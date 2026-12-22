/**
 * OWNER: Fighters. What the fight leaves on the men themselves: where each blow landed and when, which way the blood ran,
 * whose glove, chest or shorts it ended up on, where the canvas took skin off. MatchState holds only a level per Spot;
 * this adds the story, so that bruises can age, runs can follow the way he lay, and a player who comes back sees it all.
 *
 * Stepped by Night on confirmed ticks only. Everything is a whole number, so `write` and `read` round-trip exactly.
 * Nothing in the simulation reads it. How any of it looks is decided in src/render/gfx.
 */
import type { MatchState, SimEvent } from '../../shared/state';
import { HitResult, MatchPhase, Mode, Pos, RefSignal, Region, Spot, Sub, SubStage, Weapon } from '../../shared/ids';
import { limbSide } from '../combat/body';
import { STRIKES } from '../combat/strikes';
import { isRear } from '../grapple/graph';
import { isGround } from '../match/referee';
import type { In, Out } from './bytes';
import { bleedWeight } from './index';

/** Blows remembered per man, trails of blood per man. */
export const BLOWS = 40, RUNS = 20;
/** The longest a trail gets before the next one starts, mm. */
export const RUN_MM = 120;
/** Where blood that is not in a trail sits. */
export enum Soil { GloveL = 0, GloveR, Face, Chest, Back, Arms, Shorts, Legs, COUNT }
/** Where the canvas or a grip has reddened him. */
export enum Rub { Knees = 0, Elbows, Back, Brow, Neck, COUNT }
/** Which way is down for blood on his face. */
export enum Fall { Down = 0, Back, Front, Left, Right }
export const FULL = 1000;

export class Body {
  /** Spot (5 bits), strike (6), shape (10), opened a cut (1). 0 = empty. */ readonly blow = new Int32Array(BLOWS);
  readonly blowTick = new Int32Array(BLOWS); /** Hundredths of the blow's power, to 255. */ readonly blowForce = new Uint8Array(BLOWS);
  /** Spot (5 bits), Fall (3), shape (10). A trail with length 0 is empty. */ readonly run = new Int32Array(RUNS);
  readonly runTick = new Int32Array(RUNS); /** When it last grew: dry blood is dark. */ readonly runFed = new Int32Array(RUNS); readonly runMm = new Uint8Array(RUNS);
  /** 0..FULL by Soil, and when it was last fed. */ readonly soil = new Int32Array(Soil.COUNT); readonly soilTick = new Int32Array(Soil.COUNT);
  /** 0..FULL by Rub. */ readonly rub = new Int32Array(Rub.COUNT);
  /** Blood that has left the wound and not yet become length, by Spot. */ readonly well = new Int32Array(Spot.COUNT);
  /** The corner last cleaned him up at this tick. */ wiped = 0;
  /** Goes up whenever something here changed enough to show. */ rev = 0;
}
export const blowSpot = (b: number): Spot => b & 31, blowStrike = (b: number): number => (b >> 5) & 63, blowShape = (b: number): number => (b >> 11) & 1023, blowCut = (b: number): boolean => ((b >> 21) & 1) === 1;
export const runSpot = (r: number): Spot => r & 31, runFall = (r: number): Fall => (r >> 5) & 7, runShape = (r: number): number => (r >> 8) & 1023;

const shape = (a: number, b: number, c: number): number => { let t = (Math.imul(a + 0x9e3779b, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c1, 0xc2b2ae35) ^ Math.imul(c + 1, 0x27d4eb2f)) | 0; t ^= t >>> 15; t = Math.imul(t, 0x2c1b3c6d); t ^= t >>> 13; return (t >>> 7) & 1023; };
const FACE = 9; // Spots below this are on the head
const CHOKE = new Set<number>([Sub.RearNakedChoke, Sub.Guillotine, Sub.Triangle, Sub.Darce, Sub.Anaconda, Sub.ArmTriangle, Sub.NorthSouthChoke]);

/** Which way blood runs on this man's face right now. */
export function fallOf(s: MatchState, i: number): Fall {
  const f = s.fighters[i], g = s.grapple;
  if (g.pos === Pos.None) return f.mode === Mode.KnockedDown || f.mode === Mode.Unconscious ? Fall.Back : Fall.Down;
  if (!isGround(g.pos)) return Fall.Down; if (g.top === i) return Fall.Down;
  if (g.pos === Pos.Turtle || g.pos === Pos.BackMount) return Fall.Front; if (g.pos === Pos.SeatedFence) return Fall.Down;
  if (g.pos === Pos.SideControl || g.pos === Pos.HalfGuard) return g.side === 0 ? Fall.Left : Fall.Right; return Fall.Back;
}

export class Wear {
  readonly men: readonly [Body, Body] = [new Body(), new Body()];
  /** Blood on the referee, 0..FULL: his gloves, his shirt. */ readonly ref = new Int32Array(2);

  step(s: MatchState, ev: readonly SimEvent[]): void {
    for (const e of ev) if (e.type === 'contact') this.contact(s, e);
    for (let i = 0; i < 2; i++) { this.corner(s, i); if (s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Intro) this.bleed(s, i); }
    if (s.tick % 30 === 0 && s.grapple.pos !== Pos.None) this.press(s);
    this.referee(s);
  }

  /** How much blood there is to be had from a man's face, 0..FULL. */
  private open(s: MatchState, i: number): number { const f = s.fighters[i]; let q = 0; for (let k = 0; k < FACE; k++) q += bleedWeight(f, k); return Math.min(FULL, Math.round(q * 800) + (this.men[i].soil[Soil.Face] >> 2)); }
  private stain(i: number, k: Soil, v: number, tick: number): void { const b = this.men[i], was = b.soil[k]; if (was > 700) v >>= 2; else if (was > 400) v >>= 1; if (v <= 0) return; /* what is red already hardly gets redder */ b.soil[k] = Math.min(FULL, was + v); b.soilTick[k] = tick; if (was >> 4 !== b.soil[k] >> 4) b.rev++; }
  private scrape(i: number, k: Rub, v: number): void { const b = this.men[i], was = b.rub[k]; b.rub[k] = Math.min(FULL, was + v); if (was >> 5 !== b.rub[k] >> 5) b.rev++; }

  private contact(s: MatchState, e: Extract<SimEvent, { type: 'contact' }>): void {
    if (e.result === HitResult.Miss || e.result === HitResult.Slipped || e.result === HitResult.Parried) return;
    const def = STRIKES[e.strike], a = e.who, v = e.victim, p = Math.min(1.6, e.power); if (p < 0.04) return;
    if (e.result === HitResult.Checked) this.mark(a, limbSide(s.fighters[a], def.limb) < 0 ? Spot.LeftCalf : Spot.RightCalf, e.strike, p, false, e.tick);
    this.mark(v, e.spot, e.strike, e.result === HitResult.Blocked ? p * 0.55 : p, e.cut, e.tick);
    if (e.region !== Region.Head && e.result !== HitResult.Blocked) return;
    // Blood goes both ways: from the face onto what hit it, and off a red glove onto a clean face.
    const wet = this.open(s, v), on = def.weapon === Weapon.Fist ? (limbSide(s.fighters[a], def.limb) < 0 ? Soil.GloveL : Soil.GloveR) : def.weapon === Weapon.Elbow || def.weapon === Weapon.Forearm ? Soil.Arms : Soil.Legs, had = this.men[a].soil[on];
    if (e.region === Region.Head) { this.stain(a, on, Math.round(wet * 0.4 * p), e.tick); this.stain(v, Soil.Face, Math.round(wet * 0.09 * p + had * 0.03 * p), e.tick); }
    else this.stain(v, e.spot === Spot.LeftForearm ? Soil.GloveL : Soil.GloveR, Math.round(wet * 0.03), e.tick); // a guard held against a bleeding face
  }
  private mark(i: number, spot: Spot, strike: number, p: number, cut: boolean, tick: number): void {
    const b = this.men[i], force = Math.max(1, Math.min(255, Math.round(p * 100))); let at = -1, least = 1e9;
    for (let k = 0; k < BLOWS; k++) { const v = b.blow[k] === 0 ? -1 : b.blowForce[k] + (blowCut(b.blow[k]) ? 1000 : 0); if (v < least) { least = v; at = k; } }
    if (least > force && !cut) { // nothing here is fainter: let it deepen what is already on that spot
      for (let k = 0; k < BLOWS; k++) if (blowSpot(b.blow[k]) === spot) { b.blowForce[k] = Math.min(255, b.blowForce[k] + (force >> 2)); b.rev++; return; } return;
    }
    // the last bit is always set, so that no blow is ever the number that means "empty"
    b.blow[at] = spot | (strike << 5) | (shape(tick, spot * 64 + strike, i) << 11) | (cut ? 1 << 21 : 0) | (1 << 22); b.blowTick[at] = tick; b.blowForce[at] = force; b.rev++;
  }

  private bleed(s: MatchState, i: number): void {
    const f = s.fighters[i], b = this.men[i], seated = s.phase === MatchPhase.RoundBreak; if (seated) return; // somebody is holding a towel to it
    const way = fallOf(s, i); let sum = 0;
    for (let spot = 0; spot < Spot.COUNT; spot++) {
      const w = bleedWeight(f, spot); if (w < 0.04) continue; sum += w; b.well[spot] += Math.round(w * 16); if (b.well[spot] < 140) continue; b.well[spot] -= 140;
      let at = -1, live = 0; for (let k = 0; k < RUNS; k++) if (b.runMm[k] > 0 && runSpot(b.run[k]) === spot) { live++; if (runFall(b.run[k]) === way && b.runMm[k] < RUN_MM && s.tick - b.runFed[k] < 600) at = k; }
      if (at >= 0) { b.runMm[at]++; b.runFed[at] = s.tick; if ((b.runMm[at] & 3) === 0) b.rev++; continue; }
      if (live >= 4) { this.stain(i, Soil.Face, 6, s.tick); continue; } // the face is red already: more of it only spreads
      let old = 0; for (let k = 0; k < RUNS; k++) { if (b.runMm[k] === 0) { old = k; break; } if (b.runFed[k] < b.runFed[old]) old = k; }
      b.run[old] = spot | (way << 5) | (shape(s.tick, spot, i + 7) << 8); b.runTick[old] = b.runFed[old] = s.tick; b.runMm[old] = 1; b.rev++;
    }
    // What runs off the chin lands on his own chest, and from there on the shorts.
    if (sum > 0.15 && s.tick % 12 === i * 6 && way === Fall.Down) { this.stain(i, Soil.Chest, Math.round(sum * 1.4), s.tick); if (b.soil[Soil.Chest] > 400 && s.tick % 60 === i * 6) this.stain(i, Soil.Shorts, 1, s.tick); }
  }

  /** Two bodies held together, twice a second. */
  private press(s: MatchState): void {
    const g = s.grapple, floor = isGround(g.pos), rear = isRear(g.pos), busy = g.move !== 0 || g.sub.id !== 0;
    for (let i = 0; i < 2; i++) {
      const o = 1 - i, wet = this.open(s, i) >> 7, top = g.top === i;
      if (wet > 0) {
        if (rear) { if (top) this.stain(o, Soil.Back, wet, s.tick); else this.stain(o, Soil.Arms, wet, s.tick); }
        else { this.stain(o, Soil.Chest, wet, s.tick); if (floor && top) this.stain(o, Soil.Face, wet >> 1, s.tick); this.stain(o, Soil.Arms, wet >> 1, s.tick); if (floor && !top) this.stain(o, Soil.Shorts, wet >> 2, s.tick); }
        this.stain(i, Soil.Face, wet >> 2, s.tick);
      }
      if (floor && (busy || s.tick % 90 === 0)) {
        const down = !top && !rear && g.pos !== Pos.Turtle; if (down) { this.scrape(i, Rub.Back, 2); this.scrape(i, Rub.Elbows, 2); } else { this.scrape(i, Rub.Knees, 3); this.scrape(i, Rub.Elbows, 1); }
        if (!top && (g.pos === Pos.Turtle || g.pos === Pos.BackMount)) this.scrape(i, Rub.Brow, 2);
      }
    }
    const q = g.sub; if (CHOKE.has(q.id) && q.stage >= SubStage.Locked && q.attacker >= 0) this.scrape(1 - q.attacker, Rub.Neck, 30);
  }

  /** Between rounds: trails wiped off, the face cleaned, the cut greased. Gloves and shorts get a rub with a towel at best. */
  private corner(s: MatchState, i: number): void {
    const b = this.men[i], due = s.phase === MatchPhase.RoundBreak ? s.phaseT >= 900 : s.phase === MatchPhase.Fighting && s.round > 1 && s.phaseT <= 1; if (!due) return;
    const since = s.phase === MatchPhase.RoundBreak ? s.tick - s.phaseT : s.tick - 3600; if (b.wiped > since) return; // once a break, also when both skipped it
    b.wiped = s.tick; b.runMm.fill(0); b.well.fill(0); const keep = [70, 70, 14, 35, 45, 40, 80, 45]; for (let k = 0; k < Soil.COUNT; k++) b.soil[k] = Math.floor((b.soil[k] * keep[k]) / 100); b.rev++;
  }
  private referee(s: MatchState): void {
    const r = s.ref; if (r.t !== 1 || (r.signal !== RefSignal.Separate && r.signal !== RefSignal.StandUp && r.signal !== RefSignal.Stop && r.signal !== RefSignal.WaveOff)) return;
    for (let i = 0; i < 2; i++) { const f = s.fighters[i], dx = r.x - f.x, dz = r.z - f.z; if (dx * dx + dz * dz > 2.2) continue; const wet = this.open(s, i) + (this.men[i].soil[Soil.Chest] >> 1); this.ref[0] = Math.min(FULL, this.ref[0] + (wet >> 2)); this.ref[1] = Math.min(FULL, this.ref[1] + (wet >> 4)); }
  }

  write(w: Out): void {
    for (const b of this.men) {
      for (let k = 0; k < BLOWS; k++) { w.u32(b.blow[k]); if (b.blow[k]) { w.u32(b.blowTick[k]); w.u8(b.blowForce[k]); } }
      for (let k = 0; k < RUNS; k++) { w.u8(b.runMm[k]); if (b.runMm[k]) { w.u32(b.run[k]); w.u32(b.runTick[k]); w.u32(b.runFed[k]); } }
      for (let k = 0; k < Soil.COUNT; k++) { w.u16(b.soil[k]); w.u32(b.soilTick[k]); } for (const v of b.rub) w.u16(v); for (const v of b.well) w.u16(v); w.u32(b.wiped); w.u32(b.rev);
    }
    w.u16(this.ref[0]); w.u16(this.ref[1]);
  }
  read(r: In): void {
    for (const b of this.men) {
      for (let k = 0; k < BLOWS; k++) { b.blow[k] = r.u32(); b.blowTick[k] = b.blow[k] ? r.u32() : 0; b.blowForce[k] = b.blow[k] ? r.u8() : 0; }
      for (let k = 0; k < RUNS; k++) { b.runMm[k] = r.u8(); const on = b.runMm[k] > 0; b.run[k] = on ? r.u32() : 0; b.runTick[k] = on ? r.u32() : 0; b.runFed[k] = on ? r.u32() : 0; }
      for (let k = 0; k < Soil.COUNT; k++) { b.soil[k] = r.u16(); b.soilTick[k] = r.u32(); } for (let k = 0; k < Rub.COUNT; k++) b.rub[k] = r.u16(); for (let k = 0; k < Spot.COUNT; k++) b.well[k] = r.u16(); b.wiped = r.u32(); b.rev = r.u32();
    }
    this.ref[0] = r.u16(); this.ref[1] = r.u16();
  }
}
