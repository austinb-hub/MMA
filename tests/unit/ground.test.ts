/** The canvas: weight, four moves a position, going over, going with it, holds. By people who do what the screen says, a fifth of a second late. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Move, Pos, Sub } from '../../src/shared/ids';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { Dir, Fam, POSITIONS, WT, groundPad, placeInPosition, placeSubmission } from '../../src/sim/grapple';
import { findEdge } from '../../src/sim/grapple/graph';
import { ST } from '../../src/sim/grapple/subs';
import { LESSONS } from '../../src/app/lessons';

const N: InputFrame = { b: 0, mx: 0, mz: 0 }, push = (mx: number, mz = 0, b = 0): InputFrame => ({ b, mx: mx * 127, mz: mz * 127 });
function on(pos: Pos, top = 0, seed = 5): MatchState { const s = createMatch({ seed, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 300 }); let t = 0; while (s.phase !== 1 && t++ < 5000) stepMatch(s, [N, N]); placeInPosition(s, pos, top); return s; }
const run = (s: MatchState, n: number, a: (s: MatchState, t: number) => InputFrame, b: (s: MatchState, t: number) => InputFrame = () => N): SimEvent[] => { const o: SimEvent[] = []; for (let t = 0; t < n && s.phase === 1; t++) stepMatch(s, [a(s, t), b(s, t)], (e) => o.push(e)); return o; };
const FLOOR = POSITIONS.filter((p) => p.id && !p.standing).map((p) => p.id);
const won = (e: SimEvent[], who: number): boolean => e.some((x) => x.type === 'grapple' && x.who === who && x.outcome === 'success');

describe('the pad', () => {
  it('has a move in every direction, for both men, in every position on the canvas', () => {
    for (const p of FLOOR) for (const role of [0, 1]) for (const [d, l] of [[Dir.Toward, 0], [Dir.Away, 0], [Dir.Side, -1], [Dir.Side, 1]] as [Dir, number][]) { const e = findEdge(p, role, Fam.G, d, false, l); expect(e && e.dir === d && (e.lane === 0 || e.lane === l), `${Pos[p]} ${role} ${d} ${l}`).toBe(true); }
  });
  it('shows both of them the same weight from their own side', () => {
    const s = on(Pos.HalfGuard); run(s, 40, () => push(1)); const a = groundPad(s, 0)!, b = groundPad(s, 1)!; expect(a.x).toBeGreaterThan(0.6); expect(b.x).toBeCloseTo(-a.x, 6); expect(a.moves[0].state).toBe('open'); expect(a.moves[1].state).toBe('off'); expect(b.moves[1].state).toBe('open');
  });
});
describe('the weight', () => {
  it('two men who push against each other hold it in the middle, and it goes twice as fast when one of them turns', () => {
    const s = on(Pos.FullGuard); run(s, 60, () => push(0, -1), () => push(0, -1)); expect(Math.abs(s.grapple.wz)).toBeLessThan(0.3);
    const with_ = on(Pos.FullGuard); run(with_, 60, () => push(0, -1), () => push(0, -1)); run(with_, 14, () => push(0, 1), () => push(0, -1)); const alone = on(Pos.FullGuard); run(alone, 14, () => push(0, 1)); expect(with_.grapple.wz).toBeGreaterThan(alone.grapple.wz * 1.25);
  });
  it('decides: the same move with the weight there works, and against it does not', () => {
    let good = 0, bad = 0; for (let k = 0; k < 12; k++) for (const way of [1, -1]) { const s = on(Pos.HalfGuard, 0, 30 + k); run(s, 45, () => push(way)); const e = run(s, 160, (_q, t) => push(1, 0, t === 0 ? Btn.Grapple : 0), (q) => (q.grapple.move && q.grapple.hold > 12 ? push(1) : N)); if (won(e, 0)) { if (way > 0) good++; else bad++; } }
    expect(good).toBeGreaterThanOrEqual(8); expect(bad).toBeLessThanOrEqual(2);
  });
  it('covering up is not pushing', () => { const a = on(Pos.HalfGuard), b = on(Pos.HalfGuard); run(a, 40, () => push(1)); run(b, 40, () => push(1, 0, Btn.Guard)); expect(b.grapple.wx).toBeLessThan(a.grapple.wx * 0.65); });
});
describe('the buttons', () => {
  const first = (f: (t: number) => InputFrame): SimEvent | undefined => run(on(Pos.HalfGuard), 40, (_s, t) => f(t)).find((e) => e.type === 'grapple' && e.outcome === 'start');
  it('take button and direction in any order, and a direction flicked while the button is held', () => {
    expect(first((t) => push(0, t >= 4 ? -1 : 0, Btn.Grapple))).toMatchObject({ move: Move.PassToSide, to: Pos.SideControl }); expect(first((t) => push(0, 1, t >= 4 ? Btn.Grapple : 0))).toMatchObject({ to: Pos.KneeOnBelly });
    const s = on(Pos.HalfGuard); run(s, 14, () => push(0, -1, Btn.Grapple)); expect(s.grapple.to).toBe(Pos.SideControl); run(s, 20, () => push(0, 1, Btn.Grapple), () => push(0, -1)); expect(s.grapple.to).toBe(Pos.KneeOnBelly);
  });
  it('without a direction go where the weight lies', () => { const s = on(Pos.HalfGuard); run(s, 40, () => push(0, 1)); const e = run(s, 14, (_q, t) => ({ b: t === 0 ? Btn.Grapple : 0, mx: 0, mz: 0 })); expect(e.find((x) => x.type === 'grapple')).toMatchObject({ to: Pos.KneeOnBelly }); });
  it('are three: the modifiers change nothing down here', () => { const s = on(Pos.HalfGuard); const e = run(s, 14, (_q, t) => push(1, 0, t === 2 ? Btn.Grapple | Btn.Mod | Btn.Body : Btn.Mod | Btn.Body)); expect(e.find((x) => x.type === 'grapple')).toMatchObject({ move: Move.PassToMount }); });
});
describe('one move into another', () => {
  it('he throws himself against it, so the way back is open', () => { let n = 0; for (let k = 0; k < 12; k++) { const s = on(Pos.FullGuard, 0, 60 + k); const e = run(s, 200, (q, t) => (t < 3 ? push(0, -1, Btn.Grapple) : q.grapple.wz > 0.25 || q.grapple.links ? push(0, 1, t % 2 && !q.grapple.links ? Btn.Grapple : 0) : push(0, t < 14 ? -1 : 1)), (q) => (q.grapple.move && q.grapple.mover === 0 && !q.grapple.links ? push(0, -1) : N)); if (won(e, 0)) n++; } expect(n).toBeGreaterThanOrEqual(8); });
  it('the man underneath goes with it and comes out on the other side', () => { let n = 0; for (let k = 0; k < 12; k++) { const s = on(Pos.Mount, 0, 90 + k); const e = run(s, 220, (_q, t) => push(1, 0, t === 24 ? Btn.Grapple : 0), (q) => { const p = groundPad(q, 1); return p?.phase === 'his' && p.moves[1].state === 'open' ? push(-1, 0, q.tick % 2 ? Btn.Grapple : 0) : push(q.grapple.mover === 1 && q.grapple.move ? -1 : 0); }); if (e.some((x) => x.type === 'grapple' && x.who === 1 && x.move === Move.BridgeAndRoll && x.outcome === 'success')) n++; } expect(n).toBeGreaterThanOrEqual(5); });
});
describe('a hold', () => {
  const contest = (seed: number, a: (s: MatchState) => InputFrame, d: (s: MatchState) => InputFrame): 'tap' | 'out' => { const s = on(Pos.BackControl, 0, seed); placeSubmission(s, Sub.RearNakedChoke, 0, () => {}); for (let t = 0; t < 60 * 40; t++) { stepMatch(s, [a(s), d(s)]); if (s.phase !== 1 || s.winner >= 0) return 'tap'; if (!s.grapple.sub.id) return 'out'; } return 'out'; };
  const late = (f: (s: MatchState) => InputFrame): ((s: MatchState) => InputFrame) => { const q: InputFrame[] = []; return (s) => { q.push(f(s)); return q.length > 12 ? q.shift()! : N; }; };
  const keep = late((s) => { const g = s.grapple, r = Math.hypot(g.wx, g.wz); return { b: r < ST.held ? Btn.Sub : 0, mx: Math.abs(g.wx) > 0.15 ? -Math.sign(g.wx) * 127 : 0, mz: Math.abs(g.wz) > 0.15 ? -Math.sign(g.wz) * 127 : 0 }; });
  it('ends for a man who does nothing', () => { let n = 0; for (let k = 0; k < 8; k++) if (contest(10 + k, keep, () => N) === 'tap') n++; expect(n).toBe(8); });
  it('does not end for a man who pushes, turns and explodes at the edge', () => { let n = 0; for (let k = 0; k < 12; k++) { let way = -1, at = 0; const f = late((s) => { const r = Math.hypot(s.grapple.wx, s.grapple.wz); if (++at > 32 && r < 0.45) { way = -way; at = 0; } return push(way, 0, r > ST.out && s.tick % 6 < 3 ? Btn.Burst : 0); }); if (contest(40 + k, keep, f) === 'out') n++; } expect(n).toBeGreaterThanOrEqual(8); });
});
it('the lessons on the floor can be done by somebody who does what they say', () => {
  const who = (l: string, i: number): ((s: MatchState, t: number) => InputFrame) => {
    const st = LESSONS.find((x) => x.id === l)!.steps[i], K = st.keys ?? []; return (s, t) => {
      const g = s.grapple, k = g.top === 0 ? 1 : -1, x = g.wx * k, z = g.wz * k; if (l === 'subs' && i === 2) return { b: Math.hypot(x, z) < 0.4 ? Btn.Sub : 0, mx: x > 0.12 ? -127 : x < -0.12 ? 127 : 0, mz: 0 }; if (l === 'subs' && i === 3) return { b: Math.hypot(x, z) > ST.out && t % 8 < 4 ? Btn.Burst : 0, mx: Math.floor(t / 45) % 2 ? 127 : -127, mz: 0 };
      const q = K[Math.min(K.length - 1, Math.floor((t % 150) / (150 / K.length)))]; return { b: q[0] && t % 12 < 6 ? q[0] : 0, mx: (q[1] ?? 0) * 127, mz: (q[2] ?? 0) * 127 }; };
  };
  for (const l of ['ground', 'subs']) for (const [i, st] of LESSONS.find((x) => x.id === l)!.steps.entries()) {
    const L = LESSONS.find((x) => x.id === l)!, s = createMatch({ seed: 23, weightClass: 0, fighters: L.fighters, rounds: 1, roundSeconds: 300 }); st.scene?.(s); const me = who(l, i), memo = { n: 0, t: 0 }; let ok = false;
    for (let t = 0; t < 60 * 40 && !ok; t++) { const e: SimEvent[] = []; stepMatch(s, [me(s, t), (st.partner ?? (() => N))(s)], (x) => e.push(x)); ok = st.done(s, e, memo); if (!ok && s.grapple.pos === 0 && t % 200 === 199) st.scene?.(s); } expect(ok, `${l} ${i + 1}: ${st.say}`).toBe(true);
  }
});
void WT;
