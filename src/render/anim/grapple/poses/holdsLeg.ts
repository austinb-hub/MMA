/** Holds made with the legs round neck and arm: triangle, omoplata. Way of writing: holdsArm.ts. */
import { L, body, edit, flip, opp, own, pair, spin, tweak } from './dsl';
import type { Edit } from './dsl';
import type { BodyPose, PairPose } from '../poseSpec';
import { bowed, post, type Way } from './holdsArm';
import { pos } from './moves';
import { Pos as P } from '../../../../shared/ids';

// ------------------------------------------------------------------------------------------------ triangle, from guard
/**
 * Right leg over his left shoulder, the shin straight across the back of his neck, its ankle in the crook of the left knee, the left shin over it. His right arm is in
 * there with his head, across his own throat.
 */
const lock: Edit = { fR: L(opp('neckBack', -0.22, -0.06, -0.02), [0.75, 1, -0.2], undefined, [-0.6, 0.7, 0.2]), fL: L(opp('upperBack', 0.02, -0.24, -0.2), [-0.7, 1, 0.4], undefined, [0.5, -0.2, -0.8]) };
const caught = (low: number, e: Edit): BodyPose => bowed(0.5, { p: [[0.1, 0.42 - 0.03 * low, -0.6], [0, -1, 0.4 - 0.2 * low], [0, 0.35 - 0.15 * low, 1]], c: [[0.6, -1, 0.3 - 0.2 * low], [-0.12, 0.26 - 0.12 * low, 1]], hR: L([0.34, 0.48, 0.14], [-0.2, 0.2, 1], 'open'), ...e });
export const triangleGuard: Way = [
  // one arm pushed back out of the way, the hips come up and the leg shoots up past his shoulder
  pair(bowed(0.2, { hR: L([-0.2, 0.42, 0.1], [-0.8, 0, -0.5], 'open'), hL: L(opp('belly', 0.12, 0, 0.02), [0.9, 0.2, -0.4], 'post') }),
    body({ p: [[0, 0.24, -0.04], [0, 0.9, -0.5], [0.05, 0.2, 1]], c: [[0, 1, -0.2], [0.05, 0.15, 1]], look: [0, 0.7, -0.8], hu: [0, 0.6, 1],
      hL: L(opp('wristR', 0, 0, 0), [-0.8, -0.4, 0.3], 'cup'), hR: L(opp('headBack', 0.02, 0, 0), [0.8, 0.1, 0.4], 'cup'),
      fL: L([-0.2, 0.34, -0.5], [-0.9, 0.7, 0.3], undefined, [0, 0.6, -0.8]), fR: L([0.34, 0.86, -0.3], [0.8, 0.5, 0.6], undefined, [-0.2, 0.7, -0.6]) })),
  // leg down across the neck, he takes hold of his own shin and turns his hips; the other leg opens to come over it
  pair(caught(0, { hL: post(0.4, 0.0), look: [0, -0.5, 0.9] }),
    body({ p: [[0.03, 0.25, 0.06], [0, 1, -0.1], [0.4, 0, 1]], c: [[-0.1, 1, -0.3], [0.4, 0.25, 1]], look: [-0.2, 0.8, -0.7], hu: [0.2, 0.6, 1],
      hL: L(own('shinR', 0, -0.1, 0.02), [-0.8, 0.3, 0.3], 'cup'), hR: L(opp('headBack', 0.02, 0, 0), [0.8, 0.1, 0.4], 'cup'),
      fR: lock.fR!, fL: L([-0.34, 0.86, -0.22], [-0.9, 0.5, 0.3], undefined, [0.1, 0.8, -0.5]) })),
  pair(caught(0.35, { hL: L(opp('hipR', 0, 0.02, 0.02), [0.8, 0.3, -0.2], 'post'), look: [0, -0.4, 1] }),
    body({ p: [[0.04, 0.29, 0.05], [-0.1, 1, 0.1], [0.6, -0.15, 1]], c: [[-0.1, 1, -0.2], [0.55, 0.25, 1]], look: [-0.4, 0.8, -0.6], hu: [0.4, 0.5, 0.9],
      hL: L(opp('headBack', -0.03, 0.02, 0), [-0.7, 0.4, 0.6], 'cup'), hR: L(opp('headBack', 0.02, 0, 0), [0.9, 0.2, 0.4], 'cup'), fL: lock.fL!, fR: lock.fR! })),
  pair(caught(0.5, { hL: post(0.4, -0.04), look: [-0.1, -0.6, 0.8] }),
    body({ p: [[0.04, 0.3, 0.05], [-0.1, 1, 0.15], [0.62, -0.25, 1]], c: [[-0.15, 1, -0.3], [0.62, 0.35, 1]], look: [-0.5, 0.7, -0.6], hu: [0.4, 0.6, 0.8],
      hL: L(opp('headBack', -0.03, 0.02, 0), [-0.7, 0.4, 0.6], 'cup'), hR: L(opp('headBack', 0.03, 0.02, 0), [0.9, 0.2, 0.5], 'cup'), fL: lock.fL!, fR: lock.fR! })),
  // the end: everything pulled together, hips off the canvas, head pulled down, knees squeezed
  pair(caught(0.75, { hL: L([0.38, 0.12, 0.06], [0.8, 0, -0.4], 'open'), look: [-0.2, -0.9, 0.4] }),
    body({ p: [[0.04, 0.31, 0.045], [-0.1, 1, 0.2], [0.64, -0.3, 1]], c: [[-0.17, 1, -0.38], [0.62, 0.42, 1]], look: [-0.5, 0.6, -0.8], hu: [0.3, 0.7, 0.7],
      hL: L(opp('headBack', -0.03, 0.03, 0), [-0.7, 0.5, 0.5], 'clasp'), hR: L(opp('headBack', 0.03, 0.03, 0), [0.9, 0.3, 0.4], 'clasp'), fL: lock.fL!, fR: lock.fR! })),
];

