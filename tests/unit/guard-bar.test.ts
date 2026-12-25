/** The guard is a second tank: it runs down under blows, breaks, and comes back. And what stamina decides. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { Btn } from '../../src/shared/input';
import { placeInPosition } from '../../src/sim/grapple';
import { standing } from './grappleHelpers';
import { GUARD, TUNE, applyStrike, stepCondition } from '../../src/sim/combat/condition';
import { advantage } from '../../src/sim/grapple/contest';
import { EDGES } from '../../src/sim/grapple/graph';
import { Guard, HitResult, Mode, Move, Pos, StrikeId } from '../../src/shared/ids';
import type { MatchState, SimEvent } from '../../src/shared/state';

const match = (): MatchState => createMatch({ seed: 4, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 });
/** Blocked blows on the second man, `gap` ticks apart. Returns how many it took to break his guard, or 0. */
function blocks(s: MatchState, id: StrikeId, n: number, gap: number, events: SimEvent[] = []): number {
  const v = s.fighters[1];
  for (let k = 1; k <= n; k++) {
    v.guard = Guard.High; applyStrike(s, 0, id, { defended: 0.75, quality: 1 }, (e) => events.push(e));
    if (v.guardOut > 0) return k;
    for (let t = 0; t < gap; t++) { v.guard = Guard.High; stepCondition(s, 1, 0.2); }
  }
  return 0;
}
describe('the guard bar', () => {
  it('is not broken by one or two blows, whatever they are', () => { for (const id of [StrikeId.Overhand, StrikeId.RearHeadKick, StrikeId.SpinningHeelKick]) expect(blocks(match(), id, 2, 5)).toBe(0); });
  it('breaks under a long flurry, sooner from heavy blows than from jabs, and says so once', () => {
    const e: SimEvent[] = [], s = match(), heavy = blocks(s, StrikeId.Cross, 30, 20, e), jabs = blocks(match(), StrikeId.Jab, 40, 20);
    expect(heavy).toBeGreaterThan(3); expect(heavy).toBeLessThan(12); expect(jabs === 0 || jabs > heavy).toBe(true);
    expect(e.filter((x) => x.type === 'guardBreak')).toHaveLength(1); expect(s.fighters[1].guard).toBe(Guard.None);
  });
  it('comes back partly filled after a readable moment', () => {
    const s = match(); blocks(s, StrikeId.Cross, 30, 20); const v = s.fighters[1], out = v.guardOut; expect(out).toBeGreaterThanOrEqual(45); expect(out).toBeLessThanOrEqual(75);
    for (let t = 0; t < out; t++) stepCondition(s, 1, 0); expect(v.guardOut).toBe(0); expect(v.guardWear).toBeCloseTo(GUARD.back, 1);
  });
  it('refills faster with the arms down than behind them', () => {
    const left = (g: Guard): number => { const s = match(), v = s.fighters[1]; v.guardWear = 0.9; v.react.t = 200; for (let t = 0; t < 120; t++) { v.guard = g; stepCondition(s, 1, 0); } return v.guardWear; };
    expect(left(Guard.None)).toBeLessThan(left(Guard.High) - 0.2); expect(left(Guard.High)).toBeLessThan(0.9);
  });
  it('is not worn by parries and slips, and wears faster on a tired man', () => {
    const s = match(); s.fighters[1].guard = Guard.High; applyStrike(s, 0, StrikeId.Cross, { result: HitResult.Parried }, () => undefined); expect(s.fighters[1].guardWear).toBe(0);
    const worn = (st: number): number => { const m = match(); m.fighters[1].stamina = st; blocks(m, StrikeId.Cross, 2, 0); return m.fighters[1].guardWear; }; expect(worn(0.1)).toBeGreaterThan(worn(1) * 1.2);
  });
});
describe('stamina decides', () => {
  const on = (pos: Pos, me: number, op: number, move: Move): number => { const s = match(), g = s.grapple; g.pos = pos; g.top = 0; g.control = 0.5; g.pressure = 0.5; for (const f of s.fighters) f.mode = Mode.Grappling; const e = EDGES.find((x) => x.from === pos && x.move === move)!, who = e.by === 1 ? 1 : 0; s.fighters[who].stamina = me; s.fighters[1 - who].stamina = op; return advantage(s, who, e); };
  it('the fresher man gets up and takes down more easily', () => {
    expect(on(Pos.HalfGuard, 0.95, 0.65, Move.UnderhookGetUp)).toBeGreaterThan(on(Pos.HalfGuard, 0.65, 0.95, Move.UnderhookGetUp) + 0.2);
    expect(on(Pos.OverUnder, 0.95, 0.65, Move.HipThrow)).toBeGreaterThan(on(Pos.OverUnder, 0.65, 0.95, Move.HipThrow) + 0.15);
  });
  it('a man on top who has just failed leaves the way up open', () => {
    const adv = (cd: number): number => { const s = match(), g = s.grapple; g.pos = Pos.SideControl; g.top = 0; g.cd[0] = cd; return advantage(s, 1, EDGES.find((x) => x.from === Pos.SideControl && x.by === 1 && x.move === Move.ToTurtle)!); };
    expect(adv(50)).toBeGreaterThan(adv(0) + 0.2);
  });
  it('a tired man is hurt by what a fresh one walks through', () => {
    const risk = (st: number): number => { let sum = 0; for (let k = 0; k < 40; k++) { const s = createMatch({ seed: 50 + k, weightClass: 0, fighters: [0, 1], rounds: 3, roundSeconds: 300 }); s.fighters[1].stamina = st; applyStrike(s, 0, StrikeId.RearHook, {}, () => undefined); sum += s.fighters[1].body.koRisk * TUNE.ko; } return sum / 40; };
    expect(risk(0.05)).toBeGreaterThan(risk(0.9) * 1.25);
  });
  /** Both lie there for `secs`; the man underneath only covers. What it cost [top, underneath]. */
  const stay = (pos: Pos, secs: number): [number, number] => {
    const s = standing(0, 1); placeInPosition(s, pos, 0); for (let t = 0; t < secs * 60 && s.grapple.pos === pos; t++) { s.grapple.stall = 0; stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: Btn.Guard, mx: 0, mz: 0 }]); }
    return [1 - s.fighters[0].stamina, 1 - s.fighters[1].stamina];
  };
  it('lying there costs both of them, the man underneath more, and least in guard', () => {
    const mount = stay(Pos.Mount, 30), guard = stay(Pos.FullGuard, 30); console.log('half a minute, top and underneath: mount', mount.map((x) => x.toFixed(3)), 'guard', guard.map((x) => x.toFixed(3)));
    expect(mount[1]).toBeGreaterThan(0.15); expect(mount[1]).toBeLessThan(0.25); expect(mount[0]).toBeGreaterThan(0.03); expect(mount[0]).toBeLessThan(mount[1]);
    expect(guard[1]).toBeGreaterThan(0.07); expect(guard[1]).toBeLessThan(0.14);
  });
  it('the fresher man really gets to his feet more often', () => {
    const ups = (me: number, op: number): number => { let n = 0; for (let k = 0; k < 60; k++) {
      const s = standing([1, 0, 2][k % 3], [0, 1, 3][k % 3], 900 + k); placeInPosition(s, Pos.BackControl, 0); s.grapple.t = 420; s.fighters[1].stamina = me; s.fighters[0].stamina = op; const e = EDGES.find((x) => x.from === Pos.BackControl && x.by === 1 && x.fam === 0 && x.move === Move.StandFromTurtle)!; let won = 0;
      for (let t = 0; t < 260 && !won; t++) stepMatch(s, [{ b: 0, mx: t < 14 ? 0 : e.stop === 0 ? 127 : e.stop === 1 ? -127 : 0, mz: t >= 14 && e.stop === 2 ? 127 : 0 }, t === 9 ? { b: e.fam === 2 ? Btn.Disengage : Btn.Grapple | (e.fam === 1 ? Btn.Mod : 0), mx: e.dir === 0 ? 127 : e.dir === 1 ? -127 : 0, mz: e.dir === 2 ? 127 : 0 } : { b: 0, mx: t > 9 && e.dir === 0 ? 127 : t > 9 && e.dir === 1 ? -127 : 0, mz: t > 9 && e.dir === 2 ? 127 : 0 }], (x) => { if (x.type === 'grapple' && x.who === 1 && x.move === Move.StandFromTurtle && x.outcome === 'success') won = 1; });
      n += won; } return n; };
    const fresh = ups(0.8, 0.4), tired = ups(0.4, 0.8); console.log('got up of 60: fresher', fresh, 'more tired', tired); expect(fresh).toBeGreaterThan(tired + 10); expect(tired).toBeGreaterThan(0);
  });
});
describe('a broken guard', () => {
  it('cannot be put up again until it is over, and what lands then lands clean', () => {
    const s = standing(0, 1), v = s.fighters[1]; v.guardWear = 1; v.guardOut = 50; let back = 0;
    for (let t = 1; t <= 60; t++) { stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: Btn.Guard, mx: 0, mz: 0 }]); if (v.guard !== Guard.None && !back) back = t; } expect(back).toBeGreaterThanOrEqual(50); expect(back).toBeLessThan(54);
    const share = (out: number): number => { let blocked = 0; for (let k = 0; k < 40; k++) { const m = standing(0, 1, 300 + k, 0.85); let done = 0; for (let t = 0; t < 70 && !done; t++) { m.fighters[1].guardOut = out; stepMatch(m, [{ b: t === 20 ? Btn.RearPunch : 0, mx: 0, mz: 0 }, { b: Btn.Guard, mx: 0, mz: 0 }], (e) => { if (e.type === 'contact' && e.who === 0) { done = 1; if (e.result === HitResult.Blocked) blocked++; } }); } } return blocked / 40; };
    expect(share(0)).toBeGreaterThan(0.6); expect(share(40)).toBe(0);
  });
});
