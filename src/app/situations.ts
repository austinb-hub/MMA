/** Building a chosen situation from a fresh state: practice only. Real fights only ever reach positions by fighting. */
import type { MatchState } from '../shared/state';
import { Mode, Pos, SubStage, type Sub } from '../shared/ids';
import { forceStandUp, POSITIONS } from '../sim/grapple';
import { MARK_Z, placeAt, settle } from '../sim/match/staging';

/** Both on their feet, at sparring distance in the middle of the cage. */
export function standApart(s: MatchState, z = MARK_Z): void {
  forceStandUp(s, () => {});
  s.fighters.forEach((f, i) => { settle(f, Mode.Standing); placeAt(f, i, z); });
}
export function putInPosition(s: MatchState, pos: Pos, top: 0 | 1): void {
  standApart(s, 0.9);
  const g = s.grapple, def = POSITIONS[pos];
  g.pos = pos; g.top = top; g.side = 0; g.t = 0; g.x = 0; g.z = 0; g.yaw = 0;
  g.control = 0.55; g.pressure = 0.55; g.posture = 0; g.stall = 0;
  s.fighters.forEach((f, i) => { const r = i === top ? def.top : def.bottom; settle(f, Mode.Grappling); f.x = r.x; f.z = r.z; f.yaw = r.yaw; });
}
/** A submission already caught, so both sides can work the grip. */
export function putInSub(s: MatchState, sub: Sub, pos: Pos, top: 0 | 1, attacker: 0 | 1, tightness: number): void {
  putInPosition(s, pos, top);
  Object.assign(s.grapple.sub, { id: sub, attacker, stage: SubStage.Locked, t: 0, progress: 0, tightness, defense: 0, ax: 0, ay: 0, dx: 0, dy: 0, danger: 0, still: 0, cdA: 0, cdD: 0 });
}
/** Fresh legs, clear head, no marks. */
export function heal(s: MatchState): void {
  for (const f of s.fighters) {
    f.stamina = f.staminaMax = 1; f.cuts.fill(0); f.swelling.fill(0); f.bruises.fill(0);
    Object.assign(f.body, { head: 0, body: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, trauma: 0, stun: 0, stunTicks: 0, knockdowns: 0, koRisk: 0, bleed: 0, wind: 0 });
  }
  s.rules.worry.fill(0);
}
