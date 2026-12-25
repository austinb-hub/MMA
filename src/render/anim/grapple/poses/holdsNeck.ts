/** Chokes with the arms. Way of writing: holdsArm.ts. The choking arm is always the right one of a man behind or above. */
import { Pos as P } from '../../../../shared/ids';
import { L, body, edit, move, opp, own, pair, tweak } from './dsl';
import type { Edit } from './dsl';
import type { BodyPose, PairPose, V3 } from '../poseSpec';
import { post, type Way } from './holdsArm';
import { pos } from './moves';
import { supine } from './postures';

// ------------------------------------------------------------------------------------------------ rear naked choke
/** Elbow under the chin, that hand in the crook of the other arm, the other hand behind the head. `f`: which way the man points who is being choked. */
const four = (f: V3): Edit => ({ hR: L(own('bicepL', 0, 0.0, 0.01), [f[0] - 0.25, f[1] - 0.35, f[2]], 'clasp'), hL: L(opp('headBack', 0.01, 0.0, 0), [f[0] + 0.9, f[1] + 0.1, f[2]], 'cup') });
/** Both hands on the arm at his throat, pulling down: one near the wrist, one near the elbow. */
const tear: Edit = { hL: L(opp('wristR', 0.03, 0.03, -0.045), [0.8, -0.7, 0.2], 'hook'), hR: L(opp('wristR', 0.09, 0.09, -0.13), [-0.8, -0.7, 0.2], 'hook') };
const rncSeat: Way = (() => {
  const T = pos(P.BackControl), F: V3 = [0, 0, 1];
  const on = (lean: number, e: Edit): BodyPose => edit(T.top, { p: [[0, 0.14, -0.2 + 0.02 * lean], [0, 0.45 + 0.25 * lean, 1], [0.03, 1, -0.45 - 0.35 * lean]], c: [[-0.05, 0.1 + 0.25 * lean, 1], [0.08, 1, -0.1 - 0.3 * lean]], look: [0.45, -0.05, 1], hu: [0.1, 1, -0.1], ...e });
  const by = (lean: number, e: Edit): BodyPose => edit(T.bottom, { p: [[0, 0.14, 0.06 + 0.02 * lean], [0, 0.65 + 0.25 * lean, 1], [0, 1, -0.62 - 0.35 * lean]], c: [[0, 0.45 + 0.3 * lean, 1], [-0.05, 1, -0.45 - 0.35 * lean]], ...e });
  return [
    // the arm slides under the chin from behind while the other one holds him by the chest; he has it by the wrist
    pair(on(0, { hR: L(opp('shoulderL', -0.06, 0.05, 0.05), [-0.4, -0.4, 1], 'open'), hL: L(opp('chest', 0.04, -0.05, 0.01), [0.9, -0.4, 0.1], 'cup') }), by(0, { ...tear, look: [0, -0.6, 1] })),
    // hand onto the own biceps, the free hand goes behind the head
    pair(on(0.2, { ...four(F), hL: L(opp('headBack', 0.09, 0.06, 0.02), [0.9, 0.3, 0.9], 'open') }), by(0.2, { ...tear, look: [0, -0.4, 1] })),
    pair(on(0.45, four(F)), by(0.45, { ...tear, look: [0, 0.0, 1], fL: L([0.24, 0.08, 0.66], [0.35, 1, 0], undefined, [0.2, 0, 1]), fR: L([-0.28, 0.08, 0.72], [-0.35, 1, 0], undefined, [-0.2, 0, 1]) })),
    // the end: shoulders back, chest out, the head pushed forward into it; his hips come up, his legs straighten
    pair(on(1, { ...four(F), look: [0.4, 0.1, 1] }), by(1, { ...tear, look: [0.05, 0.5, 1], hu: [0, 1, -0.5], fL: L([0.3, 0.08, 0.84], [0.35, 1, 0], undefined, [0.2, 0.2, 1]), fR: L([-0.2, 0.08, 0.74], [-0.35, 1, 0], undefined, [-0.2, 0, 1]) })),
  ];
})();
/** On his back, him flat on his belly or folded under: hooks in, chest down on him, the head is what comes up. `k`: how flat he has been driven. */
const rncProne = (p: P): Way => {
  const T = pos(p), turtle = p === P.Turtle, F: V3 = [0, -0.55, 1], h = (k: number): number => (turtle ? 0.43 - 0.16 * k : 0.13);
  const by = (k: number, e: Edit): BodyPose => edit(T.bottom, { p: [[0, h(k), turtle ? -0.04 - 0.06 * k : 0], [0, -1, 0], [0, turtle ? -0.1 * (1 - k) : 0, 1]], c: [[0, -1, 0.1 + 0.1 * k], [0, turtle ? -0.36 + 0.5 * k : 0.1 + 0.2 * k, 1]], ...tear, ...e });
  const on = (k: number, e: Edit): BodyPose => edit(T.top, { p: [[0, h(k) + 0.215, turtle ? -0.2 : -0.06], [0, -1, turtle ? 0.05 + 0.15 * k : 0.25], [0, turtle ? 0 + 0.15 * k : 0.25, 1]], c: [[-0.05, -1, turtle ? -0.15 + 0.3 * k : 0.2], [0.06, turtle ? -0.18 + 0.35 * k : 0.2, 1]], look: [0.45, -0.5, 0.9], hu: [0, 0.8, 0.6],
    fL: L([0.2, turtle ? 0.16 : 0.1, turtle ? -0.5 : -0.4], [0.9, -0.35, 0.8], undefined, [-0.3, -0.2, -1]), fR: L([-0.2, turtle ? 0.16 : 0.1, turtle ? -0.5 : -0.4], [-0.9, -0.35, 0.8], undefined, [0.3, -0.2, -1]), ...e });
  return [
    pair(on(0, { hR: L(opp('shoulderL', -0.06, 0.05, 0.05), [-0.7, -0.4, 0.8], 'open'), hL: turtle ? L(opp('armpitL', 0, -0.03, 0.02), [0.9, 0.2, -0.2], 'cup') : post(0.34, 0.5) }), by(0, turtle ? { look: [0, -1, 0.3] } : { look: [0, -0.5, 1] })),
    pair(on(0.15, { ...four(F), hL: L(opp('headBack', 0.09, 0.07, 0.02), [1, 0.5, 0.5], 'open') }), by(0.15, { look: [0, -0.7, 0.8], hu: [0, 0.8, 0.6] })),
    pair(on(0.45, four(F)), by(0.45, { look: [0, -0.35, 1], hu: [0, 1, 0.3] })),
    pair(on(1, { ...four(F), look: [0.45, -0.25, 1] }), by(1, { look: [0, 0.15, 1], hu: [0, 1, -0.1], fL: L([0.3, 0.08, -0.84], [0.5, -0.8, 0], undefined, [0.2, -0.4, -1]), fR: L([-0.3, 0.08, -0.8], [-0.5, -0.8, 0], undefined, [-0.2, -0.4, -1]) })),
  ];
};
/** On the feet: hips in under him, bent back over them, his heels coming off the canvas. */
const rncStand: Way = (() => {
  const T = pos(P.RearStanding), F: V3 = [0, 0, 1], on = (k: number, e: Edit): BodyPose => edit(T.top, { p: [[0, 0.8 - 0.06 * k, -0.13], [0, 0.0 + 0.2 * k, 1], [0, 1, 0.0 - 0.2 * k]], c: [[-0.05, -0.1 + 0.3 * k, 1], [0.06, 1, 0.1 - 0.3 * k]], look: [0.5, 0, 1], ...four(F), ...e });
  const by = (k: number, e: Edit): BodyPose => edit(T.bottom, { p: [[0, 0.83 - 0.1 * k, 0.13], [0, 0.0 + 0.3 * k, 1], [0, 1, 0.0 - 0.3 * k]], c: [[0, -0.1 + 0.4 * k, 1], [-0.03, 1, 0.1 - 0.4 * k]], look: [0, -0.1 + 0.6 * k, 1], hu: [0, 1, -0.4 * k], ...tear, ...e });
  return [pair(on(0, { hL: L(opp('headBack', 0.09, 0.07, 0.02), [0.9, 0.4, 0.9], 'open') }), by(0, { look: [0, -0.5, 1] })), pair(on(0.45, {}), by(0.45, {})), pair(on(1, {}), by(1, {}))];
})();
export const rnc = (p: P): Way => (p === P.BackMount || p === P.Turtle ? rncProne(p) : p === P.RearStanding ? rncStand : rncSeat);

