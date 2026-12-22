/**
 * OWNER: Agent 2. What happens in the middle of each move. First and last frames are the positions themselves.
 * Everything is in the frame where the move STARTS, with the roles as they were at the start, side = 0.
 * by: 'top' / 'bottom' = who does it. For neutral positions keys are written for the top fighter; clipFor() turns them round.
 */
import { Move as M, Pos as P } from '../../../../shared/ids';
import type { BodyPose, PairClip, PairKey, PairPose } from '../poseSpec';
import { L, edit, flip, move, opp, pair, spin, tweak, turn } from './dsl';
import type { Edit } from './dsl';
import { POSES } from './positions';
import { crouch, fours, kneel, landing, lunge, onSide, sit, supine, topple } from './postures';

const pos = (p: P): PairPose => POSES[p]!;
const HALF = Math.PI / 2;
type K = readonly [number, PairPose, PairKey['ease']?];
const clip = (by: 'top' | 'bottom', ...ks: K[]): PairClip => ({ by, keys: ks.map(([t, pose, ease]) => (ease ? { t, pose, ease } : { t, pose })) });
/** Body faces -Z and stands / kneels at z. */
const back = (b: BodyPose, z: number, x = 0, y = 0): BodyPose => move(b, Math.PI, x, y, z);
const at = (b: BodyPose, x: number, z: number, yaw = 0, y = 0): BodyPose => move(b, yaw, x, y, z);
const both = (h: 'hL' | 'hR', l: ReturnType<typeof L>): Edit => ({ [h]: l });

// ------------------------------------------------------------------------------------------------ shared pieces
/** He is being driven or tipped over backward: facing -Z, falls toward +Z. */
const tip = (z: number, e: Edit = {}): BodyPose => edit(back(topple, z), { hL: L(opp('shoulderR'), [-0.8, -0.3, 0], 'cup'), hR: L([0.44, 0.45, z + 0.42], [0.6, 0.2, 0.6], 'open', [0, -1, 0]), ...e });
const land = (z: number, e: Edit = {}): BodyPose => edit(back(landing, z), e);
/** Follows down over the falling man: low, driving, hands still attached. */
const follow = (x: number, z: number, e: Edit = {}): BodyPose => edit(at(lunge, x, z), { p: [[x, 0.52, z], [0, -0.45, 1], [0, 0.85, 0.75]], c: [[0, -0.8, 1], [0, 0.75, 1]], look: [0, -0.2, 1], ...e });
const holdWaist: Edit = { hL: L(opp('lowerBack', -0.03), [0.9, -0.1, 0], 'clasp'), hR: L(opp('lowerBack', 0.04), [-0.9, -0.1, 0], 'clasp') };
const holdKnees: Edit = { hL: L(opp('kneeBackR', 0, 0.04), [0.9, -0.1, -0.1], 'cup'), hR: L(opp('kneeBackL', 0, 0.04), [-0.9, -0.1, -0.1], 'cup') };
/** Beside him at his hip on the +X side, looking across his body (-X). */
const beside = (b: BodyPose, x: number, z: number, e: Edit = {}): BodyPose => edit(at(b, x, z, -HALF), e);

