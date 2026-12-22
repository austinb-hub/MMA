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

export interface SubPoses { by: 'top' | 'bottom'; setup: PairPose; locked: PairPose; finishing: PairPose }
type Three = readonly [PairPose, PairPose, PairPose];
const by = (who: 'top' | 'bottom', t: Three): SubPoses => ({ by: who, setup: t[0], locked: t[1], finishing: t[2] });
const post = (x: number, z: number, y = 0.05): ReturnType<typeof L> => L([x, y, z], [Math.sign(x) * 0.7, 0.3, -0.3], 'post', [0, -1, 0]);
const at3 = (p: P, a: [Edit, Edit], b: [Edit, Edit], c: [Edit, Edit]): Three => [tweak(pos(p), ...a), tweak(pos(p), ...b), tweak(pos(p), ...c)];

// ------------------------------------------------------------------------------------------------ chokes from behind
const peel: Edit = { hL: L(opp('wristR'), [0.7, -0.6, 0.2], 'cup'), hR: L(opp('elbowR'), [-0.7, -0.6, 0.2], 'cup') };
const rnc = (p: P): Three => {
  const c = pos(p).top.chest, down = c.fwd[1] < -0.45, f: [number, number, number] = down ? [0, -0.5, 1] : [0, -0.3, 1];
  const lie: Edit = p === P.BackMount ? { p: [[0, 0.32, -0.04], [0, -1, 0.35], [0, 0.35, 1]], c: [[0, -1, 0.1], [0, 0.12, 1]], look: [0.25, -0.4, 1], hu: [0, 1, 0.4] } : p === P.Turtle ? { p: [[0, 0.62, -0.2], [0, -1, 0.1], [0, 0.05, 1]], c: [[0, -1, -0.2], [0.08, -0.3, 1]], look: [0.4, -0.6, 0.9], hu: [0, 0.5, 1], fL: L([0.26, 0.09, -0.62], [0.7, -0.3, 0.9], undefined, [0.1, -0.5, -1]), fR: L([-0.26, 0.09, -0.62], [-0.7, -0.3, 0.9], undefined, [-0.1, -0.5, -1]) } : {};
  const chin: Edit = down ? { look: [0, -0.7, 0.8], hu: [0, 0.8, 0.6] } : { look: [0, -0.25, 1] }, up: Edit = down ? { look: [0, 0.1, 1], hu: [0, 1, 0] } : { look: [0, 0.35, 1] };
  return at3(p,
    [{ hR: L(opp('neck', 0.03, 0, 0.02), [-0.6, 0.1, 0.8], 'hook'), hL: L(opp('chest', 0.06, -0.03, 0.01), [0.9, -0.3, 0.1], 'cup') }, { ...peel, ...chin }],
    [{ ...lie, hR: L(own('bicepL', 0, 0, 0.02), f, 'hook'), hL: L(opp('headBack', 0.02, 0, 0), [1, 0.2, 0.1], 'cup') }, { ...peel }],
    [{ hR: L(own('bicepL', 0, 0.02, 0.02), f, 'clasp'), hL: L(opp('headBack', 0.02, 0.04, 0), [1, 0.4, -0.1], 'cup'), look: [0.15, -0.2, 1], ...lie }, { ...peel, ...up }]);
};