// ------------------------------------------------------------------------------------------------ guillotine, from underneath
/** The head under the right armpit, that forearm across the throat, the other hand pulling it up; legs locked high round him. */
const choke = (hL?: Edit['hL']): Edit => ({ hR: L(opp('neck', -0.05, 0.0, 0.07), [1, 0.6, 0.1], 'fist'), hL: hL ?? L(own('wristR', 0, 0, 0.01), [-0.8, 0.5, 0.4], 'clasp') });
const guillotineClosed: Way = (() => {
  const { top: T, bottom: B } = pos(P.ClosedGuard), wrist = L(opp('wristR', 0.03, 0.03, -0.045), [-0.8, 0, -0.3], 'hook');
  const legs: Edit = { fL: L(opp('lowerBack', 0.06, -0.06, -0.2), [-1, 0.2, 0.1], undefined, [0.75, -0.3, -0.5]), fR: L(opp('lowerBack', 0.14, -0.04, -0.12), [1, -0.2, 0], undefined, [-0.75, -0.3, -0.5]) };
  // him: hips up behind, head pulled down past the ribs; one hand on the wrist, the other over the back or on the canvas
  const by = (low: number, e: Edit): BodyPose => edit(T, { p: [[-0.1, 0.42, -0.52], [0, -1, 0.5], [0.03, 0.48, 1]], c: [[0, -1, 0.25 - 0.15 * low], [0.16, 0.26 - 0.08 * low, 1]], look: [0, -1, 0.1], hu: [0.1, -0.1, 1],
    hR: L(opp('hipL', 0, 0.02, 0.02), [-0.8, -0.2, 0], 'cup'), hL: L([0.46, 0.05, 0.16], [0.8, 0.5, 0.2], 'post', [0, -1, 0]), ...e });
  const on = (e: Edit): BodyPose => edit(B, { ...legs, look: [0.3, 0.3, -0.9], hu: [0, 0.8, 0.6], ...choke(), ...e });
  return [
    // sat up on the hand, the other arm over the neck and round under the throat
    pair(by(0, { p: [[-0.06, 0.42, -0.54], [0, -0.8, 0.8], [0.05, 0.7, 0.8]], c: [[0, -1, 0.35], [0.14, 0.25, 1]], look: [0, -1, 0.3] }),
      on({ p: [[-0.04, 0.16, -0.02], [0.1, 0.4, -1], [-0.11, 1, 0.4]], c: [[0.2, -0.1, -1], [-0.26, 1, 0]], look: [0.2, -0.6, -0.9], fL: L([-0.32, 0.2, -0.56], [-0.9, 0.8, 0], undefined, [0, 0, -1]), fR: L([0.36, 0.2, -0.56], [0.9, 0.8, 0], undefined, [0, 0, -1]), ...choke(L([-0.46, 0.05, 0.36], [-0.6, 0.3, 0.7], 'post', [0, -1, 0])) })),
    // back down with it, hands joined, the legs close
    pair(by(0.3, {}), on({ p: [[0.02, 0.17, -0.08], [-0.05, 0.85, -0.5], [-0.17, 0.45, 1]], c: [[0.3, 0.85, -0.6], [-0.32, 0.55, 1]] })),
    pair(by(0.6, { hR: wrist }), on({ p: [[0.02, 0.17, -0.09], [-0.05, 0.9, -0.45], [-0.18, 0.4, 1]], c: [[0.35, 0.9, -0.5], [-0.38, 0.45, 1]] })),
    // the end: hips away, back arched, the elbow of the choking arm toward the ceiling
    pair(by(1, { hR: wrist, hL: L([0.48, 0.12, 0.2], [0.8, 0.3, -0.2], 'open') }), on({ p: [[0.02, 0.18, -0.12], [-0.05, 0.9, -0.55], [-0.2, 0.35, 1]], c: [[0.4, 0.95, -0.2], [-0.46, 0.2, 1]], look: [0.1, 0.8, -0.6], hu: [-0.2, 0.5, 1] })),
  ];
})();
/** With one leg caught the hips of both stay where they are: chests and arms do it, he lies off to the side of the caught leg to make room for the head. */
const guillotineHalf: Way = (() => {
  const { top: T, bottom: B } = pos(P.HalfGuard), by = (k: number, e: Edit): BodyPose => edit(T, { c: [[0, -1, 0.3 - 0.15 * k], [0.08, 0.24 - 0.14 * k, 1]], look: [0, -1, 0.1], hu: [0.1, -0.1, 1], hL: L([0.5, 0.05, 0.2], [0.8, 0.5, 0.2], 'post', [0, -1, 0]), hR: L(opp('wristR', 0.03, 0.03, -0.045), [-0.8, 0, -0.3], 'hook'), ...e });
  const on = (k: number, e: Edit): BodyPose => edit(B, { p: [[-0.05, 0.14, 0], [0.3, 1, -0.2], [-0.15, 0.2, 1]], c: [[0.4, 0.95, -0.6 + 0.3 * k], [-0.36, 0.55 - 0.2 * k, 1]], look: [0.4, 0.4 + 0.4 * k, -0.8], hu: [0, 0.8, 0.6], ...choke(), ...e });
  return [
    pair(by(0, { hR: L([-0.4, 0.05, 0.1], [-0.9, 0.3, -0.3], 'post', [0, -1, 0]) }), on(0, { c: [[0.4, 0.7, -0.8], [-0.4, 0.7, 0.8]], ...choke(L([-0.6, 0.05, 0.44], [-0.6, 0.3, 0.7], 'post', [0, -1, 0])) })),
    pair(by(0.3, {}), on(0.2, {})), pair(by(0.6, {}), on(0.5, {})),
    pair(by(1, { hL: L([0.52, 0.12, 0.26], [0.8, 0.3, -0.2], 'open') }), on(1, { hu: [-0.2, 0.5, 1] })),
  ];
})();
export const guillotineGuard = (p: P): Way => (p === P.HalfGuard ? guillotineHalf : guillotineClosed);

