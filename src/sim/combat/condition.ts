/**
 * OWNER: Agent 1. What fighting does to a body, and what a damaged body can still do.
 * applyStrike() is the ONLY place damage happens: standing, clinch, ground, all of it.
 */
import type { Emit, FighterState, MatchState } from '../../shared/state';
import type { StrikeDef } from '../../shared/strike';
import { ActionKind, Guard, HitResult, Limb, Mode, Pos, Region, Spot, Stance, StrikeId, Weapon, Zone } from '../../shared/ids';
import { DT } from '../../shared/constants';
import { clamp, clamp01, dcos, dsin, wrapAngle, yawTo } from '../../shared/math';
import { chance, rand, randRange } from '../../shared/rng';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { STRIKES, isLegStrike } from './strikes';
import { bite, cuts, shakes } from './impact';
import { limbSide, strikePoint, vec3 } from './body';

/** Every global dial in one place. tools/balance.ts sweeps these; nothing else writes them. */
export const TUNE = {
  /** Head impact (after chin, trauma, fatigue) needed to buzz / rock / take the legs without dropping him / drop / switch off. */
  buzz: 0.95, rock: 1.51, wobble: 2, drop: 2.45, ko: 3.05,
  /** Seeded spread on head impact, +-. */
  noise: 0.13,
  /** What finding the button is worth. */
  flush: 1.6,
  trauma: 0.013, head: 0.012, body: 0.024, leg: 0.042, arm: 0.014,
  /** Chin: resistance = chinBase + attr * chinSlope. */
  chinBase: 0.46, chinSlope: 0.0075,
  /** A liver or solar shot this hard folds a man after a beat. */
  crumple: 2.2,
  staminaCost: 1.6, /** Breath a second for a man at rest: from empty to full in about fifteen. `work`: the share of it that work takes away; tied up and on the floor all of him works. */ regen: 0.075, work: 0.952, longTerm: 0.045,
  /** What an empty tank adds to every blow on the head: a tired man is rocked and put out by what he would have walked through. */
  tiredChin: 0.45,
};
/**
 * The guard is a second, smaller tank (guardWear: 0 full, 1 broken). Every blow the arms take empties it, by weight; parries and slips cost
 * nothing. At 1 it breaks: the arms stay down for `out` ticks, then come back with part of it.
 */
export const GUARD = {
  /** Wear per blocked blow: a little for any, the rest by what the arms took. No single one takes more than `most`. */
  touch: 0.035, weight: 0.17, most: 0.3,
  /** On his back he cannot give ground or turn away from it. */
  floor: 2, tired: 0.7,
  out: 58, outTired: 14, back: 0.5,
  /** Ticks after the last blow before it comes back; per second with the arms down, covering, and covering on the canvas. */
  wait: 45, free: 0.3, covering: 0.08, pinned: 0.03,
};

// ------------------------------------------------------------------------------------------------ reading condition
/** 0 at 50, 1 at 100; negative below. */
export const skill = (v: number): number => (v - 50) / 50;
/** Ticks for an opponent to forget one repetition of a favourite. */
export const REPEAT_MEMORY = 540;
/** How many times too often he has thrown this one. */
export const repeats = (f: FighterState, id: number): number => (f.repeatId === id ? f.repeatN : f.repeatId2 === id ? f.repeatN2 : 0);
/**
 * He is known by the two things he throws most: their counts rise with each one, and anything that is neither wears both down. So a
 * one-two over and over is read like a low kick over and over, and somebody with three things in turn is not read at all.
 */
export function remember(f: FighterState, id: number): void {
  f.repeatT = REPEAT_MEMORY;
  if (f.repeatId === id) f.repeatN = Math.max(f.repeatN, Math.min(f.repeatN2 > 1 ? PAIR_MOST : 8, f.repeatN + 1));
  else if (f.repeatId2 === id) f.repeatN2 = Math.max(f.repeatN2, Math.min(f.repeatN > 1 ? PAIR_MOST : 8, f.repeatN2 + 1));
  else {
    if (f.repeatN > 0) f.repeatN--; if (f.repeatN2 > 0) f.repeatN2--;
    if (f.repeatId === 0) f.repeatId = id; else if (f.repeatId2 === 0) f.repeatId2 = id;
    else if (f.repeatN === 0 && f.repeatN2 === 0) { f.repeatId = f.repeatId2; f.repeatId2 = id; } // the older of the two is forgotten
    else if (f.repeatN === 0) f.repeatId = id; else if (f.repeatN2 === 0) f.repeatId2 = id;
  }
}
/** One of two is a little harder to be ready for than the only one. */
const PAIR_MOST = 3;
/** 0..~9 how well the other man knows what this one is about to throw. Small quick strikes stay useful longest. */
export const staleness = (f: FighterState, d: StrikeDef): number => repeats(f, d.id) * (0.35 + d.commit);
/** 0 fresh .. 1 empty, up to about 1.15 for a man with nothing left at all, whose arms no longer do what he tells them. */
export const fatigueOf = (f: FighterState): number => clamp01((0.62 - f.stamina) / 0.62) * 0.8 + clamp01((0.12 - f.stamina) / 0.12) * 0.2 + (1 - f.staminaMax) * 0.22;
export const leadIsLeft = (f: FighterState): boolean => f.stance === Stance.Orthodox;
export const legDamage = (f: FighterState, lead: boolean): number => (lead === leadIsLeft(f) ? f.body.leftLeg : f.body.rightLeg);
export const armDamage = (f: FighterState, lead: boolean): number => (lead === leadIsLeft(f) ? f.body.leftArm : f.body.rightArm);
export const limbDamage = (f: FighterState, limb: number): number =>
  limb >= Limb.LeadLeg ? legDamage(f, limb === Limb.LeadLeg) : armDamage(f, limb === Limb.LeadHand);