// ------------------------------------------------------------------------------------------------ triangle, sat on the chest
/** The same lock from on top: his left neck against the right thigh, the shin under his neck, its ankle in the crook of the left knee. */
const lifted = (up: number, e: Edit): BodyPose => edit(pos(P.Mount).bottom, { c: [[-0.35, 1, -0.2 - 0.25 * up], [0, 0.2 + 0.25 * up, 1]], look: [0, 0.8, -0.6 * up], hu: [0, 0.5, 1], hR: L([0.0, 0.62, 0.5], [0.6, 0.3, 0.5], 'open'), hL: L(opp('kneeR', 0, 0.04, 0.02), [-0.9, 0.2, -0.2], 'cup'), ...e });
const sat = (e: Edit): BodyPose => edit(pos(P.Mount).top, { p: [[0.04, 0.4, 0.42], [0, -0.35, 1], [0, 1, 0.35]], c: [[0, -0.8, 1], [0, 0.9, 0.75]], look: [0, -1, 0.7], hu: [0, 0.7, 1],
  fR: L([0.3, 0.14, 0.58], [-1, -0.3, 0.8], undefined, [1, 0.1, -0.1]), fL: L([0.28, 0.08, 0.2], [0.7, -0.5, 1], undefined, [-0.3, -0.2, -1]), ...e });
export const triangleMount: Way = [
  // high on the chest, his arm pulled across, one foot stepped up beside his head
  tweak(pos(P.Mount), { p: [[0.02, 0.42, 0.28], [0, -0.45, 1], [0, 1, 0.45]], c: [[0, -1, 0.8], [0.05, 0.75, 1]], hL: L(opp('wristR', 0, 0, 0), [0.8, 0.2, -0.3], 'cup'), hR: L(opp('headBack', 0, 0, 0), [-0.9, 0.2, 0.1], 'cup'),
    fL: L([0.32, 0.08, 0.02], [0.75, -0.2, 0.9], undefined, [0, -0.4, -1]), fR: L([-0.36, 0.08, 0.5], [-0.7, 0.7, 0.7], undefined, [-0.4, 0, 1]) }, { hR: L([0.04, 0.5, 0.46], [0.6, 0.3, 0.4], 'open'), hL: L(opp('kneeR', 0, 0.02, 0.02), [-0.9, 0, -0.2], 'cup') }),
  // the head pulled up off the canvas, the shin slid through underneath it
  pair(sat({ p: [[0.04, 0.42, 0.38], [0, -0.35, 1], [0, 1, 0.35]], hL: L(opp('wristR', 0, 0, 0), [0.8, 0, -0.3], 'cup'), hR: L(opp('headBack', 0, 0.02, 0), [-0.9, 0.2, 0.2], 'cup'), fR: L([0.02, 0.1, 0.72], [-1, -0.1, 0.5], undefined, [1, 0, 0.2]), fL: L([0.42, 0.08, 0.12], [0.75, -0.2, 0.9], undefined, [0.1, -0.4, -1]) }), lifted(0.6, {})),
  pair(sat({ hL: L(opp('wristR', 0, 0, 0), [0.8, 0, -0.3], 'cup'), hR: L(opp('headBack', -0.02, 0.02, 0), [-0.9, 0.2, 0.2], 'cup') }), lifted(0.6, {})),
  pair(sat({ hL: L(opp('headBack', 0.03, 0.02, 0), [0.9, 0.2, 0.1], 'cup'), hR: L(opp('headBack', -0.03, 0.02, 0), [-0.9, 0.2, 0.1], 'cup') }), lifted(0.8, { hL: L(opp('hipR', 0, 0.02, 0.02), [-0.9, 0, -0.3], 'post') })),
  // the end: folded over him, knees squeezed, the head pulled up into it
  pair(sat({ p: [[0.04, 0.4, 0.38], [0, -0.45, 1], [0, 1, 0.45]], c: [[0, -1, 0.75], [0, 0.7, 1]], hL: L(opp('headBack', 0.03, 0.03, 0), [1, 0, 0], 'clasp'), hR: L(opp('headBack', -0.03, 0.03, 0), [-1, 0, 0], 'clasp') }), lifted(0.95, { hL: L([-0.5, 0.2, 0.3], [-0.8, 0.4, -0.2], 'open') })),
];

