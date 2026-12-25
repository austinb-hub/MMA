/**
 * Joint locks on the arm. Every hold is a row of pictures: the way in, then set up, locked, and the end of it. Base frame = the position it is done from, side = 0.
 * Which arm: on his back his right one is on +X; from guard his right one is on -X. Studied from fights and technique films, see docs/GRAPPLING.md.
 */
import { Pos as P } from '../../../../shared/ids';
import type { BodyPose, PairPose, V3 } from '../poseSpec';
import { L, body, edit, move, opp, own, pair, tweak } from './dsl';
import type { Edit } from './dsl';
import { pos } from './moves';
import { supine } from './postures';

export type Way = readonly PairPose[];
export const post = (x: number, z: number, y = 0.05, pole?: V3): ReturnType<typeof L> => L([x, y, z], pole ?? [Math.sign(x) * 0.7, 0.3, -0.3], 'post', [0, -1, 0]);

// ------------------------------------------------------------------------------------------------ armbar, from on top
/** Him on his back, head +Z, his right arm (+X) taken. `arm`: where the fist is; `free`: what the other hand does. */
const caught = (e: Edit): BodyPose => edit(supine, { look: [0.3, 1, 0.1], ...e });
const jb = {
  /** Seated beside the shoulder, both legs over him, the arm hugged to the chest; he holds on to his own hand. */
  seat: pair(
    body({ p: [[0.42, 0.17, 0.49], [-1, 0.35, 0], [0.45, 1, 0]], c: [[-1, -0.05, 0], [0.12, 1, 0]], look: [-1, -0.55, 0.1],
      hL: L(opp('wristR', 0, 0.05, 0), [0.4, -1, 0.6], 'hook'), hR: L(opp('wristR', 0, 0, 0), [0.4, -1, -0.6], 'hook'),
      fL: L([-0.3, 0.17, 0.74], [-0.3, 1, 0.25], undefined, [-1, -0.2, 0.1]), fR: L([-0.36, 0.2, 0.3], [-0.3, 1, -0.25], undefined, [-1, -0.2, -0.1]) }),
    caught({ hR: L([0.14, 0.56, 0.47], [0.5, 0.2, -1], 'fist'), hL: L(own('wristR', 0, 0, 0), [-0.6, 0.8, 0], 'clasp'), c: [[-0.05, 1, 0], [0, 0.06, 1]] })),
  /** Leaning back on it, the grip about to break. */
  lean: pair(
    body({ p: [[0.42, 0.17, 0.49], [-0.55, 1, 0], [1, 0.55, 0]], c: [[-0.75, 0.75, 0], [0.75, 0.75, 0]], look: [-1, 0.25, 0], hu: [0.5, 1, 0],
      hL: L(opp('wristR', 0, 0.05, 0), [0.1, -0.5, 1], 'hook'), hR: L(opp('wristR', 0, 0, 0), [0.1, -0.5, -1], 'hook'),
      fL: L([-0.28, 0.17, 0.74], [-0.3, 1, 0.3], undefined, [-1, -0.3, 0.1]), fR: L([-0.33, 0.2, 0.3], [-0.3, 1, -0.3], undefined, [-1, -0.3, -0.1]) }),
    caught({ hR: L([0.44, 0.56, 0.48], [0.5, -0.6, -0.7], 'fist', [0, 0, -1]), hL: L(opp('shinL', 0, 0, 0.02), [-0.8, 0.6, 0], 'cup'), look: [0.5, 1, 0.1] })),
  /** Flat on his back, knees together, heels down, the hips come up under a straight arm. */
  end: pair(
    body({ p: [[0.42, 0.19, 0.49], [-0.25, 1, 0], [1, 0.12, 0]], c: [[-0.3, 1, 0], [1, 0.3, 0]], look: [-0.55, 1, 0], hu: [1, 0.6, 0],
      hL: L(opp('wristR', 0, 0.05, 0), [0.2, -0.6, 1], 'hook'), hR: L(opp('wristR', 0, 0, 0), [0.2, -0.6, -1], 'hook'),
      fL: L([-0.26, 0.14, 0.72], [-0.35, 1, 0.25], undefined, [-1, -0.5, 0]), fR: L([-0.3, 0.18, 0.32], [-0.35, 1, -0.25], undefined, [-1, -0.5, 0]) }),
    caught({ p: [[0, 0.13, 0], [0.15, 1, -0.1], [0, 0.02, 1]], hR: L([0.66, 0.6, 0.49], [0.4, -1, 0.1], 'fist', [0, 0, -1]), hL: L([-0.46, 0.3, 0.46], [-0.8, 0.5, -0.1], 'open'), look: [-0.5, 1, 0.25] })),
};
/** The leg comes over the face: up on the other foot, all his weight on the chest, the arm already hugged. */
const swing = pair(
  body({ p: [[0.3, 0.44, 0.44], [-1, -0.25, 0.05], [0.1, 1, -0.15]], c: [[-1, -0.55, -0.1], [-0.35, 1, -0.3]], look: [-0.9, -0.8, 0.3],
    hL: L(opp('elbowR', 0, 0, 0.02), [0.5, -0.8, 0.6], 'hook'), hR: L(opp('chest', -0.05, -0.1, 0.02), [-0.4, 0.3, -1], 'post'),
    fL: L([0.0, 0.62, 0.98], [-0.2, 0.9, 0.7], undefined, [-1, 0.1, 0.4]), fR: L([-0.24, 0.08, 0.12], [-0.8, 0.9, 0], undefined, [-1, 0, -0.2]) }),
  caught({ hR: L([0.02, 0.6, 0.44], [0.6, 0.4, -0.8], 'fist'), hL: L(own('wristR', 0, 0, 0), [-0.5, 0.8, 0.2], 'clasp'), look: [0.6, 1, 0.1] }));
