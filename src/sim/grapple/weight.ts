/**
 * THE WEIGHT. On the canvas two men share one weight, and both push it about with the stick. A move works when the weight already lies the way it goes;
 * pushing back stops it and throws the weight the other way, where the next move is. Explained for players in docs/GRAPPLING.md.
 */
import type { InputFrame } from '../../shared/input';
import type { GrappleState, MatchState } from '../../shared/state';
import { ActionKind, Sub } from '../../shared/ids';
import { DT } from '../../shared/constants';
import { clamp } from '../../shared/math';
import { fatigueOf } from '../combat/condition';
import { attrOf, tire } from './contest';
import { POSITIONS } from './graph';
import { Dir, STICK_MIN } from './scheme';

export const WT = {
  /** A push, how the weight comes home by itself, and how it is slowed, all a second: a full push takes it most of the way in half a second; two the same way take it there in half that. */
  push: 15, home: 16, drag: 6.4,
  /** What is left of a push while he covers up, is in the middle of a punch, has just been hit. */
  covering: 0.45, punching: 0.4, hit: 0.6, stunned: 0.45,
  /** Being on top of somebody in a good place helps. */ above: 0.16,
  /** The weight lies far enough one way for the moves there to be on; and far enough the other way for them not to be. */
  on: 0.34, off: -0.3,
  /** Stamina a tick for a full push. */ cost: 0.00034,
};
const axis = (v: number): number => (v > STICK_MIN || v < -STICK_MIN ? v / 127 : 0);
/** Which way a direction goes, as that man sees it: [forward, to his right]. */
export const dirX = (dir: number): number => (dir === Dir.Toward ? 1 : dir === Dir.Away ? -1 : 0);
export const dirZ = (dir: number, lane: number): number => (dir === Dir.Side ? (lane < 0 ? -1 : 1) : 0);
/** +1 for the man on top, -1 for the other: they look at the same weight from two sides. */
export const seenBy = (g: GrappleState, who: number): number => (g.top === who ? 1 : -1);
/** How far the weight lies his way, for something that goes in this direction: -1..1. Sideways without a lane: whichever is better. */
export function lies(g: GrappleState, who: number, dir: number, lane: number): number {
  const k = seenBy(g, who), v = dir === Dir.Side && lane === 0 ? Math.abs(g.wz) : (g.wx * dirX(dir) + g.wz * dirZ(dir, lane)) * k;
  return clamp(v, -1, 1);
}
/** How hard this man pushes, about 1. */
export function strength(s: MatchState, who: number): number {
  const g = s.grapple, f = s.fighters[who], a = attrOf(s, who), top = g.top === who, p = POSITIONS[g.pos], u = g.sub;
  const skill = u.id !== Sub.None ? (u.attacker === who ? a.submissions * 0.8 + a.strength * 0.2 : a.submissionDefense * 0.8 + a.strength * 0.2)
    : top ? a.topControl * 0.6 + a.strength * 0.4 : a.guardWork * 0.4 + a.getUps * 0.25 + a.strength * 0.35;
  let v = 0.92 + clamp((skill - 70) * 0.007, -0.22, 0.22);
  if (top && u.id === Sub.None) v += WT.above * p.dominance;
  v *= 1 - (u.id !== Sub.None ? 0.28 : 0.5) * fatigueOf(f);
  if (f.stamina < 0.12) v *= u.id !== Sub.None ? 0.82 + 1.5 * f.stamina : 0.6 + 3.33 * f.stamina; // nobody lets go of his own neck because he is tired
  if (f.guard !== 0) v *= WT.covering;
  if (f.action.kind === ActionKind.Strike) v *= WT.punching;
  if (f.body.stunTicks > 0) v *= WT.stunned; else if (f.react.t < 26 && f.react.mag > 0.12) v *= WT.hit;
  return v;
}
/** One tick of pushing. `grip`: what each man's push is still worth beside what else he does (0..1). */
export function stepWeight(s: MatchState, inputs: readonly [InputFrame, InputFrame], gripTop = 1, gripBottom = 1, /** A hold that is deep pulls back to the middle by itself. */ home = 1): void {
  const g = s.grapple; let fx = 0, fz = 0;
  for (let i = 0; i < 2; i++) {
    const k = seenBy(g, i), x = axis(inputs[i].mx), z = axis(inputs[i].mz); if (x === 0 && z === 0) continue;
    const l = Math.sqrt(x * x + z * z), n = l > 1 ? 1 / l : 1, v = strength(s, i) * (k > 0 ? gripTop : gripBottom);
    fx += x * n * v * k; fz += z * n * v * k; tire(s, i, WT.cost * Math.min(1, l));
  }
  g.wvx += (fx * WT.push - g.wx * WT.home * home - g.wvx * WT.drag) * DT; g.wvz += (fz * WT.push - g.wz * WT.home * home - g.wvz * WT.drag) * DT;
  g.wx += g.wvx * DT; g.wz += g.wvz * DT;
  const l = Math.sqrt(g.wx * g.wx + g.wz * g.wz); if (l > 1) { g.wx /= l; g.wz /= l; g.wvx *= 0.6; g.wvz *= 0.6; }
}
/** A new start: what is left of the weight is carried on, seen from whoever is on top now. */
export function carryWeight(g: GrappleState, keep: number, swapped: boolean): void { const k = swapped ? -keep : keep; g.wx *= k; g.wz *= k; g.wvx *= k; g.wvz *= k; }