// ------------------------------------------------------------------------------------------------ front chokes
const fight: Edit = { hL: L(opp('wristR'), [-0.7, -0.5, 0], 'cup'), hR: L(opp('hipL', 0, 0.02, 0.02), [0.8, -0.2, 0], 'cup') };
const guil: Edit = { hR: L(opp('chin', 0, -0.03, 0.01), [-0.8, -0.5, -0.1], 'hook'), hL: L(own('wristR', 0, 0, 0.01), [0.8, -0.5, 0], 'clasp') };
/** Standing or kneeling over the head. */
const guilTop = (p: P): Three => {
  const b = pos(p).top, a = b.pelvis.at;
  return at3(p, [{ hR: guil.hR, hL: L(opp('upperBack'), [0.8, 0, 0], 'cup') }, fight], [guil, fight],
    [{ ...guil, p: [[a[0], a[1] + (p === P.FrontHeadlock ? 0 : 0.05), a[2] + 0.1], p === P.FrontHeadlock ? [0, -0.5, 1] : b.pelvis.fwd, p === P.FrontHeadlock ? [0, 1, 0.5] : b.pelvis.up], c: p === P.FrontHeadlock ? [[0, -0.9, 0.7], [0.08, 0.62, 1]] : [b.chest.fwd, b.chest.up] /* hips in, chest stays on the back of the neck */ }, { ...fight, hL: L(opp('wristR'), [-0.7, -0.6, 0], 'cup') }]);
};
/** The one being driven into takes the neck: the head is under his right armpit, chest on the back of it, then hips in and up. */
const guilFeet = (p: P): Three => {
  const t = pos(p), a = t.bottom.pelvis.at, low = t.top.pelvis.at[1] < 0.6, z = a[2];
  const under = (k: number): Edit => ({ p: low ? [[-0.04, 0.54, z - 0.64], [0, -0.6, 1], [0.05, 0.9, 0.8]] : [[-0.04, 0.8, z - 0.72], [0, -0.85, 0.7], [0.04, 0.55, 1]], c: low ? [[0, -0.9, 0.75], [0.14, 0.75 + 0.1 * k, 1]] : [[0, -1, 0.35], [0.14, 0.3 + 0.12 * k, 1]], look: [0.3, -0.8, 0.7], hu: [0.2, 0.5, 1], hL: L(opp('hipR', 0, 0.02, 0.02), [0.8, -0.4, 0], 'cup'), hR: k ? L(opp('wristR'), [-0.5, -0.8, 0], 'cup') : L(opp('hipL', 0, 0.02, 0.02), [-0.8, -0.4, 0], 'cup') });
  const over = (k: number): Edit => ({ p: [[-0.05, a[1] - (low ? 0.06 : 0.02) + 0.03 * k, z + 0.06 - 0.07 * k], [0, -0.6 + 0.3 * k, -1], [0, 1, -0.55 + 0.27 * k]], c: [[0.05, -1.1 + 0.4 * k, -1], [0.1, 1, -0.95 + 0.4 * k]], look: [0.1, -0.9 + 0.5 * k, -1] });
  const arms: Edit = { hR: L(opp('chin', 0, -0.03, 0.01), [0.8, -0.3, 0.3], 'hook'), hL: L(own('wristR', 0, 0, 0.01), [-0.8, -0.5, 0.2], 'clasp') };
  return at3(p, [under(0), { ...over(0), hR: arms.hR, hL: L(opp('upperBack'), [-0.8, 0, 0], 'cup') }], [under(1), { ...over(0.5), ...arms }], [under(2), { ...over(2), ...arms }]);
};
const guilGuard = (p: P): Three => {
  const half = p === P.HalfGuard, base = p === P.ButterflyGuard || p === P.SeatedFence ? P.ClosedGuard : half ? P.HalfGuard : P.ClosedGuard;
  const down: Edit = { p: [[half ? 0.12 : 0, 0.38, half ? -0.26 : -0.46], [0, -0.8, 0.9], [0, 0.7, 1]], c: [[0, -1, 0.35], [0.05, 0.3, 1]], look: [0.3, -0.8, 0.5], hu: [0, 0.4, 1], hL: post(0.42, 0.26), hR: L(opp('wristR'), [-0.7, 0.3, 0], 'cup') };
  const arms: Edit = { hR: L(opp('chin', 0, -0.03, 0.01), [0.8, 0.2, 0.3], 'hook'), hL: L(own('wristR', 0, 0, 0.01), [-0.8, 0.2, 0.3], 'clasp') };
  const mk = (e: Edit): PairPose => tweak(pos(base), down, { ...arms, ...e });
  return [mk({ hL: L(opp('upperBack'), [-0.9, 0.2, 0], 'cup') }), mk({ p: [[0.02, 0.17, -0.04], [0.15, 0.9, -0.4], [-0.15, 0.4, 1]], c: [[0.1, 1, -0.3], [-0.25, 0.35, 1]] }),
    mk({ p: [[0.04, 0.2, -0.1], [0.2, 0.8, -0.6], [-0.2, 0.25, 1]], c: [[0.1, 1, 0], [-0.35, 0.1, 1]], look: [-0.3, 0.8, 0.5], hu: [0, 0, 1] })];
};
/** D'Arce: arm under the near armpit, out by the neck, locked on the other bicep. Anaconda: the other way through, then a roll to the hip. */
const headArm = (p: P, conda: boolean): Three => {
  const onTop: Edit = conda
    ? { hL: L(opp('neck', 0.02, -0.02, 0.03), [0.9, -0.4, 0], 'clasp'), hR: L(own('wristL'), [-0.9, -0.3, 0], 'clasp') }
    : { hR: L(opp('neck', -0.02, -0.02, 0.03), [-0.9, -0.4, 0], 'clasp'), hL: L(own('wristR'), [0.9, -0.3, 0], 'clasp') }; // palm to palm: it holds on every pair of bodies, the bicep grip does not
  const start: Edit = conda ? { hL: L(opp('neck', 0.02, 0, 0.02), [0.9, -0.2, 0], 'hook'), hR: L(opp('armpitL'), [-0.9, 0, 0], 'open') } : { hR: L(opp('neck', -0.02, 0, 0.02), [-0.9, -0.2, 0], 'hook'), hL: L(opp('armpitR'), [0.9, 0, 0], 'open') };
  const tuck: Edit = p === P.FrontHeadlock ? { hL: L(opp('elbowR'), [-0.6, -0.7, 0.2], 'cup'), hR: L(opp('thighL', 0, 0, 0.02), [0.7, -0.3, 0.3], 'cup') } : p === P.SprawlPos ? { hL: L(opp('elbowR'), [-0.6, -0.5, 0.3], 'cup'), hR: post(0.28, 0.04) } : { hL: L([0.12, 0.05, 0.62], [0.7, 0.1, -0.7], 'fist'), hR: L(opp('elbowL'), [-0.7, 0, 0.3], 'cup') };
  const base = p === P.Turtle ? turtleFront : pos(p);
  if (p === P.HalfGuard || p === P.SideControl) {
    // he has turned onto his side toward us; the arm goes under the neck
    const turned: Edit = { p: [[-0.02, 0.17, 0], [0.8, 0.5, 0], [0, 0, 1]], c: [[0.85, 0.45, 0], [0, 0.05, 1]], look: [0.9, 0.2, -0.2], hu: [0, 0, 1], hL: L([0.3, 0.3, 0.72], [0.3, 0.7, 0.2], 'open'), hR: L(opp('hipL', 0, 0.02, 0.02), [0.3, -0.5, -0.7], 'cup') };
    const a: Edit = { hL: L(own('bicepR', 0, 0, 0.02), [0.2, 0.2, 1], 'hook'), hR: L(opp('headBack'), [-0.5, 0.6, 0.2], 'cup') };
    const t = base.top, q = t.pelvis.at;
    return [tweak(base, { hL: L(opp('neckBack'), [0.3, 0.2, 1], 'hook') }, turned), tweak(base, a, turned), tweak(base, { ...a, p: [[q[0] + 0.05, 0.22, q[2] - 0.08], [t.pelvis.fwd[0], -1, t.pelvis.fwd[2]], t.pelvis.up], look: [-0.4, -0.7, 0.8] }, { ...turned, look: [0.9, -0.1, -0.5] })];
  }
  const q = base.top.pelvis.at, side = conda ? 0.3 : 0.24;
  if (p === P.Turtle) return [tweak(base, start, tuck), tweak(base, onTop, tuck), tweak(base, { ...onTop, p: [[0.3, 0.32, 1.02], [-0.3, -1, -0.45], [-0.2, 0.3, -1]], c: [[-0.1, -1, 0], [-0.15, -0.05, -1]] }, { ...tuck, p: [[0, 0.36, -0.04], [0.1, -1, -0.1], [0, -0.05, 1]] })];
  return [tweak(base, start, tuck), tweak(base, onTop, tuck),
    tweak(base, { ...onTop, p: [[q[0] + side, Math.max(0.24, q[1] - 0.1), q[2] + 0.1], [-0.5, -0.9, 0.4], [-0.35, base.top.pelvis.up[1] * 0.6, 1]], look: [-0.4, -0.5, 0.8], hu: [0, 1, 0.2] }, { ...tuck, p: [[base.bottom.pelvis.at[0] + 0.06, base.bottom.pelvis.at[1] - 0.12, base.bottom.pelvis.at[2]], [0.25, -1, 0], [base.bottom.pelvis.up[0], 0, base.bottom.pelvis.up[2]]] })];
};
/** From turtle he comes round to the front corner first. */
const turtleFront: PairPose = pair(
  edit(at(kneel, 0.36, 0.86, Math.PI + 0.35), { p: [[0.34, 0.46, 0.92], [-0.35, -0.9, -0.8], [-0.2, 0.6, -1]], c: [[-0.2, -1, -0.3], [-0.15, 0.2, -1]], look: [-0.2, -0.5, -1], hu: [0, 1, -0.3], fL: L([0.22, 0.08, 1.36], [-0.2, -0.5, -1], undefined, [0, -0.4, 1]), fR: L([0.74, 0.08, 1.14], [0.6, 0.2, -1], undefined, [0.3, 0, -1]) }),
  edit(pos(P.Turtle).bottom, {}));
