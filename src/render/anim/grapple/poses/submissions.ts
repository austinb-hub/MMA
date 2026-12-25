/**
 * OWNER: Agent 2. Submissions as three pictures: catching it, locked, finishing. Base frame = the position it is done from, side = 0.
 * Which arm: far arm on pins (his left, -X), the posted arm from guard (his right, -X). Legs: his right (+X).
 */
import { Pos as P, Sub as S } from '../../../../shared/ids';
import type { BodyPose, PairPose } from '../poseSpec';
import { L, edit, flip, move, opp, own, pair, spin, tweak } from './dsl';
import type { Edit } from './dsl';
import { at, back, pos } from './moves';
import { kneel, sit, supine } from './postures';
import { anacondaFeet, darceFeet, guillotineFeet, guillotineTop, anaconda, armTriangle, northSouth, darce, guillotineGuard, rnc } from './holdsNeck';
import { legLock, omoplata, triangleGuard, triangleMount } from './holdsLeg';
import { americana, kimuraBottom, kimuraTop, armbarBack, armbarGuard, armbarTop } from './holdsArm';

/** `enter`: what he does on the way from the bare position to `setup`: the limb is caught, the hips move, the leg swings over. */
export interface SubPoses { by: 'top' | 'bottom'; enter: readonly PairPose[]; setup: PairPose; locked: PairPose; finishing: PairPose }
/** The last three are setup, locked and finishing, whatever comes before them is the way in. */
type Three = readonly PairPose[];
const by = (who: 'top' | 'bottom', t: Three): SubPoses => { const n = t.length; return { by: who, enter: t.slice(0, n - 3), setup: t[n - 3], locked: t[n - 2], finishing: t[n - 1] }; };
const post = (x: number, z: number, y = 0.05): ReturnType<typeof L> => L([x, y, z], [Math.sign(x) * 0.7, 0.3, -0.3], 'post', [0, -1, 0]);
const at3 = (p: P, a: [Edit, Edit], b: [Edit, Edit], c: [Edit, Edit]): Three => [tweak(pos(p), ...a), tweak(pos(p), ...b), tweak(pos(p), ...c)];

// ------------------------------------------------------------------------------------------------ chokes from behind
const kimuraFeet = (p: P): Three => {
  // on the arm that is holding him: his hands stay near his own hip, the lock is made from outside
  const rear = p === P.RearStanding, turtle = p === P.Turtle;
  const g = (k: number): Edit => ({ hR: L(opp('wristR'), [rear || turtle ? -0.8 : 0.8, -0.3, 0.2], 'cup'), hL: k === 0 ? L(opp('wristR', 0, 0.05), [0.6, -0.4, 0.3], 'cup') : L(own('wristR'), [0.6, -0.5, 0.3], 'clasp'), ...(rear && k === 2 ? { p: [[0.08, 0.78, 0.2], [-0.6, -0.2, 1], [0, 1, 0.25]] as Edit['p'], c: [[-0.7, -0.4, 0.8], [0, 1, 0.4]] as Edit['c'] } : {}) });
  const spot: [number, number, number][] = rear ? [[-0.08, 1.0, 0.26], [-0.2, 1.0, 0.24], [-0.42, 1.12, 0.0]] : turtle ? [[-0.12, 0.3, 0.2], [-0.2, 0.3, 0.2], [-0.34, 0.5, 0.0]] : [[0.12, 0.6, -0.06], [0.0, 0.7, -0.04], [-0.22, 0.95, -0.22]];
  return at3(p, [{ hR: L(spot[0], [-0.9, 0, 0], 'fist') }, g(0)], [{ hR: L(spot[1], [-0.9, 0.1, 0], 'fist') }, g(1)], [{ hR: L(spot[2], [-0.9, 0.3, 0.2], 'fist'), look: [0.4, -0.5, 1] }, g(2)]);
};