// ------------------------------------------------------------------------------------------------ d'arce and anaconda: neck and one arm in the same loop
/**
 * Written for a man on his knees with his head toward -Z, hips at z 0.68 (the sprawl); his left is on -X. D'arce: the right arm goes in under his left armpit, past the
 * throat, out behind the neck into the crook of the left arm, whose hand lies on his back. He is knocked over onto his other side, chest to chest with the man on top.
 */
const loop = { hR: L(own('bicepL', 0, 0, 0.01), [-0.4, -1, 0.4], 'clasp'), hL: L(opp('upperBack', 0.02, -0.04, -0.01), [0.5, 0.3, -1], 'cup') };
/** `over`: 0 on his knees, 1 on his side. */
const tipped = (over: number, e: Edit): BodyPose => body({ p: [[0.03 + 0.03 * over, 0.42 - 0.25 * over, 0.66], [-1.1 * over, -1 + 0.85 * over, 0.05], [0, -0.1 + 0.1 * over, -1]], c: [[-1.1 * over, -1 + 0.85 * over, 0.15 - 0.15 * over], [-0.03, -0.32 + 0.3 * over, -1]], look: [-0.9 * over, -1 + 0.5 * over, -0.2], hu: [0, 0, -1],
  hL: L(opp('upperBack', 0.08, -0.08, 0), [-0.2, 1, 0.3], 'cup'), hR: L([0.16, 0.06, -0.2 + 0.1 * over], [0.8, 0, 0.5], 'fist'),
  fL: L([-0.18 - 0.14 * over, 0.08 + 0.12 * over, 1.1 - 0.02 * over], [-0.2 - 0.8 * over, -1 + 1.2 * over, -0.8 + 0.5 * over], undefined, [0, -0.4, 1]), fR: L([0.18 - 0.2 * over, 0.08, 1.12], [0.2 - 0.9 * over, -1 + 0.9 * over, -0.8 + 0.4 * over], undefined, [0, -0.4, 1]), ...e });