const jujiEnd = [swing, jb.seat, jb.lean, jb.end];
const climb: Partial<Record<P, PairPose[]>> = {
  // up off the hips to the chest, turning across him, one knee behind his head, the other foot flat by his ribs
  [P.Mount]: [tweak(pos(P.Mount), { p: [[0.02, 0.38, 0.2], [-0.15, -0.5, 1], [0, 1, 0.45]], c: [[-0.1, -1, 0.7], [-0.05, 0.7, 1]], hL: L(opp('elbowR', 0, 0, 0.02), [0.9, 0.3, 0.1], 'hook'), hR: L(opp('chest', -0.06, 0.02, 0.02), [-0.8, 0.4, -0.3], 'post') },
    { hR: L([0.0, 0.46, 0.56], [0.7, 0.4, 0.2], 'open'), hL: L(opp('hipR', 0, 0.04, 0.03), [-0.9, -0.2, 0], 'cup') }), pair(
    body({ p: [[0.08, 0.46, 0.3], [-0.55, -0.45, 1], [-0.15, 1, 0.35]], c: [[-0.5, -1, 0.7], [-0.25, 0.8, 0.8]], look: [0.1, -1, 0.6],
      hL: L(opp('elbowR', 0, 0, 0.02), [0.9, 0.2, 0.2], 'hook'), hR: L(opp('chest', -0.06, -0.02, 0.02), [-0.8, 0.4, -0.3], 'post'),
      fL: L([0.4, 0.08, 0.16], [0.75, -0.2, 0.9], undefined, [0.1, -0.4, -1]), fR: L([-0.3, 0.08, 0.06], [-0.9, 0.8, 0.5], undefined, [-0.7, 0, 0.7]) }),
    caught({ hR: L([-0.02, 0.56, 0.5], [0.6, 0.5, -0.3], 'open'), hL: L(opp('kneeR', 0, 0.02, 0.02), [-0.9, 0, -0.2], 'cup') }))],
  [P.SideControl]: [pair(
    body({ p: [[0.5, 0.46, 0.42], [-1, -0.6, 0.1], [-0.55, 1, 0]], c: [[-0.75, -1, 0], [-1, 0.7, 0]], look: [-0.7, -1, 0.3],
      hL: L(opp('elbowR', 0, 0, 0.02), [0.2, 0.3, 1], 'hook'), hR: L(opp('chest', -0.06, -0.08, 0.02), [-0.1, 0.4, -1], 'post'),
      fL: L([0.62, 0.08, 0.84], [-0.4, 0.7, 0.6], undefined, [-0.8, 0, 0.5]), fR: L([0.7, 0.08, 0.1], [-0.6, 0.3, -0.7], undefined, [0.6, -0.6, -0.2]) }),
    caught({ hR: L([0.16, 0.58, 0.5], [0.6, 0.4, -0.5], 'open'), hL: L(opp('chest', 0.05, 0, 0.02), [-0.8, 0.5, 0], 'cup') }))],
  [P.NorthSouth]: [pair(
    body({ p: [[0.32, 0.5, 0.92], [-0.75, -0.6, -0.8], [-0.35, 1, -0.4]], c: [[-0.6, -1, -0.7], [-0.6, 0.75, -0.6]], look: [-0.4, -1, -0.5],
      hL: L(opp('elbowR', 0, 0, 0.02), [0.7, 0.2, 0.6], 'hook'), hR: L(opp('chest', -0.06, -0.06, 0.02), [-0.6, 0.4, 0.6], 'post'),
      fL: L([0.6, 0.08, 1.1], [0.3, 0.7, 0], undefined, [-0.7, 0, -0.5]), fR: L([0.1, 0.08, 1.24], [-0.6, 0, -0.7], undefined, [0.3, -0.6, 0.8]) }),
    caught({ hR: L([0.16, 0.58, 0.46], [0.6, 0.4, -0.5], 'open'), hL: L(opp('chest', 0.05, 0, 0.02), [-0.8, 0.5, 0], 'cup') }))],
  // off his back to the side, the far arm hugged from behind; he is turned over his other shoulder onto his back as the hips come down
  [P.BackMount]: [pair(
    body({ p: [[0.24, 0.42, 0.26], [-0.9, -0.55, 0.5], [-0.45, 1, 0.1]], c: [[-0.8, -1, 0.3], [-0.75, 0.7, 0.35]], look: [-0.6, -1, 0.4],
      hL: L(opp('elbowR', 0, 0, 0.02), [0.3, 0.2, 1], 'hook'), hR: L(opp('wristR', 0, 0, 0), [-0.3, 0.3, -1], 'hook'),
      fL: L([0.48, 0.08, 0.78], [0.5, 0.7, 0.5], undefined, [-0.5, 0, 0.8]), fR: L([0.18, 0.1, -0.3], [-0.7, -0.2, 0.4], undefined, [0.3, -0.4, -1]) }),
    edit(pos(P.BackMount).bottom, { p: [[0, 0.14, 0], [-0.5, -0.85, 0], [0, 0, 1]], c: [[-0.75, -0.65, 0.05], [0, 0.08, 1]], look: [-0.4, -0.7, 0.4], hu: [0, 0.4, 1],
      hR: L([-0.24, 0.34, 0.3], [-0.8, 0.6, -0.2], 'fist'), hL: L([0.12, 0.05, 0.74], [0.6, 0, 0.6], 'open') })), pair(
    body({ p: [[0.4, 0.26, 0.46], [-1, -0.05, 0.05], [0.05, 1, -0.05]], c: [[-1, -0.35, -0.1], [-0.2, 1, -0.2]], look: [-0.9, -0.7, 0.3],
      hL: L(opp('elbowR', 0, 0, 0.02), [0.5, -0.8, 0.6], 'hook'), hR: L(opp('wristR', 0, 0, 0), [0.4, -0.7, -0.7], 'hook'),
      fL: L([-0.02, 0.54, 0.94], [-0.2, 0.9, 0.7], undefined, [-1, 0.1, 0.4]), fR: L([-0.32, 0.36, 0.2], [-0.4, 1, -0.2], undefined, [-1, 0, -0.2]) }),
    edit(supine, { p: [[0, 0.14, 0], [-0.75, 0.6, 0], [0, 0, 1]], c: [[-0.75, 0.75, 0], [0, 0.08, 1]], look: [-0.5, 1, 0.2], hu: [0, 0, 1],
      hR: L([0.0, 0.56, 0.46], [0.2, 0.9, -0.5], 'fist'), hL: L(own('wristR', 0, 0, 0), [-0.6, 0.4, 0.2], 'clasp'),
      fL: L([-0.24, 0.1, -0.5], [-0.8, 0.8, -0.2], undefined, [-0.4, 0, -1]), fR: L([0.06, 0.12, -0.6], [-0.5, 1, -0.2], undefined, [-0.3, 0, -1]) }))],
};
export const armbarTop = (p: P): Way => [...(climb[p] ?? []), ...(p === P.BackMount ? jujiEnd.slice(1) : jujiEnd)];

