/**
 * PAIRED POSE CONTRACT (engine: Agent 3, content: Agent 2).
 *
 * Grappling poses are authored as goals, not joint angles: where the pelvis is, which way the chest
 * faces, what each hand is holding. A solver turns goals into joint rotations for the actual bodies,
 * so a grip on "opp.neck" is still on the neck when a 1.70 m fighter holds a 1.97 m one.
 *
 * GRAPPLE FRAME: origin on the canvas at (g.x, 0, g.z), rotated by g.yaw.
 *   +Z = the way the frame points, +Y = up, +X = the LEFT of someone facing +Z. Metres, for a 1.80 m body;
 *   the solver scales free positions by each fighter's size. Directions need not be normalised.
 * Author the side = 0 variant only. side = 1 is mirrored automatically (x negated, left/right swapped).
 */
export type V3 = [number, number, number];
/** Named surface points on either body. 'opp.' = the other fighter, 'own.' = self. */
export type AnchorName =
  | 'head' | 'headBack' | 'chin' | 'neck' | 'neckBack' | 'chest' | 'upperBack' | 'lowerBack' | 'belly' | 'pelvis' | 'tailbone'
  | 'shoulderL' | 'shoulderR' | 'armpitL' | 'armpitR' | 'bicepL' | 'bicepR' | 'elbowL' | 'elbowR' | 'wristL' | 'wristR' | 'handL' | 'handR'
  | 'hipL' | 'hipR' | 'thighL' | 'thighR' | 'kneeL' | 'kneeR' | 'kneeBackL' | 'kneeBackR' | 'shinL' | 'shinR' | 'ankleL' | 'ankleR' | 'footL' | 'footR';
/** Free point in the grapple frame, or a point attached to a body (off: metres in that bone's frame). */
export type Target = V3 | { on: `${'opp' | 'own'}.${AnchorName}`; off?: V3 };
export type Grip = 'open' | 'fist' | 'cup' | 'hook' | 'clasp' | 'post';
export interface LimbGoal {
  at: Target;
  /** Direction the elbow / knee points, grapple frame. */
  pole?: V3;
  grip?: Grip;
  /** Hand: palm normal. Foot: toe direction. Grapple frame. */
  dir?: V3;
}
export interface BodyPose {
  pelvis: { at: V3; fwd: V3; up: V3 };
  /** Orientation of the ribcage. Spine bends between pelvis and chest. */
  chest: { fwd: V3; up: V3 };
  head: { look: V3; up?: V3 };
  handL: LimbGoal; handR: LimbGoal; footL: LimbGoal; footR: LimbGoal;
}
export interface PairPose { top: BodyPose; bottom: BodyPose }
/** t in 0..1 of the move. First/last keys are implied: they are the from/to position poses. */
export interface PairKey { t: number; pose: PairPose; ease?: 'linear' | 'smooth' | 'in' | 'out' | /** weight: slow to begin, fast to arrive */ 'fall' }
/** Overlay applied on top of a base pose for submissions and ground strikes, blended 0..1. */
export interface PairClip { keys: PairKey[]; /** which role performs it */ by: 'top' | 'bottom' }