// ------------------------------------------------------------------------------------------------ omoplata
/** Face down on that shoulder, hips still up on his knees, the arm bent up behind him round the other man's hips. `flat`: driven down. */
const facedown = (flat: number, e: Edit): BodyPose => body({ p: [[0.13, 0.38 - 0.08 * flat, -0.44 - 0.06 * flat], [0, -1, -0.25 + 0.2 * flat], [-0.06, -0.3 + 0.18 * flat, 1]], c: [[-0.25, -1, -0.2 + 0.1 * flat], [-0.12, -0.36 + 0.2 * flat, 1]], look: [0.7, -0.6, 0.5], hu: [-0.1, 0.1, 1],
  hR: L([-0.4, 0.42, 0.04], [-1, -0.2, 0.3], 'open'), hL: post(0.5, 0.34), fL: L([0.36, 0.08, -0.74 - 0.2 * flat], [0.5, -0.8, 0.8], undefined, [0.1, -0.4, -1]), fR: L([0.06, 0.08, -0.82 - 0.2 * flat], [-0.1, -0.8, 0.8], undefined, [0, -0.4, -1]), ...e });
/** Sat beside him, facing where his head points; the near leg over the shoulder, the other one over its ankle. */
const over4 = { fL: L(opp('neckBack', 0.27, 0.02, 0.06), [-0.4, 1, 0.1], undefined, [0.9, 0.2, 0.3]), fR: L([0.14, 0.16, 0.5], [-0.6, 1, 0.5], undefined, [1, 0, 0.2]) };
export const omoplata: Way = [
  // the arm held at his own hip, the hips shoot out to that side and the leg comes up over the shoulder
  pair(bowed(0.4, { hR: L([-0.06, 0.38, 0.12], [-0.8, 0, -0.4], 'open'), look: [0.1, -0.5, 0.9] }),
    body({ p: [[-0.18, 0.2, 0.0], [0.1, 1, -0.2], [-0.55, 0.05, 0.85]], c: [[0.1, 1, -0.1], [-0.55, 0.15, 0.85]], look: [0.5, 0.7, -0.7], hu: [-0.4, 0.6, 0.7],
      hR: L(opp('wristR', 0, 0, 0), [0.5, -0.5, 0.7], 'cup'), hL: L([-0.58, 0.05, 0.24], [-0.6, 0.4, -0.6], 'post', [0, -1, 0]),
      fL: L([-0.1, 0.84, -0.12], [-0.9, 0.7, -0.1], undefined, [0.8, 0.5, -0.2]), fR: L([0.24, 0.3, -0.5], [1, 0.7, 0.2], undefined, [0, 0.3, -1]) })),
  // round until he lies the other way, the leg chops his shoulder down
  pair(facedown(-0.2, { hR: L([-0.34, 0.4, 0.06], [-0.8, 0, 0.5], 'open'), hL: post(0.44, 0.2) }),
    body({ p: [[-0.38, 0.17, 0.0], [0.4, 1, 0.5], [-1, 0.25, -0.35]], c: [[0.4, 0.9, 0.4], [-0.9, 0.4, -0.35]], look: [0.9, 0.3, 0.3], hu: [-0.5, 1, -0.2],
      hR: L(opp('wristR', 0, 0, 0), [-0.5, -0.3, 0.8], 'cup'), hL: L([-0.72, 0.05, -0.36], [-0.4, 0.3, -0.9], 'post', [0, -1, 0]),
      fL: L(opp('neckBack', 0.2, 0.02, -0.08), [-0.4, 1, 0], undefined, [0.9, 0, 0.4]), fR: L([-0.12, 0.5, 0.5], [-0.3, 1, 0.5], undefined, [0.7, 0.3, 0.6]) })),
  // sits up on the hip, near arm over his back so that he cannot roll out
  pair(facedown(0, { hR: L([-0.38, 0.44, 0.02], [-1, 0.4, -0.6], 'open') }),
    body({ p: [[-0.4, 0.16, -0.08], [0.35, 0.35, 1], [-0.35, 1, -0.35]], c: [[0.4, 0.1, 1], [-0.15, 1, -0.2]], look: [0.8, -0.5, 0.5],
      hR: L([-0.76, 0.05, -0.3], [-0.7, 0.2, -0.6], 'post', [0, -1, 0]), hL: L(opp('lowerBack', 0.04, 0.06, 0), [0.4, 0.6, -0.5], 'cup'), ...over4 })),
  pair(facedown(0.35, {}),
    body({ p: [[-0.4, 0.16, -0.06], [0.3, 0.1, 1], [-0.12, 1, -0.05]], c: [[0.35, -0.35, 1], [0.05, 1, 0.3]], look: [0.7, -0.7, 0.6],
      hR: L(opp('wristR', 0, 0, 0), [-0.9, 0.1, 0.1], 'cup'), hL: L(opp('lowerBack', 0.08, 0, 0), [0.4, 0.7, -0.4], 'cup'), ...over4 })),
  // the end: hips forward, chest over his back, the hand carried past his spine toward his head
  pair(facedown(0.6, { hR: L([-0.34, 0.5, 0.06], [-1, 0.2, 0.1], 'open'), hL: L([0.56, 0.08, 0.36], [0.8, 0.2, 0], 'open'), look: [0.6, -0.5, 0.6] }),
    body({ p: [[-0.39, 0.165, -0.03], [0.28, 0, 1], [-0.05, 1, 0.05]], c: [[0.35, -0.6, 1], [0.1, 0.9, 0.52]], look: [0.65, -0.8, 0.7],
      hR: L(opp('wristR', 0, 0, 0), [-0.9, 0.3, 0.1], 'cup'), hL: L(opp('lowerBack', 0.1, 0.02, 0), [0.6, 0.6, 0], 'cup'), ...over4 })),
];