/** Out from behind him: hips to the side of the arm, one leg across the belly, he goes down on his back and the other leg comes over his face. His head toward -Z. */
const about = (q: PairPose): PairPose => pair(move(q.top, Math.PI, 0, 0, 0.05), move(q.bottom, Math.PI, 0, 0, 0.05));
export const armbarBack: Way = [
  pair(body({ p: [[-0.2, 0.15, -0.3], [0.5, 0.35, 1], [-0.35, 1, -0.3]], c: [[0.45, 0.1, 1], [-0.3, 1, -0.2]], look: [0.6, -0.3, 0.8],
      hL: L(opp('wristR', 0, 0, 0), [0.6, -0.6, 0.2], 'hook'), hR: L(opp('elbowR', 0, 0, 0.02), [-0.9, -0.4, 0], 'hook'),
      fL: L([0.34, 0.08, 0.02], [0.9, 0.7, 0.2], undefined, [0.6, 0, 0.8]), fR: L([0.2, 0.36, 0.3], [-0.5, 0.9, 0.6], undefined, [0.9, 0.1, 0.5]) }),
    edit(supine, { p: [[0.02, 0.14, 0.05], [0, 0.85, 1], [0, 1, -0.85]], c: [[0, 0.7, 1], [0.12, 1, -0.7]], look: [-0.1, 0.1, 1], hu: [0, 1, -0.2],
      hL: L(own('wristR', 0, 0, 0), [0.8, -0.3, 0.2], 'clasp'), hR: L(opp('chest', 0.03, 0, 0.03), [-0.7, 0, 0.6], 'fist'),
      fL: L([0.28, 0.08, 0.6], [0.35, 1, 0], undefined, [0.2, 0, 1]), fR: L([-0.24, 0.08, 0.6], [-0.35, 1, 0], undefined, [-0.2, 0, 1]) })),
  pair(body({ p: [[-0.38, 0.17, -0.4], [1, 0.1, 0.1], [-0.35, 1, 0.1]], c: [[1, -0.1, 0.05], [-0.25, 1, 0.2]], look: [1, -0.5, -0.2],
      hL: L(opp('wristR', 0, 0, 0), [-0.3, -1, -0.5], 'hook'), hR: L(opp('elbowR', 0, 0, 0.02), [-0.5, -0.8, 0.5], 'hook'),
      fL: L([0.02, 0.66, -0.84], [0.2, 0.9, -0.6], undefined, [1, 0.1, -0.4]), fR: L([0.34, 0.26, -0.16], [0.3, 1, 0.2], undefined, [1, 0, 0.1]) }),
    edit(supine, { p: [[0, 0.13, 0.05], [0, 1, 0.15], [0, 0.15, -1]], c: [[0, 1, 0.3], [0, 0.3, -1]], look: [-0.2, 1, 0.3], hu: [0, 0.2, -1],
      hL: L(own('wristR', 0, 0, 0), [0.6, 0.7, 0], 'clasp'), hR: L([-0.06, 0.6, -0.4], [-0.4, 0.4, 0.7], 'fist'),
      fL: L([0.22, 0.08, 0.6], [0.3, 1, 0], undefined, [0.1, 0, 1]), fR: L([-0.22, 0.08, 0.62], [-0.3, 1, 0], undefined, [-0.1, 0, 1]) })),
  ...jujiEnd.slice(1).map(about)];