/** 0..1 how much of the eyes are left: swelling shut and blood both count. */
export const vision = (f: FighterState): number =>
  1 - clamp01(Math.max(f.swelling[Spot.LeftEye], f.swelling[Spot.RightEye]) * 0.35 + Math.max(f.cuts[Spot.LeftEye], f.cuts[Spot.RightEye], f.cuts[Spot.Forehead]) * f.body.bleed * 0.35);
/** Walking around with a dead leg, and mostly the leg that carries the step. */
export const mobility = (f: FighterState): number => {
  const a = legDamage(f, true), b = legDamage(f, false);
  return (1 - 0.38 * a - 0.24 * b) * (1 - 0.38 * fatigueOf(f)) * (f.body.stunTicks > 0 ? 0.6 : 1);
};
/** The body has given out on a leg: he can stand, but he cannot fight on it. */
export const legGone = (f: FighterState): boolean => f.body.leftLeg >= 1 || f.body.rightLeg >= 1;

export interface Timing { startup: number; active: number; recovery: number }
/** Resolved ticks for a strike: attributes, weight class, fatigue, limb damage, being rocked, and how much is being loaded into it. */
export function resolveStrikeTiming(s: MatchState, who: number, strike: number, power: number, out: Timing): Timing {
  const f = s.fighters[who], d = STRIKES[strike], at = ROSTER[f.def].attr, leg = isLegStrike(d);
  const speed = 1 - 0.2 * (skill(leg ? at.kickSpeed : at.handSpeed) - 0.5);
  const cond = 1 + 0.36 * fatigueOf(f) + (leg ? 0.22 : 0.45) * limbDamage(f, d.limb) + (leg ? 0.12 * limbDamage(f, d.limb === Limb.LeadLeg ? Limb.RearLeg : Limb.LeadLeg) : 0) + (f.body.stunTicks > 0 ? 0.25 : 0);
  const k = speed * WEIGHT_CLASSES[s.weightClass].strikeTime * cond, load = Math.max(0, power - 0.5) * 2;
  out.startup = Math.round(d.startup * k * (1 + 0.16 * load));
  out.active = d.active;
  out.recovery = Math.round(d.recovery * k * (1 + 0.18 * load));
  return out;
}

// ------------------------------------------------------------------------------------------------ stamina
/** All exertion goes through here. `amount` is in units of the short-term pool for an average lightweight (a cross is 0.014). */
export function spendStamina(s: MatchState, who: number, amount: number): void {
  const f = s.fighters[who], at = ROSTER[f.def].attr;
  const c = amount * TUNE.staminaCost * WEIGHT_CLASSES[s.weightClass].staminaCost * (1.249 - 0.0035 * at.cardio) * (1 + 0.9 * f.body.body);
  f.stamina = Math.max(0, f.stamina - c);
  // Going to the well when it is already dry costs far more in the long run.
  f.staminaMax = Math.max(0.3, f.staminaMax - c * TUNE.longTerm * (1 + 1.5 * clamp01(1 - f.stamina * 2)));
  if (f.stamina > f.staminaMax) f.stamina = f.staminaMax;
  f.body.wind = clamp01(f.body.wind + c * 0.7);
}
/**
 * One tick of being alive: breathing, recovering, bleeding, swelling, clearing the head. Call once per fighter per tick,
 * from stepCombat or stepGrapple. `effort` 0..1 is how hard they are working right now (1 = no recovery).
 */
