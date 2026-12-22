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
  /** Shin direction at contact for kicks: which way knee -> foot runs (kicking-side values: outward +x). */ shin?: [number, number, number];
  /** Follow-through past the target (m) on a miss. */ over?: number;
}
const straight = { palm: 'down' as const };
export const SPECS: Partial<Record<S, StrikeSpec>> = {
  [S.Jab]: { clip: 'jab', tip: 'fist', ...straight, pel: [-0.12, 0, 0], chest: [-0.2, 0.03, 0], leadHeel: 0, rearHeel: 0.35, load: 0.05, pole: [0.35, -1, 0], over: 0.05 },
  [S.Cross]: { clip: 'cross', tip: 'fist', ...straight, pel: [0.1, 0.04, 0], chest: [0.15, 0.1, 0.06], rearHeel: 0.85, rearPivot: 0.75, load: 0.1, pole: [0.45, -1, 0], over: 0.09 },
  [S.LeadHook]: { clip: 'leadHook', tip: 'fist', palm: 'in', pel: [-0.35, 0, 0], chest: [-0.4, 0.02, 0.05], leadHeel: 0.7, leadPivot: 0.7, rearHeel: 0.2, load: 0.28, dip: 0.03, pole: [1, 0.15, -0.1], over: 0.2 },
  [S.RearHook]: { clip: 'rearHook', tip: 'fist', palm: 'in', pel: [0.25, 0.03, 0], chest: [0.3, 0.06, 0.1], rearHeel: 0.9, rearPivot: 0.85, load: 0.26, dip: 0.03, pole: [1, 0.2, -0.1], over: 0.22 },
  [S.LeadUppercut]: { clip: 'leadUpper', tip: 'fist', palm: 'up', pel: [0, -0.02, -0.05], chest: [-0.1, -0.12, -0.12], leadHeel: 0.55, leadPivot: 0.45, load: 0.22, dip: 0.07, pole: [0.25, -1, -0.2], over: 0.12 },
  [S.RearUppercut]: { clip: 'rearUpper', tip: 'fist', palm: 'up', pel: [0.15, -0.02, 0], chest: [0.2, -0.1, 0.05], rearHeel: 0.9, rearPivot: 0.7, load: 0.25, dip: 0.08, pole: [0.25, -1, -0.2], over: 0.14 },
  [S.Overhand]: { clip: 'overhand', tip: 'fist', palm: 'chop', pel: [0.3, 0.12, 0.05], chest: [0.35, 0.3, 0.32], rearHeel: 0.95, rearPivot: 0.85, load: 0.3, dip: 0.05, drop: 0.05, pole: [0.8, 0.75, -0.2], over: 0.2 },
  [S.BodyJab]: { clip: 'jab', tip: 'fist', ...straight, pel: [-0.1, 0.12, 0], chest: [-0.2, 0.3, 0.08], rearHeel: 0.45, drop: 0.1, load: 0.05, pole: [0.4, -1, 0], over: 0.05 },
  [S.BodyCross]: { clip: 'cross', tip: 'fist', ...straight, pel: [0.1, 0.14, 0], chest: [0.15, 0.35, 0.12], rearHeel: 0.9, rearPivot: 0.75, drop: 0.12, load: 0.1, pole: [0.5, -1, 0], over: 0.08 },
  [S.LeadBodyHook]: { clip: 'leadBody', tip: 'fist', palm: 'in', pel: [-0.25, 0.08, -0.05], chest: [-0.3, 0.14, -0.28], leadHeel: 0.65, leadPivot: 0.6, load: 0.3, dip: 0.08, drop: 0.09, pole: [0.8, -0.6, -0.4], over: 0.14 },
  [S.RearBodyHook]: { clip: 'rearUpper', tip: 'fist', palm: 'in', pel: [0.25, 0.08, 0.05], chest: [0.3, 0.16, 0.26], rearHeel: 0.9, rearPivot: 0.75, load: 0.28, dip: 0.08, drop: 0.09, pole: [0.8, -0.6, -0.4], over: 0.14 },
  [S.LeadElbow]: { clip: 'leadHook', tip: 'elbow', pel: [-0.4, 0, 0], chest: [-0.55, 0.05, 0.05], leadHeel: 0.6, leadPivot: 0.6, load: 0.25, fold: [-0.95, 0.1, 0.15], over: 0.16 },
  [S.RearElbow]: { clip: 'rearHook', tip: 'elbow', pel: [0.35, 0.05, 0], chest: [0.5, 0.1, 0.08], rearHeel: 0.9, rearPivot: 0.8, load: 0.25, fold: [-0.9, 0.3, 0.1], over: 0.18 },
  [S.SpinningElbow]: { clip: 'leadHook', tip: 'elbow', pel: [0, 0, 0], chest: [0, 0.05, 0], spin: -5.0, fold: [-0.8, 0.2, -0.5], leadHeel: 0.5, rearHeel: 0.6, over: 0.25 },
  [S.SpinningBackfist]: { clip: 'leadHook', tip: 'fist', palm: 'down', chest: [0, 0.03, 0], spin: -4.75, leadHeel: 0.5, rearHeel: 0.6, pole: [0.6, -0.3, -0.7], over: 0.3 },
  [S.SupermanPunch]: { clip: 'cross', tip: 'fist', ...straight, pel: [0.15, 0.08, 0], chest: [0.2, 0.16, 0.05], jump: 0.24, load: 0.15, dip: 0.08, pole: [0.5, -1, 0], over: 0.1 },
  [S.LeadTeep]: { clip: 'frontL', tip: 'ball', pel: [0.1, -0.22, 0], chest: [0, -0.32, 0], support: 0.35, armSwing: [0.12, -0.2, -0.05], over: 0.1 },
  [S.RearTeep]: { clip: 'frontR', tip: 'ball', pel: [0.15, -0.2, 0], chest: [0.05, -0.3, 0], support: 0.45, armSwing: [0.14, -0.25, -0.1], over: 0.12 },
  [S.FrontKickHead]: { clip: 'frontR', tip: 'ball', pel: [0.15, -0.38, 0], chest: [0.05, -0.42, 0], support: 0.6, armSwing: [0.16, -0.3, -0.15], over: 0.14 },
  [S.LeadLowKick]: { clip: 'roundL', tip: 'shin', pel: [0.1, -0.05, 0.05], chest: [0.1, 0.02, 0.05], support: 0.7, armSwing: [0.18, -0.25, -0.1], shin: [0.25, -0.85, 0.5], over: 0.18 },
  [S.RearLowKick]: { clip: 'roundR', tip: 'shin', pel: [0.0, 0.05, 0.05], chest: [0, 0.12, 0.05], drop: 0.07, support: 0.95, armSwing: [0.24, -0.42, -0.22], shin: [-0.15, -0.72, 0.68], over: 0.3 },
  [S.CalfKick]: { clip: 'roundR', tip: 'shin', pel: [0, 0.03, 0.1], chest: [0, 0.06, 0.12], drop: 0.12, support: 0.85, armSwing: [0.22, -0.38, -0.2], shin: [-0.1, -0.5, 0.86], over: 0.3 },
  [S.LeadBodyKick]: { clip: 'roundL', tip: 'shin', pel: [0, -0.05, 0], chest: [0, -0.12, 0.05], support: 1.35, armSwing: [0.24, -0.45, -0.2], shin: [-0.3, 0.3, 0.9], over: 0.25 },
  [S.RearBodyKick]: { clip: 'roundR', tip: 'shin', pel: [0, -0.05, 0], chest: [0, -0.12, 0.05], support: 1.5, armSwing: [0.28, -0.5, -0.25], shin: [-0.35, 0.28, 0.9], over: 0.35 },
  [S.LeadHeadKick]: { clip: 'roundL', tip: 'shin', pel: [0, -0.2, 0], chest: [0, -0.35, 0.1], support: 1.75, armSwing: [0.26, -0.5, -0.25], shin: [-0.4, 0.6, 0.7], over: 0.3 },
  [S.RearHeadKick]: { clip: 'roundR', tip: 'shin', pel: [0, -0.2, 0], chest: [0, -0.35, 0.1], support: 1.9, armSwing: [0.3, -0.55, -0.3], shin: [-0.45, 0.6, 0.66], over: 0.4 },
  [S.SpinningBackKick]: { clip: 'sideR', tip: 'heel', spin: -3.6, pel: [0, 0, 0], chest: [0, 0.35, 0], support: 2.4, armSwing: [0.1, -0.2, -0.1], over: 0.15 },
  [S.SpinningHeelKick]: { clip: 'sideR', tip: 'heel', spin: -5.0, chest: [0, -0.15, 0], support: 2.6, armSwing: [0.3, -0.1, -0.2], shin: [0.3, 0.35, 0.85], over: 0.5 },
  [S.LeadKnee]: { clip: 'frontL', tip: 'knee', pel: [0.1, -0.2, 0], chest: [0, -0.1, 0], support: 0.4, fold: [0.05, -0.75, -0.65], armSwing: [0.05, -0.2, 0], over: 0.08 },
  [S.RearKnee]: { clip: 'frontR', tip: 'knee', pel: [0.15, -0.22, 0], chest: [0.05, -0.12, 0], support: 0.5, fold: [0.05, -0.75, -0.65], armSwing: [0.08, -0.35, -0.15], over: 0.1 },
  [S.FlyingKnee]: { clip: 'frontR', tip: 'knee', pel: [0.15, -0.12, 0], chest: [0.05, 0.06, 0], jump: 0.5, dip: 0.1, fold: [0.05, -0.8, -0.6], armSwing: [0.1, -0.3, 0], over: 0.1 },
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
