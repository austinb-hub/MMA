/**
 * OWNER: Agent 1. Every technique in the game, one row each. Drives hit registration, damage AND animation timing.
 *
 * READING THE GEOMETRY
 *  - Ranges are centre-to-centre distance AT CONTACT (after `step` has been taken), for a 1.80 m man with 1.83 m reach.
 *    Use rangeScale() for anyone else.
 *  - arcSide: how far (m) the weapon bulges out to the striking limb's own side mid-flight. 0 = straight down the pipe,
 *    0.35+ = hook / roundhouse. It returns across the target, so the force at contact points inward.
 *  - arcUp: > 0 rises from below (uppercuts, knees, teeps); < 0 comes down over the top (overhand, hammerfist).
 *  - commit scales everything that hurts when it goes wrong: balance lost, extra recovery, being turned, stamina.
 */
import type { StrikeDef } from '../../shared/strike';
import { Limb, StrikeId as S, Weapon as W, Zone as Z } from '../../shared/ids';

const { LeadHand: LH, RearHand: RH, LeadLeg: LL, RearLeg: RL } = Limb;
type Row = [
  id: S, name: string, limb: Limb, weapon: W, zone: Z,
  startup: number, active: number, recovery: number, whiff: number,
  minRange: number, bestRange: number, maxRange: number,
  damage: number, concussive: number, cutting: number, stamina: number, commit: number,
  arcSide: number, arcUp: number, height: number, step: number, hipTurn: number, weight: number, flags?: 'spin' | 'air',
];
const ROWS: Row[] = [
  // id, name, limb, weapon, zone,                                       st ac re wh   min  best  max    dmg  conc  cut  stam  commit arcS  arcU  height step hip  weight
  [S.Jab, 'Jab', LH, W.Fist, Z.Head,                                      9, 3, 11, 3, 0.55, 1.08, 1.34, 0.34, 0.5, 0.35, 0.009, 0.1, 0, 0, 0.93, 0.16, 0.35, 0.35],
  [S.Cross, 'Cross', RH, W.Fist, Z.Head,                                 12, 3, 16, 6, 0.6, 1.05, 1.3, 1.02, 0.88, 0.35, 0.014, 0.3, 0.03, 0, 0.93, 0.14, 0.95, 0.6],
  [S.LeadHook, 'Lead hook', LH, W.Fist, Z.Head,                          13, 3, 17, 9, 0.5, 0.86, 1.1, 1, 0.9, 0.3, 0.015, 0.35, 0.36, 0, 0.92, 0.1, 1, -0.1],
  [S.RearHook, 'Rear hook', RH, W.Fist, Z.Head,                          15, 3, 19, 10, 0.5, 0.88, 1.12, 1.12, 0.9, 0.3, 0.017, 0.42, 0.38, 0, 0.92, 0.1, 1.15, 0.6],
  [S.LeadUppercut, 'Lead uppercut', LH, W.Fist, Z.Head,                  12, 3, 17, 9, 0.4, 0.74, 0.96, 0.92, 0.95, 0.15, 0.015, 0.36, 0.08, 0.45, 0.9, 0.06, 0.8, -0.1],
  [S.RearUppercut, 'Rear uppercut', RH, W.Fist, Z.Head,                  14, 3, 19, 11, 0.4, 0.76, 1, 1.02, 0.95, 0.15, 0.018, 0.42, 0.08, 0.5, 0.9, 0.08, 1, 0.5],
  [S.Overhand, 'Overhand', RH, W.Fist, Z.Head,                           17, 3, 24, 14, 0.55, 0.98, 1.24, 1.24, 0.9, 0.35, 0.024, 0.6, 0.24, -0.3, 0.94, 0.24, 1.2, 0.85],
  [S.BodyJab, 'Jab to the body', LH, W.Fist, Z.Body,                     11, 3, 14, 5, 0.55, 1.05, 1.3, 0.3, 0, 0, 0.009, 0.18, 0, 0, 0.67, 0.18, 0.35, 0.45],
  [S.BodyCross, 'Cross to the body', RH, W.Fist, Z.Body,                 14, 3, 18, 7, 0.6, 1.02, 1.26, 0.78, 0, 0, 0.016, 0.34, 0.03, 0, 0.67, 0.18, 0.95, 0.65],
  [S.LeadBodyHook, 'Lead hook to the body', LH, W.Fist, Z.Body,          14, 3, 18, 9, 0.42, 0.78, 1.02, 0.92, 0, 0, 0.016, 0.36, 0.32, 0.12, 0.64, 0.12, 1, -0.15],
  [S.RearBodyHook, 'Rear hook to the body', RH, W.Fist, Z.Body,          16, 3, 20, 10, 0.42, 0.8, 1.04, 0.98, 0, 0, 0.018, 0.4, 0.32, 0.12, 0.64, 0.12, 1.1, 0.5],
  [S.LeadElbow, 'Lead elbow', LH, W.Elbow, Z.Head,                       10, 3, 16, 8, 0.35, 0.68, 0.88, 0.9, 0.6, 0.9, 0.014, 0.32, 0.26, 0, 0.92, 0.08, 1, 0.1],
  [S.RearElbow, 'Rear elbow', RH, W.Elbow, Z.Head,                       12, 3, 18, 9, 0.35, 0.7, 0.9, 1.15, 0.7, 0.95, 0.017, 0.38, 0.26, -0.08, 0.93, 0.1, 1.15, 0.6],
  [S.SpinningElbow, 'Spinning elbow', RH, W.Elbow, Z.Head,               20, 4, 26, 20, 0.4, 0.74, 0.98, 1.75, 0.85, 0.9, 0.03, 0.75, 0.3, 0, 0.93, 0.16, 5.6, 0.4, 'spin'],
  [S.SpinningBackfist, 'Spinning backfist', RH, W.Fist, Z.Head,          21, 4, 28, 22, 0.65, 1.08, 1.34, 1.4, 0.85, 0.5, 0.03, 0.72, 0.42, 0, 0.93, 0.2, 5.6, 0.4, 'spin'],
  [S.SupermanPunch, 'Superman punch', RH, W.Fist, Z.Head,                22, 4, 28, 14, 0.65, 1.04, 1.34, 1.35, 0.85, 0.4, 0.032, 0.7, 0.04, -0.1, 0.94, 0.75, 1.1, 0.8, 'air'],
  [S.LeadTeep, 'Lead teep', LL, W.Foot, Z.Body,                          14, 4, 22, 10, 0.8, 1.3, 1.53, 0.45, 0, 0, 0.018, 0.3, 0, 0.3, 0.6, 0.22, -0.25, -0.6],
  [S.RearTeep, 'Rear teep', RL, W.Foot, Z.Body,                          17, 4, 26, 14, 0.8, 1.31, 1.56, 0.7, 0, 0, 0.026, 0.4, 0, 0.32, 0.61, 0.26, 0.7, 0.4],
  [S.FrontKickHead, 'Front kick to the face', RL, W.Foot, Z.Head,        19, 4, 28, 17, 0.8, 1.18, 1.4, 1.35, 0.95, 0.35, 0.027, 0.62, 0, 0.55, 0.9, 0.16, 0.7, 0.4],
  [S.LeadLowKick, 'Inside low kick', LL, W.Shin, Z.Legs,                 13, 3, 18, 8, 0.65, 1.1, 1.36, 0.56, 0, 0, 0.014, 0.28, 0.28, 0.05, 0.33, 0.06, 0.6, -0.6],
  [S.RearLowKick, 'Low kick', RL, W.Shin, Z.Legs,                        19, 3, 22, 13, 0.65, 1.14, 1.42, 0.95, 0, 0, 0.02, 0.42, 0.42, -0.05, 0.33, 0.14, 1.35, 0.5],
  [S.CalfKick, 'Calf kick', RL, W.Shin, Z.Legs,                          17, 3, 21, 12, 0.85, 1.26, 1.46, 0.8, 0, 0, 0.022, 0.38, 0.34, 0, 0.17, 0.12, 1.1, 0.4],
  [S.LeadBodyKick, 'Lead body kick', LL, W.Shin, Z.Body,                 19, 4, 24, 13, 0.7, 1.18, 1.44, 1.12, 0, 0, 0.022, 0.45, 0.42, 0.15, 0.62, 0.12, 1.2, -0.7],
  [S.RearBodyKick, 'Rear body kick', RL, W.Shin, Z.Body,                 21, 4, 28, 16, 0.7, 1.2, 1.48, 1.5, 0, 0, 0.027, 0.55, 0.5, 0.15, 0.62, 0.16, 1.6, 0.6],
  [S.LeadHeadKick, 'Lead head kick', LL, W.Shin, Z.Head,                 22, 4, 27, 20, 0.75, 1.14, 1.35, 1.25, 1, 0.45, 0.028, 0.66, 0.44, 0.3, 0.92, 0.14, 1.4, -0.8],
  [S.RearHeadKick, 'Rear head kick', RL, W.Shin, Z.Head,                 25, 4, 34, 24, 0.75, 1.16, 1.38, 1.42, 1, 0.45, 0.034, 0.78, 0.52, 0.3, 0.92, 0.18, 1.8, 0.7],
  [S.SpinningBackKick, 'Spinning back kick', RL, W.Heel, Z.Body,         24, 4, 32, 24, 0.8, 1.24, 1.49, 1.75, 0, 0, 0.034, 0.75, 0.05, 0.1, 0.62, 0.2, 4.2, 0.3, 'spin'],
  [S.SpinningHeelKick, 'Spinning heel kick', RL, W.Heel, Z.Head,         28, 5, 38, 28, 0.85, 1.18, 1.4, 2.05, 1, 0.5, 0.042, 0.9, 0.55, 0.2, 0.93, 0.2, 5.8, 0.3, 'spin'],
  [S.LeadKnee, 'Lead knee', LL, W.Knee, Z.Body,                          14, 3, 20, 9, 0.35, 0.74, 0.98, 1.1, 0.9, 0.4, 0.018, 0.38, 0, 0.4, 0.62, 0.14, 0.4, -0.5],
  [S.RearKnee, 'Rear knee', RL, W.Knee, Z.Body,                          16, 3, 23, 11, 0.35, 0.76, 1.02, 1.4, 0.95, 0.4, 0.022, 0.46, 0, 0.45, 0.62, 0.22, 0.9, 0.5],
  [S.FlyingKnee, 'Flying knee', RL, W.Knee, Z.Head,                      23, 5, 34, 24, 0.4, 0.78, 1.1, 1.7, 1, 0.6, 0.05, 0.9, 0, 0.5, 0.92, 1, 0.9, 0.3, 'air'],
  // --- clinch: A2 decides when, applyStrike decides what it does. Ranges are nominal.
  [S.ClinchKneeBody, 'Knee to the body', RL, W.Knee, Z.Body,             13, 3, 16, 4, 0.3, 0.55, 0.85, 0.85, 0, 0, 0.016, 0.3, 0.05, 0.4, 0.62, 0, 0.7, 0.3],
  [S.ClinchKneeHead, 'Knee to the head', RL, W.Knee, Z.Head,             17, 3, 20, 8, 0.3, 0.55, 0.85, 1.35, 1, 0.5, 0.024, 0.45, 0, 0.6, 0.8, 0, 0.8, 0.3],
  [S.ClinchKneeThigh, 'Knee to the thigh', LL, W.Knee, Z.Legs,           10, 3, 12, 2, 0.3, 0.55, 0.85, 0.3, 0, 0, 0.007, 0.12, 0.05, 0.2, 0.33, 0, 0.3, -0.3],
  [S.ClinchElbow, 'Clinch elbow', RH, W.Elbow, Z.Head,                   11, 3, 16, 5, 0.3, 0.55, 0.85, 0.9, 0.6, 0.95, 0.014, 0.28, 0.22, -0.05, 0.92, 0, 0.8, 0.4],
  [S.ClinchHook, 'Clinch hook', RH, W.Fist, Z.Head,                      11, 3, 14, 4, 0.3, 0.55, 0.85, 0.5, 0.75, 0.2, 0.01, 0.2, 0.26, 0, 0.92, 0, 0.6, 0.3],
  [S.ClinchUppercut, 'Clinch uppercut', RH, W.Fist, Z.Head,              11, 3, 15, 5, 0.3, 0.55, 0.85, 0.65, 0.85, 0.1, 0.012, 0.22, 0.05, 0.4, 0.9, 0, 0.6, 0.3],
  [S.ClinchFootStomp, 'Foot stomp', LL, W.Heel, Z.Legs,                   9, 3, 12, 2, 0.3, 0.55, 0.85, 0.14, 0, 0, 0.005, 0.08, 0, -0.3, 0.03, 0, 0, -0.4],
  // --- ground, from top
  [S.GnpStraight, 'Ground straight', RH, W.Fist, Z.Head,                 12, 3, 15, 4, 0.2, 0.5, 0.9, 0.72, 0.8, 0.4, 0.012, 0.25, 0, -0.35, 0.92, 0, 0.6, 0],
  [S.GnpHook, 'Ground hook', LH, W.Fist, Z.Head,                         12, 3, 15, 4, 0.2, 0.45, 0.85, 0.6, 0.8, 0.3, 0.011, 0.22, 0.3, -0.1, 0.92, 0, 0.6, 0],
  [S.GnpHammerfist, 'Hammerfist', RH, W.Fist, Z.Head,                    10, 3, 11, 3, 0.2, 0.45, 0.85, 0.5, 0.75, 0.3, 0.008, 0.15, 0.05, -0.5, 0.92, 0, 0.4, 0],
  [S.GnpElbow, 'Ground elbow', RH, W.Elbow, Z.Head,                      13, 3, 17, 5, 0.2, 0.35, 0.7, 0.88, 0.7, 1, 0.014, 0.28, 0.2, -0.3, 0.92, 0, 0.7, 0],
  [S.GnpBody, 'Ground body shot', LH, W.Fist, Z.Body,                    11, 3, 13, 3, 0.2, 0.45, 0.85, 0.45, 0, 0, 0.009, 0.15, 0.25, -0.1, 0.64, 0, 0.5, 0],
  [S.GnpKneeBody, 'Ground knee to the body', RL, W.Knee, Z.Body,         14, 3, 18, 5, 0.2, 0.45, 0.8, 0.75, 0, 0, 0.015, 0.28, 0.2, 0, 0.62, 0, 0.5, 0],
  // --- ground, from bottom
  [S.GuardPunch, 'Punch from guard', RH, W.Fist, Z.Head,                 11, 3, 13, 3, 0.2, 0.45, 0.8, 0.22, 0.5, 0.25, 0.008, 0.1, 0.1, 0.1, 0.92, 0, 0.3, 0],
  [S.GuardElbow, 'Elbow from guard', RH, W.Elbow, Z.Head,                13, 3, 16, 4, 0.2, 0.35, 0.65, 0.45, 0.4, 0.95, 0.011, 0.15, 0.2, 0.05, 0.92, 0, 0.4, 0],
  [S.Upkick, 'Upkick', RL, W.Heel, Z.Head,                               14, 4, 20, 8, 0.5, 0.95, 1.3, 1, 1, 0.35, 0.02, 0.35, 0, 0.6, 0.85, 0, 0.3, 0],
  // --- the ends of combinations. Nobody can throw them cold: they are what the strikes before them have wound up. See comboBook.ts.
  [S.GazelleHook, 'Gazelle hook', LH, W.Fist, Z.Head,                    18, 3, 24, 16, 0.5, 0.9, 1.2, 1.5, 0.95, 0.35, 0.024, 0.6, 0.36, 0.1, 0.92, 0.5, 1.2, 0.2, 'air'],
  [S.BoloPunch, 'Bolo punch', RH, W.Fist, Z.Head,                        20, 3, 23, 14, 0.4, 0.84, 1.1, 1.5, 0.98, 0.2, 0.024, 0.55, 0.1, 0.5, 0.9, 0.16, 1.1, 0.5],
  [S.ShovelHook, 'Shovel hook', LH, W.Fist, Z.Body,                      16, 3, 21, 11, 0.38, 0.76, 1.02, 1.4, 0, 0, 0.021, 0.45, 0.2, 0.3, 0.63, 0.14, 1, -0.2],
  [S.FallingOverhand, 'Falling overhand', RH, W.Fist, Z.Head,            19, 3, 28, 18, 0.55, 1, 1.28, 1.6, 0.95, 0.45, 0.028, 0.72, 0.2, -0.38, 0.95, 0.42, 1.3, 0.95, 'air'],
  [S.RisingElbow, 'Rising elbow', RH, W.Elbow, Z.Head,                   15, 3, 22, 11, 0.32, 0.68, 0.94, 1.5, 0.9, 0.9, 0.022, 0.48, 0.04, 0.5, 0.9, 0.2, 0.9, 0.5],
  [S.LeapingElbow, 'Leaping elbow', LH, W.Elbow, Z.Head,                 20, 3, 28, 18, 0.4, 0.86, 1.12, 1.7, 0.85, 1, 0.03, 0.7, 0.24, -0.24, 0.94, 0.45, 1, 0.5, 'air'],
  [S.QuestionMarkKick, 'Question mark kick', RL, W.Shin, Z.Head,         27, 4, 33, 24, 0.75, 1.14, 1.38, 1.65, 1, 0.45, 0.036, 0.78, 0.5, 0.25, 0.92, 0.18, 1.8, 0.6],
  [S.SwitchKick, 'Switch kick', LL, W.Shin, Z.Body,                      19, 4, 26, 15, 0.7, 1.18, 1.46, 1.65, 0, 0, 0.026, 0.55, 0.46, 0.15, 0.62, 0.16, 1.5, -0.7],
  [S.AxeKick, 'Axe kick', LL, W.Heel, Z.Head,                            25, 4, 30, 20, 0.7, 1.06, 1.3, 1.6, 0.95, 0.6, 0.034, 0.72, 0.06, -0.4, 0.95, 0.16, 0.4, -0.5],
  [S.TornadoKick, 'Tornado kick', RL, W.Shin, Z.Head,                    29, 5, 38, 28, 0.8, 1.18, 1.44, 2, 1, 0.5, 0.044, 0.88, 0.5, 0.2, 0.92, 0.35, 5.6, 0.2, 'spin'],
  [S.SideKick, 'Side kick', RL, W.Heel, Z.Body,                          20, 4, 28, 18, 0.8, 1.3, 1.58, 1.5, 0, 0, 0.028, 0.6, 0, 0.12, 0.62, 0.3, 1.6, 0.2],
  [S.SwitchKnee, 'Flying switch knee', LL, W.Knee, Z.Head,               22, 5, 32, 22, 0.42, 0.88, 1.16, 1.75, 1, 0.6, 0.042, 0.82, 0, 0.5, 0.92, 0.8, 0.8, -0.3, 'air'],
];