export function stepCondition(s: MatchState, who: number, effort: number): void {
  const f = s.fighters[who], b = f.body, at = ROSTER[f.def].attr;
  if (f.react.t < 9999) f.react.t++;
  if (f.mode === Mode.Unconscious) { b.wind = Math.max(0.15, b.wind - DT * 0.1); f.breath += DT * 0.22; if (f.breath >= 1) f.breath -= 1; return; }
  const regen = TUNE.regen * (0.823 + 0.25 * at.cardio * 0.01) * (1 - 0.75 * b.body) * (1 - TUNE.work * clamp01(effort));
  f.stamina = Math.min(f.staminaMax, f.stamina + regen * DT);
  const want = clamp01((1 - f.stamina) * 1.05 + b.body * 0.2);
  b.wind += (want - b.wind) * DT * (want > b.wind ? 0.9 : 0.22);
  f.breath += DT * (0.27 + 0.85 * b.wind); if (f.breath >= 1) f.breath -= 1;
  if (b.stunTicks > 0) b.stunTicks--;
  b.stun = Math.max(0, b.stun - DT * (0.09 + 0.1 * at.recovery * 0.01) * (b.stunTicks > 0 ? 0.5 : 1));
  if (b.bleed > 0) b.bleed = Math.max(0, b.bleed - DT * 0.0016);
  if (f.guardOut > 0) { if (--f.guardOut === 0) f.guardWear = GUARD.back; }
  else if (f.react.t > GUARD.wait) f.guardWear = Math.max(0, f.guardWear - DT * (f.guard === Guard.None ? GUARD.free : onCanvas(s, who) ? GUARD.pinned : GUARD.covering));
  f.evade = Math.max(0, f.evade - DT * 0.24);
  f.stagger = Math.max(0, f.stagger - DT * 0.42);
  if (f.guardCd > 0) f.guardCd--;
  if (f.repeatT > 0 && --f.repeatT === 0) { if (f.repeatN > 0) f.repeatN--; else f.repeatId = 0; if (f.repeatN2 > 0) f.repeatN2--; else f.repeatId2 = 0; if (f.repeatId || f.repeatId2) f.repeatT = REPEAT_MEMORY; }
  if (f.crumpleT > 0 && f.mode === Mode.Grappling) { // already holding on to somebody: it costs the lungs, not the feet
    f.crumpleT = 0; f.stamina *= 0.6; b.wind = 1;
  }
  // Swelling comes up over minutes, not on impact. Staggered because nobody can see it move.
  if ((s.tick + who * 15) % 30 === 0) for (let k = 0; k < Spot.COUNT; k++) {
    const up = f.bruises[k] * 0.95 - f.swelling[k];
    if (up > 0) f.swelling[k] += up * 0.012;
  }
}
/** A minute on the stool. `seconds` is what they actually got. Resets posture so the next round starts clean. */
export function recoverBetweenRounds(s: MatchState, who: number, seconds: number): void {
  const f = s.fighters[who], b = f.body, at = ROSTER[f.def].attr, k = clamp(seconds / 60, 0, 1), rec = 0.5 + 0.5 * at.recovery * 0.01;
  f.staminaMax = Math.min(1, f.staminaMax + (1 - f.staminaMax) * 0.34 * k * rec);
  f.stamina = Math.min(f.staminaMax, f.stamina + (0.25 + 0.75 * rec) * k);
  b.wind *= 1 - 0.75 * k; b.stun *= 1 - k; if (k > 0.3) b.stunTicks = 0;
  b.bleed *= 1 - 0.7 * k;
  b.body = Math.max(0, b.body - 0.05 * k * rec); b.leftLeg = Math.max(0, b.leftLeg - 0.03 * k * rec); b.rightLeg = Math.max(0, b.rightLeg - 0.03 * k * rec);
  for (const e of [Spot.LeftEye, Spot.RightEye]) f.swelling[e] *= 1 - 0.18 * k;
  f.guardWear = 0; f.guardOut = 0; f.evade = 0; f.stagger = 0; f.crumpleT = 0; f.repeatN = Math.floor(f.repeatN / 2); f.repeatN2 = Math.floor(f.repeatN2 / 2); f.balance = 1; f.downT = 0;
}

// ------------------------------------------------------------------------------------------------ damage
/** What a landed strike did to the man. Returned so grappling can react to it. */
export enum StrikeOutcome { None = 0, Hurt = 1, Rocked = 2, Down = 3, Out = 4 }
export interface StrikeOpts {
  /** 0..1 how much is loaded into it. 0.5 = normal (default), 1 = Btn.Power held throughout. */
  power?: number;
  /** 0..1 how flush it landed: range, timing, angle. Default 1. */
  quality?: number;
  /** 0..1 share taken by arms, frames or posture. > 0.5 reports Blocked and does not count as landed. Default 0. */
  defended?: number;
  /** Extra multiplier: counters, closing speed, head pinned to the canvas... Default 1. */
  boost?: number;
  /** Override what it hits (default: the strike's own zone). */
  zone?: number;
  /** Victim's anatomical side: -1 left, +1 right, 0 centre / lead leg. Default: the side that limb naturally arrives on. */
  side?: number;
  /** Where on the head or trunk the weapon arrived, metres from its centre: `lat` toward the victim's own right, `up` upward. Decides which spot is marked. */
  lat?: number; up?: number;
  /** Force the result (Checked, Parried, Caught, Slipped...). Default: decided from quality and defended. */
  result?: number;
  /** World contact point. Default strikePoint(). Pass it on the ground, where the pose decides. */
  x?: number; y?: number; z?: number;
  /** Unit direction of force. Default: attacker's facing bent by the strike's arc. */
  dx?: number; dy?: number; dz?: number;
  /** The victim never saw it: chin is not set. */
  unseen?: boolean;
  /** 0..1 chance that a clean head shot finds the button (jaw or temple). Earned by timing: counters, angles, a set-up. */
  flush?: number;
}
const pt = vec3();
/** Set by the last applyStrike, for the combat module's own follow-up logic within the same tick. */
export const lastHit = { impact: 0, result: 0, region: 0, spot: 0 };