const armTri = (p: P): Three => {
  const q = pos(p).top, mountish = p === P.Mount;
  const arm: Edit = { hR: L(opp('upperBack', -0.05, 0.08, 0), [0.35, 0.9, 0.4], 'open') /* trapped across his own neck, hand over the other man's shoulder */, hL: L(opp('upperBack', 0.05), [-0.9, 0.1, 0], 'cup'), look: [-0.5, 1, 0] };
  const lock: Edit = { hL: L(own('wristR'), [0.6, 0.1, 0.8], 'clasp'), hR: L(opp('neckBack', -0.03, 0, 0), [-0.9, 0.2, 0.2], 'hook'), c: [[0, -1, 0.05], mountish ? [0.15, 0.05, 1] : q.chest.up], look: mountish ? [-0.2, -0.6, 1] : [-0.8, -0.4, 0.5], hu: [0, 1, 0.2] };
  const off = pos(P.SideControl);
  return [tweak(pos(p), { hL: L(opp('elbowR'), [0.8, 0.2, 0.2], 'cup'), hR: L(opp('neckBack'), [-0.9, 0.2, 0], 'cup') }, arm), tweak(pos(p), lock, arm),
    // finished from the side, hips low, walking toward the head
    tweak(off, { hL: L(own('wristR'), [0.2, 0.1, 1], 'clasp'), hR: L(opp('neckBack', -0.03, 0, 0), [-0.6, 0.2, -0.6], 'hook'), p: [[0.62, 0.18, 0.42], [0, -1, 0], [-1, 0.08, 0.05]], look: [-0.8, -0.6, 0.4], fL: L([1.24, 0.08, 0.92], [0, -0.8, 0.4], undefined, [0.7, -1, 0.2]), fR: L([1.36, 0.08, 0.34], [0, -0.8, -0.3], undefined, [0.7, -1, 0]) }, { ...arm, look: [-0.7, 0.8, 0] })];
};
const nsChoke: Three = (() => {
  // chest on the face, hips on the canvas, knees out: the weight does the work
  const flat = (y: number, x: number): Edit => ({ p: [[x, y, 1.18], [0, -1, -0.1], [0, 0.14, -1]], c: [[0, -1, 0], [-x, 0.02, -1]], fL: L([-0.44, 0.08, 1.66], [-0.9, -0.3, -0.2], undefined, [-0.4, -1, 0.6]), fR: L([0.44, 0.08, 1.68], [0.9, -0.3, -0.2], undefined, [0.4, -1, 0.6]) }), lock: Edit = { hR: L(opp('neckBack', 0.02), [0.9, -0.2, 0.2], 'hook'), hL: L(own('wristR'), [-0.9, 0.1, 0.2], 'clasp') };
  return at3(P.NorthSouth, [{ hR: L(opp('neck', 0.02, 0, 0.02), [0.9, 0.1, 0.3], 'hook'), ...flat(0.27, 0) }, {}], [{ ...lock, ...flat(0.22, 0) }, { hL: L(opp('upperBack'), [-1, 0, 0], 'cup') }], [{ ...lock, ...flat(0.18, -0.05), look: [0.5, -0.5, -1] }, { hL: L(opp('upperBack'), [-1, 0, 0], 'cup') }]);
})();

