/**
 * How strikes flow into one another. What goes with what is one rule, in comboBook.ts; here is only when it goes, and what it costs to
 * press something that breaks it: the strike before it comes all the way home and he is out of rhythm (`offbeat`), a moment in which he can cover,
 * move and grab, but not strike. See docs/COMBAT.md.
 */
import type { StrikeDef } from '../../shared/strike';
import { isFinisher, isGroundStrike, isLegStrike } from './strikes';
import { follow } from './comboBook';

/** Ticks without a strike for somebody whose next one did not follow from the last. */
export const OFFBEAT = 18;
/** The same behind a combination of full length: four in a row empty the arms, and hammering on is not a fifth. */
export const SPENT = 54;
/** Asked for this close to the end of the strike before it, it is a new attack and no broken combination. */
export const NEW_ATTACK = 7;

/** Spins and jumps are thrown on their own: they end what came before and nothing comes out of them. */
export const alone = (d: StrikeDef): boolean => d.spinning || d.airborne || isFinisher(d.id);

/** What `next` gives behind `seq`, or 0. Hitting a man who is down is work, not boxing: there everything follows. */
export function flowsInto(seq: number, next: number): number {
  if (seq <= 0) return 0;
  return isGroundStrike(seq % 64) && isGroundStrike(next) ? next : follow(seq, next);
}

/** Share of the recovery that must pass before `next` can flow out of `prev`, once it does. Alternating sides is what makes a combination quick. */
export function flowPoint(prev: StrikeDef, next: StrikeDef | null, missed: boolean, combo: number): number {
  let k: number;
  if (!next || alone(prev) || ((next.spinning || next.airborne) && !isFinisher(next.id))) k = 1;
  else {
    const ph = !isLegStrike(prev), nh = !isLegStrike(next), other = ((prev.limb ^ next.limb) & 1) === 1;
    if (ph && nh) k = other ? 0.3 : prev.commit < 0.2 ? 0.6 : isGroundStrike(prev.id) ? 0.92 : 0.66;
    else if (ph) k = other ? 0.36 : 0.62;
    else if (nh) k = other ? 0.62 : 0.7;
    else k = 0.8;
  }
  if (missed) k += prev.commit > 0.5 ? 1 : 0.12 + prev.commit * 0.6;
  return Math.min(1, k + Math.max(0, combo - 2) * 0.05);
}