/** Skin that is already black can only get a little blacker, so a round-one mark and a round-three mark stay different. */
const fresh = (b: number): number => 1 - 0.8 * b;
/** Which part of a face a blow arrives on. Straights land where they were aimed or strayed to; hooks and kicks on the side they came round. */
function faceSpot(lat: number, up: number, side: number, rising: boolean): Spot {
  const right = side !== 0 ? side > 0 : lat > 0;
  if (rising) return up > 0.05 ? Spot.Nose : side !== 0 || Math.abs(lat) > 0.05 ? (right ? Spot.RightCheek : Spot.LeftCheek) : Spot.Mouth;
  if (side !== 0) return up > 0.035 ? (right ? Spot.RightEye : Spot.LeftEye) : lat * side > 0.05 || lat * side < -0.03 ? (right ? Spot.RightEar : Spot.LeftEar) : up < -0.045 ? Spot.Mouth : right ? Spot.RightCheek : Spot.LeftCheek;
  if (up > 0.055) return Spot.Forehead;
  if (Math.abs(lat) > 0.028) return up > -0.005 ? (right ? Spot.RightEye : Spot.LeftEye) : right ? Spot.RightCheek : Spot.LeftCheek;
  return up < -0.02 ? Spot.Mouth : Spot.Nose;
}
const lerpAttr = (v: number, lo: number, hi: number): number => lo + (hi - lo) * v * 0.01;

/**
 * Resolve one strike that has arrived. Does damage, cuts, stats, stamina drain, stun, knockdown and KO, writes `react`,
 * emits `contact` (and `rocked` / `knockdown`). Never emits `finish`: the referee does that.
 * While grappling it never changes mode except to Unconscious; act on the returned StrikeOutcome instead.
 */
