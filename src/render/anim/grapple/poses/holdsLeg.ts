/** Holds made with the legs round neck and arm: triangle, omoplata. Way of writing: holdsArm.ts. */
import { L, body, edit, opp, own, pair, tweak } from './dsl';
import type { Edit } from './dsl';
import type { BodyPose } from '../poseSpec';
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
  pair(caught(1, { hL: L([0.38, 0.12, 0.06], [0.8, 0, -0.4], 'open'), look: [-0.2, -0.9, 0.4] }),
    body({ p: [[0.04, 0.32, 0.04], [-0.1, 1, 0.25], [0.66, -0.35, 1]], c: [[-0.2, 1, -0.5], [0.62, 0.5, 1]], look: [-0.5, 0.6, -0.8], hu: [0.3, 0.7, 0.7],
      hL: L(opp('headBack', -0.03, 0.03, 0), [-0.7, 0.5, 0.5], 'clasp'), hR: L(opp('headBack', 0.03, 0.03, 0), [0.9, 0.3, 0.4], 'clasp'), fL: lock.fL!, fR: lock.fR! })),
];
void tweak; void pos; void P;
