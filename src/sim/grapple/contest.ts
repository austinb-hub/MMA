/** OWNER: Agent 2. How likely is it: every advantage that decides a grappling exchange, in one place. */
import type { Attributes } from '../../shared/fighter';
import type { FighterState, MatchState } from '../../shared/state';
import { ActionKind, Move as M, Pos as P, StrikeId } from '../../shared/ids';
import { clamp, clamp01 } from '../../shared/math';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { fatigueOf, spendStamina } from '../combat/condition';
import { isLegStrike, STRIKES } from '../combat/strikes';
import type { Edge } from './graph';
import { MOVE_DEFS, POSITIONS, isGuard } from './graph';

/** Global dials for grappling. tools/grapple-balance.ts measures them. */
export const GT = {
  /** Attribute points that are worth one contest unit. */
  attrSpan: 74,
  /** Skill alone never decides more than this: a perfect moment beats a better wrestler. */
  attrCap: 0.52,
  control: 0.5, posture: 0.34, pressure: 0.2,
  fatigueGap: 0.5, ownFatigue: 0.18,
  burst: 0.2, burstCost: 1.9, burstTime: 0.78,
  roll: 0.3,
  /** Defender's Guard + the right direction / wrong direction / no direction; right direction without Guard. */
  match: 0.55, wrong: -0.1, guard: 0.14, lean: 0.24, asleep: 0.12,
  effort: 0.1,
  /** Lost for each time running the same move has just failed. */
  stale: 0.1,
  /** Scale on every stamina cost in grappling (strikes are priced by combat). */
  tire: 0.5,
  /** Contest follows its target this fast per tick: about a quarter of a second to swing. */
  follow: 0.065,
};
export const attrOf = (s: MatchState, who: number): Attributes => ROSTER[s.fighters[who].def].attr;
export function mix(a: Attributes, m: readonly (readonly [keyof Attributes, number])[]): number {
  let v = 0;
  for (let k = 0; k < m.length; k++) v += a[m[k][0]] * m[k][1];
  return v;
}
export const roleOf = (s: MatchState, who: number): number => (s.grapple.top === who ? 0 : 1);

/** Mid-strike means weight committed: the best moment to shoot, sweep or slip out. */
export function exposed(f: FighterState): number {
  if (f.action.kind !== ActionKind.Strike || f.action.strike === StrikeId.None) return 0;
  return isLegStrike(STRIKES[f.action.strike]) ? 0.5 : 0.22;
}
/**
 * Advantage of `who` playing `e` right now, before luck. About -1..1; 0 is an even struggle, which a defender who
 * reads it wins and one who does not loses.
 */
export function advantage(s: MatchState, who: number, e: Edge): number {
  const g = s.grapple, me = s.fighters[who], op = s.fighters[1 - who], d = MOVE_DEFS[e.move], wc = WEIGHT_CLASSES[s.weightClass];
  const isTop = g.top === who, p = POSITIONS[e.from], ground = !p.standing;
  let v = d.ease + e.ease + clamp((mix(attrOf(s, who), d.atk) - mix(attrOf(s, 1 - who), d.def)) / GT.attrSpan, -GT.attrCap, GT.attrCap);
  v += (g.control - 0.5) * GT.control * (isTop ? 1 : -1);
  if (ground && !p.neutral) {
    v += g.posture * GT.posture * (isTop ? -1 : 1);
    v += (g.pressure - 0.5) * GT.pressure * (isTop ? 1 : -1);
  }
  if (e.from === P.ThaiClinch) v += g.posture * 0.25 * (isTop ? -1 : 1);
  // Every technique has its moment.
  switch (e.move) {
    case M.HipBumpSweep: case M.TechnicalStandup: case M.HookButterfly: v += (0.5 - g.pressure) * 0.6; break; // they sat up: space
    case M.ScissorSweep: case M.CloseGuard: v += (g.pressure - 0.5) * 0.3; break;                              // they are leaning in
    case M.BridgeAndRoll: v += (g.pressure - 0.45) * 0.45; break;                                              // weight high and forward
    case M.StandInGuard: case M.LetUp: v += (0.5 - g.pressure) * 0.3; break;
    default: break;
  }
  if (!isTop && ground && (e.to === P.None || POSITIONS[e.to].standing)) v -= (1 - wc.getUp) * 0.5;
  if (e.to === P.Scramble || e.move === M.GranbyRoll) v -= (1 - wc.scramble) * 0.4;
  if (isGuard(e.from) && isTop && !e.takedown && e.move !== M.PostureUp) v -= Math.max(0, attrOf(s, 1 - who).guardWork - 80) * 0.004;
  v += (fatigueOf(op) - fatigueOf(me)) * GT.fatigueGap - fatigueOf(me) * GT.ownFatigue;
  v += op.body.stun * 0.5 + (op.body.stunTicks > 0 ? 0.15 : 0) - me.body.stun * 0.3;
  v += exposed(op) - exposed(me) * 0.5;
  if (p.standing) {
    v += (1 - op.balance) * 0.35 - (1 - me.balance) * 0.25;
    v += (op.body.leftLeg + op.body.rightLeg) * 0.12 - (me.body.leftLeg + me.body.rightLeg) * 0.1;
    // the fence holds a defender up
    if (e.takedown && g.fence > 0.5) v -= 0.08;
  } else v -= (me.body.leftArm + me.body.rightArm) * 0.06;
  if (g.tried[who] === e.move) v -= GT.stale * g.triedN[who]; // the same thing again: they have seen it
  if (op.react.t < 20 && op.react.mag > 0.25) v += 0.16;
  const dm = ROSTER[me.def].physique.massKg - ROSTER[op.def].physique.massKg;
  return v + clamp(dm / 60, -0.2, 0.2) * (isTop && ground ? 1 : 0.5);
}
/** Rough odds shown to players and used by the CPU: a competent but not perfect defender. */
export const oddsFrom = (adv: number, burst = false): number => clamp01(0.42 + 0.75 * (adv + (burst ? GT.burst : 0)));
/** Exertion in the grappling exchange. */
export const tire = (s: MatchState, who: number, amount: number): void => spendStamina(s, who, amount * GT.tire);
