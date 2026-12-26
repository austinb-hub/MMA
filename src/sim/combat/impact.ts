/**
 * How hard something arrives. What a strike does is its own weight times the square of the speed it meets him with: how fast the limb comes, and how
 * fast the part it hits is coming to meet it or getting away. What it was thrown at does not matter, only what it hits.
 */
import type { FighterState } from '../../shared/state';
import type { StrikeDef } from '../../shared/strike';
import { StrikeId as S, Weapon as W, Zone } from '../../shared/ids';
import { TICK_RATE } from '../../shared/constants';
import { clamp, dcos, dsin } from '../../shared/math';
import { ROSTER } from '../../data/roster';
import { Vol, isLegVolume, volCentre, type Vec3 } from './body';
import { isLegStrike } from './strikes';

/** Metres a second at contact for an ordinary fighter. Punches about 6 to 11 (Walilko 2005, Whiting 1988), round kicks 13 to 18, turning kicks a little more, knees and pushes slower. */
const BY_WEAPON: Record<number, number> = { [W.Fist]: 9, [W.Elbow]: 9, [W.Knee]: 8, [W.Shin]: 15, [W.Foot]: 9, [W.Heel]: 11 };
const OWN: Partial<Record<S, number>> = {
  [S.Jab]: 7, [S.BodyJab]: 6.5, [S.LeadHook]: 10, [S.RearHook]: 10.5, [S.Overhand]: 10.5, [S.SpinningBackfist]: 13, [S.SpinningElbow]: 11, [S.SupermanPunch]: 11,
  [S.LeadLowKick]: 12, [S.RearLowKick]: 14, [S.CalfKick]: 14, [S.LeadHeadKick]: 15, [S.RearHeadKick]: 16.5, [S.SpinningHeelKick]: 18, [S.TornadoKick]: 18, [S.QuestionMarkKick]: 15.5, [S.FrontKickHead]: 11, [S.FlyingKnee]: 9.5, [S.SwitchKnee]: 9.5,
};
export const speedOf = (d: StrikeDef): number => OWN[d.id] ?? BY_WEAPON[d.weapon];
/** Shaking and cutting on a head, also for what was meant for ribs or legs: a shin is a shin. */
const SHAKE: Record<number, number> = { [W.Fist]: 0.88, [W.Elbow]: 0.75, [W.Knee]: 1, [W.Shin]: 1, [W.Foot]: 0.9, [W.Heel]: 1 }, CUT: Record<number, number> = { [W.Fist]: 0.3, [W.Elbow]: 0.9, [W.Knee]: 0.5, [W.Shin]: 0.45, [W.Foot]: 0.2, [W.Heel]: 0.5 };
export const shakes = (d: StrikeDef): number => (d.zone === Zone.Head || d.concussive > 0 ? Math.max(0.45, d.concussive) : SHAKE[d.weapon]);
export const cuts = (d: StrikeDef): number => (d.zone === Zone.Head || d.cutting > 0 ? d.cutting : CUT[d.weapon]);

/**
 * The table gives every strike the damage it does where it is usually thrown. A head takes less than ribs before something happens, so the same shin counts for
 * more on it; and a kick meant for the head that meets a shoulder blade or the ribs is a body kick.
 */
const ON_HEAD: Record<number, number> = { [W.Fist]: 1.05, [W.Elbow]: 1, [W.Knee]: 1.5, [W.Shin]: 1.8, [W.Foot]: 1.6, [W.Heel]: 1.6 };
export const bite = (d: StrikeDef, zone: number): number => (zone === d.zone ? 1 : zone === Zone.Head ? ON_HEAD[d.weapon] : d.zone === Zone.Head ? 1 / ON_HEAD[d.weapon] : 1);

/** Where head, trunk and legs of both were at the start of this tick. Written and read inside one stepCombat call. */
const was = new Float64Array(2 * Vol.COUNT * 3), c: Vec3 = { x: 0, y: 0, z: 0 };
export function remark(who: number): void { for (let k = 0; k < Vol.COUNT; k++) { volCentre(k, c); const i = (who * Vol.COUNT + k) * 3; was[i] = c.x; was[i + 1] = c.y; was[i + 2] = c.z; } }
/** Ticks from neutral to full displacement for a fresh man, by HeadMove. The hips drop slower than the shoulders turn. */
export const OUT_TICKS = [0, 7, 7, 8, 10, 10, 10] as const;
/** What his own legs carry him forward with an ordinary strike is in the table already. */ const STEP = 0.5;
/**
 * Metres a second by which the gap closed besides the strike itself. `from`: where the weapon came from; the volumes in body.ts are his, as they are now.
 * Positive when he moves into it. Legs are measured with the body, or every step would count as a kick of its own.
 */
export function meeting(f: FighterState, who: number, v: FighterState, vol: number, from: Vec3): number {
  volCentre(vol, c); const i = (who * Vol.COUNT + vol) * 3, leg = isLegVolume(vol); let vx = leg ? v.vx : (c.x - was[i]) * TICK_RATE, vy = leg ? 0 : (c.y - was[i + 1]) * TICK_RATE, vz = leg ? v.vz : (c.z - was[i + 2]) * TICK_RATE;
  // A slip or a duck brakes at its end, but the weight of the man is still on its way: until just after it he goes as fast as on the whole of it.
  const n = OUT_TICKS[v.headMove]; if (vol === Vol.Head && n > 0 && v.headT <= n + 4) {
    const k = TICK_RATE / (n - 2), fx = dsin(v.yaw), fz = dcos(v.yaw), wx = v.vx + (fx * v.hz - fz * v.hx) * k, wy = v.hy * k, wz = v.vz + (fz * v.hz + fx * v.hx) * k; if (wx * wx + wy * wy + wz * wz > vx * vx + vy * vy + vz * vz) { vx = wx; vy = wy; vz = wz; }
  }
  const dx = from.x - c.x, dy = from.y - c.y, dz = from.z - c.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-6) return 0;
  const his = (vx * dx + vy * dy + vz * dz) / l, gx = v.x - f.x, gz = v.z - f.z, mine = (f.vx * gx + f.vz * gz) / Math.max(1e-6, Math.sqrt(gx * gx + gz * gz));
  return clamp(his, -4, 5) + (mine > 0 ? Math.max(0, mine - STEP) : mine) * 0.5;
}
/** The square of how much faster than usual they meet. 1 = an ordinary strike at somebody who stands still. */
export function speedFactor(f: FighterState, d: StrikeDef, closing: number): number {
  const at = ROSTER[f.def].attr, own = 0.86 + 0.2 * (isLegStrike(d) ? at.kickSpeed : at.handSpeed) * 0.01, r = clamp(own + closing / speedOf(d), 0.6, 1.6); return r * r;
}