const darceTop = (k: number, e: Edit): BodyPose => body({ p: [[-0.36 - 0.06 * k, 0.42 - 0.18 * k, -0.26 + 0.02 * k], [0.8, -0.9, 0.3], [0.75, 0.6 - 0.35 * k, 0.4]], c: [[0.35, -1, 0.1], [0.95, 0.42 - 0.27 * k, 0.4]], look: [0.8, -0.8, 0.4], hu: [0.5, 0.8, 0], ...loop,
  fL: L([-0.7 - 0.36 * k, 0.08, -0.76 + 0.02 * k], [0.4, -0.9 + 0.2 * k, -0.2], undefined, [-0.7, -0.8, -0.2]), fR: L([-0.82 - 0.3 * k, 0.08, -0.24 + 0.04 * k], [0.4, -0.9 + 0.2 * k, 0.3], undefined, [-0.7, -0.8, 0.1]), ...e });
const darceIn: Way = [
  pair(darceTop(0, { p: [[-0.22, 0.44, -0.42], [0.4, -0.9, 0.8], [0.35, 0.7, 0.8]], c: [[0.2, -1, 0.35], [0.4, 0.45, 1]], hR: L(opp('neck', 0.02, 0.02, 0.07), [-0.7, -0.9, 0.2], 'open'), hL: L(opp('upperBack', 0.06, 0, 0), [0.9, 0.3, -0.3], 'cup'), fL: L([-0.02, 0.08, -1.0], [0.5, -0.5, 0.8], undefined, [0, -0.6, -1]), fR: L([-0.5, 0.08, -0.86], [-0.4, -0.5, 0.8], undefined, [-0.2, -0.6, -1]) }), tipped(0, { hL: L([-0.24, 0.05, 0.0], [-0.8, 0.2, 0.4], 'post') })),
  pair(darceTop(0.2, {}), tipped(0.3, {})), pair(darceTop(0.6, {}), tipped(0.8, {})),
  // the end: hips low, chest heavy, everything squeezed small
  pair(darceTop(1, { look: [0.6, -0.8, 0.7] }), tipped(1.05, { hR: L([0.3, 0.08, 0.16], [0.8, 0.2, 0.3], 'open'), fL: L([-0.34, 0.2, 1.0], [-1, 0.2, -0.3], undefined, [0, -0.2, 1]), fR: L([0.12, 0.08, 1.2], [-0.6, -0.1, -0.4], undefined, [0, -0.4, 1]) }))];