// ------------------------------------------------------------------------------------------------ armbars
// ------------------------------------------------------------------------------------------------ legs round the neck
// ------------------------------------------------------------------------------------------------ leg locks
// ------------------------------------------------------------------------------------------------ registry
const T = 'top', B = 'bottom';
const AT: [S, P, 'top' | 'bottom', Three][] = [
  ...[P.BackControl, P.BackMount, P.RearStanding, P.Turtle].map((p): [S, P, 'top', Three] => [S.RearNakedChoke, p, T, rnc(p)]),
  [S.Guillotine, P.FrontHeadlock, T, guillotineTop(P.FrontHeadlock)], [S.Guillotine, P.SprawlPos, T, guillotineTop(P.SprawlPos)],
  ...[P.DoubleLegShot, P.SingleLegHold, P.FenceClinch, P.DoubleUnderhooks].map((p): [S, P, 'bottom', Three] => [S.Guillotine, p, B, guillotineFeet(p)]),
  ...[P.FullGuard, P.ClosedGuard, P.ButterflyGuard, P.HalfGuard, P.SeatedFence].map((p): [S, P, 'bottom', Three] => [S.Guillotine, p, B, guillotineGuard(p)]),
  ...[P.FrontHeadlock, P.SprawlPos, P.HalfGuard, P.Turtle].map((p): [S, P, 'top', Three] => [S.Darce, p, T, p === P.FrontHeadlock ? darceFeet : darce(p)]),
  ...[P.FrontHeadlock, P.SprawlPos, P.Turtle].map((p): [S, P, 'top', Three] => [S.Anaconda, p, T, p === P.FrontHeadlock ? anacondaFeet : anaconda(p)]),
  ...[P.Mount, P.SideControl, P.HalfGuard].map((p): [S, P, 'top', Three] => [S.ArmTriangle, p, T, armTriangle(p)]),
  [S.NorthSouthChoke, P.NorthSouth, T, northSouth],
  ...[P.SideControl, P.HalfGuard, P.NorthSouth, P.KneeOnBelly, P.Mount].map((p): [S, P, 'top', Three] => [S.Kimura, p, T, kimuraTop(p)]),
  ...[P.SideControl, P.HalfGuard, P.KneeOnBelly, P.Mount].map((p): [S, P, 'top', Three] => [S.Americana, p, T, americana(p)]),
  ...[P.FullGuard, P.ClosedGuard, P.ButterflyGuard, P.HalfGuard, P.SeatedFence].map((p): [S, P, 'bottom', Three] => [S.Kimura, p, B, kimuraBottom(p)]),
  ...[P.RearStanding, P.SingleLegHold].map((p): [S, P, 'bottom', Three] => [S.Kimura, p, B, kimuraFeet(p)]),
  ...[P.Mount, P.SideControl, P.KneeOnBelly, P.NorthSouth, P.BackMount].map((p): [S, P, 'top', Three] => [S.Armbar, p, T, armbarTop(p)]),
  [S.Armbar, P.BackControl, T, armbarBack],
  [S.Armbar, P.FullGuard, B, armbarGuard], [S.Armbar, P.ClosedGuard, B, armbarGuard],
  [S.Triangle, P.FullGuard, B, triangleGuard], [S.Triangle, P.ClosedGuard, B, triangleGuard], [S.Triangle, P.Mount, T, triangleMount],
  [S.Omoplata, P.FullGuard, B, omoplata], [S.Omoplata, P.ClosedGuard, B, omoplata],
  ...[P.OpenGuardStanding, P.FullGuard, P.ButterflyGuard].map((p): [S, P, 'top', Three] => [S.HeelHook, p, T, legLock(p, false, false)]),
  [S.Kneebar, P.OpenGuardStanding, T, legLock(P.OpenGuardStanding, true, false)],
  ...[P.HalfGuard, P.RearStanding, P.Turtle].map((p): [S, P, 'bottom', Three] => [S.Kneebar, p, B, legLock(p, true, true)]),
];
/** Key `${Sub}:${Pos}`; `${Sub}:${Pos}:bottom` when both men can do it from there. */
export const SUBS_AT: Record<string, SubPoses> = {};
export const SUBS: Partial<Record<S, SubPoses>> = {};
for (const [s, p, who, t] of AT) { const v = by(who, t); SUBS_AT[`${s}:${p}`] ??= v; SUBS_AT[`${s}:${p}:${who}`] = v; SUBS[s] ??= v; }
for (const [s, p, who, t] of [
  [S.HeelHook, P.OpenGuardStanding, B, legLock(P.OpenGuardStanding, false, true)], [S.HeelHook, P.ButterflyGuard, B, legLock(P.ButterflyGuard, false, true)], [S.Kneebar, P.OpenGuardStanding, B, legLock(P.OpenGuardStanding, true, true)],
  [S.Kimura, P.Turtle, T, kimuraTop(P.Turtle)], [S.Kimura, P.Turtle, B, kimuraFeet(P.Turtle)],
] as [S, P, 'top' | 'bottom', Three][]) { SUBS_AT[`${s}:${p}`] ??= by(who, t); SUBS_AT[`${s}:${p}:${who}`] = by(who, t); }