// ================================================================================================ clinch
const cl = {
  pummel: tweak(pos(P.OverUnder), { p: [[0, 0.78, -0.42], [0, -0.25, 1], [0, 1, 0.3]], c: [[-0.25, -0.35, 1], [-0.3, 1, 0.45]], hL: L(opp('armpitR', 0, -0.05, 0.02), [0.6, -0.9, 0], 'open'), hR: L(opp('bicepL'), [-0.7, -0.7, 0], 'cup') }, { p: [[0, 0.82, 0.38], [0, -0.2, -1], [0, 1, -0.25]] }),
  plumReach: tweak(pos(P.CollarTie), { p: [[0, 0.88, -0.44], [0, 0, 1], [0, 1, 0.05]], c: [[0, -0.1, 1], [0, 1, 0.15]], hL: L(opp('neck', 0.05, 0.03, 0), [0.4, -1, 0.3], 'cup'), hR: L(opp('neckBack', -0.02, 0.02, 0), [-0.4, -1, 0.3], 'cup') }),
  dropLock: tweak(pos(P.DoubleUnderhooks), { p: [[0, 0.72, -0.34], [0, -0.1, 1], [0, 1, 0.25]], c: [[0, -0.35, 1], [-0.2, 1, 0.5]], hL: L(opp('hipR', 0, 0.06, -0.02), [0.9, -0.4, 0], 'open'), hR: L(opp('hipL', 0, 0.06, -0.02), [-0.9, -0.4, 0], 'open') }),
  yank: pair(
    edit(at(crouch, 0, -0.72), { p: [[0, 0.74, -0.66], [0, -0.35, 1], [0, 1, 0.3]], c: [[0, -0.7, 1], [0, 1, 0.7]], hL: L(opp('shoulderR', 0, 0.03, -0.03), [0.8, -0.6, 0], 'cup'), hR: L(opp('headBack'), [-0.7, -0.7, 0], 'hook') }),
    edit(back(crouch, 0.52), { p: [[0, 0.78, 0.55], [0, -0.8, -1], [0, 0.8, -0.8]], c: [[0, -1, -0.45], [0, 0.4, -1]], look: [0, -1, -0.4], hu: [0, 0.4, -1], hL: L([-0.24, 0.5, -0.34], [-0.6, 0.2, 0.6], 'open', [0, -1, 0]), hR: L(opp('thighL', 0, 0, 0.03), [0.8, 0, 0.3], 'cup'), fL: L([-0.2, 0.08, 0.2], [-0.3, 0, -1], undefined, [-0.2, 0, -1]) })),
  /** Arm dragged across, attacker already outside the shoulder. */
  drag: pair(
    edit(at(crouch, 0.34, -0.2, -0.35), { hR: L(opp('wristR'), [-0.5, -0.9, 0], 'cup'), hL: L(opp('bicepR', 0, -0.02, 0), [0.6, -0.8, 0], 'cup'), fL: L([0.52, 0.08, 0.06], [0.2, 0, 1], undefined, [-0.1, 0, 1]), fR: L([0.14, 0.08, -0.46], [-0.2, 0, 1], undefined, [-0.4, 0, 1]) }),
    edit(back(crouch, 0.3), { p: [[0, 0.82, 0.32], [-0.35, -0.25, -1], [0, 1, -0.25]], c: [[-0.6, -0.35, -1], [0.05, 1, -0.4]], look: [0.3, -0.2, -1], hL: L([-0.3, 1.05, -0.02], [-0.7, -0.6, 0], 'open'), hR: L([-0.02, 1.0, -0.1], [0.7, -0.6, 0], 'open') })),
  /** Shoulder to shoulder blade: turning the corner behind him. */
  corner: pair(
    edit(at(crouch, 0.42, 0.42, -HALF - 0.35), { hL: L(opp('hipL', 0, 0.06, 0.02), [0.4, -0.5, -0.8], 'cup'), hR: L(opp('belly', 0.06), [0.1, -0.7, 0.7], 'cup'), look: [-0.8, -0.1, -0.5] }),
    edit(back(crouch, 0.26), { hL: L(opp('wristL'), [-0.8, -0.4, 0], 'cup'), hR: L([0.3, 0.95, 0.05], [0.7, -0.6, 0], 'open'), look: [0.6, -0.1, -1] })),
};
const shootKey: PairPose = pair(
  edit(at(lunge, 0.02, -0.72), { p: [[0.02, 0.58, -0.74], [0, -0.35, 1], [0, 1, 0.7]], c: [[0, -0.55, 1], [0.1, 0.85, 0.85]], look: [0, 0.3, 1], hL: L([0.26, 0.55, -0.2], [0.8, -0.5, 0], 'open'), hR: L([-0.26, 0.55, -0.2], [-0.8, -0.5, 0], 'open'), fL: L([0.14, 0.08, -0.36], [0.2, 0.5, 1], undefined, [0.1, 0, 1]), fR: L([-0.18, 0.08, -1.15], [-0.2, -0.2, 1], undefined, [-0.1, -0.4, 1]) }),
  edit(back(crouch, 0.26), { p: [[0, 0.8, 0.28], [0, -0.35, -1], [0, 1, -0.3]], hL: L([-0.26, 0.95, -0.12], [-0.7, -0.6, 0.2], 'open', [0, -0.6, -1]), hR: L([0.26, 0.95, -0.12], [0.7, -0.6, 0.2], 'open', [0, -0.6, -1]), look: [0, -0.6, -1] }));