/** Anaconda: the other way through, from the neck out under the armpit, and he lies down on that hip with it instead of on top, knees walking in. Written for the same man, on his right (+X). */
const conda = { hL: L(own('bicepR', 0, 0, 0.01), [0.4, -1, 0.4], 'clasp'), hR: L(opp('upperBack', -0.02, -0.04, -0.01), [-0.4, 1, -0.6], 'cup') };
const flipX = (q: PairPose): PairPose => { const v = (a: V3): V3 => [-a[0], a[1], a[2]], n = (s: string): string => (s.endsWith('L') ? s.slice(0, -1) + 'R' : s.endsWith('R') ? s.slice(0, -1) + 'L' : s), l = (g: BodyPose['handL']): BodyPose['handL'] => ({ ...g, at: Array.isArray(g.at) ? v(g.at) : { on: n(g.at.on) as never, ...(g.at.off ? { off: v(g.at.off) } : {}) }, ...(g.pole ? { pole: v(g.pole) } : {}), ...(g.dir ? { dir: v(g.dir) } : {}) });
  const m = (b: BodyPose): BodyPose => ({ pelvis: { at: v(b.pelvis.at), fwd: v(b.pelvis.fwd), up: v(b.pelvis.up) }, chest: { fwd: v(b.chest.fwd), up: v(b.chest.up) }, head: b.head.up ? { look: v(b.head.look), up: v(b.head.up) } : { look: v(b.head.look) }, handL: l(b.handR), handR: l(b.handL), footL: l(b.footR), footR: l(b.footL) }); return pair(m(q.top), m(q.bottom)); };
const condaIn: Way = (() => {
  const near = darceIn.map(flipX), lying = (k: number, e: Edit): BodyPose => body({ p: [[0.5 - 0.04 * k, 0.24 - 0.07 * k, -0.4 + 0.04 * k], [-0.9, -0.3 + 0.35 * k, -0.35], [-0.5, 0.25 - 0.1 * k, 0.8]], c: [[-0.95, -0.45 + 0.35 * k, -0.3], [-0.5, 0.3 - 0.08 * k, 0.8]], look: [-0.7, -0.4, 0.6], hu: [0, 0.6, 0.8], ...conda,
    fL: L([0.72 + 0.04 * k, 0.09, -0.34 + 0.4 * k], [-0.1, 0.1, 1], undefined, [0.6, -0.2, -0.6]), fR: L([0.84 - 0.12 * k, 0.09, -0.6 + 0.62 * k], [-0.1, 0.8 - 0.2 * k, 0.7], undefined, [0.6, -0.2, -0.4]), ...e });
  const mirrored = (over: number, e: Edit): BodyPose => edit(flipX(pair(tipped(over, {}), tipped(over, {}))).bottom, e);
  return [near[0], pair(edit(near[1].top, conda), near[1].bottom), pair(lying(0.3, {}), near[2].bottom), pair(lying(1, {}), mirrored(1.05, { hL: L([-0.32, 0.08, 0.16], [-0.8, 0.2, 0.3], 'open') }))];
})();
/** From behind a turtle he first comes round to the head. The sprawl's frame, turned about. */
const toTurtle = (q: PairPose): PairPose => pair(move(q.top, Math.PI, 0, 0, 0.64), move(q.bottom, Math.PI, 0, 0, 0.64));
const round: PairPose = pair(edit(pos(P.Turtle).top, { p: [[0.5, 0.52, 0.42], [-0.9, -0.8, 0.2], [-0.4, 1, 0.2]], c: [[-0.8, -1, 0.2], [-0.7, 0.7, 0.3]], look: [-0.7, -0.8, 0.4], hL: L(opp('neckBack', 0, 0, 0), [0.2, 0.4, 1], 'cup'), hR: L(opp('upperBack', 0.05, -0.1, 0), [0, 0.6, -1], 'cup'),
  fL: L([0.66, 0.08, 0.82], [-0.5, 0.7, 0.5], undefined, [-0.8, 0, 0.5]), fR: L([0.86, 0.08, 0.16], [-0.6, -0.4, -0.3], undefined, [0.7, -0.6, -0.2]) }), pos(P.Turtle).bottom);