// ------------------------------------------------------------------------------------------------ leg locks
/**
 * The frame of both: the man who is caught lies with his head toward +Z, the other one with his head toward -Z. Heel hook: on his right leg (+X). Both on their backs, the
 * knee caught between the thighs, one foot on the hip, one hooked behind the thigh, the foot under the left armpit with the heel in the crook of the arm.
 */
const heelGrip = { hL: L(opp('ankleR', 0, 0.0, -0.03), [0.8, -0.5, -0.4], 'hook'), hR: L(own('wristL', 0, 0, 0), [-0.7, -0.6, -0.3], 'clasp') };
const heelA = (k: number, e: Edit): BodyPose => body({ p: [[0.12, 0.15 + 0.03 * k, -0.28], [0.05 - 0.35 * k, 0.8, 0.6 - 0.2 * k], [0.02, 0.62 - 0.3 * k, -1]], c: [[0 - 0.6 * k, 0.75, 0.75 - 0.25 * k], [0.05 + 0.1 * k, 0.75 - 0.45 * k, -1]], look: [-0.1 - 0.3 * k, 0.4, 1], hu: [0, 1, -0.4], ...heelGrip,
  fL: L([0.36, 0.3, 0.2], [0.75, 0.9, 0], undefined, [-0.2, 0.7, 0.7]), fR: L([-0.12, 0.2, 0.16], [-0.6, 1, 0.1], undefined, [0.3, 0.5, 0.8]), ...e });
