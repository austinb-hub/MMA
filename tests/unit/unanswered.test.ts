/** Seven to ten strikes without an answer and the referee stops it. Whoever answers, in whatever way, is left alone. */
import { describe, expect, it } from 'vitest';
import { beating } from '../../src/sim/match';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { applyStrike } from '../../src/sim/combat';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Finish, HitResult, MatchPhase, Mode, RefSignal, StrikeId } from '../../src/shared/ids';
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
  it('one punch back starts the count again, though only landing something ends a barrage', () => {
    const back = (k: number, t: number): InputFrame => ({ b: k % 5 === 0 && t < 3 ? Btn.LeadPunch : 0, mx: 0, mz: 0 }); expect(pelt(ready(), 14, 40, back)).toBe(0); expect(pelt(ready(), 40, 90, back)).toBe(0); expect(pelt(ready(), 40, 40, back)).toBeGreaterThan(14);
  });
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
/** Both trade: `n` rounds of `mine` strikes on him and `his` back, each man throwing all the time. Which exchange stopped it, or 0. */
function trade(s: MatchState, n: number, gap: number, mine: number, his: number, hurt = 0): number {
  const [v, w] = s.fighters;
  for (let k = 1; k <= n; k++) {
    for (let j = 0; j < mine; j++) applyStrike(s, 1, StrikeId.Cross, { quality: 0.8, result: HitResult.Clean }, () => undefined);
    for (let j = 0; j < his; j++) applyStrike(s, 0, StrikeId.Cross, { quality: 0.8, result: HitResult.Clean }, () => undefined);
    for (const f of [v, w]) { Object.assign(f.body, { stun: 0, stunTicks: 0, trauma: 0, body: 0 }); f.crumpleT = 0; f.stamina = 1; if (f.mode !== Mode.Standing) f.mode = Mode.Standing; }
    if (hurt) v.body.stun = hurt;
    for (let t = 0; t < gap; t++) { const go: InputFrame = { b: t % 30 < 3 ? Btn.LeadPunch : 0, mx: 0, mz: 0 }; stepMatch(s, [go, go]); if (s.rules.stopIn > 0 || s.finish) return k; }
  }
  return 0;
}
describe('fighting back and still being saved', () => {
  it('a barrage stops it although he keeps swinging', () => { const s = ready(), k = trade(s, 20, 30, 1, 0); expect(k).toBeGreaterThan(7); expect(s.fighters[0].taken).toBeLessThan(7); });
  it('a wild but even exchange goes on', () => { expect(trade(ready(), 40, 30, 1, 1)).toBe(0); });
  it('after a long beating it takes one bad moment, for a fresh man it does not', () => {
    const run = (beaten: number): number => { const s = ready(); s.fighters[0].beaten = beaten; return trade(s, 5, 30, 1, 0, 0.7); };
    const worn = run(40), fresh = run(0); expect(worn).toBeGreaterThan(0); expect(worn).toBeLessThanOrEqual(3); expect(fresh === 0 || fresh > worn).toBe(true);
  });
  it('what he lands himself takes the beating back', () => { const s = ready(); s.fighters[0].beaten = 30; const was = beating(s.fighters[0]); trade(s, 8, 60, 0, 1); expect(beating(s.fighters[0])).toBeLessThan(was - 0.1); });
  it('the referee does not repeat himself', () => {
    const s = ready(); let said = 0; const v = s.fighters[0];
    for (let t = 0; t < 60 * 20; t++) { v.storm = 7.5; v.body.stun = 0; stepMatch(s, [none, none], (e) => { if (e.type === 'ref' && e.signal === RefSignal.FightBack) said++; }); }
    expect(said).toBe(1); expect(s.finish).toBe(0);
  });
});
