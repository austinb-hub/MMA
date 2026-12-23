/**
 * What is a combination? Strikes flow into one another only when a trained man would throw them in one go; anything else has to come home
 * first and costs him his rhythm (`offbeat`: a moment in which he can cover, move and grab, but not strike). So two hands on four buttons are not
 * a style. Pure and in one place: the simulation, the CPU, the hints and the lessons all ask here. See docs/COMBAT.md.
 */
import type { StrikeDef } from '../../shared/strike';
import { Limb, Zone } from '../../shared/ids';
import { STRIKES, isGroundStrike, isKick, isLegStrike } from './strikes';

/** Strikes in the longest combination. */
export const COMBO_MOST = 5;
/** Ticks without a strike for somebody whose next one did not follow from the last. */
export const OFFBEAT = 18;
/** Asked for this close to the end of the strike before it, it is a new attack and no broken combination. */
export const NEW_ATTACK = 7;

/** `seq` holds the strikes of the combination so far, the latest in the low six bits. */
const SIX = 64;
export const addToSeq = (seq: number, id: number): number => seq * SIX + id;
/** Strikes in a combination. */
export function seqLength(seq: number): number { let n = 0; for (let q = seq; q > 0; q = Math.floor(q / SIX)) n++; return n; }

const straightLead = (d: StrikeDef): boolean => d.commit < 0.2;
/** A wide one at the head. One is a punch, two in a row are a brawl. */
const swing = (d: StrikeDef): boolean => d.zone === Zone.Head && !isLegStrike(d) && !d.spinning && d.arcSide > 0.2 && d.maxRange > 1;
/** Spins and jumps are thrown on their own: they end what came before and nothing comes out of them. */
export const alone = (d: StrikeDef): boolean => d.spinning || d.airborne;

/** Does `n` come naturally out of `p`? */
function follows(p: StrikeDef, n: StrikeDef): boolean {
  const pl = isLegStrike(p), nl = isLegStrike(n), other = ((p.limb ^ n.limb) & 1) === 1;
  if (!pl && !nl) {
    if (swing(p) && swing(n)) return false;
    // The other hand; the same one again only behind a jab, or to go to the other half of him.
    return other || straightLead(p) || (p.zone !== n.zone && p.limb === Limb.LeadHand && n.limb === Limb.LeadHand);
  }
  if (!pl) return true;                                           // hands first, then the leg: always
  if (!nl) return other;                                          // the foot comes down and the other side is wound up
  return other && isKick(p) && isKick(n) && p.weapon !== n.weapon; // off a teep, into a kick with the other leg
}
/** Would `next` continue the combination `seq`? `heavy`: this one, and the one before it, thrown with everything. */
export function flows(seq: number, next: number, heavy = false, heavyBefore = false): boolean {
  if (seq <= 0) return false;
  const last = seq % SIX, p = STRIKES[last], n = STRIKES[next];
  // Hitting a man who is down is work, not boxing.
  if (isGroundStrike(last) && isGroundStrike(next)) return true;
  if (alone(p) || alone(n) || (heavy && heavyBefore) || !follows(p, n) || seqLength(seq) >= COMBO_MOST) return false;
  // The same two in the same order again: that is not a combination any more, that is a habit.
  for (let q = seq; q >= SIX; q = Math.floor(q / SIX)) if (q % SIX === next && Math.floor(q / SIX) % SIX === last) return false;
  return true;
}
/** All of it one combination? For tables, tests and lessons. */
export function isCombination(ids: readonly number[]): boolean { let seq = 0; for (const id of ids) { if (seq > 0 && !flows(seq, id)) return false; seq = addToSeq(seq, id); } return true; }

/** Share of the recovery that must pass before `next` can flow out of `prev`, once it does. Alternating sides is what makes a combination. */
export function flowPoint(prev: StrikeDef, next: StrikeDef | null, missed: boolean, combo: number): number {
  let k: number;
  if (!next || alone(prev) || alone(next)) k = 1;
  else {
    const ph = !isLegStrike(prev), nh = !isLegStrike(next), other = ((prev.limb ^ next.limb) & 1) === 1;
    if (ph && nh) k = other ? 0.3 : straightLead(prev) ? 0.6 : isGroundStrike(prev.id) ? 0.92 : 0.66;
    else if (ph) k = other ? 0.36 : 0.62;
    else if (nh) k = 0.62;
    else k = 0.8;
  }
  if (missed) k += prev.commit > 0.5 ? 1 : 0.12 + prev.commit * 0.6;
  return Math.min(1, k + Math.max(0, combo - 2) * 0.1);
}