export function applyStrike(s: MatchState, attacker: number, strike: number, o: StrikeOpts, emit: Emit): StrikeOutcome {
  const a = s.fighters[attacker], victim = 1 - attacker, v = s.fighters[victim], def = STRIKES[strike];
  const da = ROSTER[a.def], wc = WEIGHT_CLASSES[s.weightClass], leg = isLegStrike(def), b = v.body;
  const power = o.power ?? 0.5, quality = clamp01(o.quality ?? 1), defended = clamp01(o.defended ?? 0);
  const zone = o.zone ?? def.zone, wside = limbSide(a, def.limb), grappling = s.grapple.pos !== 0;
  const side = o.side ?? (def.arcSide > 0.15 ? -wside : 0);

  // --- energy delivered
  let e = def.damage * bite(def, zone) * lerpAttr(leg ? da.attr.kickPower : da.attr.handPower, 0.62, 1.28) * wc.power * (0.84 + 0.32 * power) * quality * (o.boost ?? 1);
  e *= (1 - 0.52 * fatigueOf(a)) * (1 - (leg ? 0.32 : 0.5) * limbDamage(a, def.limb)) * (a.body.stunTicks > 0 ? 0.75 : 1);
  if (leg) e *= 1 - 0.2 * limbDamage(a, def.limb === Limb.LeadLeg ? Limb.RearLeg : Limb.LeadLeg); // nothing to stand on
  else e *= 1 - 0.2 * legDamage(a, false) - 0.08 * legDamage(a, true); // punches are thrown with the back leg
  const result = o.result ?? (defended > 0.5 ? HitResult.Blocked : quality * (1 - defended) > 0.55 ? HitResult.Clean : HitResult.Partial);
  let impact = e * (1 - defended);
  if (result === HitResult.Parried || result === HitResult.Slipped || result === HitResult.Miss) impact = 0;
  else if (result === HitResult.Checked) impact *= 0.22;
  else if (result === HitResult.Caught) impact *= 0.4;
  const landed = (result === HitResult.Clean || result === HitResult.Partial) && impact > 0.02;

  // --- where
  let region = Region.Head, spot = Spot.Nose;
  if (zone === Zone.Head && o.lat !== undefined && o.up !== undefined) spot = faceSpot(o.lat + randRange(s, -0.025, 0.025), o.up + randRange(s, -0.03, 0.03), side, def.arcUp >= 0.3);
  else if (zone === Zone.Head) {
    const r = rand(s);
    if (side === 0) spot = r < 0.28 ? Spot.Nose : r < 0.52 ? Spot.Mouth : r < 0.67 ? Spot.LeftEye : r < 0.82 ? Spot.RightEye : Spot.Forehead;
    else if (side < 0) spot = r < 0.36 ? Spot.LeftCheek : r < 0.66 ? Spot.LeftEye : r < 0.84 ? Spot.LeftEar : Spot.Mouth;
    else spot = r < 0.36 ? Spot.RightCheek : r < 0.66 ? Spot.RightEye : r < 0.84 ? Spot.RightEar : Spot.Mouth;
  } else if (zone === Zone.Body) {
    region = Region.Body;
    const r = rand(s);
    if (side === 0) spot = r < 0.55 ? Spot.Solar : r < 0.78 ? Spot.LeftRibs : Spot.RightRibs;
    else if (side < 0) spot = r < 0.85 ? Spot.LeftRibs : Spot.Solar;
    else spot = r < lerpAttr(da.attr.accuracy, 0.15, 0.62) ? Spot.Liver : Spot.RightRibs;
  } else {
    const left = side === 0 ? leadIsLeft(v) : side < 0;
    region = left ? Region.LeftLeg : Region.RightLeg;
    spot = def.height < 0.25 ? (left ? Spot.LeftCalf : Spot.RightCalf) : left ? Spot.LeftThigh : Spot.RightThigh;
  }
  // What gets through a guard marks the face or ribs behind it; the arm on the side it came from wears the rest.
  const struck = spot;
  if (result === HitResult.Blocked) {
    const left = side === 0 ? wside > 0 : side < 0;
    region = left ? Region.LeftArm : Region.RightArm; spot = left ? Spot.LeftForearm : Spot.RightForearm;
  }

  // --- what it costs the body
  const absorbed = e * defended;
  if (absorbed > 0.05) {
    const arm = absorbed * TUNE.arm * (leg ? 1.7 : 1);
    if (side <= 0) b.leftArm = clamp01(b.leftArm + arm * (side === 0 ? 0.5 : 1));
    if (side >= 0) b.rightArm = clamp01(b.rightArm + arm * (side === 0 ? 0.5 : 1));
    if (result === HitResult.Blocked) v.bruises[spot] = clamp01(v.bruises[spot] + absorbed * (leg ? 0.075 : 0.035) * fresh(v.bruises[spot]));
    if (v.guard !== Guard.None) wearGuard(s, victim, def.zone === Zone.Head && leg ? absorbed * 0.35 : absorbed, emit); // both arms and a shoulder take a high kick: heavy, but it does not beat them open
    spendStamina(s, victim, absorbed * 0.006);
  }
  let outcome = StrikeOutcome.None, cut = false; const falls = v.fall.n;
  if (result === HitResult.Checked) {
    // Shin met shin. The one who swung pays.
    const hurt = e * TUNE.leg * 1.25 / lerpAttr(da.attr.legToughness, 0.6, 1.3);
    if (wside < 0) a.body.leftLeg = clamp01(a.body.leftLeg + hurt); else a.body.rightLeg = clamp01(a.body.rightLeg + hurt);
    const shin = wside < 0 ? Spot.LeftCalf : Spot.RightCalf; a.bruises[shin] = clamp01(a.bruises[shin] + e * 0.12);
    a.balance = Math.max(0, a.balance - 0.35);
  }
  if (impact > 0) {
    a.stats.damage += impact;
    v.bruises[struck] = clamp01(v.bruises[struck] + impact * (zone === Zone.Legs ? 0.13 : 0.1) * fresh(v.bruises[struck]));
    if (zone === Zone.Head) {
      outcome = headShot(s, attacker, victim, def, impact, o.unseen === true, result === HitResult.Clean && chance(s, o.flush ?? 0.05), grappling, emit);
      const p = cuts(def) * impact * (def.weapon === Weapon.Elbow ? 0.17 : 0.075) * (struck === Spot.Forehead || struck === Spot.LeftEye || struck === Spot.RightEye ? 1.35 : 0.6) * (1 + v.swelling[struck]);
      if (landed && chance(s, Math.min(0.6, p))) {
        cut = true; v.cuts[struck] = clamp01(v.cuts[struck] + randRange(s, 0.18, 0.42)); b.bleed = clamp01(b.bleed + v.cuts[struck] * 0.55);
      } else if (v.cuts[struck] > 0) { v.cuts[struck] = clamp01(v.cuts[struck] + impact * 0.05); b.bleed = clamp01(b.bleed + impact * 0.05); }
    } else if (zone === Zone.Body) outcome = bodyShot(s, victim, struck, impact, grappling);
    else outcome = legShot(s, victim, region, impact, grappling, emit);
  }
  if (landed) {
    const st = a.stats; st.landed++;
    if (def.damage >= 0.3) st.sigLanded++;
    if (zone === Zone.Head) st.headLanded++; else if (zone === Zone.Body) st.bodyLanded++; else st.legLanded++;
  }

  // --- force direction and contact point
  let dx: number, dy: number, dz: number;
  if (o.dx !== undefined && o.dz !== undefined) { dx = o.dx; dy = o.dy ?? 0; dz = o.dz; }
  else {
    const fx = dsin(a.yaw), fz = dcos(a.yaw), across = def.arcSide > 0.15 ? -wside * 0.9 : 0;
    dx = fx - fz * across; dz = fz + fx * across; dy = def.arcUp >= 0.3 ? 0.9 : def.arcUp < 0 ? -0.5 : 0;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz); dx /= l; dy /= l; dz /= l;
  }
  if (o.x !== undefined && o.y !== undefined && o.z !== undefined) { pt.x = o.x; pt.y = o.y; pt.z = o.z; }
  else strikePoint(s, victim, zone, pt, zone === Zone.Legs ? def.height : 0);

  // --- visible reaction: a tap never hides the punch that is still snapping the head back
  const mag = result === HitResult.Blocked ? clamp(e * 0.35, 0.05, 0.7) : result === HitResult.Checked ? 0.3 : clamp(shown(impact * 0.62 + (outcome >= StrikeOutcome.Rocked ? 0.4 : 0)), 0.04, 1.5);
  const r = v.react, live = r.t < r.dur ? r.mag * (1 - r.t / r.dur) : 0;
  if (result !== HitResult.Parried && mag >= live) {
    r.t = 0; r.dur = Math.round(14 + 26 * mag); r.region = region; r.spot = spot; r.strike = strike; r.result = result; r.mag = mag; r.dx = dx; r.dy = dy; r.dz = dz;
  }
  countUnanswered(s, attacker, victim, def, zone, result, mag);
  // He went down from this one, so it is this one that says which way and how hard. Written here because only now is it known.
  if (v.fall.n !== falls) { const f = v.fall; f.region = region; f.mag = mag; f.dx = dx; f.dy = dy; f.dz = dz; }
  emit({ type: 'contact', tick: s.tick, who: attacker, victim, strike, result, region, spot, power: result === HitResult.Blocked ? e * 0.7 : impact, x: pt.x, y: pt.y, z: pt.z, dx, dy, dz, cut });
  lastHit.impact = impact; lastHit.result = result; lastHit.region = region; lastHit.spot = spot;
  return outcome;
}