// ------------------------------------------------------------------------------------------------ shoulder locks
/** Figure four on the far arm (his left). dz moves the hand: down the ribs = kimura, up by the ear = americana. */
const figure4 = (p: P, wrist: [number, number, number][], elbowPole: [number, number, number]): Three => {
  const ns = p === P.NorthSouth;
  const front = p === P.Mount || p === P.HalfGuard;
  const g = (k: number): Edit => front ? { hR: L(opp('wristL'), [-0.8, 0.4, -0.2], 'cup'), hL: k === 0 ? L(opp('elbowL'), [0.5, 0.6, -0.3], 'cup') : L(own('wristR'), [0.5, 0.6, -0.3], 'clasp') } : ({ hL: L(opp('wristL'), ns ? [-0.9, 0.3, 0] : [0.2, 0.5, 0.8], 'cup'), hR: k === 0 ? L(opp('elbowL'), ns ? [0.9, 0.3, 0] : [-0.4, 0.6, -0.4], 'cup') : L(own('wristL'), ns ? [0.5, 0.4, 0] : [-0.6, 0.5, -0.4], 'clasp') });
  const lean: Edit = p === P.KneeOnBelly ? { p: [[0.22, 0.46, 0.26], [-1, -0.8, 0.1], [-0.8, 0.8, 0.1]], c: [[-0.5, -1, 0.1], [-1, 0.35, 0.25]], look: [-0.8, -0.8, 0.3] } : p === P.Mount || p === P.HalfGuard ? { c: [[-0.35, -1, 0.35], [-0.25, 0.35, 1]] } : ns ? { p: [[-0.06, 0.32, 1.02], [0, -1, -0.3], [0, 0.3, -1]] } : {};
  const arm = (k: number): Edit => ({ hL: L(wrist[k], elbowPole, 'fist'), hR: L(opp(ns ? 'hipR' : 'hipL', 0, 0.02, 0.02), [0.8, -0.2, 0], 'cup'), look: [-0.3, 1, 0] });
  return at3(p, [{ ...g(0), ...lean }, arm(0)], [{ ...g(1), ...lean }, arm(1)], [{ ...g(1), ...lean }, arm(2)]);
};
const kimuraTop = (p: P): Three => figure4(p, p === P.NorthSouth ? [[-0.36, 0.16, 0.16], [-0.38, 0.18, 0.12], [-0.34, 0.3, -0.02]] : [[-0.4, 0.14, 0.2], [-0.44, 0.12, 0.16], [-0.46, 0.2, 0.0]], [-1, 0.15, 0.25]);
const americana = (p: P): Three => figure4(p, [[-0.5, 0.16, 0.78], [-0.52, 0.07, 0.8], [-0.54, 0.05, 0.52]], [-1, 0.25, -0.5]);
/** From underneath: his right arm (posted, on -X) is bent up behind him. */
const kimuraBottom = (p: P): Three => {
  const base = p === P.ButterflyGuard || p === P.SeatedFence || p === P.FullGuard ? P.ClosedGuard : p;
  const g = (k: number): Edit => ({ hL: L(opp('wristR'), [-0.8, 0, 0.3], 'cup'), hR: k === 0 ? L(opp('elbowR'), [0.4, 0.6, 0], 'cup') : L(own('wristL'), [0.2, 0.7, -0.2], 'clasp'), c: k === 0 ? [[-0.5, 0.8, -0.6], [0, 0.65, 0.9]] : [[-0.7, 0.7, -0.4], [0.35, 0.45, 1]], look: [-0.6, 0.5, -0.8] });
  const arm = (k: number): Edit => ({ hR: L(([[-0.4, 0.08, 0.06], [-0.44, 0.3, -0.08], [-0.24, 0.6, -0.3]] as [number, number, number][])[k], [-0.9, 0.2, 0.4], 'fist'), hL: post(0.36, 0.26), c: [[-0.1, -0.95, 0.7], [k * -0.12, 0.6, 1]], look: [0.2, -0.7, 0.9] });
  return at3(base, [arm(0), g(0)], [arm(1), g(1)], [arm(2), { ...g(2), p: [[0.12, 0.18, -0.02], [-0.45, 0.85, -0.3], [0.3, 0.25, 1]] }]);
};
const kimuraFeet = (p: P): Three => {
  // on the arm that is holding him: his hands stay near his own hip, the lock is made from outside
  const rear = p === P.RearStanding, turtle = p === P.Turtle;
  const g = (k: number): Edit => ({ hR: L(opp('wristR'), [rear || turtle ? -0.8 : 0.8, -0.3, 0.2], 'cup'), hL: k === 0 ? L(opp('wristR', 0, 0.05), [0.6, -0.4, 0.3], 'cup') : L(own('wristR'), [0.6, -0.5, 0.3], 'clasp'), ...(rear && k === 2 ? { p: [[0.08, 0.78, 0.2], [-0.6, -0.2, 1], [0, 1, 0.25]] as Edit['p'], c: [[-0.7, -0.4, 0.8], [0, 1, 0.4]] as Edit['c'] } : {}) });
  const spot: [number, number, number][] = rear ? [[-0.08, 1.0, 0.26], [-0.2, 1.0, 0.24], [-0.42, 1.12, 0.0]] : turtle ? [[-0.12, 0.3, 0.2], [-0.2, 0.3, 0.2], [-0.34, 0.5, 0.0]] : [[0.12, 0.6, -0.06], [0.0, 0.7, -0.04], [-0.22, 0.95, -0.22]];
  return at3(p, [{ hR: L(spot[0], [-0.9, 0, 0], 'fist') }, g(0)], [{ hR: L(spot[1], [-0.9, 0.1, 0], 'fist') }, g(1)], [{ hR: L(spot[2], [-0.9, 0.3, 0.2], 'fist'), look: [0.4, -0.5, 1] }, g(2)]);
};