/** From the top of half guard: he has turned in on his side with an arm under the shoulder; the way in is under that arm. The caught leg stays where it is. */
const darceHalf: Way = (() => { const T = pos(P.HalfGuard).top, B = pos(P.HalfGuard).bottom, by = (k: number, e: Edit): BodyPose => edit(B, { p: [[-0.03, 0.15, 0], [0.5 + 0.3 * k, 1 - 0.3 * k, -0.1], [0.02, 0.08, 1]], c: [[0.75 + 0.25 * k, 0.8 - 0.6 * k, 0], [0.02, 0.08, 1]], look: [1, 0.2, -0.2], hu: [0, 0, 1], hL: L(opp('upperBack', 0.08, -0.08, 0), [0.2, 1, -0.3], 'cup'), hR: L([0.16, 0.07, 0.7], [0.3, -0.3, -0.9], 'fist'), ...e });
  const on = (k: number, e: Edit): BodyPose => edit(T, { p: [[0.27 + 0.03 * k, 0.34 - 0.04 * k, -0.06], [-0.35, -0.9, 0.6], [-0.2, 0.6, 0.9]], c: [[-0.4, -1, 0.05], [-0.4, 0.32 - 0.1 * k, 1]], look: [-0.8, -0.8, 0.3], hu: [-0.4, 0.8, 0.4], hR: L(own('bicepL', 0, 0, 0.01), [0.4, -1, -0.5], 'clasp'), hL: L(opp('upperBack', 0.02, -0.04, -0.01), [0.4, 0.8, 0.8], 'cup'), ...e });
  return [pair(on(0, { hR: L(opp('neck', 0.02, 0.0, 0.07), [0.6, -0.8, -0.4], 'open'), hL: L(opp('headBack', 0, 0, 0), [0.7, 0.3, 0.6], 'cup') }), by(0, {})), pair(on(0.2, {}), by(0.4, {})), pair(on(0.6, {}), by(0.8, {})), pair(on(1, {}), by(1, { hR: L([0.4, 0.1, 0.36], [0.6, 0.3, -0.7], 'open') }))]; })();
export const darce = (p: P): Way => (p === P.Turtle ? [round, ...darceIn.map(toTurtle)] : p === P.HalfGuard ? darceHalf : darceIn);
export const anaconda = (p: P): Way => (p === P.Turtle ? [round, ...condaIn.map(toTurtle)] : condaIn);

// ------------------------------------------------------------------------------------------------ arm triangle
/** His right arm (+X) pushed across his own face and pinned there by the other man's head; the right arm round the neck from the far side, hands joined behind the shoulder. */
const across = (k: number, e: Edit): BodyPose => edit(supine, { p: [[0, 0.12, 0], [0.05, 1, 0.05 * k], [0, 0, 1]], c: [[-0.12, 1, -0.05], [0, 0.12, 1]], look: [-0.7, 0.8, 0.1], hu: [0, 0.1, 1], hR: L([-0.2, 0.4, 0.6], [0.5, 0.7, 0.7], 'open'), hL: L(opp('hipR', 0, 0.02, 0.02), [-0.9, -0.2, -0.3], 'cup'), ...e });
const hug = { hR: L(opp('neckBack', -0.13, 0.0, -0.02), [-1, 0.2, 0.2], 'clasp'), hL: L(own('wristR', 0, 0, 0), [0.9, -0.2, 0.3], 'clasp') };
/** Off to the side of the caught arm, belly down, `k` how low and how far round toward the head. */
const beside = (k: number, e: Edit): BodyPose => body({ p: [[0.5 + 0.12 * k, 0.26 - 0.09 * k, 0.06 + 0.1 * k], [-0.1, -1, 0.1], [-0.42 - 0.26 * k, 0.12, 0.85 - 0.12 * k]], c: [[-0.15, -1, 0], [-0.42 - 0.24 * k, 0.03, 0.85 - 0.12 * k]], look: [-0.5, -0.7, 0.8], hu: [0, 0.8, 0.5], ...hug,
  fL: L([0.98 + 0.26 * k, 0.08, -0.5 + 0.5 * k], [0.3, -0.7, -0.2 + 0.5 * k], undefined, [0.5, -1, -0.5]), fR: L([0.7 + 0.42 * k, 0.08, -0.72 + 0.28 * k], [0, -0.7, -0.3], undefined, [0.4, -1, -0.7]), ...e });
