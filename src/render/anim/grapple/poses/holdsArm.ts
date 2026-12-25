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