const heelD = (k: number, e: Edit): BodyPose => body({ p: [[-0.02, 0.15, 0.24], [0.05 - 0.55 * k, 0.9 - 0.2 * k, -0.45 + 0.2 * k], [0, 0.5 - 0.25 * k, 1]], c: [[-0.7 * k, 0.75, -0.8 + 0.4 * k], [0, 0.8 - 0.4 * k, 0.9]], look: [0.2 - 0.3 * k, 0.1, -1], hu: [0, 1, 0.2],
  hL: post(-0.42, 0.62), hR: post(0.44, 0.66), fR: L([0.3, 0.34, -0.54], [0.4, 1, 0.1], undefined, [0.5, 0.8, -0.4]), fL: L([-0.32, 0.08, -0.3], [-0.5, 1, 0], undefined, [-0.2, 0, -1]), ...e });
const heelEnd: Way = [pair(heelA(0, {}), heelD(0, {})), pair(heelA(0.35, {}), heelD(0.3, {})),
  pair(heelA(1, {}), heelD(1, { hL: L([-0.5, 0.06, 0.5], [-0.6, 0.2, 0.3], 'post', [0, -1, 0]), hR: L([0.1, 0.36, 0.2], [0.8, 0.4, 0.4], 'open'), fL: L([-0.44, 0.1, -0.26], [-0.8, 0.8, 0], undefined, [-0.6, 0, -0.8]) }))];
/**
 * Kneebar: on his left leg, him turned on his right side with it. The other one lies on his side along that leg, hips at the knee, both thighs round the thigh, the shin
 * hugged to his chest with the heel by his ear; then the hips go forward and the shoulders back.
 */
const kneeGrip = { hL: L(opp('ankleL', 0.04, 0.02, -0.03), [0.4, 0.8, -0.3], 'hook'), hR: L(own('wristL', 0, 0, 0), [0.4, -0.7, -0.2], 'clasp') };
const kneeA = (k: number, e: Edit): BodyPose => body({ p: [[0.3 - 0.05 * k, 0.19, -0.2], [-1, 0.12 + 0.05 * k, 0.05], [0.05 + 0.2 * k, 0.08, -1]], c: [[-1, 0.1, 0.0 - 0.1 * k], [0.12 + 0.45 * k, 0.12, -1]], look: [-0.9, 0.3, -0.3 + 0.5 * k], hu: [0.2, 0.2, -1], ...kneeGrip,
  fL: L([-0.32, 0.42, -0.06], [-0.4, 0.8, 0.7], undefined, [-0.8, 0, 0.6]), fR: L([-0.12, 0.1, -0.3], [-0.5, -0.2, 0.8], undefined, [-0.9, 0, 0.4]), ...e });
const kneeD = (k: number, e: Edit): BodyPose => body({ p: [[-0.08, 0.17, 0.26], [0.85, 0.55, -0.1], [0, 0.1, 1]], c: [[0.8 - 0.3 * k, 0.8, -0.2], [0.05, 0.5 - 0.2 * k, 1]], look: [0.7, 0.2, -0.8], hu: [0, 1, 0.4],
  hR: post(0.34, 0.72), hL: L([0.14, 0.44, 0.24], [-0.3, 0.9, 0.5], 'open'), fL: L([0.12, 0.33, -0.53 - 0.12 * k], [1, 0.3, 0], undefined, [0.9, 0.3, -0.3]), fR: L([-0.02, 0.08, -0.4], [0.8, -0.1, -0.2], undefined, [0.6, 0, -0.8]), ...e });