const triEnd: Way = [pair(beside(0.45, {}), across(0.4, {})), pair(beside(1, { look: [-0.4, -0.9, 0.7] }), across(1, { p: [[0, 0.14, -0.01], [0.05, 1, 0.15], [0, -0.12, 1]], hL: L([-0.44, 0.24, 0.3], [-0.8, 0.5, -0.2], 'open'), look: [-0.8, 0.6, 0.2] }))];
const pushArm = { hL: L(opp('elbowR', 0, 0, 0.02), [0.9, 0.2, 0.1], 'cup'), hR: L(opp('neckBack', 0.02, 0, -0.01), [-0.9, 0.2, 0.2], 'cup') };
export const armTriangle = (p: P): Way => {
  if (p === P.HalfGuard) { // his leg is still caught: chest and head do the same from there
    const T = pos(p).top, B = pos(p).bottom, on = (k: number, e: Edit): BodyPose => edit(T, { p: [[0.18, 0.33 - 0.03 * k, -0.18], [0.02, -0.85, 0.7], [-0.06, 0.6, 0.9]], c: [[-0.15, -1, 0.1], [-0.02, 0.12 - 0.06 * k, 1]], look: [-0.2, -0.7, 0.9], hu: [0, 1, 0.5], ...hug, ...e }), by = (k: number, e: Edit): BodyPose => edit(across(k, {}), { p: [[-0.03, 0.13, 0], [0.2, 1, -0.05], [0.02, 0.06, 1]], hL: L(opp('upperBack', 0.1, -0.2, 0), [-0.9, 0.3, -0.2], 'cup'), fL: B.footL, fR: B.footR, ...e });
    return [pair(on(0, { ...pushArm, c: [[0, -1, 0.3], [-0.02, 0.35, 1]] }), by(0, {})), pair(on(0.2, {}), by(0.2, {})), pair(on(0.6, {}), by(0.5, {})), pair(on(1, {}), by(1, { hL: L([-0.42, 0.24, 0.24], [-0.8, 0.5, -0.2], 'open'), look: [-0.8, 0.6, 0.2] }))];
  }
  if (p === P.SideControl) return [pair(edit(pos(p).top, { p: [[0.58, 0.24, 0.24], [-0.3, -1, 0.1], [-0.9, 0.35, 0.4]], c: [[-0.1, -1, 0.05], [-0.9, 0.18, 0.5]], hL: pushArm.hL, hR: L([-0.32, 0.05, 0.4], [-0.6, 0.4, -0.7], 'post', [0, -1, 0]), look: [-0.4, -0.7, 0.8], hu: [-0.4, 0.8, 0.4] }), across(0, { hL: L(opp('chest', 0.06, 0, 0.02), [-0.8, 0.3, -0.3], 'cup') })), pair(beside(0.35, {}), across(0.1, {})), pair(beside(0.6, {}), across(0.4, {})), triEnd[1]];
  const M = pos(P.Mount).top, on = (k: number, e: Edit): BodyPose => edit(M, { p: [[0.04, 0.34 - 0.03 * k, 0.08], [0, -0.7 - 0.2 * k, 1], [0.04, 0.85 - 0.25 * k, 0.75 + 0.15 * k]], c: [[-0.05, -1, 0.35 - 0.25 * k], [0.1, 0.45 - 0.33 * k, 1]], look: [-0.1, -0.6, 1], hu: [0, 1, 0.5], ...e });
  return [pair(on(0, pushArm), across(0, {})), pair(on(1, hug), across(0.2, {})), triEnd[0], triEnd[1]];
};

// ------------------------------------------------------------------------------------------------ north-south choke
/** Chest on his face, the right arm round the neck from above, its shoulder in his throat; then the hips walk back and everything goes flat. */
export const northSouth: Way = (() => {
  const T = pos(P.NorthSouth).top, B = pos(P.NorthSouth).bottom, grip = { hR: L(opp('neckBack', 0.1, 0.0, -0.02), [1, 0.1, -0.1], 'clasp'), hL: L(own('wristR', 0, 0, 0), [-1, 0.0, -0.3], 'clasp') };
  const on = (k: number, e: Edit): BodyPose => edit(T, { p: [[-0.14 - 0.08 * k, 0.32 - 0.14 * k, 1.1 + 0.02 * k], [0.05, -1, -0.25 + 0.2 * k], [0.02, 0.3 - 0.2 * k, -1]], c: [[0.25, -1, 0], [0.06, 0.08, -1]], look: [-0.5, -0.8, -0.8], hu: [0, 0.6, -0.8], ...grip,
    fL: L([-0.44 - 0.14 * k, 0.08, 1.56 + 0.32 * k], [-0.6, -0.6 + 0.2 * k, -0.6], undefined, [-0.2, -0.6, 1]), fR: L([0.2 - 0.02 * k, 0.08, 1.56 + 0.34 * k], [0.6, -0.6 + 0.2 * k, -0.6], undefined, [0.2, -0.6, 1]), ...e });
  const by = (e: Edit): BodyPose => edit(B, { look: [0.3, 1, 0.25], hu: [0, 0, 1], hL: L(opp('upperBack', 0.06, 0, 0), [-0.9, 0.5, 0], 'cup'), hR: L(opp('hipR', 0, 0.02, 0.02), [1, 0.2, -0.2], 'cup'), ...e });
  return [pair(on(0, { hR: L(opp('neck', -0.08, 0.02, 0.04), [0.9, 0.4, 0.2], 'open'), hL: T.handL }), by({})), pair(on(0.3, {}), by({})), pair(on(0.7, {}), by({ p: [[0, 0.15, -0.02], [0, 1, 0.1], [0, -0.1, 1]] })),
    pair(on(1, {}), by({ p: [[0, 0.17, -0.03], [0, 1, 0.2], [0, -0.2, 1]], hR: L([0.4, 0.3, 0.3], [0.9, 0.3, -0.2], 'open'), fL: L([-0.24, 0.08, -0.4], [-0.25, 1, -0.2], undefined, [-0.1, 0, -1]), fR: L([0.24, 0.08, -0.46], [0.25, 1, -0.2], undefined, [0.1, 0, -1]) }))];
})();