// ------------------------------------------------------------------------------------------------ armbars
/** Finished lying back across him, his right arm between the thighs, attacker's head toward +X. He is on his back, head +Z. */
const juji: Three = [
  pair(edit(sit, { p: [[0.36, 0.3, 0.46], [-1, -0.1, 0], [0.15, 1, 0]], c: [[-1, -0.4, 0], [-0.1, 1, 0]], hL: L(opp('wristR', 0, 0.02), [0.4, 0.2, 0.9], 'hook'), hR: L(opp('elbowR'), [0.4, 0.2, -0.9], 'hook'), look: [-1, -0.7, 0], fL: L([-0.02, 0.1, 0.98], [-0.6, 0.9, 0.3], undefined, [-1, 0, 0.2]), fR: L([0.1, 0.12, 0.02], [-0.6, 0.9, -0.3], undefined, [-1, 0, -0.2]) }),
    edit(supine, { hR: L(opp('chest', 0, -0.04, 0.02), [0.6, 0.2, -0.6], 'fist'), hL: L(own('wristR'), [-0.3, 0.8, 0], 'clasp'), look: [0.3, 1, 0] })),
  pair(edit(supine, { p: [[0.36, 0.17, 0.46], [-0.25, 1, 0], [1, 0.25, 0]], c: [[-0.35, 1, 0], [1, 0.4, 0]], hL: L(opp('wristR', 0, 0, 0), [-0.2, -0.3, 0.9], 'hook'), hR: L(opp('wristR', 0, 0.06, 0), [-0.2, -0.3, -0.9], 'hook'), look: [-0.7, 0.8, 0], hu: [1, 0.6, 0], fL: L([-0.36, 0.22, 0.86], [-0.5, 1, 0.2], undefined, [-1, -0.2, 0]), fR: L([-0.4, 0.27, 0.34], [-0.5, 1, -0.2], undefined, [-1, -0.2, 0]) }),
    edit(supine, { hR: L([0.76, 0.42, 0.46], [0, 0, -1], 'fist'), hL: L(opp('shinL'), [-0.6, 0.5, 0], 'cup'), look: [-0.4, 1, 0] })),
  pair(edit(supine, { p: [[0.33, 0.26, 0.46], [-0.1, 1, 0], [1, -0.1, 0]], c: [[-0.05, 1, 0], [1, 0.05, 0]], hL: L(opp('wristR', 0, 0, 0), [-0.2, -0.3, 0.9], 'hook'), hR: L(opp('wristR', 0, 0.06, 0), [-0.2, -0.3, -0.9], 'hook'), look: [-0.2, 1, 0], hu: [1, 0.1, 0], fL: L([-0.34, 0.17, 0.84], [-0.4, 1, 0.2], undefined, [-1, -0.4, 0]), fR: L([-0.36, 0.22, 0.34], [-0.4, 1, -0.2], undefined, [-1, -0.4, 0]) }),
    edit(supine, { hR: L([0.86, 0.3, 0.46], [0, 0, -1], 'fist'), hL: L([-0.42, 0.3, 0.5], [-0.6, 0.5, 0], 'open'), look: [-0.7, 1, 0.1] })),
];
const jujiBack: Three = juji.map((q) => pair(move(q.top, Math.PI, 0, 0, 0.05), move(q.bottom, Math.PI, 0, 0, 0.05))) as unknown as Three;
/**
 * From guard, on his right arm (-X): the attacker cuts the angle, head away to that side, hips under the shoulder, so that his legs
 * lie across the other man: the right one over the back of the neck, the left one across the ribs. Then knees together and hips up.
 */
const armbarGuard: Three = (() => {
  const caught = (k: number): Edit => ({ p: [[0.06, 0.4 - 0.02 * k, -0.52], [0, -0.55 - 0.12 * k, 1], [-0.05, 0.85 - 0.15 * k, 0.75]], c: [[-0.15 * k, -0.95, 0.55 - 0.15 * k], [-0.1 * k, 0.45 - 0.15 * k, 1]], look: [-0.3 * k, -0.8, 0.7], hu: [0, 0.6, 1], hR: k ? L(opp('chest', 0, 0.02, 0.05), [0.1, -1, -0.2], 'fist') : L(opp('chest', -0.05, 0, 0.03), [-0.6, -0.6, -0.4], 'fist'), hL: k > 1 ? L(own('wristR', 0, 0.05), [0.7, 0.3, 0], 'cup') : post(0.4, 0.06) });
  const arms = (k: number): Edit => (k ? { hL: L(opp('wristR'), [-0.5, -0.4, -0.7], 'hook'), hR: L(opp('wristR', 0, 0.06), [-0.3, -0.4, 0.8], 'hook') } : { hL: L(opp('wristR'), [-0.7, -0.4, -0.2], 'cup'), hR: L(opp('headBack'), [0.8, 0.2, 0], 'cup') });
  const over = (k: number): Edit => ({ fR: L(opp('neckBack', 0.22, 0, 0.03 + 0.03 * k), [-0.1, 1, 0.3], undefined, [0.7, -0.7, 0.1]), fL: L(opp('upperBack', 0.22, -0.2, -0.02 + 0.02 * k), [-0.4, 1, -0.3], undefined, [0.7, -0.7, -0.2]) });
  return [
    tweak(pos(P.FullGuard), caught(0), { ...arms(0), p: [[-0.08, 0.2, -0.06], [0.05, 0.95, -0.4], [-0.35, 0.2, 1]], c: [[0, 1, -0.2], [-0.4, 0.05, 1]], fL: L([-0.34, 0.34, -0.5], [-0.8, 0.8, 0.2], undefined, [0.3, 0.2, -0.9]), fR: L([0.32, 0.6, -0.4], [0.8, 0.8, 0.4], undefined, [0, 0.5, -1]) }),
    tweak(pos(P.FullGuard), caught(1), { ...arms(1), ...over(0), p: [[-0.24, 0.27, -0.04], [0.15, 1, -0.05], [-0.85, -0.12, 0.5]], c: [[0.05, 1, 0], [-0.88, -0.05, 0.45]], look: [0.6, 0.9, -0.2], hu: [-0.8, 0.4, 0.4] }),
    tweak(pos(P.FullGuard), caught(2), { ...arms(2), ...over(1), p: [[-0.22, 0.36, -0.04], [0.1, 1, 0], [-0.85, -0.38, 0.5]], c: [[0.05, 1, 0], [-0.88, -0.1, 0.45]], look: [0.2, 1, -0.1], hu: [-0.9, 0.1, 0.4] }),
  ];
})();