const kneeEnd: Way = [pair(kneeA(0, {}), kneeD(0, {})), pair(kneeA(0.35, {}), kneeD(0.4, {})), pair(kneeA(1, {}), kneeD(1, { hL: L([0.2, 0.5, 0.3], [-0.4, 0.8, 0.4], 'open'), look: [0.5, 0.7, -0.4] }))];
const turned = (q: PairPose): PairPose => flip(pair(spin(q.top), spin(q.bottom)));
/** `knee`: which of the two. `below`: the man who does it was the one underneath. */
export const legLock = (p: P, knee: boolean, below: boolean): Way => {
  const end = knee ? kneeEnd : heelEnd, B = pos(p); if (below) return [...way(p, knee), ...end.map(turned)];
  const S = p === P.OpenGuardStanding, top = B.top, bot = B.bottom;
  // from on top: the leg is wrapped, he steps in between and sits back with it
  return [pair(edit(top, { p: [[0.06, S ? 0.62 : 0.42, -0.46], [0.1, -0.2, 1], [0.05, 1, 0.1]], c: [[0.05, -0.35, 1], [0.12, 1, 0.3]], look: [0, -0.5, 1], ...(knee ? { hR: L(opp('kneeBackL', 0, 0, 0), [-0.7, -0.4, 0], 'hook'), hL: L(opp('shinL', 0, 0, 0.02), [0.7, -0.3, 0], 'cup') } : { hL: L(opp('ankleR', 0, 0.05, 0), [0.8, -0.4, -0.2], 'hook'), hR: L(opp('shinR', 0, 0.05, 0.02), [-0.7, -0.4, 0], 'cup') }),
    fL: L([0.36, 0.08, -0.3], [0.4, 0.5, 1], undefined, [0.2, 0, 1]), fR: L([-0.04, 0.08, -0.12], [-0.3, 0.6, 1], undefined, [-0.1, 0, 1]) }),
    edit(bot, { p: [[0, 0.15, 0.1], [0, 0.85, -0.55], [0, 0.55, 1]], ...(knee ? { fL: L([-0.02, 0.62, -0.44], [-0.4, 0.8, 0.2], undefined, [0, 1, -0.4]), fR: L([0.36, 0.3, -0.34], [0.7, 0.8, 0], undefined, [0.3, 0, -1]) } : { fR: L([0.32, 0.56, -0.5], [0.4, 0.9, 0.2], undefined, [0.1, 1, -0.4]), fL: L([-0.32, 0.3, -0.36], [-0.7, 0.8, 0], undefined, [-0.3, 0, -1]) }), hL: post(-0.4, 0.36), hR: post(0.42, 0.4) })), ...end];
};
/** From underneath: the leg is caught from the back, the hips turn in under it and he is taken down onto his seat. */
function way(p: P, knee: boolean): Way {
  const Q = pos(p), stand = p === P.OpenGuardStanding, turtle = p === P.Turtle, z = stand ? -0.6 : -0.52, leg = knee ? 'L' : 'R', s = knee ? 1 : -1; // his left leg is on +X here, his right one on -X
  const by = (e: Edit): BodyPose => edit(Q.top, { p: [[0, stand ? 0.62 : 0.42, z], [0, 0.0, 1], [0, 1, -0.1]], c: [[0, -0.15, 1], [0, 1, 0.1]], look: [0, -0.5, 1], hL: L([0.4, stand ? 0.6 : 0.4, z + 0.2], [0.7, -0.2, -0.5], 'open'), hR: L([-0.4, stand ? 0.6 : 0.4, z + 0.2], [-0.7, -0.2, -0.5], 'open'), ...e });
  const catching: Edit = { hL: L(opp(`kneeBack${leg}` as 'kneeBackL', 0, -0.04, 0), [-0.8, -0.2, 0.3], 'hook'), hR: L(opp(`shin${leg}` as 'shinL', 0, 0.03, 0.02), [0.8, -0.2, 0.3], 'hook') };
  const foot = L([0.16 * s, 0.08, z + 0.3], [0.2 * s, 0.6, 1], undefined, [0.1 * s, 0, 1]), back = L([-0.2 * s, 0.08, z - 0.34], [-0.2 * s, stand ? 0.2 : -0.6, 1], undefined, stand ? [-0.2 * s, 0, 1] : [0, -0.4, -1]);
  return [pair(by(s > 0 ? { fL: foot, fR: back } : { fR: foot, fL: back }),
    turtle ? edit(Q.bottom, { p: [[-0.1, 0.36, 0.0], [0.5, -0.8, -0.4], [-0.3, 0.2, 1]], c: [[0.6, -0.8, -0.6], [-0.3, 0.1, 1]], look: [0.6, -0.6, -0.8], hu: [0, 0.4, 1], ...catching })
      : edit(Q.bottom, { p: [[-0.1 * s, 0.17, 0.0], [0.3 * s, 0.9, -0.4], [-0.2 * s, 0.3, 1]], c: [[0.3 * s, 0.75, -0.7], [-0.15 * s, 0.7, 1]], look: [0.2 * s, 0.2, -1], hu: [0, 1, 0.3], ...catching, fL: L([-0.24, 0.3, -0.5], [-0.8, 0.9, 0], undefined, [0, 0.6, -0.8]), fR: L([0.24, 0.3, -0.5], [0.8, 0.9, 0], undefined, [0, 0.6, -0.8]) }))];
}