const none: StrikeDef = {
  id: S.None, name: '', limb: LH, weapon: W.Fist, zone: Z.Head, startup: 1, active: 1, recovery: 1, whiff: 0,
  minRange: 0, bestRange: 1, maxRange: 1, damage: 0, concussive: 0, cutting: 0, stamina: 0, commit: 0,
  arcSide: 0, arcUp: 0, height: 0.5, step: 0, hipTurn: 0, weight: 0, spinning: false, airborne: false,
};
const table: StrikeDef[] = new Array(S.COUNT).fill(none);
for (const [id, name, limb, weapon, zone, startup, active, recovery, whiff, minRange, bestRange, maxRange, damage, concussive, cutting, stamina, commit, arcSide, arcUp, height, step, hipTurn, weight, flags] of ROWS) {
  table[id] = { id, name, limb, weapon, zone, startup, active, recovery, whiff, minRange, bestRange, maxRange, damage, concussive, cutting, stamina, commit, arcSide, arcUp, height, step, hipTurn, weight,
    spinning: flags === 'spin', airborne: flags === 'air' };
}
/** Indexed by StrikeId. */
export const STRIKES: readonly StrikeDef[] = table;

/** Strikes that can be thrown from Mode.Standing with the fighters apart. */
export const STANDING_STRIKES: readonly S[] = ROWS.map((r) => r[0]).filter((id) => id >= S.Jab && id <= S.FlyingKnee);
export const isLegStrike = (d: StrikeDef): boolean => d.limb >= LL;
export const isKick = (d: StrikeDef): boolean => d.limb >= LL && d.weapon !== W.Knee;
/** Strikes that only a combination ends in. */
export const FINISHERS: readonly S[] = ROWS.map((r) => r[0]).filter((id) => id > S.Upkick);
export const isFinisher = (id: number): boolean => id > S.Upkick;
export const isGroundStrike = (id: number): boolean => id >= S.GnpStraight && id <= S.Upkick;
export const isClinchStrike = (id: number): boolean => id >= S.ClinchKneeBody && id <= S.ClinchFootStomp;