// ------------------------------------------------------------------------------------------------ from guard: him on his knees between the legs, head +Z, his right arm on -X
/** Kneeling, bent over `low` (0 upright on his arms .. 1 pulled flat), hips at height y. */
export const bowed = (low: number, e: Edit): BodyPose => {
  const y = 0.41 - 0.08 * low;
  return body({ p: [[0.02, y, -0.55], [0, -0.7 - 0.3 * low, 1 - 0.75 * low], [0, 0.75 - 0.72 * low, 1]], c: [[0, -1, 0.5 - 0.5 * low], [0, 0.45 - 0.5 * low, 1]], look: [0, -0.8, 0.7], hu: [0, 0.6, 1],
    hL: post(0.42, 0.06), hR: post(-0.42, 0.06), fL: L([0.24 + 0.03 * low, 0.07, -0.92 - 0.04 * low], [0.45 + 0.4 * low, -0.5, 1], undefined, [-0.1, -0.3, -1]), fR: L([-0.24 - 0.03 * low, 0.07, -0.92 - 0.04 * low], [-0.45 - 0.4 * low, -0.5, 1], undefined, [0.1, -0.3, -1]), ...e });
};
/** The hips climb and turn out from under him until he lies across: one leg over the back, the other over the neck, the arm between them. */
export const armbarGuard: Way = [
  pair(bowed(0.35, { hR: L(opp('chest', 0.03, 0.03, 0.04), [-0.8, 0, -0.5], 'fist'), look: [-0.1, -0.7, 0.8] }),
    body({ p: [[-0.05, 0.22, -0.06], [0.05, 0.95, -0.4], [-0.3, 0.2, 1]], c: [[0, 1, -0.1], [-0.35, 0.05, 1]], look: [0.2, 0.8, -0.6], hu: [-0.3, 0.6, 1],
      hL: L(opp('wristR', 0, 0, 0), [-0.8, -0.5, 0.3], 'hook'), hR: L(opp('elbowR', 0, 0, 0), [0.6, -0.5, 0.5], 'cup'),
      fL: L([-0.24, 0.32, -0.56], [-0.9, 0.7, 0.3], undefined, [0.2, 0.3, -0.9]), fR: L([0.16, 0.68, -0.42], [0.9, 0.7, 0.5], undefined, [-0.4, 0.4, -0.8]) })),
  pair(bowed(0.7, { hR: L([-0.4, 0.44, 0.16], [-0.7, 0.5, -0.4], 'fist'), hL: post(0.44, 0.02), look: [0.1, -0.8, 0.6] }),
    body({ p: [[-0.26, 0.24, -0.02], [0.2, 1, -0.1], [-0.85, -0.05, 0.6]], c: [[0.15, 1, 0], [-0.85, 0, 0.6]], look: [0.7, 0.7, -0.4], hu: [-0.7, 0.6, 0.5],
      hL: L(opp('wristR', 0, 0, 0), [-0.4, -0.8, -0.6], 'hook'), hR: L(opp('wristR', 0, 0.06, 0), [-0.2, -0.6, 0.9], 'hook'),
      fL: L([0.04, 0.58, -0.38], [-0.8, 0.9, -0.2], undefined, [0.8, 0.1, -0.5]), fR: L([0.2, 0.68, -0.1], [-0.1, 1, 0.5], undefined, [0.9, 0.1, -0.3]) })),
  // set up: across him, legs down on neck and back, he clasps his hands and drives his weight in
  pair(bowed(0.9, { hR: L([-0.4, 0.44, 0.04], [-0.6, 0.4, -0.7], 'fist'), hL: L(own('wristR', 0, 0.02, 0), [0.5, -0.8, 0.3], 'clasp'), look: [0.3, -0.7, 0.5] }),
    body({ p: [[-0.38, 0.2, -0.05], [0.15, 1, 0], [-1, -0.05, 0.12]], c: [[0.3, 1, 0], [-1, 0.2, 0.1]], look: [1, 0.7, 0], hu: [-0.7, 1, 0],
      hL: L(opp('wristR', 0, 0, 0), [-0.4, -0.9, -0.7], 'hook'), hR: L(opp('wristR', 0, 0.06, 0), [-0.4, -0.9, 0.7], 'hook'),
      fL: L([0.24, 0.52, -0.3], [-0.4, 1, -0.2], undefined, [1, -0.2, -0.1]), fR: L([0.26, 0.5, 0.12], [-0.4, 1, 0.1], undefined, [1, -0.3, 0]) })),
  pair(bowed(1, { hR: L([-0.6, 0.5, -0.02], [-0.3, -0.7, -0.6], 'fist', [0, 0, 1]), hL: post(0.38, 0.14), look: [0.4, -0.8, 0.4] }),
    body({ p: [[-0.38, 0.23, -0.05], [0.15, 1, 0], [-1, -0.2, 0.08]], c: [[0.1, 1, 0], [-1, 0, 0.08]], look: [0.8, 1, 0], hu: [-1, 0.6, 0],
      hL: L(opp('wristR', 0, 0, 0), [-0.3, -0.7, -1], 'hook'), hR: L(opp('wristR', 0, 0.06, 0), [-0.3, -0.7, 1], 'hook'),
      fL: L([0.24, 0.47, -0.26], [-0.4, 1, -0.1], undefined, [1, -0.3, 0]), fR: L([0.26, 0.44, 0.12], [-0.4, 1, 0], undefined, [1, -0.4, 0]) })),
  // the end: hips up under a straight arm, knees squeezed, heels pulling him flat
  pair(bowed(1, { p: [[0.03, 0.34, -0.57], [0.1, -1, 0.1], [0, 0, 1]], hR: L([-0.74, 0.44, -0.05], [0, -1, -0.2], 'fist', [0, 0, 1]), hL: L([0.34, 0.12, 0.3], [0.8, -0.2, 0], 'open'), look: [0.6, -0.8, 0.3] }),
    body({ p: [[-0.38, 0.29, -0.05], [0.05, 1, 0], [-1, -0.4, 0.05]], c: [[0, 1, 0], [-1, -0.08, 0.05]], look: [0.3, 1, 0], hu: [-1, 0.2, 0],
      hL: L(opp('wristR', 0, 0, 0), [-0.2, -0.6, -1], 'hook'), hR: L(opp('wristR', 0, 0.06, 0), [-0.2, -0.6, 1], 'hook'),
      fL: L([0.22, 0.43, -0.22], [-0.4, 1, 0], undefined, [1, -0.4, 0]), fR: L([0.24, 0.4, 0.1], [-0.4, 1, 0], undefined, [1, -0.5, 0]) })),
];

