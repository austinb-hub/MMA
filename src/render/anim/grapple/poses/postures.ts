/** OWNER: Agent 2. Whole-body postures to build transition keys from. All stand at the origin facing +Z (on the back: head toward +Z). Place with move(). */
import type { BodyPose } from '../poseSpec';
import { L, body } from './dsl';

export const free = { hL: L([0.26, 1.05, 0.35], [0.7, -0.7, -0.2], 'open'), hR: L([-0.26, 1.05, 0.35], [-0.7, -0.7, -0.2], 'open') };
export const crouch: BodyPose = body({
  p: [[0, 0.76, 0], [0, -0.35, 1], [0, 1, 0.4]], c: [[0, -0.5, 1], [0, 1, 0.55]], look: [0, 0, 1], ...free,
  fL: L([0.2, 0.08, 0.16], [0.3, 0, 1], undefined, [0.25, 0, 1]), fR: L([-0.22, 0.08, -0.26], [-0.35, 0, 1], undefined, [-0.4, 0, 1]),
});
/** Left foot forward, right knee down. */
export const lunge: BodyPose = body({
  p: [[0, 0.5, 0], [0, -0.2, 1], [0, 1, 0.35]], c: [[0, -0.45, 1], [0, 1, 0.55]], look: [0, 0, 1], ...free,
  fL: L([0.2, 0.08, 0.36], [0.3, 0.5, 1], undefined, [0.2, 0, 1]), fR: L([-0.16, 0.08, -0.44], [-0.1, -0.7, 1], undefined, [-0.1, -0.5, -1]),
});
export const kneel: BodyPose = body({
  p: [[0, 0.42, 0], [0, -0.25, 1], [0, 1, 0.35]], c: [[0, -0.5, 1], [0, 1, 0.6]], look: [0, -0.2, 1], ...free,
  fL: L([0.22, 0.07, -0.42], [0.35, -0.5, 1], undefined, [0, -0.3, -1]), fR: L([-0.22, 0.07, -0.42], [-0.35, -0.5, 1], undefined, [0, -0.3, -1]),
});
export const fours: BodyPose = body({
  p: [[0, 0.44, 0], [0, -1, 0], [0, 0, 1]], c: [[0, -1, -0.05], [0, -0.05, 1]], look: [0, -0.6, 1], hu: [0, 0.7, 0.7],
  hL: L([0.2, 0.05, 0.56], [0.5, 0, -0.8], 'post', [0, -1, 0]), hR: L([-0.2, 0.05, 0.56], [-0.5, 0, -0.8], 'post', [0, -1, 0]),
  fL: L([0.16, 0.08, -0.42], [0.1, -0.8, 1], undefined, [0, -0.5, -1]), fR: L([-0.16, 0.08, -0.42], [-0.1, -0.8, 1], undefined, [0, -0.5, -1]),
});
export const supine: BodyPose = body({
  p: [[0, 0.12, 0], [0, 1, 0], [0, 0, 1]], c: [[0, 1, -0.1], [0, 0.12, 1]], look: [0, 1, -0.5], hu: [0, 0.5, 1],
  hL: L([-0.28, 0.42, 0.2], [-0.8, -0.4, 0.2], 'open', [0, 0.4, -1]), hR: L([0.28, 0.42, 0.2], [0.8, -0.4, 0.2], 'open', [0, 0.4, -1]),
  fL: L([-0.22, 0.08, -0.52], [-0.3, 1, -0.1], undefined, [-0.1, 0, -1]), fR: L([0.22, 0.08, -0.56], [0.3, 1, -0.1], undefined, [0.1, 0, -1]),
});
/** Upright on the backside, facing +Z, hands ready to post. */
export const sit: BodyPose = body({
  p: [[0, 0.13, 0], [0, 0.25, 1], [0, 1, -0.2]], c: [[0, -0.1, 1], [0, 1, 0.1]], look: [0, 0, 1],
  hL: L([0.3, 0.5, 0.35], [0.8, -0.5, 0], 'open'), hR: L([-0.34, 0.05, -0.28], [-0.4, 0.3, -1], 'post', [0, -1, 0]),
  fL: L([0.22, 0.08, 0.5], [0.3, 1, 0], undefined, [0.1, 0, 1]), fR: L([-0.22, 0.08, 0.56], [-0.3, 1, 0], undefined, [-0.1, 0, 1]),
});
/** Toppling backward: weight past the heels, one arm reaching for the mat. Head goes toward -Z (he faces +Z). */
export const topple: BodyPose = body({
  p: [[0, 0.62, 0], [0, 0.45, 1], [0, 1, -0.55]], c: [[0, 0.25, 1], [0, 1, -0.4]], look: [0, -0.2, 1],
  hL: L([0.36, 0.8, 0.28], [0.8, -0.4, 0], 'open'), hR: L([-0.42, 0.5, -0.42], [-0.6, 0.2, -0.6], 'open', [0, -1, 0]),
  fL: L([0.24, 0.24, 0.58], [0.3, 0.8, 0.5], undefined, [0.1, 0.7, 1]), fR: L([-0.24, 0.12, 0.5], [-0.3, 0.8, 0.5], undefined, [-0.1, 0.5, 1]),
});
/** Almost down on the back, legs coming up. Faces +Z, head toward -Z. */
export const landing: BodyPose = body({
  p: [[0, 0.24, 0], [0, 1, 0.75], [0, 0.5, -1]], c: [[0, 1, 0.55], [0, 0.45, -1]], look: [0, 0.6, 1], hu: [0, 1, -0.4],
  hL: L([0.42, 0.07, -0.46], [0.5, 0.3, 0], 'post', [0, -1, 0]), hR: L([-0.42, 0.07, -0.46], [-0.5, 0.3, 0], 'post', [0, -1, 0]),
  fL: L([0.26, 0.46, 0.52], [0.4, 1, 0.1], undefined, [0, 0.8, 1]), fR: L([-0.26, 0.36, 0.56], [-0.4, 1, 0.1], undefined, [0, 0.8, 1]),
});
/** Lying on the right side, head +Z, facing -X (hips turned out to escape). */
export const onSide: BodyPose = body({
  p: [[0, 0.17, 0], [-1, 0.3, 0], [0, 0.05, 1]], c: [[-1, 0.4, -0.1], [0, 0.15, 1]], look: [-1, 0.2, -0.2], hu: [0, 0.2, 1],
  hL: L([-0.34, 0.34, 0.3], [0, 0.9, -0.2], 'open'), hR: L([-0.3, 0.06, 0.34], [0, -0.3, -1], 'post', [0, -1, 0]),
  fL: L([-0.36, 0.12, -0.42], [-1, 0.5, 0.2], undefined, [-0.4, 0, -1]), fR: L([-0.2, 0.08, -0.52], [-1, 0, 0.2], undefined, [-0.4, 0, -1]),
});