// ------------------------------------------------------------------------------------------------ guillotine, standing over him
/** Him bent over with his head under the right armpit (-X), facing -Z; `k` 0 caught, 1 lifted into it. `low`: he is on his knees, or has shot in under the hips. */
const guilFront = (low: number): Way => {
  const h = (k: number): number => (low > 1 ? 0.5 : low ? 0.42 : 0.8 + 0.03 * k), on = (k: number, e: Edit): BodyPose => body({ p: [[0.05, low ? 0.56 : 0.74 + 0.08 * k, -0.44 + 0.07 * k - (low ? 0.02 : 0)], [0, -0.5 + 0.45 * k - (low ? 0.2 : 0), 1], [0, 1, 0.45 - 0.42 * k + (low ? 0.15 : 0)]], c: [[-0.1, -0.95 + 0.65 * k - (low ? 0.2 : 0), 1], [-0.06, 1, 0.85 - 0.6 * k + (low ? 0.15 : 0)]], look: [-0.2, -0.5 + 0.6 * k, 1], hR: L(opp('neck', -0.05, 0, 0.07), [-1, 0.2, 0.1], 'fist'), hL: L(own('wristR', 0, 0, 0.01), [0.9, -0.3, 0.1], 'clasp'),
    fL: L([0.26, 0.08, -0.36], [0.35, low ? 0.4 : 0, 1], undefined, [0.3, 0, 1]), fR: L([-0.22, 0.08, -0.82], [-0.35, 0, 1], undefined, [-0.35, low ? -0.4 : 0, 1]), ...e });
  const by = (k: number, e: Edit): BodyPose => body({ p: [[-0.12, h(k), 0.44], [0, -1, -0.25 + 0.1 * k], [-0.06, low ? 0.6 : 0.5, -1]], c: [[0, -1, -0.2], [-0.04, low ? 0.5 : 0.3 + 0.12 * k, -1]], look: [0, -1, 0], hu: [0, 0.1, -1], hL: L(opp('hipR', 0, 0.02, 0.02), [-0.8, -0.3, 0.2], 'cup'), hR: k > 0.4 ? L(opp('wristR', 0.03, 0.03, -0.045), [0.7, -0.7, 0.2], 'hook') : L(opp('hipL', 0, 0.02, 0.02), [0.8, -0.3, 0.2], 'cup'),
    fL: L([-0.34, 0.08, low ? 0.86 : 0.34], [-0.35, low ? -0.6 : 0, -1], undefined, [-0.2, low ? -0.4 : 0, low ? 1 : -1]), fR: L([0.12, 0.08, low ? 0.9 : 0.78], [0.3, low ? -0.6 : 0, -1], undefined, [0.3, low ? -0.4 : 0, low ? 1 : -1]), ...e });
  return [pair(on(0, { hL: L(opp('upperBack', 0, 0, 0), [0.9, 0.2, 0], 'cup') }), by(0, {})), pair(on(0.4, {}), by(0.5, {})), pair(on(1, {}), by(1, {}))];
};
export const guillotineTop = (p: P): Way => { const w = guilFront(p === P.SprawlPos ? 1 : 0); return p === P.SprawlPos ? w.map((q) => pair(move(q.top, 0, 0, 0, 0.14), move(q.bottom, 0, 0, 0, 0.14))) : w; };
/** The same by the man who is being driven into: he looks toward -Z. */
export const guillotineFeet = (p: P): Way => { const z = pos(p).bottom.pelvis.at[2]; return guilFront(p === P.DoubleLegShot ? 2 : 0).map((q) => pair(move(q.bottom, Math.PI, 0, 0, z - 0.42), move(q.top, Math.PI, 0, 0, z - 0.42))); };
/** Loop closed on the feet, then he is pulled down to his knees with it. */
const down = (w: Way, near: PairPose, g: Edit): Way => [pair(edit(near.top, { ...g, c: [[0, -1, 0.45], [0.05, 0.4, 1]] }), near.bottom), pair(edit(w[1].top, { p: [[w[1].top.pelvis.at[0] * 0.4, 0.6, -0.4], [0.1, -0.9, 0.8], [0.1, 0.75, 0.8]] }), edit(w[1].bottom, { p: [[0, 0.58, 0.64], [0, -1, -0.1], [0, 0.3, -1]], c: [[0, -1, 0], [0, -0.1, -1]] })), w[1]];
export const darceFeet: Way = down(darceIn, pos(P.FrontHeadlock), loop), anacondaFeet: Way = down(condaIn, pos(P.FrontHeadlock), conda);
void body; void tweak; void post; void supine;
export type { PairPose };