/** A neck gives way so fast and no faster, however hard the kick. */
const shown = (m: number): number => (m < 1 ? m : 1 + (m - 1) * 0.4);
/** Underneath somebody on the floor. */
const onCanvas = (s: MatchState, who: number): boolean => s.grapple.pos >= Pos.FullGuard && s.grapple.top !== who;
function wearGuard(s: MatchState, who: number, absorbed: number, emit: Emit): void {
  const f = s.fighters[who], hold = 1.3 - 0.45 * ROSTER[f.def].attr.blocking * 0.01;
  f.guardWear = clamp01(f.guardWear + Math.min(GUARD.most, (GUARD.touch + GUARD.weight * absorbed) * (onCanvas(s, who) ? GUARD.floor : 1) * (1 + GUARD.tired * fatigueOf(f)) * hold));
  if (f.guardWear < 1) return;
  f.guardOut = Math.round(GUARD.out + GUARD.outTired * fatigueOf(f)); f.guard = Guard.None; f.guardT = 0;
  emit({ type: 'guardBreak', tick: s.tick, who });
}

/**
 * What a strike adds to `taken`, the count of unanswered strikes. Heads count in full, legs hardly; what the arms take counts a little, what comes through
 * them half; on a man who is hurt or down every one counts more. match/index.ts takes away again, for whatever he does about it, and stops the fight.
 */
export const BEATING = { /** Taken off his own barrage, and off his own beating, by each one he lands. */ back: 1, even: 0.75 };
export const UNANSWERED = {
  head: 1, body: 0.7, legs: 0.35, tap: 0.5, blocked: 0.2, through: 0.75, hurt: 1.5, down: 1.5, under: 1.1,
  /** Made to miss, caught or checked: that is an answer. */ defended: 3,
  /** What each one before it adds to a blow on the head of somebody who is doing nothing about them, and up to how many. */ open: 0.05, openMost: 7,
};
function countUnanswered(s: MatchState, by: number, who: number, def: StrikeDef, zone: number, result: number, mag: number): void {
  const f = s.fighters[who], U = UNANSWERED;
  if (result === HitResult.Parried || result === HitResult.Checked || result === HitResult.Caught || result === HitResult.Slipped) { f.taken = Math.max(0, f.taken - U.defended); return; }
  if (result === HitResult.Miss) return;
  const base = result === HitResult.Blocked ? U.blocked : (zone === Zone.Head ? U.head : zone === Zone.Body ? U.body : U.legs) * (def.damage < 0.3 ? U.tap : 1) * (0.8 + 0.3 * Math.min(1.5, mag)) * (f.guard !== Guard.None ? U.through : 1);
  // One man's barrage is the end of the other's: what he lands himself is the only thing that turns it round.
  const a = s.fighters[by]; f.storm += base; f.beaten += base; a.storm = Math.max(0, a.storm - base * BEATING.back); a.beaten = Math.max(0, a.beaten - base * BEATING.even);
  f.taken += base * (f.mode === Mode.KnockedDown ? U.down : f.body.stun > 0.5 ? U.hurt : onCanvas(s, who) ? U.under : 1);
}

