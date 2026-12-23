/** Seven to ten strikes without an answer and the referee stops it. Whoever answers, in whatever way, is left alone. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { applyStrike } from '../../src/sim/combat';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Finish, HitResult, MatchPhase, Mode, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';

const none: InputFrame = { b: 0, mx: 0, mz: 0 };
const ready = (seed = 3): MatchState => { const s = createMatch({ seed, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }); s.phase = MatchPhase.Fighting; const [p, q] = s.fighters; p.mode = q.mode = Mode.Standing; p.x = q.x = 0; p.z = -0.9; q.z = 0.9; p.yaw = 0; q.yaw = Math.PI; return s; };
/** Lands `n` clean strikes on the first man, `gap` ticks apart, head and body in turn, kept from hurting him. How many until it was stopped, or 0. */
function pelt(s: MatchState, n: number, gap: number, answer: (k: number, t: number) => InputFrame, result = HitResult.Clean): number {
  const v = s.fighters[0];
  for (let k = 1; k <= n; k++) {
    applyStrike(s, 1, k % 3 ? StrikeId.Cross : StrikeId.BodyCross, { quality: 0.8, result }, () => undefined); Object.assign(v.body, { stun: 0, stunTicks: 0, trauma: 0, body: 0 }); v.crumpleT = 0; if (v.mode !== Mode.Standing) v.mode = Mode.Standing;
    for (let t = 0; t < gap; t++) { stepMatch(s, [answer(k, t), none]); if (s.rules.stopIn > 0 || s.finish) return k; }
  }
  return 0;
}
describe('unanswered strikes', () => {
  it('seven to ten in a row stop it, on his feet and unhurt, slow or fast', () => { for (const gap of [15, 40, 100]) { const k = pelt(ready(), 20, gap, () => none); expect(k, `every ${gap} ticks`).toBeGreaterThanOrEqual(7); expect(k, `every ${gap} ticks`).toBeLessThanOrEqual(10); } });
  it('one punch back starts the count again', () => { expect(pelt(ready(), 30, 40, (k, t) => ({ b: k % 5 === 0 && t < 3 ? Btn.LeadPunch : 0, mx: 0, mz: 0 }))).toBe(0); });
  it('covering and moving win time but do not go on for ever', () => {
    const cover = pelt(ready(), 60, 40, () => ({ b: Btn.Guard, mx: 0, mz: 0 }), HitResult.Partial), move = pelt(ready(), 60, 40, (k) => ({ b: 0, mx: 0, mz: k % 2 ? 127 : -127 }));
    for (const x of [cover, move]) { expect(x).toBeGreaterThan(9); expect(x).toBeLessThan(60); }
  });
  it('what he makes miss or catches counts for him', () => { const s = ready(); pelt(s, 5, 20, () => none); const was = s.fighters[0].taken; applyStrike(s, 1, StrikeId.Jab, { result: HitResult.Parried }, () => undefined); expect(s.fighters[0].taken).toBeLessThan(was - 2); });
  it('a champion does not need a round for somebody who does nothing', () => {
    for (let k = 0; k < 6; k++) { const s = createMatch({ seed: k * 31 + 5, weightClass: 0, fighters: [k % 4, (k + 1) % 4], rounds: 3, roundSeconds: 300 }), c = createCpu(1, 3, k + 4); while (!s.finish && s.tick < 60 * 100) stepMatch(s, [none, c.think(s)]); expect(s.winner, `fight ${k}`).toBe(1); expect([Finish.TKO, Finish.KO, Finish.Submission]).toContain(s.finish); }
  });
  it('afterwards, both on their feet, they stand apart with the referee between them', () => {
    const s = ready(); pelt(s, 20, 20, () => none); for (let t = 0; t < 260; t++) stepMatch(s, [none, none]); expect(s.finish).toBe(Finish.TKO); const [a, b] = s.fighters, d = Math.hypot(a.x - b.x, a.z - b.z); expect(d).toBeGreaterThan(1.7);
    expect(Math.hypot(s.ref.x - a.x, s.ref.z - a.z)).toBeLessThan(1.15); expect(Math.hypot(s.ref.x - b.x, s.ref.z - b.z)).toBeLessThan(d);
  });
});