// ------------------------------------------------------------------------------------------------ legs round the neck
/** Right leg over his left shoulder, shin across the back of the neck, the ankle under the left knee. His right arm is trapped inside with his head. */
const triangle: Three = (() => {
  const in1 = (k: number): Edit => ({ p: [[0, 0.4 - 0.02 * k, -0.52], [0, -0.6 - 0.15 * k, 1], [0, 0.85 - 0.2 * k, 0.8]], c: [[0, -0.95, 0.5 - 0.22 * k], [0.02, 0.45 - 0.2 * k, 1]], look: [0, -0.8, 0.6 - 0.1 * k], hu: [0, 0.6, 1], hR: L([0.14, 0.36, 0.22 + 0.03 * k], [-0.2, -0.8, -0.4], 'open'), hL: k === 0 ? post(0.4, 0.12) : L(opp('hipR', 0, 0.02, 0), [0.8, 0.2, -0.3], 'cup') });
  const lock = (k: number): Edit => ({ fR: L(opp('neckBack', -0.2, -0.03, -0.01), [1, 0.75, 0.3], undefined, [-0.7, -0.6, -0.3]), fL: L(opp('upperBack', -0.06, -0.2 - 0.03 * k, -0.03), [-1, 1, 0.6], undefined, [0.5, -0.5, -0.7]) });
  return [
    tweak(pos(P.FullGuard), in1(0), { p: [[0, 0.2, -0.06], [0, 0.9, -0.5], [0, 0.35, 1]], hL: L(opp('wristR'), [-0.7, -0.2, 0.2], 'cup'), hR: L(opp('headBack'), [0.8, 0.2, 0], 'cup'), fR: L([0.24, 0.8, -0.4], [0.8, 0.7, 0.4], undefined, [-0.4, 0.4, -0.8]), fL: L([-0.32, 0.36, -0.62], [-0.9, 0.7, 0.2], undefined, [0, 0.2, -1]) }),
    tweak(pos(P.FullGuard), in1(1), { p: [[0.02, 0.3, -0.1], [0, 1, 0.15], [0.12, -0.25, 1]], c: [[0, 1, 0], [0.12, 0, 1]], hL: L(opp('headBack', -0.02), [-0.8, 0.3, 0.2], 'cup'), hR: L(opp('headBack', 0.03), [0.8, 0.3, 0.2], 'cup'), ...lock(0) }),
    tweak(pos(P.FullGuard), in1(2), { p: [[0.04, 0.36, -0.1], [0, 1, 0.3], [0.3, -0.4, 1]], c: [[0, 1, 0.05], [0.4, -0.05, 1]], hL: L(opp('headBack', -0.02, 0.02), [-0.8, 0.4, 0.3], 'clasp'), hR: L(opp('headBack', 0.03, 0.02), [0.8, 0.4, 0.3], 'clasp'), ...lock(1) }),
  ];
})();
/** Same lock from on top: sat high on the chest, his head and one arm between the thighs. */
const triangleMount: Three = (() => {
  const under = (k: number): Edit => ({ hR: L([0.12, 0.56 + 0.02 * k, 0.4], [0.7, 0.2, 0], 'open'), hL: L(opp('kneeR', 0, 0, 0.02), [-0.9, 0, 0], 'cup'), look: [0.1, 1, -0.3], c: [[0, 1, -0.15], [0, 0.18, 1]] });
  const on = (z: number, e: Edit): Edit => ({ p: [[0, 0.4, z], [0, -0.35, 1], [0, 1, 0.35]], c: [[0, -0.7, 1], [0, 0.95, 0.65]], hL: L(opp('wristR'), [0.7, 0, 0], 'cup'), hR: post(-0.34, 0.86), ...e });
  return [
    tweak(pos(P.Mount), on(0.3, { fL: L([0.32, 0.08, 0.1], [0.6, -0.2, 0.9], undefined, [0, -0.4, -1]), fR: L([-0.34, 0.08, 0.62], [-0.7, 0.5, 0.6], undefined, [-0.3, 0, 1]) }), under(0)),
    tweak(pos(P.Mount), on(0.5, { fL: L([0.2, 0.1, 0.36], [0.7, 0.1, 0.9], undefined, [-0.6, -0.3, -0.7]), fR: L([0.04, 0.09, 0.9], [-0.9, 0.2, 0.5], undefined, [1, 0, 0]) }), under(1)),
    tweak(pos(P.Mount), on(0.5, { p: [[0.03, 0.36, 0.48], [0, -0.6, 1], [0.05, 0.9, 0.6]], c: [[0, -1, 0.7], [0, 0.55, 1]], hL: L(opp('headBack', 0.03), [0.8, 0.2, 0], 'cup'), hR: L(opp('headBack', -0.03), [-0.8, 0.2, 0], 'cup'), fL: L([0.14, 0.12, 0.42], [0.7, 0.1, 0.9], undefined, [-0.7, -0.3, -0.6]), fR: L([0.06, 0.1, 0.86], [-0.9, 0.2, 0.5], undefined, [1, 0, 0]) }), { ...under(2), c: [[0, 1, -0.3], [0, 0.35, 1]] }),
  ];
})();
/** Sat beside him, his right arm wrapped round the hips, both legs across the shoulder pinning it down. */
const omoplata: Three = [
  tweak(pos(P.FullGuard), { p: [[0.04, 0.38, -0.42], [0, -0.8, 0.9], [0, 0.7, 1]], c: [[0, -1, 0.4], [0.05, 0.3, 1]], look: [0.2, -0.6, 1], hR: L([-0.32, 0.4, -0.06], [-0.4, -0.4, 0.8], 'open'), hL: post(0.38, 0.4) }, { p: [[-0.22, 0.2, 0.02], [0.5, 0.8, -0.3], [-0.5, 0.3, 0.8]], c: [[0.4, 0.8, -0.3], [-0.6, 0.55, 0.7]], hL: post(-0.72, 0.36), hR: L(opp('wristR'), [0.2, 0.6, 0.6], 'cup'), fR: L([0.16, 0.72, -0.1], [0.4, 0.8, 0.5], undefined, [1, 0, 0]), fL: L([-0.1, 0.66, -0.42], [-0.6, 0.9, 0.2], undefined, [0.8, 0.2, -0.5]) }),
  pair(edit(pos(P.BackMount).bottom, { p: [[0.14, 0.36, -0.5], [0, -1, 0.15], [0.02, -0.1, 1]], c: [[-0.1, -1, 0.1], [-0.05, -0.38, 1]], look: [0.8, -0.5, 0.6], hu: [0, 0.8, 0.6], hR: L([-0.5, 0.3, -0.18], [-0.5, 0.2, 0.7], 'open'), hL: post(0.46, 0.34), fL: L([0.32, 0.08, -0.9], [0.2, -0.8, 0.9], undefined, [0, -0.4, -1]), fR: L([-0.02, 0.08, -0.92], [-0.1, -0.8, 0.9], undefined, [0, -0.4, -1]) }),
    edit(sit, { p: [[-0.36, 0.15, -0.02], [0.45, 0.15, 1], [-0.1, 1, -0.1]], c: [[0.35, -0.2, 1], [0, 1, 0.15]], hR: post(-0.66, -0.2), hL: L(opp('upperBack'), [0.6, 0.4, 0], 'cup'), look: [0.6, -0.5, 0.8], fL: L([0.36, 0.14, 0.34], [0.4, 0.8, 0.6], undefined, [1, 0, 0.2]), fR: L([0.14, 0.16, 0.5], [-0.2, 0.9, 0.7], undefined, [1, 0, 0.3]) })),
  pair(edit(pos(P.BackMount).bottom, { p: [[0.14, 0.24, -0.52], [0, -1, 0.1], [0, -0.05, 1]], c: [[-0.1, -1, 0], [-0.05, -0.2, 1]], look: [0.9, -0.2, 0.5], hu: [0, 0.6, 0.8], hR: L([-0.34, 0.5, -0.12], [-0.6, 0.3, 0.5], 'open'), hL: post(0.5, 0.24), fL: L([0.36, 0.08, -1.14], [0.2, -0.9, 0.5], undefined, [0, -0.4, -1]), fR: L([-0.02, 0.08, -1.16], [-0.1, -0.9, 0.5], undefined, [0, -0.4, -1]) }),
    edit(sit, { p: [[-0.38, 0.16, 0.0], [0.4, -0.2, 1], [0, 1, 0.35]], c: [[0.3, -0.7, 1], [0.15, 0.8, 0.8]], hR: L(opp('wristR'), [-0.8, 0.2, 0], 'cup'), hL: L(opp('upperBack', 0.05), [0.6, 0.5, 0], 'cup'), look: [0.4, -0.5, 1], fL: L([0.34, 0.12, 0.3], [0.4, 0.8, 0.6], undefined, [1, 0, 0.2]), fR: L([0.1, 0.12, 0.48], [-0.2, 0.9, 0.7], undefined, [1, 0, 0.3]) })),
];