function headShot(s: MatchState, attacker: number, victim: number, def: StrikeDef, impact: number, unseen: boolean, flush: boolean, grappling: boolean, emit: Emit): StrikeOutcome {
  const v = s.fighters[victim], b = v.body, at = ROSTER[v.def].attr, wc = WEIGHT_CLASSES[s.weightClass];
  const conc = impact * shakes(def) * (flush ? TUNE.flush : 1);
  const mass = wc.chin;
  const resist = (TUNE.chinBase + TUNE.chinSlope * at.chin) * mass;
  const vuln = (1 + 1.15 * b.trauma) * (1 + 0.45 * b.stun) * (1 + TUNE.tiredChin * fatigueOf(v)) * (unseen ? 1.22 : 1) * (1 + 0.15 * (1 - v.balance)) * (1 + UNANSWERED.open * Math.min(UNANSWERED.openMost, v.taken));
  const x = (conc * vuln / resist) * randRange(s, 1 - TUNE.noise, 1 + TUNE.noise);
  b.koRisk = clamp01(x / TUNE.ko);
  b.head = clamp01(b.head + (impact * TUNE.head) / mass);
  b.trauma = clamp01(b.trauma + (conc * TUNE.trauma) / resist);
  if (x >= TUNE.ko) { knockOut(s, attacker, victim, def.id, emit); return StrikeOutcome.Out; }
  const down = v.mode === Mode.KnockedDown || v.mode === Mode.GettingUp;
  if (x >= TUNE.drop) {
    b.stun = clamp01(b.stun + 0.8); b.stunTicks = Math.max(b.stunTicks, Math.round(400 * (1.3 - at.recovery * 0.006)));
    b.trauma = clamp01(b.trauma + 0.05);
    if (!grappling && !down) knockDown(s, attacker, victim, Math.round(95 + 80 * (x - TUNE.drop) / (TUNE.ko - TUNE.drop) + 50 * b.trauma), emit);
    else if (b.stunTicks > 0) emit({ type: 'rocked', tick: s.tick, who: victim });
    return StrikeOutcome.Down;
  }
  if (x >= TUNE.wobble) {
    // The legs go but he does not: he runs backwards after his own balance and has to be let off or finished on his feet.
    if (b.stunTicks === 0) emit({ type: 'rocked', tick: s.tick, who: victim });
    b.stun = clamp01(b.stun + 0.55); b.stunTicks = Math.max(b.stunTicks, Math.round(210 * (1.35 - at.recovery * 0.007)));
    b.trauma = clamp01(b.trauma + 0.02);
    if (!grappling && !down) stumble(s, attacker, victim, Math.round(26 + 16 * (x - TUNE.wobble) / (TUNE.drop - TUNE.wobble)));
    v.stagger = clamp01(v.stagger + 0.5); v.balance = Math.max(0, v.balance - 0.45);
    return StrikeOutcome.Rocked;
  }
  if (x >= TUNE.rock) {
    if (b.stunTicks === 0) emit({ type: 'rocked', tick: s.tick, who: victim });
    b.stun = clamp01(b.stun + 0.4); b.stunTicks = Math.max(b.stunTicks, Math.round(130 * (1.35 - at.recovery * 0.007)));
    if (!grappling && !down) setHitAction(v, ActionKind.Stunned, Math.round(26 * (1 - 0.72 * v.stagger)));
    v.stagger = clamp01(v.stagger + 0.5); v.balance = Math.max(0, v.balance - 0.35);
    return StrikeOutcome.Rocked;
  }
  if (x >= TUNE.buzz) { b.stun = clamp01(b.stun + 0.16); return StrikeOutcome.Hurt; }
  return x > 0.35 ? StrikeOutcome.Hurt : StrikeOutcome.None;
}
function bodyShot(s: MatchState, victim: number, spot: Spot, impact: number, grappling: boolean): StrikeOutcome {
  const v = s.fighters[victim], b = v.body, tough = lerpAttr(ROSTER[v.def].attr.bodyToughness, 0.6, 1.25) * WEIGHT_CLASSES[s.weightClass].trunk;
  const h = impact / tough, prime = spot === Spot.Liver ? 1.4 : spot === Spot.Solar ? 1.2 : 1;
  b.body = clamp01(b.body + h * prime * TUNE.body);
  v.stamina = Math.max(0, v.stamina - h * prime * 0.045); v.staminaMax = Math.max(0.3, v.staminaMax - h * prime * 0.009);
  b.wind = clamp01(b.wind + h * prime * 0.2);
  const fold = h * prime * (1 + 1.3 * b.body) * (1 + 0.3 * fatigueOf(v)) * randRange(s, 1 - TUNE.noise, 1 + TUNE.noise);
  // The liver takes a moment to file its complaint.
  if (fold > TUNE.crumple * (1 + 0.4 * v.stagger) && prime > 1 && !grappling && v.mode === Mode.Standing && v.crumpleT === 0) { v.crumpleT = Math.round(randRange(s, 10, 24)); v.crumple = fold / TUNE.crumple; return StrikeOutcome.Hurt; }
  return h > 0.5 ? StrikeOutcome.Hurt : StrikeOutcome.None;
}
function legShot(s: MatchState, victim: number, region: Region, impact: number, grappling: boolean, emit: Emit): StrikeOutcome {
  const v = s.fighters[victim], b = v.body, tough = lerpAttr(ROSTER[v.def].attr.legToughness, 0.6, 1.25) * WEIGHT_CLASSES[s.weightClass].legs;
  // A kick into the legs of a man lying down has nothing to fold them against.
  const h = (impact / tough) * (v.mode === Mode.KnockedDown ? 0.4 : 1), left = region === Region.LeftLeg;
  const dmg = clamp01((left ? b.leftLeg : b.rightLeg) + h * TUNE.leg);
  if (left) b.leftLeg = dmg; else b.rightLeg = dmg;
  v.balance = Math.max(0, v.balance - h * (0.16 + 0.3 * dmg));
  if (grappling || v.mode !== Mode.Standing) return h > 0.5 ? StrikeOutcome.Hurt : StrikeOutcome.None;
  // A leg that has had enough stops holding him up.
  if (dmg >= 1 || (dmg > 0.7 && h * dmg * randRange(s, 0.8, 1.2) > 0.72)) { knockDown(s, 1 - victim, victim, Math.round(40 + 50 * dmg), emit); return StrikeOutcome.Down; }
  return h > 0.5 ? StrikeOutcome.Hurt : StrikeOutcome.None;
}
/** Replace whatever he was doing with a reaction, never letting it shorten the recovery he already owed. */
export function setHitAction(v: FighterState, kind: ActionKind, ticks: number): void {
  const a = v.action, owed = a.kind === ActionKind.Strike || a.kind === ActionKind.HitReact || a.kind === ActionKind.Stunned || a.kind === ActionKind.Stumble ? a.startup + a.active + a.recovery - a.t : 0;
  const left = a.kind === ActionKind.Strike && a.t < a.startup ? 0 : Math.max(0, owed);
  a.kind = kind; a.strike = 0; a.phase = 0; a.t = 0; a.startup = 0; a.active = 0; a.recovery = Math.max(ticks, Math.min(left, 30)); a.power = 0; a.resolved = -1; a.dir = 0; a.combo = 0; a.seq = 0;
  v.headMove = 0; v.headT = 0;
}
/** Lose his feet without going down. `action.dir` is the way he is carried, in his own frame like a Burst: 0 forward, + right. */
export function stumble(s: MatchState, attacker: number, victim: number, ticks: number): void {
  const v = s.fighters[victim], a = s.fighters[attacker];
  setHitAction(v, ActionKind.Stumble, Math.round(ticks * (1 - 0.65 * v.stagger)));
  v.action.dir = wrapAngle(v.yaw - yawTo(a.x, a.z, v.x, v.z));
}
export function clearAction(f: FighterState): void {
  const a = f.action;
  a.kind = 0; a.strike = 0; a.phase = 0; a.t = 0; a.startup = 0; a.active = 0; a.recovery = 0; a.power = 0; a.resolved = -1; a.dir = 0; a.combo = 0; a.seq = 0;
}
/** Write down how he goes down, for the picture (see FallState). Changes nothing the fight reads. The blow itself is not in `react` yet: applyStrike adds it. */
function recordFall(s: MatchState, attacker: number, victim: number, out: number): void {
  const v = s.fighters[victim], o = s.fighters[attacker], r = v.react, f = v.fall;
  f.n++; f.x = v.x; f.z = v.z; f.yaw = v.yaw; f.vx = v.vx; f.vz = v.vz; f.hx = v.hx; f.hy = v.hy; f.hz = v.hz; f.stance = v.stance;
  f.region = r.region; f.mag = r.mag; f.dx = r.dx; f.dy = r.dy; f.dz = r.dz; f.out = out; f.ox = o.x; f.oz = o.z; f.oyaw = o.yaw; f.rx = s.ref.x; f.rz = s.ref.z;
  let h = Math.imul(s.tick + 1, 0x9e3779b1) ^ Math.imul(f.n * 7 + victim, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); f.seed = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
/** Put a standing fighter on the canvas, conscious. `minTicks` before they can start to get up. */
export function knockDown(s: MatchState, attacker: number, victim: number, minTicks: number, emit: Emit): void {
  const v = s.fighters[victim];
  recordFall(s, attacker, victim, 0);
  clearAction(v); v.mode = Mode.KnockedDown; v.modeT = 0; v.downT = minTicks; v.guard = 0; v.guardT = 0; v.headMove = 0; v.headT = 0; v.hx = 0; v.hy = 0; v.hz = 0;
  v.crumpleT = 0; v.vx *= 0.4; v.vz *= 0.4; v.kx *= 0.4; v.kz *= 0.4; v.balance = 0.4; v.buffer = 0; v.bufferT = 0; v.next = 0; v.offbeat = 0;
  v.body.knockdowns++; s.fighters[attacker].stats.knockdowns++;
  emit({ type: 'knockdown', tick: s.tick, who: victim });
}
/** Lights out. Works standing or mid-grapple; records the strike so the referee can call it. */
export function knockOut(s: MatchState, attacker: number, victim: number, strike: StrikeId, emit: Emit): void {
  const v = s.fighters[victim], fell = v.mode === Mode.Standing || v.mode === Mode.GettingUp;
  if (fell) recordFall(s, attacker, victim, 1);
  clearAction(v); v.mode = Mode.Unconscious; v.modeT = 0; v.guard = 0; v.guardT = 0; v.headMove = 0; v.headT = 0; v.hx = 0; v.hy = 0; v.hz = 0;
  v.body.stun = 1; v.body.stunTicks = 0; v.crumpleT = 0; v.buffer = 0; v.bufferT = 0; v.next = 0; v.offbeat = 0;
  s.finishStrike = strike;
  if (fell) { v.body.knockdowns++; s.fighters[attacker].stats.knockdowns++; emit({ type: 'knockdown', tick: s.tick, who: victim }); }
}
