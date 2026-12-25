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
import { lies } from './weight';

/** Global dials for grappling. tools/grapple-balance.ts measures them. */
export const GT = {
  /** Attribute points that are worth one contest unit. */
  attrSpan: 74,
  /** Skill alone never decides more than this: a perfect moment beats a better wrestler. */
  attrCap: 0.52,
  control: 0.5, posture: 0.34, pressure: 0.2,
  fatigueGap: 0.5, ownFatigue: 0.18,
  burst: 0.2, burstCost: 1.9, burstTime: 0.78,
  roll: 0.3, /** On the canvas what decides can be seen. */ groundRoll: 0.09,
  /** On the canvas: what the weight lying all the way with or against a move is worth when it begins, and what every change of it is worth from then on. */
  open: 0.8, swing: 0.2,
  /** Pushing straight against a move; pushing the way it goes. */
  against: 0.37, along: 0.16,
  /** Gone over from one move into another in mid-air. */
  switched: 0.14, switchBy: 0.62, /** How far the weight has to have gone for him to go with it; and how often one exchange can turn. */ withIt: 0.28, links: 4,
  /** Defender's Guard + the right direction / wrong direction / no direction; right direction without Guard. */
  match: 0.55, wrong: -0.06, guard: 0.22, lean: 0.24, asleep: 0.12, /** the same on the canvas: a man who just lies there is moved */ limp: 0.2,
  effort: 0.1,
  /** Lost for each time running the same move has just failed. */
  stale: 0.1,
  /** Scale on every stamina cost in grappling (strikes are priced by combat). */
  tire: 0.5,
  /** Techniques on the canvas, takedowns and shots cost this many times more, and half of it again when they fail. */
  labour: 2, shot: 1.6, failed: 0.5,
  /** Stamina a second just for being on the canvas: on top; underneath; and for his weight, by how bad the place is. */
  riding: 0.0032, pinned: 0.0022, carrying: 0.0042,
  /** What a fuller tank than his is worth, per unit of difference: getting up and out, taking down, everything else. */
  fresherUp: 0.42, fresherDown: 0.36, fresher: 0.2, fresherCap: 0.22, /** However empty he is, the way out from under never gets harder than this for it. */ emptyMost: 0.32,
  /** The man on top has just tried something and failed, or lost a submission: the way up is open for a moment. */
  opening: 0.3,
  /** Held in the same bad place, he works out how it is done: most it adds, and from when until when (ticks). */
  held: 0.4, heldFrom: 240, heldFull: 1200,
  /** Just put there he has nothing set yet: what that takes off a way back to the feet, gone after `flatFor` ticks. */
  flat: 0.26, flatFor: 420,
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
/** A way up, or out from under: what the bottom man does to stop being the bottom man. */
export const isEscape = (e: Edge): boolean => { const m = e.move; return (m >= M.RecoverGuard && m <= M.ButterflySweep) || (m >= M.ToTurtle && m <= M.UnderhookGetUp); };
/** What it costs to try, in grappling units. */
export const labour = (e: Edge): number => MOVE_DEFS[e.move].cost * (e.move === M.LetUp || e.move === M.Stalemate ? 1 : e.takedown || e.move === M.ShootDouble || e.move === M.ShootSingle ? GT.shot : POSITIONS[e.from].standing ? 1 : GT.labour);
/**
 * Advantage of `who` playing `e` right now, before luck. About -1..1; 0 is an even struggle, which a defender who
 * reads it wins and one who does not loses.
 */
export function advantage(s: MatchState, who: number, e: Edge, /** which way sideways, for a move that goes either way */ lane = 0, /** how far the weight lies with it, if not as now */ open?: number): number {
  const g = s.grapple, me = s.fighters[who], op = s.fighters[1 - who], d = MOVE_DEFS[e.move], wc = WEIGHT_CLASSES[s.weightClass];
  const isTop = g.top === who, p = POSITIONS[e.from], ground = !p.standing;
  let v = d.ease + e.ease + clamp((mix(attrOf(s, who), d.atk) - mix(attrOf(s, 1 - who), d.def)) / GT.attrSpan, -GT.attrCap, GT.attrCap);
  v += (g.control - 0.5) * GT.control * (isTop ? 1 : -1);
  if (ground) v += GT.open * (open ?? (e.fam === 2 ? 0 : lies(g, who, e.dir, e.lane || lane)));
  if (e.from === P.ThaiClinch) v += g.posture * 0.25 * (isTop ? -1 : 1);
  if (!isTop && ground && (e.to === P.None || POSITIONS[e.to].standing)) v -= (1 - wc.getUp) * 0.5;
  if (e.to === P.Scramble || e.move === M.GranbyRoll) v -= (1 - wc.scramble) * 0.4;
  if (isGuard(e.from) && isTop && !e.takedown ) v -= Math.max(0, attrOf(s, 1 - who).guardWork - 80) * 0.004;
  // The fresher man does not always win, but he starts ahead.
  const up = ground && !isTop && isEscape(e);
  const air = (fatigueOf(op) - fatigueOf(me)) * GT.fatigueGap - fatigueOf(me) * GT.ownFatigue + clamp((me.stamina - op.stamina) * (up ? GT.fresherUp : e.takedown || e.move === M.ShootDouble || e.move === M.ShootSingle || e.move === M.SprawlDefend ? GT.fresherDown : GT.fresher), -GT.fresherCap, GT.fresherCap);
  v += up ? Math.max(-GT.emptyMost, air) : air;
  if (up && (e.to === P.None || POSITIONS[e.to].standing)) v -= GT.flat * clamp01(1 - g.t / GT.flatFor);
  if (up) v += GT.opening * clamp01((g.cd[g.top] - 6) / 30) + GT.held * clamp01((g.t - GT.heldFrom) / (GT.heldFull - GT.heldFrom)) * clamp01(0.4 + p.dominance);
  v += op.body.stun * 0.5 + (op.body.stunTicks > 0 ? 0.15 : 0) - me.body.stun * 0.3;
  v += exposed(op) - exposed(me) * 0.5;
  if (p.standing) {
    v += (1 - op.balance) * 0.35 - (1 - me.balance) * 0.25;
    v += (op.body.leftLeg + op.body.rightLeg) * 0.12 - (me.body.leftLeg + me.body.rightLeg) * 0.1;
    // the fence holds a defender up
    if (e.takedown && g.fence > 0.5) v -= 0.08;
  } else v -= (me.body.leftArm + me.body.rightArm) * 0.06;
  if (g.tried[who] === e.move) v -= GT.stale * (ground ? 1.7 * Math.min(2, g.triedN[who]) : g.triedN[who]); // the same thing again: they have seen it
  if (op.react.t < 20 && op.react.mag > 0.25) v += 0.16;
  const dm = ROSTER[me.def].physique.massKg - ROSTER[op.def].physique.massKg;
  return v + clamp(dm / 60, -0.2, 0.2) * (isTop && ground ? 1 : 0.5);
}
/** Rough odds shown to players and used by the CPU: a competent but not perfect defender. */
export const oddsFrom = (adv: number, burst = false): number => clamp01(0.42 + 0.75 * (adv + (burst ? GT.burst : 0)));
/** Exertion in the grappling exchange. */
export const tire = (s: MatchState, who: number, amount: number): void => spendStamina(s, who, amount * GT.tire);
