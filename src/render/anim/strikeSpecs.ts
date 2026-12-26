/**
 * How each technique is performed: which capture supplies the trunk and limb, what part of the limb has to
 * arrive on the target, and what the coach would shout. Angles in radians, offsets in metres for a 1.80 m man,
 * all written for the LEFT-lead version. Angle signs: yaw + turns to the fighter's left, pitch + leans forward,
 * roll + leans to the fighter's right. Values are extremes, reached at contact unless noted.
 */
import { StrikeId as S } from '../../shared/ids';
export type Tip = 'fist' | 'elbow' | 'shin' | 'ball' | 'heel' | 'knee';
export interface StrikeSpec {
  clip: string; tip: Tip;
  /** Extra trunk angles at contact, on top of the capture: yaw, pitch, roll for pelvis and chest. */
  pel?: [number, number, number]; chest?: [number, number, number];
  /** Wind-up before launch: chest yaw against the strike, pelvis dip (m). */
  load?: number; dip?: number;
  /** Lower the hips at contact (m). */ drop?: number;
  /** Palm: 'down' straight punch, 'in' hook with the thumb up, 'up' uppercut. */ palm?: 'down' | 'in' | 'up' | 'chop';
  /** Rear / lead heel lift (0..1) and foot pivot (radians toward the punch) at contact. */
  rearHeel?: number; rearPivot?: number; leadHeel?: number; leadPivot?: number;
  /** Kicks: how far the standing foot turns away from the target, and the kicking-side arm swing (left, up, forward metres). */
  support?: number; armSwing?: [number, number, number];
  /** Whole-body spin (radians) completed between launch and contact, then unwound the long way round. */ spin?: number;
  /** Metres off the canvas at the top. */ jump?: number;
  /** Elbow direction for the striking arm at contact (left-side values): left, up, forward. */ pole?: [number, number, number];
  /** Shin / forearm direction when the tip is a knee or elbow: where the folded segment points (left-side values). */ fold?: [number, number, number];
  /** Round kicks: share of the leg's turn away from the filmed kick that the pelvis takes on itself (the chest follows with half of it), and how far the leg is rolled about its own length on top (radians, + kneecap turned over). */ tilt?: number; roll?: number;
  /** Follow-through past the target (m) on a miss. */ over?: number;
  /** A hand that goes round once on its way, like winding up a rope: radius in metres. */ circle?: number;
  /** Kicks that lie: until late the leg goes for something this much lower than where it lands (m); above 0 it goes over the top and comes down. */ feint?: number;
  /** Ignore the captured trunk (spins with the hands): the body turns as `spin` says and the arm starts folded at the chest. */ free?: boolean;
}
/** The moment in each capture at which the blow lands. Shadow boxers are filmed to full stretch, where a limb has already stopped; a blow lands before that, at speed. */
export const CONTACT: Record<string, number> = { jab: -0.15, cross: -0.14, leadHook: -0.04, rearHook: 0, overhand: 0, leadUpper: -0.06, rearUpper: 0.04, leadBody: 0.06, roundR: -0.2, roundL: -0.2, frontR: -0.4, frontL: -0.4 };
const straight = { palm: 'down' as const };
export const SPECS: Partial<Record<S, StrikeSpec>> = {
  [S.Jab]: { clip: 'jab', tip: 'fist', ...straight, pel: [-0.1, 0, 0], chest: [-0.16, 0.03, 0], leadHeel: 0, rearHeel: 0.35, load: 0.12, pole: [0.12, -1, 0], over: 0.05 },
  [S.Cross]: { clip: 'cross', tip: 'fist', ...straight, pel: [0.1, 0.04, 0], chest: [0.18, 0.1, 0.06], rearHeel: 0.85, rearPivot: 0.75, load: 0.1, pole: [0.3, -1, 0], over: 0.09 },
  [S.LeadHook]: { clip: 'leadHook', tip: 'fist', palm: 'in', pel: [-0.08, 0, 0], chest: [-0.17, 0.02, 0.05], leadHeel: 0.35, leadPivot: 0.6, rearHeel: 0.2, load: 0.28, dip: 0.04, drop: 0.035, pole: [1, -0.2, -0.1], over: 0.2 },
  [S.RearHook]: { clip: 'rearHook', tip: 'fist', palm: 'in', pel: [0.02, 0.03, 0], chest: [0.04, 0.06, 0.1], rearHeel: 0.9, rearPivot: 0.85, load: 0.26, dip: 0.03, pole: [1, -0.15, -0.1], over: 0.22 },
  [S.LeadUppercut]: { clip: 'leadUpper', tip: 'fist', palm: 'up', pel: [0.05, -0.02, -0.05], chest: [0, -0.12, -0.12], leadHeel: 0.35, leadPivot: 0.4, load: 0.22, dip: 0.07, pole: [0.25, -1, -0.2], over: 0.12 },
  [S.RearUppercut]: { clip: 'rearUpper', tip: 'fist', palm: 'up', pel: [-0.35, -0.02, 0], chest: [-0.3, -0.1, 0.05], rearHeel: 0.9, rearPivot: 0.7, load: 0.25, dip: 0.08, pole: [0.25, -1, -0.2], over: 0.14 },
  [S.Overhand]: { clip: 'overhand', tip: 'fist', palm: 'chop', pel: [0.02, 0.12, 0.05], chest: [0.07, 0.3, 0.32], rearHeel: 0.95, rearPivot: 0.85, load: 0.3, dip: 0.05, drop: 0.05, pole: [0.9, 0.3, -0.2], over: 0.2 },
  [S.BodyJab]: { clip: 'jab', tip: 'fist', ...straight, pel: [-0.02, 0.12, 0], chest: [-0.05, 0.3, 0.08], rearHeel: 0.45, drop: 0.1, load: 0.05, pole: [0.4, -1, 0], over: 0.05 },
  [S.BodyCross]: { clip: 'cross', tip: 'fist', ...straight, pel: [0.08, 0.14, 0], chest: [0.14, 0.35, 0.12], rearHeel: 0.9, rearPivot: 0.75, drop: 0.12, load: 0.1, pole: [0.5, -1, 0], over: 0.08 },
  [S.LeadBodyHook]: { clip: 'leadBody', tip: 'fist', palm: 'in', pel: [0, 0.08, -0.05], chest: [0, 0.14, -0.28], leadHeel: 0.35, leadPivot: 0.5, load: 0.3, dip: 0.08, drop: 0.09, pole: [0.8, -0.6, -0.4], over: 0.14 },
  [S.RearBodyHook]: { clip: 'rearUpper', tip: 'fist', palm: 'in', pel: [0.05, 0.08, 0.05], chest: [0.03, 0.16, 0.26], rearHeel: 0.9, rearPivot: 0.75, load: 0.28, dip: 0.08, drop: 0.09, pole: [0.8, -0.6, -0.4], over: 0.14 },
  [S.LeadElbow]: { clip: 'leadHook', tip: 'elbow', pel: [-0.12, 0, 0], chest: [-0.26, 0.05, 0.05], leadHeel: 0.35, leadPivot: 0.5, load: 0.25, fold: [-0.66, 0.1, -0.72], over: 0.16 },
  [S.RearElbow]: { clip: 'rearHook', tip: 'elbow', pel: [0.06, 0.05, 0], chest: [0.17, 0.1, 0.08], rearHeel: 0.9, rearPivot: 0.8, load: 0.25, fold: [-0.62, 0.18, -0.74], over: 0.18 },
  [S.SpinningElbow]: { clip: 'leadHook', tip: 'elbow', free: true, chest: [0, 0.05, 0.05], spin: -4.7, fold: [-0.5, 0.3, -0.62], leadHeel: 0.35, over: 0.25 },
  [S.SpinningBackfist]: { clip: 'leadHook', tip: 'fist', free: true, palm: 'in', chest: [0, 0.03, 0.05], spin: -4.8, leadHeel: 0.35, pole: [0.5, -0.4, -0.2], over: 0.3 },
  [S.SupermanPunch]: { clip: 'cross', tip: 'fist', ...straight, pel: [0.15, 0.08, 0], chest: [0.2, 0.16, 0.05], jump: 0.24, load: 0.15, dip: 0.08, pole: [0.5, -1, 0], over: 0.1 },
  [S.LeadTeep]: { clip: 'frontL', tip: 'ball', pel: [0.1, -0.22, 0], chest: [0, -0.32, 0], support: 0.35, armSwing: [0.26, -0.16, -0.03], over: 0.1 },
  [S.RearTeep]: { clip: 'frontR', tip: 'ball', pel: [0.15, -0.2, 0], chest: [0.05, -0.3, 0], support: 0.45, armSwing: [0.26, -0.20, -0.06], over: 0.12 },
  [S.FrontKickHead]: { clip: 'frontR', tip: 'ball', pel: [0.15, -0.38, 0], chest: [0.05, -0.42, 0], support: 0.6, armSwing: [0.28, -0.24, -0.09], over: 0.14 },
  [S.LeadLowKick]: { clip: 'roundL', tip: 'shin', tilt: 0.25, pel: [0.1, -0.05, 0.05], chest: [0.1, 0.02, 0.05], support: 0.7, armSwing: [0.30, -0.20, -0.06], over: 0.18 },
  [S.RearLowKick]: { clip: 'roundR', tip: 'shin', tilt: 0.25, pel: [0.0, 0.05, 0.05], chest: [0, 0.12, 0.05], drop: 0.07, support: 0.95, armSwing: [0.36, -0.34, -0.13], over: 0.3 },
  [S.CalfKick]: { clip: 'roundR', tip: 'shin', tilt: 0.25, pel: [0, 0.03, 0.1], chest: [0, 0.06, 0.12], drop: 0.12, support: 0.85, armSwing: [0.34, -0.30, -0.12], over: 0.3 },
  [S.LeadBodyKick]: { clip: 'roundL', tip: 'shin', tilt: 0.4, pel: [0, -0.05, 0], chest: [0, -0.12, 0.05], support: 1.35, armSwing: [0.36, -0.36, -0.12], over: 0.25 },
  [S.RearBodyKick]: { clip: 'roundR', tip: 'shin', tilt: 0.4, pel: [0, -0.05, 0], chest: [0, -0.12, 0.05], support: 1.5, armSwing: [0.40, -0.40, -0.15], over: 0.35 },
  [S.LeadHeadKick]: { clip: 'roundL', tip: 'shin', load: 0.4, dip: 0.07, tilt: 0.5, pel: [0, -0.2, 0], chest: [0, -0.35, 0.1], support: 1.75, armSwing: [0.38, -0.40, -0.15], over: 0.3 },
  [S.RearHeadKick]: { clip: 'roundR', tip: 'shin', load: 0.45, dip: 0.08, tilt: 0.5, pel: [0, -0.2, 0], chest: [0, -0.35, 0.1], support: 1.9, armSwing: [0.42, -0.44, -0.18], over: 0.4 },
  [S.SpinningBackKick]: { clip: 'sideR', tip: 'heel', spin: -4.4, chest: [0, 0.12, 0], support: 0, armSwing: [0.26, -0.16, -0.06], over: 0.15 },
  [S.SpinningHeelKick]: { clip: 'sideR', tip: 'heel', spin: -4.6, chest: [0, -0.12, 0], support: 0, armSwing: [0.42, -0.08, -0.12], over: 0.5 },
  [S.LeadKnee]: { clip: 'frontL', tip: 'knee', pel: [0.1, -0.2, 0], chest: [0, -0.1, 0], support: 0.4, fold: [0.05, -0.75, -0.65], armSwing: [0.26, -0.16, 0.00], over: 0.08 },
  [S.RearKnee]: { clip: 'frontR', tip: 'knee', pel: [0.15, -0.22, 0], chest: [0.05, -0.12, 0], support: 0.5, fold: [0.05, -0.75, -0.65], armSwing: [0.26, -0.28, -0.09], over: 0.1 },
  [S.FlyingKnee]: { clip: 'frontR', tip: 'knee', pel: [0.15, -0.12, 0], chest: [0.05, 0.06, 0], jump: 0.5, dip: 0.1, fold: [0.05, -0.8, -0.6], armSwing: [0.26, -0.24, 0.00], over: 0.1 },
  // --- the ends of combinations
  [S.GazelleHook]: { clip: 'leadHook', tip: 'fist', palm: 'in', pel: [-0.18, 0.06, 0], chest: [-0.34, 0.12, 0.08], jump: 0.055, load: 0.5, dip: 0.2, pole: [1, 0.05, -0.1], over: 0.3 },
  [S.BoloPunch]: { clip: 'rearUpper', tip: 'fist', palm: 'up', pel: [-0.3, -0.04, 0], chest: [-0.24, -0.16, 0.08], rearHeel: 1, rearPivot: 0.85, load: 0.42, dip: 0.12, circle: 0.42, pole: [0.35, -1, -0.3], over: 0.22 },
  [S.ShovelHook]: { clip: 'leadBody', tip: 'fist', palm: 'up', pel: [0, 0.04, -0.14], chest: [-0.05, 0.02, -0.4], leadHeel: 0.5, leadPivot: 0.6, load: 0.38, dip: 0.2, drop: 0.12, pole: [0.45, -1, -0.5], over: 0.16 },
  [S.FallingOverhand]: { clip: 'overhand', tip: 'fist', palm: 'chop', pel: [0.12, 0.24, 0.08], chest: [0.2, 0.48, 0.4], jump: 0.07, load: 0.45, dip: 0.14, pole: [0.9, 0.5, -0.2], over: 0.3 },
  [S.RisingElbow]: { clip: 'rearUpper', tip: 'elbow', pel: [-0.05, -0.08, 0], chest: [0.05, -0.22, 0.06], rearHeel: 1, rearPivot: 0.8, load: 0.32, dip: 0.16, fold: [-0.1, 0.12, -1], over: 0.24 },
  [S.LeapingElbow]: { clip: 'leadHook', tip: 'elbow', pel: [-0.2, 0.16, 0], chest: [-0.4, 0.42, 0.1], jump: 0.075, load: 0.4, dip: 0.05, fold: [-0.62, 0.1, -0.74], over: 0.25 },
  [S.QuestionMarkKick]: { clip: 'roundR', tip: 'shin', tilt: 0.5, feint: -0.85, pel: [0, -0.22, 0], chest: [0, -0.38, 0.12], support: 1.95, armSwing: [0.42, -0.44, -0.18], over: 0.4 },
  [S.SwitchKick]: { clip: 'roundL', tip: 'shin', tilt: 0.42, pel: [0, -0.08, 0], chest: [0, -0.18, 0.08], jump: 0.13, dip: 0.12, support: 1.5, armSwing: [0.46, -0.46, -0.2], over: 0.35 },
  [S.AxeKick]: { clip: 'frontL', tip: 'heel', feint: 0.95, pel: [0.1, -0.5, 0], chest: [0.05, -0.3, 0], support: 0.7, armSwing: [0.34, -0.3, -0.12], over: 0.3 },
  [S.TornadoKick]: { clip: 'sideR', tip: 'heel', spin: -4.6, jump: 0.36, dip: 0.14, chest: [0, -0.2, 0.05], support: 0, armSwing: [0.42, -0.2, -0.12], over: 0.5 },
  [S.SideKick]: { clip: 'sideR', tip: 'heel', pel: [0.35, -0.1, 0], chest: [0.3, -0.2, 0], load: 0.2, dip: 0.08, support: 1.7, armSwing: [0.24, -0.1, -0.04], over: 0.16 },
  [S.SwitchKnee]: { clip: 'frontL', tip: 'knee', pel: [0.1, -0.14, 0], chest: [0, 0.04, 0], jump: 0.4, dip: 0.16, fold: [0.05, -0.8, -0.6], armSwing: [0.34, -0.24, 0], over: 0.1 },
};
/** Clinch and ground strikes ride on the pair pose, so they only need to know what lands and how the arm bends. */
export const PAIR_SPECS: Partial<Record<S, StrikeSpec>> = {
  [S.ClinchKneeBody]: { clip: '', tip: 'knee', fold: [0.1, -0.8, -0.6], chest: [0, -0.12, 0] }, [S.ClinchKneeHead]: { clip: '', tip: 'knee', fold: [0.05, -0.85, -0.5], chest: [0, -0.18, 0] }, [S.ClinchKneeThigh]: { clip: '', tip: 'knee', fold: [0.2, -0.9, -0.4] },
  [S.ClinchElbow]: { clip: '', tip: 'elbow', fold: [-0.9, 0.2, 0.1], chest: [0.35, 0.05, 0] }, [S.ClinchHook]: { clip: '', tip: 'fist', palm: 'in', pole: [1, 0.1, -0.2], chest: [0.3, 0, 0] }, [S.ClinchUppercut]: { clip: '', tip: 'fist', palm: 'up', pole: [0.4, -1, -0.3], chest: [0.2, -0.1, 0] },
  [S.ClinchFootStomp]: { clip: '', tip: 'heel' },
  [S.GnpStraight]: { clip: '', tip: 'fist', palm: 'down', pole: [0.7, 0.2, -0.8], chest: [0.3, 0.12, 0] }, [S.GnpHook]: { clip: '', tip: 'fist', palm: 'in', pole: [1, 0.4, -0.2], chest: [0.3, 0.08, 0] }, [S.GnpHammerfist]: { clip: '', tip: 'fist', palm: 'chop', pole: [0.9, 0.2, -0.5], chest: [0.15, 0.15, 0] },
  [S.GnpElbow]: { clip: '', tip: 'elbow', fold: [-0.8, 0.5, 0.2], chest: [0.35, 0.2, 0] }, [S.GnpBody]: { clip: '', tip: 'fist', palm: 'in', pole: [1, 0.2, -0.3], chest: [0.2, 0.05, 0] }, [S.GnpKneeBody]: { clip: '', tip: 'knee', fold: [0.1, -0.3, -0.9] },
  [S.GuardPunch]: { clip: '', tip: 'fist', palm: 'down', pole: [0.8, -0.4, -0.3], chest: [0.15, 0.1, 0] }, [S.GuardElbow]: { clip: '', tip: 'elbow', fold: [-0.8, 0.3, 0.2], chest: [0.25, 0.12, 0] }, [S.Upkick]: { clip: '', tip: 'heel' },
};