// ------------------------------------------------------------------------------------------------ figure four on his far arm (left, -X), from on top
/** Kimura: his hand points at his feet. The right hand holds the wrist, the left arm goes round the upper arm from the head side, under it, onto the own wrist. */
const four = { hR: L(opp('wristL', 0, 0, 0), [-0.3, 1, -0.5], 'clasp'), hL: L(own('wristR', 0, 0, 0), [-0.8, -0.7, 0.7], 'clasp') };
/** Turned on his side toward the other man, the arm lifted off the canvas and carried behind his back. */
const turned = (e: Edit): BodyPose => edit(supine, { hR: L(opp('hipR', 0, 0.02, 0.02), [0.5, -0.6, -0.5], 'cup'), ...e });
const kim = {
  shut: { p: [[0.02, 0.13, 0], [0.25, 1, 0], [0, 0, 1]], c: [[0.35, 1, 0], [0, 0.05, 1]], hL: L([-0.36, 0.32, 0.12], [-1, 0.9, 0.3], 'fist'), look: [0.3, 1, 0] } as Edit,
  lift: { p: [[0.02, 0.15, 0], [0.7, 0.75, 0], [0, 0, 1]], c: [[0.9, 0.55, 0], [0, 0.06, 1]], look: [1, 0.5, 0.1], hu: [0, 0, 1], hL: L([-0.27, 0.48, 0.14], [-0.6, 1, 0.2], 'fist'), hR: L([0.4, 0.06, 0.34], [0.3, -0.3, -0.8], 'post'),
    fL: L([0.22, 0.09, -0.42], [0.8, 0.8, 0], undefined, [0.4, 0, -1]), fR: L([0.08, 0.08, -0.62], [0.8, 0.3, 0], undefined, [0.3, 0, -1]) } as Edit,
  end: { p: [[0.02, 0.16, 0], [0.95, 0.35, 0], [0, 0, 1]], c: [[1, 0.1, 0.05], [0, 0.08, 1]], look: [1, 0.2, 0.2], hu: [0, 0, 1], hL: L([-0.42, 0.54, 0.22], [0.1, 1, 0.3], 'fist'), hR: L([0.44, 0.06, 0.4], [0.3, -0.3, -0.8], 'open'),
    fL: L([0.3, 0.09, -0.36], [0.9, 0.6, 0], undefined, [0.4, 0, -1]), fR: L([0.14, 0.08, -0.62], [0.9, 0.2, 0], undefined, [0.3, 0, -1]) } as Edit,
};
const kimuraRise = pair(body({ p: [[0.36, 0.42, 0.54], [-0.8, -0.65, -0.35], [-0.5, 0.95, -0.1]], c: [[-0.55, -1, -0.3], [-0.95, 0.35, -0.3]], look: [-0.8, -0.8, -0.3], hu: [-0.6, 0.8, 0], ...four,
  fL: L([0.24, 0.08, 1.06], [-0.6, 0.8, 0.5], undefined, [-0.8, 0, 0.1]), fR: L([0.82, 0.08, 0.34], [-0.7, -0.5, -0.3], undefined, [0.8, -0.5, 0.2]) }), turned(kim.lift));
/** He has stepped over the head and sits up over the shoulder, the bent arm held to his chest. */
const kimuraEnd = pair(body({ p: [[0.22, 0.47, 0.72], [-0.7, -0.6, -0.6], [-0.45, 1, -0.25]], c: [[-0.55, -1, -0.35], [-0.9, 0.5, -0.4]], look: [-0.5, -0.9, -0.5], hu: [-0.3, 0.5, -0.7], ...four,
  fL: L([-0.32, 0.08, 0.92], [-0.8, 0.9, -0.2], undefined, [-0.6, 0, -0.8]), fR: L([0.52, 0.08, 1.1], [0.3, -0.5, -1], undefined, [0.2, -0.5, 1]) }), turned(kim.end));
const kimuraWay: Way = [
  // the wrist caught and pinned toward his hip, chest across him
  tweak(pos(P.SideControl), { p: [[0.6, 0.2, 0.36], [-0.3, -1, 0], [-1, 0.3, 0.1]], c: [[-0.1, -1, -0.1], [-1, 0.05, 0.05]], hR: four.hR, hL: L([-0.44, 0.06, 0.66], [-0.1, 0.4, 1], 'post'), look: [-0.9, -0.6, -0.3] },
    { hL: L([-0.44, 0.16, 0.18], [-1, 0.5, 0.3], 'fist'), hR: L(opp('hipR', 0, 0.02, 0.02), [0.5, -0.5, -0.6], 'cup'), look: [0.2, 1, 0] }),
  tweak(pos(P.SideControl), { p: [[0.54, 0.3, 0.42], [-0.5, -1, -0.05], [-1, 0.4, 0]], c: [[-0.3, -1, -0.15], [-1, 0.24, -0.1]], ...four, look: [-0.9, -0.5, -0.5] }, { ...kim.shut, hR: L(opp('hipR', 0, 0.02, 0.02), [0.5, -0.5, -0.6], 'cup') }),
  kimuraRise, kimuraEnd];