// ------------------------------------------------------------------------------------------------ leg locks
/** Attacker (as top) has sat back with his right leg (+X) between the thighs. Both on the canvas, feet toward each other. */
const legs = (knee: boolean): Three => {
  const h = (z: number): BodyPose => edit(supine, { p: [[0, 0.14, 0.16 + z], [0.1, 0.9, -0.5], [0, 0.6, 1]], c: [[0, 0.6, -1], [0, 1, 0.75]], look: [0, 0.2, -1], hu: [0, 1, 0.3], hL: post(-0.42, 0.52 + z), hR: post(0.42, 0.56 + z), fL: L([-0.24, 0.3, -0.42], [-0.5, 1, 0], undefined, [0, 0.4, -1]), fR: L([0.22, 0.34, -0.66], [0.3, 1, 0.1], undefined, [0, 0.6, -1]) });
  const a = (lean: number, e: Edit): BodyPose => edit(back(supine, 0), { p: [[0.1, 0.16, -0.36], [knee ? 0.35 : -0.1, 0.8, 0.6 - lean * 0.3], [knee ? 0.1 : 0.05, 0.75 - lean, -1]], c: [[knee ? 0.4 : -0.2, 0.7, 0.7 - lean * 0.4], [0, 0.85 - lean, -0.9]], look: [0.1, 0.5, 1], hu: [0, 1, -0.4], fL: L([0.36, 0.24, 0.2], [0.7, 0.8, 0.2], undefined, [-0.3, 0.3, 1]), fR: L([-0.1, 0.22, 0.2], [-0.6, 0.9, 0.3], undefined, [0.3, 0.2, 1]), ...e });
  const heel: Edit = { hL: L(opp('ankleR', 0, 0.02, -0.03), [0.7, -0.5, -0.4], 'hook'), hR: L(own('wristL'), [-0.7, -0.4, -0.4], 'clasp') }, ankle: Edit = { hL: L(opp('ankleR', 0, 0.06, 0.02), [0.8, -0.2, -0.4], 'hook'), hR: L(opp('shinR', 0, -0.05, 0.02), [-0.8, -0.2, -0.4], 'hook') };
  const grip = knee ? ankle : heel;
  return [pair(a(0, { hL: L(opp('shinR'), [0.8, -0.3, 0], 'cup'), hR: L(opp('ankleR'), [-0.7, -0.3, 0], 'cup') }), h(0)), pair(a(0.3, grip), h(0)),
    pair(a(knee ? 0.7 : 0.5, { ...grip, ...(knee ? { p: [[0.1, 0.25, -0.34], [0.35, 1, 0.2], [0.1, -0.05, -1]] as Edit['p'] } : { p: [[0.08, 0.17, -0.34], [-0.5, 0.8, 0.3], [0.05, 0.2, -1]] as Edit['p'] }) }), edit(h(0.02), knee ? {} : { p: [[0, 0.16, 0.14], [0.6, 0.7, -0.4], [0, 0.4, 1]], c: [[0.6, 0.6, -0.4], [0, 0.6, 1]] }))];
};
const legsBottom = (knee: boolean): Three => legs(knee).map((q) => flip(pair(spin(q.top), spin(q.bottom)))) as unknown as Three;

