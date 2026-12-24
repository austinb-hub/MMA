/** Building a chosen situation from a fresh state: practice only. Real fights only ever reach positions by fighting. */
import type { MatchState } from '../shared/state';
import { Mode, type Pos, type Sub } from '../shared/ids';
import { forceStandUp, placeInPosition, placeSubmission } from '../sim/grapple';
import { MARK_Z, placeAt, settle } from '../sim/match/staging';

/** Both on their feet, at sparring distance in the middle of the cage. */
export function standApart(s: MatchState, z = MARK_Z): void {
  forceStandUp(s, () => {});
  s.fighters.forEach((f, i) => { settle(f, Mode.Standing); f.taken = f.storm = f.beaten = 0; placeAt(f, i, z); });
}
export const putInPosition = (s: MatchState, pos: Pos, top: 0 | 1, control = 0.55): void => placeInPosition(s, pos, top, { side: 0, control });
/** A submission already caught, so both sides can work the grip. */
export function putInSub(s: MatchState, sub: Sub, pos: Pos, top: 0 | 1, attacker: 0 | 1, tightness: number): void {
  putInPosition(s, pos, top); placeSubmission(s, sub, attacker, () => {}); s.grapple.sub.tightness = tightness;
}
/** Fresh legs, clear head, no marks. */
export function heal(s: MatchState): void {
  for (const f of s.fighters) {
    f.stamina = f.staminaMax = 1; f.cuts.fill(0); f.swelling.fill(0); f.bruises.fill(0);
    Object.assign(f.body, { head: 0, body: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, trauma: 0, stun: 0, stunTicks: 0, knockdowns: 0, koRisk: 0, bleed: 0, wind: 0 });
  }
  s.rules.worry.fill(0); for (const f of s.fighters) f.taken = f.storm = f.beaten = 0;
}
