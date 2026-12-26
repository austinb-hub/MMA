/**
 * What blows do to where two bodies are. A blow is momentum: so many kilograms arriving at such a speed. It goes into whoever stops it, on
 * the chin or on the gloves, and what it does to him depends on how much of him there is. The man who threw it gets some of it back,
 * and when nothing stops it, it takes him along.
 *
 * Kept apart from walking (`kx, kz` in the state): a man who has been knocked back still has his own legs, so controls answer at once,
 * but nobody can simply switch off the speed somebody else has given him.
 *
 * Measured: an Olympic boxer's straight punch is about 2.9 kg at 9.1 m/s, 26 Ns (Walilko et al. 2005); more in the heavier classes, by
 * effective mass and not by speed. For kicks there are speeds and forces but no agreed impulse; 45 to 95 Ns is our estimate from the mass of a leg.
 */
import type { FighterState } from '../../shared/state';
import type { StrikeDef } from '../../shared/strike';
import { Weapon, Zone } from '../../shared/ids';
import { clamp01 } from '../../shared/math';
import { DT } from '../../shared/constants';
import { ROSTER } from '../../data/roster';

/** The man the numbers are written for, kg. */ export const REF_MASS = 70.3;
export const massOf = (f: FighterState): number => Math.max(40, ROSTER[f.def].physique.massKg);
/** x to the power 0.6 for the range a body can have, from square roots alone (the simulation may use nothing else). */
const p06 = (x: number): number => { const r = Math.sqrt(x); return r * (0.84 + 0.16 * r); };

/** Newton seconds a clean one carries. `load` 0.5 plain .. 1 with everything behind it. */
export function momentumOf(f: FighterState, d: StrikeDef, load: number): number {
  const at = ROSTER[f.def].attr, w = d.weapon, leg = w === Weapon.Shin || w === Weapon.Foot || w === Weapon.Heel || w === Weapon.Knee;
  const base = w === Weapon.Fist ? 10 + 17 * d.damage : w === Weapon.Elbow ? 8 + 13 * d.damage : w === Weapon.Knee ? 18 + 24 * d.damage : w === Weapon.Shin ? 18 + 30 * Math.min(1.6, d.damage) /* a kick to the head hurts more and pushes no more */ : w === Weapon.Foot ? (d.zone === Zone.Body ? 58 + 40 * d.damage : 28 + 20 * d.damage) : d.zone === Zone.Body ? 38 + 32 * d.damage : 25 + 20 * d.damage;
  return base * p06(massOf(f) / REF_MASS) * (0.8 + 0.4 * (leg ? at.kickPower : at.handPower) * 0.01) * (0.86 + 0.28 * load);
}
/** A man who is hit also gives ground by himself: he ends up further back than a sack of his weight would. */ const GIVES = 1.6;
/** Sends him off along (dx, dz) with `ns` Newton seconds. */
export function push(f: FighterState, dx: number, dz: number, ns: number): void {
  const l = Math.sqrt(dx * dx + dz * dz); if (l < 1e-6) return;
  // Two blows add up, but nobody is shot across the cage.
  const v = ((ns * GIVES) / massOf(f) / l) * (1 + 0.25 * clamp01((0.6 - f.stamina) / 0.6) + 0.3 * (1 - f.balance)), x = f.kx + dx * v, z = f.kz + dz * v, n = Math.sqrt(x * x + z * z), k = n > 2 ? 2 / n : 1;
  f.vx += x * k - f.kx; f.vz += z * k - f.kz; f.kx = x * k; f.kz = z * k;
}
/** One tick of catching himself: the harder he was sent off the harder he works, and with nothing under him it takes longer. */
export function stepPush(f: FighterState, standing: boolean): void {
  const v = Math.sqrt(f.kx * f.kx + f.kz * f.kz); if (v === 0) return;
  const a = standing ? (2.2 + 2.2 * v) * (0.55 + 0.45 * clamp01(f.balance)) : 5, k = v <= a * DT ? 0 : 1 - (a * DT) / v;
  f.kx *= k; f.kz *= k;
}
/** Where the other man, the fence or a hold stopped him, the push is gone as well. */
export function stopPush(f: FighterState, nx: number, nz: number): void { const v = f.kx * nx + f.kz * nz; if (v > 0) { f.kx -= nx * v; f.kz -= nz * v; } }
/** How much of an ordinary man's shaking a blow of the same size does to him: there is more of him to shake. 1 at 70 kg, 0.6 at 113. */
export const givesWay = (f: FighterState): number => REF_MASS / massOf(f);
/** Seconds from the blow until his weight is on the canvas (tools/probe/drop.ts: 24 to 28 ticks for a man who catches himself, 26 to 40 for one who is out). Sound and camera wait for it. */ export const fallTime = (f: FighterState): number => (f.fall.out ? 0.52 : 0.42);