/** From the head: straight up over the shoulder. */
const kimuraHead: Way = [
  tweak(pos(P.NorthSouth), { p: [[-0.02, 0.4, 1.06], [-0.1, -1, -0.5], [-0.05, 0.5, -1]], c: [[0, -1, -0.15], [-0.12, 0.15, -1]], hR: four.hR, hL: L([-0.46, 0.06, 0.6], [-1, 0.4, 0.3], 'post'), look: [-0.5, -0.7, -0.8] },
    { hL: L([-0.42, 0.2, 0.14], [-1, 0.6, 0.3], 'fist'), hR: L(opp('shoulderL', 0, 0, 0.03), [0.9, 0.2, 0.2], 'cup'), look: [0.2, 1, 0.1] }),
  tweak(pos(P.NorthSouth), { p: [[0.06, 0.45, 0.98], [-0.3, -0.9, -0.7], [-0.15, 0.75, -0.9]], c: [[-0.2, -1, -0.2], [-0.3, 0.2, -1]], ...four, look: [-0.7, -0.8, -0.4], hu: [-0.3, 0.6, -0.7], fL: L([-0.3, 0.08, 1.4], [-0.6, -0.4, -0.8], undefined, [-0.1, -0.5, 1]), fR: L([0.42, 0.08, 1.46], [0.6, -0.5, -0.8], undefined, [0.1, -0.5, 1]) }, kim.shut),
  pair(edit(kimuraEnd.top, { p: [[0.22, 0.46, 0.84], [-0.6, -0.65, -0.7], [-0.4, 1, -0.3]], fL: L([-0.24, 0.08, 1.12], [-0.7, 0.8, -0.1], undefined, [-0.6, 0, -0.8]), fR: L([0.5, 0.08, 1.24], [0.3, -0.5, -1], undefined, [0.2, -0.5, 1]) }), kimuraRise.bottom),
  kimuraEnd];
/** One leg still caught: everything above the hips is the same, he twists over the arm where he is. */
const halfLegs = (b: BodyPose): Edit => ({ fL: b.footL, fR: b.footR });
const kimuraHalf: Way = (() => {
  const T = pos(P.HalfGuard).top, B = pos(P.HalfGuard).bottom, k = halfLegs(B), on = (y: number, e: Edit): BodyPose => edit(T, { p: [[0.12, y, -0.22], [-0.2, -0.7, 0.8], [-0.08, 0.8, 0.8]], hu: [0, 1, 0.4], ...four, ...e });
  return [
    pair(on(0.36, { c: [[-0.2, -1, 0.3], [-0.2, 0.35, 1]], hL: L([0.3, 0.05, 0.62], [0.8, 0.3, -0.3], 'post', [0, -1, 0]), look: [-0.8, -0.8, 0.2] }), edit(B, { hL: L([-0.44, 0.18, 0.18], [-1, 0.6, 0.3], 'fist'), look: [0.2, 1, 0] })),
    pair(on(0.38, { c: [[-0.35, -1, 0.15], [-0.42, 0.45, 1]], look: [-0.9, -0.7, 0] }), edit(B, { ...kim.shut, ...k, p: [[-0.02, 0.14, 0], [0.35, 1, -0.1], [0, 0.06, 1]], hR: L(opp('hipL', 0, 0.05, 0.02), [0.9, -0.3, 0], 'cup') })),
    pair(on(0.43, { c: [[-0.5, -1, 0.05], [-0.5, 0.6, 1]], look: [-0.9, -0.8, -0.1] }), edit(B, { ...kim.lift, ...k, p: [[-0.02, 0.15, 0], [0.55, 0.9, -0.1], [0, 0.06, 1]], hR: L(opp('hipL', 0, 0.05, 0.02), [0.9, -0.3, 0], 'cup') })),
    pair(on(0.46, { p: [[0.12, 0.46, -0.18], [-0.5, -0.65, 0.75], [-0.1, 0.9, 0.6]], c: [[-0.75, -1, -0.1], [-0.55, 0.65, 0.9]], look: [-1, -0.7, -0.2] }), edit(B, { ...kim.end, ...k, p: [[-0.02, 0.15, 0], [0.7, 0.75, -0.1], [0, 0.06, 1]], hR: L([0.5, 0.08, 0.36], [0.4, -0.3, -0.6], 'open') })),
  ];
})();
/** On all fours he keeps the elbow in: the wrist is pulled out from under him, then the arm goes up his back. His left is on +X here. */
const kimuraTurtle: Way = (() => {
  const T = pos(P.Turtle), g: Edit = { hL: L(opp('wristL', 0, 0, 0), [0.9, 0.3, -0.4], 'clasp'), hR: L(own('wristL', 0, 0, 0), [-0.5, 0.8, 0.8], 'clasp') };
  return [
    tweak(T, { hL: g.hL, hR: L(opp('shoulderR', 0, 0, 0), [-0.9, 0.4, 0.3], 'cup'), c: [[-0.05, -1, 0.3], [-0.05, 0.3, 1]] }, { hL: L([0.24, 0.12, 0.46], [0.9, 0.2, 0], 'fist') }),
    tweak(T, { p: [[0.3, 0.5, -0.3], [-0.3, -0.9, 1], [-0.12, 0.85, 0.8]], c: [[-0.15, -1, 0.3], [-0.1, 0.3, 1]], ...g, look: [0.4, -0.8, 0.6] }, { hL: L([0.36, 0.26, 0.16], [0.9, 0.4, 0.4], 'fist'), hR: L([-0.2, 0.05, 0.7], [-0.7, 0.1, -0.7], 'post') }),
    tweak(T, { p: [[0.36, 0.52, -0.24], [-0.5, -0.8, 0.9], [-0.18, 0.95, 0.65]], c: [[-0.35, -1, 0.35], [-0.15, 0.42, 1]], ...g, look: [-0.1, -1, 0.5] }, { p: [[0, 0.4, -0.08], [-0.15, -1, -0.05], [0, -0.12, 1]], c: [[-0.25, -1, -0.3], [0, -0.42, 1]], hL: L([0.3, 0.46, 0.12], [1, 0.5, 0.5], 'fist'), hR: L([-0.26, 0.05, 0.72], [-0.7, 0.1, -0.6], 'post') }),
    tweak(T, { p: [[0.38, 0.54, -0.2], [-0.6, -0.75, 0.85], [-0.2, 1, 0.55]], c: [[-0.5, -1, 0.35], [-0.2, 0.55, 1]], ...g, look: [-0.4, -1, 0.4] }, { p: [[0, 0.34, -0.12], [-0.25, -1, 0], [0, -0.08, 1]], c: [[-0.4, -1, -0.2], [0, -0.3, 1]], hL: L([0.14, 0.62, 0.16], [1, 0.4, 0.3], 'fist'), hR: L([-0.4, 0.05, 0.6], [-0.7, 0.1, -0.6], 'open'), look: [-0.8, -0.6, 0.5] }),
  ];
})();
const kimuraKnee: Way = [
  tweak(pos(P.KneeOnBelly), { hR: four.hR, hL: L(opp('shoulderL', 0, 0, 0.03), [0.2, 0.4, 1], 'post'), c: [[-1, -1, 0.05], [-0.9, 0.85, 0.05]], look: [-1, -1, 0] }, { hL: L([-0.4, 0.26, 0.16], [-1, 0.6, 0.3], 'fist'), look: [0.2, 1, 0] }), ...kimuraWay.slice(1)];