export const MOVES: Partial<Record<M, PairClip>> = {
  [M.EnterCollarTie]: clip('top', [0.5, tweak(pos(P.CollarTie), { hR: L(opp('shoulderL', 0, 0.05, 0), [-0.7, -0.7, 0], 'open'), hL: L(opp('wristR'), [0.7, -0.7, 0], 'cup') })]),
  [M.EnterOverUnder]: clip('top', [0.5, cl.pummel]),
  [M.EnterThai]: clip('top', [0.5, cl.plumReach]),
  [M.PummelDoubleUnder]: clip('top', [0.5, tweak(pos(P.OverUnder), { p: [[0, 0.78, -0.36], [0, -0.1, 1], [0, 1, 0.2]], hR: L(opp('armpitL', 0, -0.06, 0.02), [-0.6, -0.9, 0], 'open') })]),
  [M.LockBody]: clip('top', [0.5, cl.dropLock]),
  [M.SnapDown]: clip('top', [0.45, cl.yank]),
  [M.ArmDragToBack]: clip('top', [0.3, cl.drag], [0.65, cl.corner]),
  [M.ShootDouble]: clip('top', [0.45, shootKey]),
  [M.ShootSingle]: clip('top', [0.45, tweak(shootKey, { p: [[0.16, 0.58, -0.7], [0, -0.3, 1], [0, 1, 0.65]], hL: L([0.4, 0.5, -0.12], [0.8, -0.5, 0], 'open'), hR: L([0.05, 0.5, -0.2], [-0.8, -0.5, 0], 'open'), fL: L([0.36, 0.08, -0.34], [0.3, 0.5, 1], undefined, [0.1, 0, 1]) })]),
  [M.BreakClinch]: clip('top', [0.45, tweak(pos(P.CollarTie), { p: [[0, 0.82, -0.5], [0, -0.1, 1], [0, 1, 0.1]], c: [[0, -0.15, 1], [0, 1, 0.2]], hL: L(opp('shoulderR', 0, -0.02, 0.05), [0.7, -0.7, 0], 'open'), hR: L(opp('shoulderL', 0, -0.02, 0.05), [-0.7, -0.7, 0], 'open') }, { p: [[0, 0.84, 0.46], [0, 0, -1], [0, 1, 0.1]], c: [[0, 0.05, -1], [0, 1, 0.15]], hL: L([-0.3, 1.1, 0.12], [-0.7, -0.7, 0], 'open'), hR: L([0.3, 1.1, 0.12], [0.7, -0.7, 0], 'open') })]),
  [M.Stalemate]: clip('top', [0.5, pair(edit(at(lunge, 0, -0.46), { hR: L(opp('shoulderL', 0, 0, 0.03), [-0.7, -0.6, 0], 'cup'), hL: L(opp('bicepR'), [0.7, -0.6, 0], 'cup') }), edit(back(lunge, 0.46), { hR: L(opp('shoulderL', 0, 0, 0.03), [0.7, -0.6, 0], 'cup'), hL: L(opp('bicepR'), [-0.7, -0.6, 0], 'cup') }))]),

  // ============================================================================================== takedowns
  // double: drive through the hips, legs scooped, then over him
  [M.FinishDouble]: clip('top',
    [0.32, pair(follow(0.12, -0.22, { p: [[0.12, 0.6, -0.24], [0, -0.35, 1], [0, 0.9, 0.7]], ...holdKnees, fR: L([-0.12, 0.08, -0.72], [-0.2, 0, 1], undefined, [-0.2, -0.2, 1]) }), tip(0.42, { p: [[0, 0.76, 0.42], [0, 0.35, -1], [0, 1, 0.5]], hR: L(opp('shoulderL', 0, 0, 0.02), [0.8, -0.2, 0], 'cup') }))],
    [0.66, pair(follow(0.06, 0.12, { p: [[0.06, 0.46, 0.08], [0, -0.45, 1], [0, 0.85, 0.75]], ...holdKnees }), land(0.6))]),
  // single: lift, step back and round, sit him down
  [M.FinishSingle]: clip('top',
    [0.38, pair(edit(at(crouch, 0.2, -0.5), { p: [[0.2, 0.78, -0.5], [-0.1, -0.1, 1], [0, 1, 0.15]], hL: L(opp('ankleR', 0, 0.04, 0), [0.8, -0.5, 0], 'cup'), hR: L(opp('kneeBackR'), [-0.7, -0.8, 0], 'cup') }), edit(back(crouch, 0.3), { p: [[-0.04, 0.88, 0.32], [0, 0.1, -1], [0, 1, 0.15]], c: [[0, -0.2, -1], [0, 1, -0.1]], hL: L([-0.5, 1.05, 0.1], [-0.6, -0.5, 0.3], 'open'), hR: L(opp('shoulderL', 0, 0.02, 0), [0.7, -0.5, 0], 'cup'), fL: L([-0.14, 0.08, 0.34], [-0.2, 0, -1], undefined, [-0.2, 0, -1]), fR: L([0.2, 0.8, -0.42], [0.2, 0.9, -0.2], undefined, [0, 0.6, -1]) }))],
    [0.7, pair(follow(0.1, 0, { p: [[0.1, 0.56, -0.08], [0, -0.35, 1], [0, 0.9, 0.6]], hL: L(opp('shinR'), [0.9, -0.2, 0], 'cup'), hR: L(opp('kneeBackR'), [-0.8, -0.4, 0], 'cup') }), land(0.46, { fL: L([-0.26, 0.1, -0.02], [-0.4, 1, 0.1], undefined, [-0.1, 0.3, -1]) }))]),
  // run the pipe: chest on the thigh, pivot, the leg goes down and round
  [M.RunThePipe]: clip('top',
    [0.36, pair(edit(at(crouch, 0.36, -0.32, -0.55), { p: [[0.36, 0.62, -0.34], [-0.5, -0.4, 1], [0, 1, 0.55]], c: [[-0.5, -0.8, 0.9], [-0.2, 0.85, 0.7]], hL: L(opp('kneeBackR'), [0.8, -0.4, 0], 'clasp'), hR: L(opp('kneeBackR', 0.02, 0.06), [-0.6, -0.8, 0], 'clasp') }), tip(0.28, { p: [[-0.02, 0.62, 0.3], [0.3, 0.15, -1], [-0.1, 1, 0.35]], c: [[0.4, -0.1, -1], [0, 1, 0.2]], fL: L([-0.24, 0.08, 0.2], [-0.4, 0.2, -1], undefined, [-0.3, 0, -1]), fR: L([0.24, 0.34, -0.24], [0.3, 0.6, -0.8], undefined, [0.1, 0, -1]), hL: L([-0.46, 0.4, 0.5], [-0.6, 0.2, 0.4], 'open', [0, -1, 0]), hR: L(opp('upperBack', 0.05), [0.8, 0, 0], 'cup') }))],
    [0.7, pair(beside(lunge, 0.68, 0.24, { p: [[0.64, 0.46, 0.22], [-1, -0.45, 0.1], [-0.6, 0.9, 0.05]], c: [[-0.9, -0.9, 0], [-1, 0.6, 0.1]], hL: L(opp('shoulderR', 0, 0, 0.03), [0, 0.2, 1], 'cup'), hR: L(opp('kneeR', 0, 0.02, 0.03), [0.2, 0.2, -1], 'cup'), look: [-1, -0.5, 0.2] }), land(0.3, { fL: L([-0.3, 0.14, -0.2], [-0.4, 1, 0], undefined, [-0.1, 0.2, -1]), fR: L([0.24, 0.2, -0.24], [0.4, 1, 0], undefined, [0.1, 0.2, -1]), hR: L(opp('hipL', 0, 0.02, 0.03), [0.6, 0, -0.6], 'cup') }))]),
  [M.BodyLockTakedown]: clip('top',
    [0.36, pair(edit(at(crouch, 0.06, -0.08), { p: [[0.06, 0.72, -0.06], [0, 0, 1], [0, 1, 0.35]], c: [[0.1, -0.4, 1], [-0.2, 0.9, 0.7]], ...holdWaist, fL: L([0.26, 0.08, 0.26], [0.3, 0, 1], undefined, [0.1, 0, 1]), fR: L([-0.24, 0.08, -0.42], [-0.3, 0, 1], undefined, [-0.3, 0, 1]) }), tip(0.34, { p: [[0, 0.72, 0.36], [0, 0.45, -1], [0, 1, 0.55]], c: [[0, 0.5, -1], [0, 1, 0.75]], hR: L(opp('shoulderL', 0, 0.02, 0), [0.8, 0, 0], 'cup'), fL: L([-0.22, 0.08, 0.02], [-0.3, 0.5, -1], undefined, [-0.2, 0.2, -1]), fR: L([0.1, 0.1, 0.02], [0.3, 0.5, -1], undefined, [0.2, 0.3, -1]) }))],
    [0.7, pair(follow(0.12, 0.2, { ...holdWaist, fL: L([0.4, 0.08, 0.36], [0.5, 0.4, 1], undefined, [0.2, 0, 1]) }), land(0.42, { hL: L(opp('upperBack', -0.08), [-0.8, 0.2, 0], 'cup'), hR: L(opp('shoulderL'), [0.8, 0.2, 0], 'cup') }))]),
  // outside trip: his right leg is blocked from behind by the attacker's left
  [M.OutsideTrip]: clip('top',
    [0.36, pair(edit(at(crouch, 0.12, -0.16), { p: [[0.12, 0.76, -0.12], [0, -0.1, 1], [0, 1, 0.3]], c: [[-0.1, -0.3, 1], [-0.15, 0.95, 0.55]], hL: L(opp('upperBack', -0.06, -0.08), [0.8, -0.3, 0], 'cup'), hR: L(opp('bicepL'), [-0.8, -0.4, 0], 'cup'), fL: L([0.32, 0.14, 0.42], [0.5, 0.2, 1], undefined, [-0.6, -0.3, 0.6]), fR: L([-0.16, 0.08, -0.36], [-0.3, 0, 1], undefined, [-0.3, 0, 1]) }), tip(0.32, { p: [[0, 0.76, 0.34], [0, 0.3, -1], [0.05, 1, 0.45]], fL: L([-0.24, 0.1, 0.12], [-0.3, 0.3, -1], undefined, [-0.2, 0.2, -1]), fR: L([0.2, 0.16, 0.06], [0.3, 0.4, -1], undefined, [0.2, 0.2, -1]) }))],
    [0.7, pair(follow(0.14, 0.12, { hL: L(opp('upperBack', -0.06), [0.9, 0, 0], 'cup'), hR: L(opp('bicepL'), [-0.9, 0, 0], 'cup') }), land(0.3, { hL: L(opp('shoulderR'), [-0.8, 0.2, 0], 'cup') }))]),
  // inside trip: the hook goes between his legs
  [M.InsideTrip]: clip('top',
    [0.36, pair(edit(at(crouch, 0.02, -0.14), { p: [[0.02, 0.74, -0.12], [0, -0.1, 1], [0, 1, 0.3]], c: [[0, -0.35, 1], [-0.2, 0.95, 0.6]], ...holdWaist, fL: L([-0.02, 0.2, 0.36], [0.3, 0.5, 1], undefined, [0.8, -0.2, 0.5]), fR: L([-0.18, 0.08, -0.4], [-0.3, 0, 1], undefined, [-0.3, 0, 1]) }), tip(0.32, { p: [[0, 0.76, 0.34], [0, 0.3, -1], [-0.05, 1, 0.45]], fL: L([-0.26, 0.08, 0.2], [-0.3, 0.3, -1], undefined, [-0.2, 0, -1]), fR: L([0.32, 0.22, 0.08], [0.5, 0.5, -0.8], undefined, [0.3, 0.2, -1]) }))],
    [0.7, pair(follow(0.06, 0.12, { ...holdWaist }), land(0.3, { hL: L(opp('shoulderR'), [-0.8, 0.2, 0], 'cup'), hR: L(opp('shoulderL'), [0.8, 0.2, 0], 'cup') }))]),
  // hip throw: turn in, load him on the hip, over the top, and land across him. Lands with his head toward +X.
  [M.HipThrow]: clip('top',
    [0.28, pair(edit(at(crouch, -0.06, -0.06, HALF), { p: [[-0.06, 0.66, -0.08], [1, -0.4, 0.1], [0.35, 1, -0.1]], c: [[1, -0.8, 0], [0.75, 0.9, -0.1]], hL: L(opp('lowerBack'), [-0.4, 0.2, 1], 'cup'), hR: L(opp('wristL', 0, 0.02, 0), [0.4, -0.7, -0.7], 'cup'), look: [1, -0.6, -0.1], fL: L([0.12, 0.08, 0.12], [1, 0, 0.3], undefined, [1, 0, 0.2]), fR: L([0.04, 0.08, -0.34], [1, 0, -0.2], undefined, [1, 0, -0.2]) }), edit(back(crouch, 0.24), { p: [[-0.08, 0.92, 0.22], [0.2, -0.4, -1], [0.2, 1, -0.25]], c: [[0.3, -0.8, -1], [0.4, 0.9, -0.5]], hL: L([0.2, 1.05, -0.42], [-0.4, -0.5, -0.7], 'open'), hR: L(opp('upperBack'), [0.8, 0.2, 0], 'cup'), fL: L([-0.26, 0.1, 0.36], [0, 0, -1], undefined, [0, -0.6, -1]), fR: L([0.02, 0.12, 0.44], [0.2, 0, -1], undefined, [0.1, -0.6, -1]) }))],
    [0.54, pair(edit(at(crouch, -0.1, -0.12, HALF), { p: [[-0.1, 0.68, -0.14], [1, -0.7, 0], [0.7, 1, 0]], c: [[0.9, -1, 0.1], [1, 0.5, 0]], hL: L(opp('lowerBack'), [0, 0.3, 1], 'cup'), hR: L(opp('wristL', 0, 0.02, 0), [0.5, -0.5, -0.8], 'cup'), look: [1, -0.9, 0.1], fL: L([0.08, 0.08, 0.14], [1, 0, 0.3], undefined, [1, 0, 0.2]), fR: L([-0.04, 0.08, -0.44], [1, 0, -0.2], undefined, [1, 0, -0.2]) }), edit(supine, { p: [[0.06, 1.04, 0.1], [0, 0.1, -1], [1, -0.15, 0]], c: [[0.1, 0.1, -1], [1, -0.5, 0]], look: [0.6, -0.5, -0.8], hu: [1, -0.4, 0], hL: L([0.55, 0.55, -0.4], [0.2, 0.5, -0.6], 'open'), hR: L([0.75, 0.6, 0.4], [0.3, 0.2, 0.8], 'open'), fL: L([-0.62, 1.18, -0.1], [0, 0.3, -1], undefined, [-0.7, 0.4, -0.6]), fR: L([-0.55, 1.42, 0.25], [0.2, 0.5, -0.8], undefined, [-0.7, 0.6, -0.4]) }))],
    [0.8, pair(edit(at(lunge, 0.12, -0.42, 0.25), { p: [[0.16, 0.5, -0.4], [0.1, -0.6, 1], [0, 0.9, 0.7]], c: [[0.1, -1, 0.8], [0.1, 0.7, 1]], hL: L(opp('upperBack'), [0.8, 0.2, 0.2], 'cup'), hR: L(opp('wristL'), [-0.7, 0, 0], 'cup'), look: [0.3, -0.7, 1] }), edit(move(supine, HALF, 0, 0, 0.25), { p: [[0, 0.2, 0.25], [0, 1, -0.25], [1, 0.05, 0]], fL: L([-0.5, 0.5, 0.05], [-0.2, 1, -0.4], undefined, [-1, 0.3, 0]), fR: L([-0.58, 0.4, 0.45], [-0.2, 1, 0.4], undefined, [-1, 0.3, 0]), hR: L([0.45, 0.06, 0.78], [0, 0.2, 1], 'post', [0, -1, 0]) }))]),
  // lateral drop: sits back, turns him over in the air, comes up on top. He ends with his head toward -Z.
  [M.LateralDrop]: clip('top',
    [0.32, pair(edit(at(topple, -0.1, -0.4), { p: [[-0.1, 0.56, -0.36], [0.2, 0.35, 1], [-0.25, 1, -0.35]], c: [[0.4, 0.2, 1], [-0.35, 1, -0.4]], hL: L(opp('upperBack', -0.06), [0.8, -0.4, 0], 'cup'), hR: L(opp('bicepL'), [-0.8, -0.4, 0], 'hook'), look: [0.4, 0.2, 1], fL: L([0.2, 0.08, 0.0], [0.3, 0.7, 1], undefined, [0.2, 0, 1]), fR: L([-0.24, 0.08, 0.02], [-0.3, 0.7, 1], undefined, [-0.3, 0, 1]) }), edit(back(crouch, 0.24), { p: [[0, 0.86, 0.16], [0.15, -0.5, -1], [-0.15, 1, -0.65]], c: [[0.2, -0.9, -0.8], [-0.2, 0.8, -1]], hL: L(opp('upperBack', -0.05), [-0.8, 0, 0], 'cup'), hR: L(opp('shoulderL'), [0.8, 0, 0], 'cup'), fL: L([-0.18, 0.12, 0.42], [-0.2, 0, -1], undefined, [0, -0.7, -1]), fR: L([0.2, 0.2, 0.55], [0.2, 0, -1], undefined, [0, -0.7, -1]) }))],
    [0.58, pair(edit(at(onSide, -0.42, -0.1), { p: [[-0.36, 0.2, -0.08], [0.8, 0.7, 0], [0.05, 0.05, -1]], c: [[0.9, 0.7, 0], [0.1, 0.1, -1]], hL: L(opp('upperBack'), [0.2, 0.8, -0.4], 'cup'), hR: L(opp('bicepL'), [0, -0.3, -0.6], 'hook'), look: [0.8, 0.6, -0.3], hu: [0, 0.2, -1], fL: L([-0.1, 0.1, 0.55], [0.8, 0.7, 0.2], undefined, [0.4, 0, 1]), fR: L([-0.44, 0.08, 0.5], [0.5, 0.8, 0.2], undefined, [0, 0, 1]) }), edit(back(supine, 0.14), { p: [[0.08, 0.52, 0.14], [-0.85, -0.2, 0], [0, -0.15, -1]], c: [[-0.9, 0, 0], [-0.1, -0.35, -1]], look: [-0.7, 0.3, -0.6], hu: [0, 0, -1], hL: L(opp('upperBack', -0.05), [0, -0.5, -0.5], 'cup'), hR: L([0.45, 0.4, -0.45], [0.6, 0.5, 0], 'open'), fL: L([-0.2, 0.55, 0.85], [-0.8, 0.2, 0.3], undefined, [0, 0.4, 1]), fR: L([0.25, 0.85, 0.82], [-0.6, 0.6, 0.3], undefined, [0, 0.5, 1]) }))],
    [0.82, pair(edit(at(lunge, -0.6, 0.02, HALF), { p: [[-0.56, 0.32, 0.02], [0.8, -0.8, 0], [0.9, 0.55, -0.05]], c: [[0.3, -1, 0], [1, 0.25, -0.1]], hL: L(opp('hipL', 0, 0.04, 0), [0, 0.3, 0.9], 'cup'), hR: L(opp('shoulderL'), [-0.1, 0.3, -1], 'cup'), look: [1, -0.5, -0.2] }), edit(back(supine, 0.24), { fL: L([0.2, 0.3, 0.72], [0.3, 1, 0], undefined, [0, 0.2, 1]), fR: L([-0.2, 0.22, 0.75], [-0.3, 1, 0], undefined, [0, 0.2, 1]) }))]),
  // lift and slam
  [M.SuplexThrow]: clip('top',
    [0.34, pair(edit(at(crouch, 0, -0.16), { p: [[0, 0.86, -0.1], [0, 0.2, 1], [0, 1, -0.12]], c: [[0, 0.15, 1], [-0.15, 1, -0.15]], look: [-0.6, 0.1, 1], ...holdWaist, fL: L([0.24, 0.08, 0.02], [0.4, 0, 1], undefined, [0.3, 0, 1]), fR: L([-0.24, 0.08, -0.12], [-0.4, 0, 1], undefined, [-0.35, 0, 1]) }), edit(back(crouch, 0.18), { p: [[0, 1.14, 0.12], [0, 0, -1], [0, 1, 0.1]], c: [[0, -0.3, -1], [0, 1, -0.3]], hL: L(opp('upperBack', -0.08), [-0.8, 0, 0], 'cup'), hR: L(opp('shoulderL'), [0.8, 0, 0], 'cup'), fL: L([-0.24, 0.38, 0.32], [-0.4, 0.3, -1], undefined, [0, -0.7, -0.6]), fR: L([0.24, 0.32, 0.42], [0.4, 0.3, -1], undefined, [0, -0.7, -0.6]) }))],
    [0.58, pair(edit(at(crouch, 0.16, -0.06), { p: [[0.16, 0.74, -0.06], [0, -0.3, 1], [0, 1, 0.45]], c: [[0, -0.6, 1], [0, 0.85, 0.75]], ...holdWaist }), edit(back(landing, 0.36), { p: [[0, 0.82, 0.38], [0, 1, -0.3], [0.05, 0.2, 1]], c: [[0, 1, -0.2], [0, 0.15, 1]], hL: L(opp('upperBack', -0.06), [-0.8, 0.2, 0], 'cup'), hR: L([0.55, 0.65, 0.6], [0.4, -0.2, 0.4], 'open'), fL: L([-0.26, 1.05, -0.12], [-0.4, 0.9, 0], undefined, [0, 0.8, -0.6]), fR: L([0.26, 0.95, -0.16], [0.4, 0.9, 0], undefined, [0, 0.8, -0.6]) }))],
    [0.78, pair(beside(kneel, 0.52, 0.28, { p: [[0.5, 0.42, 0.26], [-0.6, -0.9, 0.3], [-0.6, 0.6, 0.4]], c: [[-0.4, -1, 0.1], [-0.9, 0.3, 0.3]], hL: L(opp('upperBack', -0.05), [0, 0, 1], 'cup'), hR: L(opp('hipL'), [0, 0.3, -1], 'cup') }), land(0.26, { p: [[0, 0.15, 0.26], [0, 1, -0.1], [0, 0.08, 1]], fL: L([-0.28, 0.5, -0.18], [-0.4, 1, 0], undefined, [0, 0.5, -1]), fR: L([0.28, 0.4, -0.24], [0.4, 1, 0], undefined, [0, 0.5, -1]) }))]),
  // mat return: knees behind knees, lift, steer the hips down
  [M.MatReturn]: clip('top',
    [0.34, pair(edit(at(crouch, 0.02, -0.12), { p: [[0.02, 0.84, -0.1], [0, 0.15, 1], [0, 1, -0.05]], c: [[0, 0, 1], [0.2, 1, 0.05]], hL: L(opp('belly', 0.05), [0.9, -0.3, 0], 'clasp'), hR: L(opp('belly', -0.04), [-0.9, -0.3, 0], 'clasp'), look: [0.5, 0, 1] }), edit(at(crouch, 0, 0.16), { p: [[0, 1.02, 0.14], [0, -0.2, 1], [0, 1, 0.2]], c: [[0, -0.5, 1], [0, 1, 0.5]], hL: L(opp('wristL'), [0.8, -0.4, 0], 'cup'), hR: L([-0.36, 1.0, 0.5], [-0.7, -0.6, 0], 'open'), fL: L([0.22, 0.24, 0.34], [0.2, 0.2, 1], undefined, [0, -0.6, 1]), fR: L([-0.2, 0.3, -0.12], [-0.2, 0.2, 1], undefined, [0, -0.8, 0.6]) }))],
    [0.68, pair(edit(at(lunge, 0.14, -0.2), { p: [[0.14, 0.56, -0.2], [0, -0.5, 1], [0, 0.85, 0.8]], c: [[0, -0.9, 0.9], [0, 0.65, 1]], hL: L(opp('belly', 0.05), [0.9, 0, 0], 'clasp'), hR: L(opp('belly', -0.06), [-0.9, 0, 0], 'clasp') }), edit(at(fours, 0, 0.14), { p: [[0, 0.52, 0.14], [0, -1, 0.35], [0, 0.35, 1]], c: [[0, -1, 0], [0, 0, 1]] }))]),
  // turn him by the head and take the foot away
  [M.Foot_Sweep]: clip('top',
    [0.36, pair(edit(at(crouch, 0.05, -0.4, 0.4), { p: [[0.05, 0.86, -0.4], [0.5, 0, 1], [0, 1, 0]], c: [[0.8, -0.1, 0.8], [0.1, 1, 0]], hL: L(opp('headBack'), [0.5, -0.9, 0.2], 'cup'), hR: L(opp('neckBack'), [-0.4, -0.9, 0.3], 'cup'), fR: L([-0.1, 0.12, 0.16], [0.1, 0.1, 1], undefined, [0.8, 0.1, 0.8]), fL: L([0.2, 0.08, -0.4], [0.4, 0, 1], undefined, [0.6, 0, 1]) }), edit(back(crouch, 0.38), { p: [[0.06, 0.74, 0.36], [0.2, -0.2, -1], [0.4, 1, -0.2]], c: [[0.3, -0.5, -1], [0.7, 0.9, -0.3]], hL: L(opp('bicepR'), [-0.7, -0.5, 0], 'cup'), hR: L([0.7, 0.7, 0.1], [0.6, -0.2, 0], 'open', [0, -1, 0]), fL: L([-0.02, 0.22, 0.3], [-0.2, 0.2, -1], undefined, [0.2, 0, -1]), fR: L([0.2, 0.08, 0.6], [0.4, 0, -1], undefined, [0.3, 0, -1]) }))],
    [0.7, pair(edit(at(crouch, -0.02, -0.52), { hL: L([0.3, 0.75, 0], [0.7, -0.5, 0], 'open'), hR: L([-0.26, 0.8, -0.02], [-0.7, -0.5, 0], 'open'), look: [0.1, -0.6, 1] }), land(0.36, { p: [[0.05, 0.22, 0.36], [0.35, 1, -0.6], [0.2, 0.4, 1]] }))]),
  [M.CatchKickSweep]: clip('top',
    [0.36, pair(edit(at(crouch, 0.14, -0.42), { p: [[0.14, 0.82, -0.42], [-0.1, 0, 1], [0, 1, 0.05]], hL: L(opp('ankleR', 0, 0.05), [0.8, -0.5, 0], 'cup'), hR: L(opp('shoulderL', 0, 0, 0.03), [-0.7, -0.5, 0], 'open'), fR: L([-0.1, 0.12, 0.14], [0, 0.2, 1], undefined, [0.5, 0.2, 1]), fL: L([0.26, 0.08, -0.44], [0.4, 0, 1], undefined, [0.3, 0, 1]) }), edit(back(crouch, 0.24), { p: [[-0.02, 0.8, 0.28], [0, 0.35, -1], [0, 1, 0.4]], c: [[0, 0.1, -1], [0, 1, 0.25]], hL: L([-0.5, 0.95, 0.25], [-0.6, -0.4, 0.3], 'open'), hR: L([0.46, 0.8, 0.5], [0.6, -0.2, 0.5], 'open'), fL: L([-0.06, 0.2, 0.02], [-0.1, 0.4, -1], undefined, [0, 0.2, -1]), fR: L([0.24, 0.74, -0.42], [0.2, 0.9, -0.2], undefined, [0, 0.6, -1]) }))],
    [0.68, pair(edit(at(crouch, 0.04, -0.5), { hL: L([0.3, 0.8, 0.05], [0.7, -0.5, 0], 'open'), hR: L([-0.28, 0.85, 0], [-0.7, -0.5, 0], 'open'), look: [0, -0.6, 1] }), land(0.26))]),
  [M.SprawlDefend]: clip('bottom',
    [0.42, pair(edit(at(lunge, 0.04, -0.6), { p: [[0.04, 0.44, -0.56], [0, -0.5, 1], [0, 0.75, 0.9]], c: [[0, -1, 0.7], [0, 0.45, 1]], look: [0, -0.4, 1], hL: L(opp('thighR', 0, -0.05, -0.02), [0.9, -0.1, 0], 'cup'), hR: L(opp('thighL', 0, -0.05, -0.02), [-0.9, -0.1, 0], 'cup') }), edit(back(crouch, 0.6), { p: [[0, 0.66, 0.66], [0, -1, -0.5], [0, 0.55, -1]], c: [[0, -1, -0.25], [0, 0.25, -1]], look: [0, -0.4, -1], hu: [0, 1, -0.3], hL: L(opp('upperBack', -0.12), [-0.9, 0, 0.2], 'cup'), hR: L(opp('shoulderL'), [0.9, 0, 0.2], 'cup'), fL: L([-0.32, 0.08, 1.3], [-0.2, -0.3, -1], undefined, [0, -0.8, -0.5]), fR: L([0.32, 0.08, 1.26], [0.2, -0.3, -1], undefined, [0, -0.8, -0.5]) }))]),
  [M.TurnOffFence]: clip('bottom', [0.33, turn(pos(P.OverUnder), -Math.PI / 3)], [0.67, turn(pos(P.OverUnder), (-2 * Math.PI) / 3)]),
  // falls back holding the neck, legs climb
  [M.GuillotinePull]: clip('top',
    [0.4, pair(edit(at(topple, 0, -0.5), { p: [[0, 0.42, -0.44], [0, 0.3, 1], [0, 1, -0.25]], c: [[0, -0.1, 1], [0.1, 1, 0.1]], hR: L(opp('chin', 0, -0.03, 0.02), [-0.8, -0.3, 0], 'hook'), hL: L(opp('neckBack', 0.02), [0.8, -0.3, 0], 'clasp'), look: [0, 0.2, 1], fL: L([0.24, 0.3, 0.0], [0.4, 0.8, 0.6], undefined, [0, 0.4, 1]), fR: L([-0.22, 0.08, 0.02], [-0.3, 0.8, 0.8], undefined, [-0.2, 0, 1]) }), edit(back(crouch, 0.42), { p: [[0, 0.68, 0.36], [0, -0.9, -0.9], [0, 0.75, -1]], c: [[0, -1, -0.5], [0, 0.4, -1]], look: [0, -0.8, -0.8], hu: [0, 0.6, -1], hL: L(opp('hipR', 0, 0.04), [-0.8, 0, 0.3], 'cup'), hR: L(opp('wristR'), [0.7, -0.4, 0], 'cup') }))],
    [0.72, pair(edit(back(supine, -0.14), { p: [[0, 0.17, -0.12], [0, 0.9, 0.45], [0, 0.4, -1]], c: [[0, 1, 0.4], [0, 0.45, -1]], hR: L(opp('chin', 0, -0.03, 0.02), [-0.8, 0, -0.3], 'hook'), hL: L(opp('neckBack', 0.02), [0.8, 0, -0.3], 'clasp'), look: [0, 1, 0.6], fL: L([0.36, 0.5, 0.38], [0.9, 0.7, 0], undefined, [0, 0.4, 1]), fR: L([-0.36, 0.5, 0.38], [-0.9, 0.7, 0], undefined, [0, 0.4, 1]) }), edit(back(kneel, 0.36), { p: [[0, 0.44, 0.34], [0, -0.7, -1], [0, 0.7, -0.9]], c: [[0, -1, -0.6], [0, 0.5, -1]], hL: L([-0.32, 0.05, -0.18], [-0.7, 0.3, 0.5], 'post', [0, -1, 0]), hR: L([0.32, 0.05, -0.18], [0.7, 0.3, 0.5], 'post', [0, -1, 0]), look: [0, -0.8, -1] }))]),
};
export const MOVES_AT: Record<string, PairClip> = {};
export { back, at, both, tip, land, follow, beside, clip, cl, pos, HALF, flip, spin };
