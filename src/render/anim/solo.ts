/** One-man poses in the grapple pose language, in the fighter's own frame: +Z is the way he faces, origin at his root on the canvas. */
import type { BodyPose } from './grapple/poseSpec';
/** Knocked down and thinking about it: on his back, feet between him and the other man, hands home. */
export const DOWN: BodyPose = {
  pelvis: { at: [0, 0.12, 0.02], fwd: [0, 1, 0.25], up: [0, 0.22, -1] }, chest: { fwd: [0.08, 1, 0.55], up: [0, 0.55, -1] }, head: { look: [0, 0.5, 1], up: [0, 1, -0.4] },
  handL: { at: [0.14, 0.52, -0.36], pole: [1, 0.1, 0.4], grip: 'cup', dir: [-0.5, -0.2, -0.6] }, handR: { at: [-0.12, 0.46, -0.42], pole: [-1, 0, 0.4], grip: 'cup', dir: [0.5, -0.2, -0.6] },
  footL: { at: [0.2, 0.09, 0.5], pole: [0.25, 1, 0.1], dir: [0.15, 0.1, 1] }, footR: { at: [-0.18, 0.3, 0.56], pole: [-0.35, 1, 0], dir: [-0.1, 0.8, 0.8] },
};
/** Out cold: nothing holding anything up. */
export const FLAT: BodyPose = {
  pelvis: { at: [0.02, 0.115, 0], fwd: [0.22, 1, 0], up: [0.05, 0, -1] }, chest: { fwd: [0.05, 1, 0], up: [-0.04, 0.02, -1] }, head: { look: [0.75, 0.75, 0.1], up: [0.1, 0.1, -1] },
  handL: { at: [0.62, 0.05, -0.32], pole: [0.2, 0, 1], grip: 'cup', dir: [0, 1, 0.2] }, handR: { at: [-0.5, 0.05, -0.72], pole: [-1, 0.05, -0.1], grip: 'open', dir: [0, 1, 0] },
  footL: { at: [0.34, 0.06, 0.78], pole: [0.7, 0.8, 0], dir: [0.9, 0.55, 0.4] }, footR: { at: [-0.2, 0.12, 0.62], pole: [-0.85, 0.6, 0.1], dir: [-0.9, 0.3, 0.5] },
};
/** Locked up by the blow, still on his feet: legs straight, back straight, the arms stuck in front of him. */
export const LOCK: BodyPose = {
  pelvis: { at: [0, 0.93, 0], fwd: [-0.12, 0, 1], up: [0, 1, 0.03] }, chest: { fwd: [-0.2, 0.05, 1], up: [0, 1, -0.03] }, head: { look: [-0.1, 0.12, 1] },
  handL: { at: [0.16, 1.36, 0.47], pole: [0.9, -0.6, 0], grip: 'cup' }, handR: { at: [-0.1, 1.24, 0.3], pole: [-1, -0.7, 0], grip: 'cup' },
  footL: { at: [0.15, 0.08, 0.14], pole: [0.15, 0, 1], dir: [0.1, 0, 1] }, footR: { at: [-0.15, 0.08, -0.12], pole: [-0.3, 0, 1], dir: [-0.5, 0, 1] },
};
/** Sat down by it: both hands behind him, his back off the canvas, wondering what happened. */
export const SAT: BodyPose = {
  pelvis: { at: [0, 0.125, -0.04], fwd: [-0.05, 0.62, 1], up: [0, 1, -0.62] }, chest: { fwd: [-0.1, 0.4, 1], up: [0.04, 1, -0.4] }, head: { look: [0.05, -0.12, 1] },
  handL: { at: [0.33, 0.035, -0.42], pole: [0.7, 0.2, -1], grip: 'post', dir: [0, -1, 0] }, handR: { at: [-0.3, 0.035, -0.5], pole: [-0.7, 0.2, -1], grip: 'post', dir: [0, -1, 0] },
  footL: { at: [0.2, 0.08, 0.5], pole: [0.35, 1, 0.3], dir: [0.15, 0, 1] }, footR: { at: [-0.22, 0.09, 0.36], pole: [-0.6, 1, 0.3], dir: [-0.4, 0, 1] },
};
/** Down on one hip and one elbow, the other hand already in front of his face. */
export const PROPPED: BodyPose = {
  pelvis: { at: [0, 0.135, -0.03], fwd: [0.5, 0.75, 0.8], up: [-0.15, 0.62, -1] }, chest: { fwd: [0.35, 0.62, 1], up: [-0.3, 0.7, -0.75] }, head: { look: [0.05, 0, 1], up: [-0.1, 1, 0] },
  handL: { at: [0.1, 0.62, -0.02], pole: [0.9, -0.5, 0], grip: 'cup', dir: [-0.4, -0.2, -0.8] }, handR: { at: [-0.42, 0.045, -0.24], pole: [-0.35, -0.3, -1], grip: 'post', dir: [0.2, -1, 0.3] },
  footL: { at: [0.2, 0.08, 0.42], pole: [0.2, 1, 0.3], dir: [0.1, 0, 1] }, footR: { at: [-0.3, 0.09, 0.34], pole: [-1, 0.6, 0.4], dir: [-0.7, 0.1, 0.8] },
};
/** The air has gone out of him: knees on the canvas, both arms round his ribs. */
export const WINDED: BodyPose = {
  pelvis: { at: [0, 0.385, -0.1], fwd: [0, -0.55, 1], up: [0, 1, 0.55] }, chest: { fwd: [0.05, -1, 0.75], up: [0, 0.75, 1] }, head: { look: [0.1, -1, 0.7], up: [0, 0.6, 1] },
  handL: { at: { on: 'own.belly', off: [0.05, 0, 0.02] }, pole: [1, 0.1, 0], grip: 'cup' }, handR: { at: { on: 'own.belly', off: [-0.07, 0.03, 0.02] }, pole: [-1, 0.1, 0], grip: 'cup' },
  footL: { at: [0.16, 0.09, -0.29], pole: [0.2, -0.3, 1], dir: [0, -0.9, -0.5] }, footR: { at: [-0.16, 0.09, -0.26], pole: [-0.2, -0.3, 1], dir: [0, -0.9, -0.5] },
};
/** Where he is trying to get to while he drops: his feet are still behind him. */
export const FOLDED: BodyPose = {
  pelvis: { at: [0, 0.385, -0.1], fwd: [0, -0.55, 1], up: [0, 1, 0.55] }, chest: { fwd: [0.05, -1, 0.75], up: [0, 0.75, 1] }, head: { look: [0.1, -1, 0.7], up: [0, 0.6, 1] },
  handL: { at: { on: 'own.belly', off: [0.05, 0, 0.02] }, pole: [1, 0.1, 0], grip: 'cup' }, handR: { at: { on: 'own.belly', off: [-0.07, 0.03, 0.02] }, pole: [-1, 0.1, 0], grip: 'cup' },
  footL: { at: [0.16, 0.09, -0.56], pole: [0.2, -0.3, 1], dir: [0, -0.9, -0.5] }, footR: { at: [-0.16, 0.09, -0.52], pole: [-0.2, -0.3, 1], dir: [0, -0.9, -0.5] },
};
/** Up on one hand and the seat, free hand guarding, first beat of a technical stand-up. */
export const SIT: BodyPose = {
  pelvis: { at: [0, 0.14, -0.02], fwd: [0.1, 0.45, 1], up: [0, 1, -0.45] }, chest: { fwd: [0.25, 0.05, 1], up: [0.12, 1, -0.12] }, head: { look: [0, 0, 1] },
  handL: { at: [0.1, 0.72, 0.34], pole: [0.7, -0.8, 0], grip: 'cup', dir: [-0.3, -0.2, -1] }, handR: { at: [-0.34, 0.03, -0.3], pole: [-0.6, 0.3, -1], grip: 'post', dir: [0, -1, 0] },
  footL: { at: [0.2, 0.08, 0.42], pole: [0.25, 1, 0.3], dir: [0.1, 0, 1] }, footR: { at: [-0.2, 0.09, 0.36], pole: [-0.8, 0.7, 0.4], dir: [-0.6, 0, 1] },
};
/** Hips up over the posted hand and front foot, back leg sweeping underneath. */
export const RISE: BodyPose = {
  pelvis: { at: [-0.02, 0.5, -0.16], fwd: [-0.25, -0.45, 1], up: [0, 1, 0.45] }, chest: { fwd: [-0.05, -0.55, 1], up: [-0.1, 1, 0.55] }, head: { look: [0, 0.05, 1] },
  handL: { at: [0.14, 0.78, 0.42], pole: [0.7, -0.8, 0], grip: 'cup', dir: [-0.3, -0.2, -1] }, handR: { at: [-0.3, 0.04, 0.02], pole: [-1, 0.2, -0.3], grip: 'post', dir: [0, -1, 0] },
  footL: { at: [0.17, 0.08, 0.2], pole: [0.25, 0.3, 1], dir: [0.1, 0, 1] }, footR: { at: [-0.14, 0.12, -0.44], pole: [-0.4, -0.2, 1], dir: [-0.5, -0.5, 1] },
};
/** One shin under him and a hand on the canvas beside it, the front foot flat: half way up, and in no hurry. */
export const SHIN: BodyPose = {
  pelvis: { at: [-0.04, 0.36, -0.14], fwd: [-0.3, -0.2, 1], up: [-0.12, 1, 0.2] }, chest: { fwd: [-0.12, -0.42, 1], up: [-0.22, 1, 0.42] }, head: { look: [0, -0.05, 1] },
  handL: { at: { on: 'own.kneeL', off: [0, 0.05, 0.03] }, pole: [1, 0.3, -0.4], grip: 'cup' }, handR: { at: [-0.42, 0.04, 0.02], pole: [-1, 0.3, -0.4], grip: 'post', dir: [0, -1, 0] },
  footL: { at: [0.18, 0.08, 0.26], pole: [0.25, 0.6, 1], dir: [0.1, 0, 1] }, footR: { at: [-0.2, 0.09, -0.42], pole: [-0.55, -0.7, 0.6], dir: [-0.1, -0.9, -0.4] },
};
/** On the stool between rounds. */
export const STOOL: BodyPose = {
  pelvis: { at: [0, 0.5, 0.03], fwd: [0, 0.22, 1], up: [0, 1, -0.22] }, chest: { fwd: [0, 0.12, 1], up: [0, 1, -0.12] }, head: { look: [0, 0.05, 1] },
  handL: { at: { on: 'own.kneeL', off: [0.01, 0.075, -0.03] }, pole: [1, -0.5, -0.5], grip: 'cup', dir: [-0.15, -1, 0] }, handR: { at: { on: 'own.kneeR', off: [-0.01, 0.075, -0.03] }, pole: [-1, -0.5, -0.5], grip: 'cup', dir: [0.15, -1, 0] },
  footL: { at: [0.3, 0.08, 0.42], pole: [0.3, 0.4, 1], dir: [0.25, 0, 1] }, footR: { at: [-0.32, 0.08, 0.36], pole: [-0.3, 0.4, 1], dir: [-0.3, 0, 1] },
};
/** On his side round his liver, knees drawn up: the picture of a body shot. His head has gone away from the other man. */
/* He goes over sideways from WINDED, knees first where they are; up again he comes the same way. */
export const CURLED: BodyPose = {
  pelvis: { at: [-0.14, 0.19, 0], fwd: [-0.55, 0.3, 0.8], up: [-0.8, 0.05, -0.55] }, chest: { fwd: [-0.45, 0.06, 0.9], up: [-0.8, 0.1, -0.35] }, head: { look: [-0.1, -0.05, 1], up: [-1, 0.05, 0] },
  handL: { at: { on: 'own.belly', off: [0.05, 0, 0.02] }, pole: [0.5, 1, 0.3], grip: 'cup' }, handR: { at: { on: 'own.belly', off: [-0.07, 0.03, 0.02] }, pole: [-0.6, 0, 0.7], grip: 'cup' },
  footL: { at: [0.3, 0.2, 0.18], pole: [-0.3, 0.3, 1], dir: [0.8, 0, -0.3] }, footR: { at: [0.3, 0.08, 0.1], pole: [-0.3, 0.3, 1], dir: [0.8, 0, -0.3] },
};
/** The same when the lights go out there: his arms have let go. */
export const SPENT: BodyPose = { ...CURLED, handL: { at: [-0.58, 0.06, 0.24], pole: [0.3, 0.6, -0.6], grip: 'open', dir: [0, -1, 0] }, handR: { at: [-0.8, 0.05, 0.02], pole: [-0.8, 0, -0.6], grip: 'open', dir: [0, 1, 0] } };
/** One foot under him, an arm still across the ribs, the other hand pushing off the knee. */
export const KNEEL: BodyPose = {
  pelvis: { at: [0, 0.47, -0.04], fwd: [0, -0.25, 1], up: [0, 1, 0.25] }, chest: { fwd: [-0.08, -0.5, 1], up: [0, 1, 0.5] }, head: { look: [0, -0.2, 1] },
  handL: { at: { on: 'own.kneeL', off: [0, 0.05, 0.03] }, pole: [1, 0.3, -0.4], grip: 'cup' }, handR: { at: { on: 'own.belly', off: [-0.07, 0.02, 0.03] }, pole: [-1, -0.2, -0.2], grip: 'cup' },
  footL: { at: [0.16, 0.08, 0.3], pole: [0.2, 0.5, 1], dir: [0.1, 0, 1] }, footR: { at: [-0.15, 0.11, -0.5], pole: [-0.1, -1, 0.5], dir: [0, -0.8, -0.3] },
};