export const kimuraTop = (p: P): Way => (p === P.NorthSouth ? kimuraHead : p === P.HalfGuard ? kimuraHalf : p === P.KneeOnBelly ? kimuraKnee : p === P.Turtle ? kimuraTurtle : kimuraWay);

// ------------------------------------------------------------------------------------------------ americana
/** His hand up beside his head, pinned: the left hand on the wrist with the elbow by his ear, the right arm threaded under the upper arm onto the own wrist. */
const key4 = { hL: L(opp('wristL', 0, 0, 0), [0.7, 0.3, 0.7], 'cup'), hR: L(own('wristL', 0, 0, 0), [-0.4, -0.5, -1], 'clasp') };
const ame: Edit[] = [
  { hL: L([-0.46, 0.09, 0.76], [-0.6, 1, -0.5], 'open'), hR: L(opp('hipL', 0, 0.02, 0.02), [0.8, -0.2, 0], 'cup'), look: [-0.2, 1, 0.1], c: [[-0.05, 1, 0], [0, 0.05, 1]] },
  { hL: L([-0.47, 0.08, 0.7], [-0.5, 1, -0.6], 'fist'), hR: L(opp('hipL', 0, 0.02, 0.02), [0.8, -0.2, 0], 'cup'), look: [-0.5, 1, 0.2], c: [[-0.05, 1, -0.05], [0, 0.08, 1]] },
  // dragged down toward the hip with the elbow coming up: that is as far as a shoulder turns
  { p: [[0.02, 0.14, -0.02], [0.1, 1, 0.08], [0, -0.06, 1]], hL: L([-0.47, 0.08, 0.6], [-0.6, 1, -0.6], 'fist'), hR: L([0.36, 0.26, 0.34], [0.8, 0.3, -0.3], 'open'), look: [0.6, 1, 0.2], c: [[-0.05, 1, -0.05], [0, 0.08, 1]] },
];
export const americana = (p: P): Way => {
  const base = pos(p === P.KneeOnBelly ? P.SideControl : p), B = base.bottom, b = (k: number): BodyPose => { const e = edit(B, ame[k]); return p === P.HalfGuard ? { ...e, pelvis: B.pelvis, handR: k === 2 ? e.handR : B.handR } : e; };
  const lean = (k: number): Edit => p === P.Mount ? { p: [[0.03, 0.31 - 0.02 * k, 0.1], [-0.1, -0.85 - 0.1 * k, 0.9], [-0.14, 0.85 - 0.1 * k, 0.85]], c: [[-0.3, -1, 0.2 - 0.05 * k], [-0.36, 0.18 - 0.03 * k, 1]], look: [-0.7, -0.8, 0.5], hu: [0, 0.8, 0.6] }
    : p === P.HalfGuard ? { p: [[0.12, 0.33, -0.2], [-0.1, -0.8, 0.8], [-0.1, 0.72, 0.85]], c: [[-0.25, -1, 0.3], [-0.38, 0.3, 1]], look: [-0.8, -0.7, 0.4], hu: [0, 1, 0.4] }
    : { p: [[0.54, 0.25, 0.42], [-0.4, -1, 0.05], [-1, 0.36, 0.08]], c: [[-0.2, -1, 0.05], [-1, 0.16, 0.16]], look: [-0.9, -0.6, 0.3], hu: [-0.5, 0.8, 0.3] };
  const reach: Edit = { hL: key4.hL, hR: p === P.KneeOnBelly ? L(opp('belly', 0, 0, 0.02), [0.1, 0.4, -1], 'post') : L(opp('elbowL', 0, 0, 0.02), [-0.6, 0.6, -0.6], 'cup') };
  return [pair(edit(p === P.KneeOnBelly ? pos(p).top : base.top, p === P.KneeOnBelly ? { ...reach, c: [[-1, -1, 0.2], [-0.9, 0.8, 0.2]] } : { ...lean(0), ...reach }), b(0)), pair(edit(base.top, { ...lean(0), ...key4 }), b(0)), pair(edit(base.top, { ...lean(1), ...key4 }), b(1)), pair(edit(base.top, { ...lean(1), ...key4 }), b(2))];
};