// ------------------------------------------------------------------------------------------------ registry
const T = 'top', B = 'bottom';
const AT: [S, P, 'top' | 'bottom', Three][] = [
  ...[P.BackControl, P.BackMount, P.RearStanding, P.Turtle].map((p): [S, P, 'top', Three] => [S.RearNakedChoke, p, T, rnc(p)]),
  [S.Guillotine, P.FrontHeadlock, T, guilTop(P.FrontHeadlock)], [S.Guillotine, P.SprawlPos, T, guilTop(P.SprawlPos)],
  ...[P.DoubleLegShot, P.SingleLegHold, P.FenceClinch, P.DoubleUnderhooks].map((p): [S, P, 'bottom', Three] => [S.Guillotine, p, B, guilFeet(p)]),
  ...[P.FullGuard, P.ClosedGuard, P.ButterflyGuard, P.HalfGuard, P.SeatedFence].map((p): [S, P, 'bottom', Three] => [S.Guillotine, p, B, guilGuard(p)]),
  ...[P.FrontHeadlock, P.SprawlPos, P.HalfGuard, P.SideControl, P.Turtle].map((p): [S, P, 'top', Three] => [S.Darce, p, T, headArm(p, false)]),
  ...[P.FrontHeadlock, P.SprawlPos, P.Turtle].map((p): [S, P, 'top', Three] => [S.Anaconda, p, T, headArm(p, true)]),
  ...[P.Mount, P.SideControl, P.HalfGuard].map((p): [S, P, 'top', Three] => [S.ArmTriangle, p, T, armTri(p)]),
  [S.NorthSouthChoke, P.NorthSouth, T, nsChoke],
  ...[P.SideControl, P.HalfGuard, P.NorthSouth, P.KneeOnBelly, P.Mount].map((p): [S, P, 'top', Three] => [S.Kimura, p, T, kimuraTop(p)]),
  ...[P.SideControl, P.HalfGuard, P.KneeOnBelly, P.Mount].map((p): [S, P, 'top', Three] => [S.Americana, p, T, americana(p)]),
  ...[P.FullGuard, P.ClosedGuard, P.ButterflyGuard, P.HalfGuard, P.SeatedFence].map((p): [S, P, 'bottom', Three] => [S.Kimura, p, B, kimuraBottom(p)]),
  ...[P.RearStanding, P.SingleLegHold].map((p): [S, P, 'bottom', Three] => [S.Kimura, p, B, kimuraFeet(p)]),
  ...[P.Mount, P.SideControl, P.KneeOnBelly, P.NorthSouth, P.BackMount].map((p): [S, P, 'top', Three] => [S.Armbar, p, T, juji]),
  [S.Armbar, P.BackControl, T, jujiBack],
  [S.Armbar, P.FullGuard, B, armbarGuard], [S.Armbar, P.ClosedGuard, B, armbarGuard],
  [S.Triangle, P.FullGuard, B, triangle], [S.Triangle, P.ClosedGuard, B, triangle], [S.Triangle, P.Mount, T, triangleMount],
  [S.Omoplata, P.FullGuard, B, omoplata], [S.Omoplata, P.ClosedGuard, B, omoplata],
  ...[P.OpenGuardStanding, P.FullGuard, P.ButterflyGuard].map((p): [S, P, 'top', Three] => [S.HeelHook, p, T, legs(false)]),
  [S.Kneebar, P.OpenGuardStanding, T, legs(true)],
  [S.Kneebar, P.HalfGuard, B, legsBottom(true)], [S.Kneebar, P.RearStanding, B, legsBottom(true)], [S.Kneebar, P.Turtle, B, legsBottom(true)],
];
/** Key `${Sub}:${Pos}`; `${Sub}:${Pos}:bottom` when both men can do it from there. */
export const SUBS_AT: Record<string, SubPoses> = {};
export const SUBS: Partial<Record<S, SubPoses>> = {};
for (const [s, p, who, t] of AT) { const v = by(who, t); SUBS_AT[`${s}:${p}`] ??= v; SUBS_AT[`${s}:${p}:${who}`] = v; SUBS[s] ??= v; }
for (const [s, p, who, t] of [
  [S.HeelHook, P.OpenGuardStanding, B, legsBottom(false)], [S.HeelHook, P.ButterflyGuard, B, legsBottom(false)], [S.Kneebar, P.OpenGuardStanding, B, legsBottom(true)],
  [S.Kimura, P.Turtle, T, headArmKimura()], [S.Kimura, P.Turtle, B, kimuraFeet(P.Turtle)],
] as [S, P, 'top' | 'bottom', Three][]) { SUBS_AT[`${s}:${p}`] ??= by(who, t); SUBS_AT[`${s}:${p}:${who}`] = by(who, t); }
/** Turtle top: reaches over for the far wrist. */
function headArmKimura(): Three {
  const g = (k: number): Edit => ({ hL: L(opp('wristL'), [0.8, 0, 0.2], 'cup'), hR: k === 0 ? L(opp('bicepL'), [-0.6, 0.1, 0.7], 'cup') : L(own('wristL'), [-0.6, 0.1, 0.7], 'clasp') });
  const a = (v: [number, number, number]): Edit => ({ hL: L(v, [0.9, 0.2, 0.3], 'fist') });
  return at3(P.Turtle, [g(0), a([0.24, 0.12, 0.4])], [g(1), a([0.3, 0.26, 0.26])], [g(2), a([0.2, 0.4, 0.04])]);
}