// ------------------------------------------------------------------------------------------------ kimura from underneath
/** On his right arm (-X), the one he has put on the canvas: sat up and reached over the shoulder, back down on one hip, the arm carried up his back. */
const under4 = { hL: L(opp('wristR', 0, 0, 0), [-0.8, -0.4, 0.5], 'clasp'), hR: L(own('wristL', 0, 0, 0), [0.2, 0.9, 0.3], 'clasp') };
export const kimuraBottom = (p: P): Way => {
  const half = p === P.HalfGuard, base = half ? pos(p) : pos(P.ClosedGuard), T = base.top, B = base.bottom, legs: Edit = half ? {} : { fL: L([-0.3, 0.3, -0.5], [-1, 0.8, 0.2], undefined, [0.4, -0.2, -0.9]), fR: L(opp('lowerBack', -0.04, 0.06, -0.08), [1, 0.7, 0.2], undefined, [-0.8, -0.2, -0.5]) };
  const x = half ? 0.1 : 0, z = half ? -0.26 : -0.52, top = (e: Edit): BodyPose => edit(T, { hu: [0, 0.7, 0.8], ...e });
  if (half) { // the leg he has caught keeps both hips where they are: chest and arms do it
    const t = (c: [V3, V3], e: Edit): BodyPose => edit(T, { c, hu: [0, 0.8, 0.7], ...e }), b = (c: [V3, V3], e: Edit): BodyPose => edit(B, { c, ...e });
    return [
      pair(t([[-0.05, -1, 0.7], [-0.05, 0.6, 1]], { hR: L([-0.32, 0.05, 0.12], [-0.9, 0.3, -0.3], 'post', [0, -1, 0]), look: [-0.1, -0.6, 1] }), b([[-0.4, 0.8, -0.7], [-0.05, 0.6, 0.8]], { hL: under4.hL, hR: L(opp('upperBack', -0.14, 0.04, 0), [0.7, 0.7, 0.2], 'hook'), look: [-0.6, 0.2, -0.8], hu: [0, 0.9, 0.5] })),
      pair(t([[-0.05, -1, 0.55], [-0.05, 0.45, 1]], { hR: L([-0.36, 0.24, 0.12], [-1, 0.5, -0.2], 'fist'), look: [0.2, -0.7, 0.8] }), b([[-0.5, 0.85, -0.45], [0, 0.42, 1]], { ...under4, look: [-0.7, 0.4, -0.5], hu: [0, 0.8, 0.6] })),
      pair(t([[0.12, -1, 0.42], [-0.02, 0.32, 1]], { hR: L([-0.36, 0.38, 0.14], [-1, 0.5, -0.3], 'fist'), look: [0.4, -0.8, 0.6] }), b([[-0.6, 0.85, -0.35], [0.06, 0.35, 1]], { ...under4, look: [-0.8, 0.4, -0.4], hu: [0, 0.8, 0.6] })),
      pair(t([[0.3, -1, 0.3], [0, 0.2, 1]], { hR: L([-0.28, 0.52, 0.12], [-1, 0.4, -0.4], 'fist'), hL: L([0.46, 0.1, 0.5], [0.8, 0.2, -0.3], 'open'), look: [0.7, -0.7, 0.4] }), b([[-0.65, 0.85, -0.35], [0.1, 0.35, 1]], { ...under4, look: [-0.8, 0.4, -0.4], hu: [0, 0.8, 0.6] })),
    ];
  }
  return [
    // up on the elbow toward that arm, over the shoulder with the other
    pair(top({ p: [[x, 0.38, z], [0, -0.45, 1], [0, 0.95, 0.55]], c: [[0, -0.8, 1], [0, 0.85, 0.8]], look: [-0.1, -0.5, 1], hR: L([-0.4, 0.05, 0.02], [-0.8, 0.3, -0.4], 'post', [0, -1, 0]), hL: post(0.36, 0.1) }),
      edit(B, { ...legs, p: [[0.02, 0.16, -0.02], [-0.15, 0.6, -0.8], [0, 0.8, 0.6]], c: [[-0.5, 0.25, -1], [-0.1, 1, 0.3]], look: [-0.6, -0.2, -0.8], hu: [0, 1, 0], hL: under4.hL, hR: L(opp('upperBack', -0.16, 0.0, 0), [0.6, 0.7, 0.2], 'hook') })),
    pair(top({ p: [[x, 0.37, z], [0, -0.7, 0.9], [0, 0.75, 0.75]], c: [[-0.05, -1, 0.6], [0.02, 0.45, 1]], look: [0.2, -0.7, 0.8], hR: L([-0.4, 0.26, 0.1], [-1, 0.4, -0.2], 'fist'), hL: post(0.4, 0.14) }),
      edit(B, { ...legs, p: [[0.08, 0.16, -0.02], [-0.35, 0.85, -0.4], [0.05, 0.35, 1]], c: [[-0.65, 0.75, -0.4], [0.05, 0.4, 1]], look: [-0.7, 0.4, -0.6], hu: [0, 0.8, 0.6], ...under4 })),
    pair(top({ p: [[x - 0.02, 0.35, z], [0.1, -0.9, 0.7], [0, 0.5, 0.95]], c: [[0.25, -1, 0.35], [0.05, 0.2, 1]], look: [0.5, -0.8, 0.5], hR: L([-0.36, 0.46, 0.12], [-1, 0.5, -0.4], 'fist'), hL: post(0.42, 0.2) }),
      edit(B, { ...legs, p: [[0.14, 0.17, 0.0], [-0.6, 0.75, -0.3], [0.2, 0.2, 1]], c: [[-0.8, 0.65, -0.35], [0.15, 0.3, 1]], look: [-0.8, 0.3, -0.5], hu: [0, 0.6, 0.8], ...under4 })),
    pair(top({ p: [[x - 0.03, 0.33, z], [0.2, -1, 0.45], [0, 0.35, 1]], c: [[0.5, -1, 0.15], [0.05, 0.0, 1]], look: [0.8, -0.7, 0.3], hR: L([-0.22, 0.6, 0.08], [-1, 0.2, -0.5], 'fist'), hL: L([0.44, 0.1, 0.24], [0.8, 0.2, -0.3], 'open') }),
      edit(B, { ...legs, p: [[0.18, 0.18, 0.02], [-0.7, 0.7, -0.25], [0.3, 0.1, 1]], c: [[-0.9, 0.6, -0.4], [0.25, 0.3, 1]], look: [-0.8, 0.4, -0.5], hu: [0, 0.6, 0.8], ...under4 })),
  ];
};
