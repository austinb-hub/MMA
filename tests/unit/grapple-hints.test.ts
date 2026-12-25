import { RefSignal } from '../../src/shared/ids';
import { describe, expect, it } from 'vitest';
import { MatchPhase, Mode, Move, Pos, StrikeId, Sub, SubStage } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import type { InputFrame } from '../../src/shared/input';
import { Btn } from '../../src/shared/input';
import { cloneState } from '../../src/shared/stateCodec';
import { stepMatch } from '../../src/sim';
import { POSITIONS, availableMoves, breakIn, placeInPosition } from '../../src/sim/grapple';
import { startSub } from '../../src/sim/grapple/subs';
import { subEntry } from '../../src/sim/grapple/subTable';
import { ROSTER } from '../../src/data/roster';
import { IDLE, standing } from './grappleHelpers';

const at = (pos: Pos, z: number, ticks = 30): MatchState | null => { const s = standing(2, 0, 7, 0.9, 0, z); placeInPosition(s, pos, 0); for (let t = 0; t < ticks; t++) stepMatch(s, [IDLE, IDLE]); return s.grapple.pos === pos && s.grapple.move === Move.None ? s : null; };
const press = (s: MatchState, who: number, b: number, mx: number, mz: number): MatchState => { const c = cloneState(s), i: [InputFrame, InputFrame] = [IDLE, IDLE]; i[who] = { b, mx: mx * 127, mz: mz * 127 }; stepMatch(c, i); return c; };

describe('what the screen says you can do', () => {
  it('is what happens when you press it: every position, both men, open cage and fence, either side', () => {
    const lies: string[] = []; let n = 0;
    for (const p of POSITIONS) if (p.id) for (const z of [0, 4]) for (const who of [0, 1]) {
      const s = at(p.id, z); if (!s) continue;
      for (const m of availableMoves(s, who)) for (const side of m.mz && POSITIONS[p.id].standing ? [1, -1] : [1]) {
        n++; const c = press(s, who, m.b, m.mx, m.mz * side), did = m.kind === 'move' ? c.grapple.move : m.kind === 'sub' ? c.grapple.sub.id : c.fighters[who].action.strike;
        if (did !== m.id) lies.push(`${Pos[p.id]} ${who ? 'bottom' : 'top'}${z ? ' fence' : ''}: ${m.label} -> ${Move[c.grapple.move]} ${Sub[c.grapple.sub.id]} ${StrikeId[c.fighters[who].action.strike]}`);
      }
    }
    expect(lies).toEqual([]); expect(n).toBeGreaterThan(700);
  }, 60000);
  it('stays on screen while he has to wait, with the wait', () => {
    const s = at(Pos.BackControl, 0)!, now = availableMoves(s, 1).map((m) => m.label).sort(); s.grapple.cd[1] = 25; const later = availableMoves(s, 1);
    expect(later.map((m) => m.label).sort()).toEqual(now); expect(later.every((m) => m.wait === 25)).toBe(true);
    expect(press(s, 1, later[0].b, later[0].mx, later[0].mz).grapple.move).toBe(Move.None);
  });
  it('Mod where there is no alternate technique does the plain one', () => {
    const s = at(Pos.Mount, 0)!; expect(press(s, 1, Btn.Grapple | Btn.Mod, 1, 0).grapple.move).toBe(Move.RecoverGuard);
    const f = at(Pos.BackControl, 0)!; expect(press(f, 0, Btn.Sub | Btn.Mod, 1, 0).grapple.sub.id).toBe(Sub.RearNakedChoke);
  });
});
describe('the referee\'s clock', () => {
  it('counts down to the tick he really breaks a clinch, and stands up a stalled floor', () => {
    for (const [pos, stall, clinch] of [[Pos.OverUnder, 400, 0], [Pos.OverUnder, 0, 32 * 60 - 120], [Pos.HalfGuard, 1000, 0]] as const) {
      const s = at(pos, 0)!; s.grapple.stall = stall; s.grapple.clinchT = clinch; s.phase = MatchPhase.Fighting; const said = breakIn(s); let t = 0;
      let broke = false; while (!broke && t < 2000) { stepMatch(s, [IDLE, IDLE], (e) => { broke ||= e.type === 'ref' && (e.signal === RefSignal.Separate || e.signal === RefSignal.StandUp); }); t++; } // the moment he steps in; getting up takes them a second more
      expect(said, Pos[pos]).toBeGreaterThan(0); expect(Math.abs(t - said), `${Pos[pos]} said ${said}, was ${t}`).toBeLessThanOrEqual(2);
    }
    expect(breakIn(standing(2, 0))).toBe(-1);
  });
});
describe('submissions between people', () => {
  /** Both feel the weight `late` ticks ago: 250 ms to react plus the network. The attacker brings it back to the middle and squeezes there; the defender pushes for the rim, turns when he is leaned against, and explodes out there. */
  const duel = (pos: Pos, role: 0 | 1, sub: Sub, a: number, d: number, answers: boolean, late: number, seed: number): boolean => {
    const s = standing(role ? d : a, role ? a : d, seed); placeInPosition(s, pos, 0); for (let t = 0; t < 10; t++) stepMatch(s, [IDLE, IDLE]);
    const A = role, D = 1 - role, g = s.grapple, u = g.sub, k = role ? -1 : 1, seen: number[][] = []; startSub(s, A, subEntry(pos, role, sub)!, 0, () => {}); let way = seed % 2 ? 1 : -1, held = 0; const axis = seed % 4 < 2;
    for (let t = 0; t < 1800 && u.id !== 0 && s.fighters[D].mode === Mode.Grappling; t++) {
      seen.push([g.wx * k, g.wz * k]); const [x, z] = seen[Math.max(0, t - late)], r = Math.hypot(x, z), i: [InputFrame, InputFrame] = [IDLE, IDLE];
      i[A] = { b: u.stage === SubStage.Setup || r < 0.4 ? Btn.Sub : 0, mx: Math.abs(x) > 0.15 ? -Math.sign(x) * 127 : 0, mz: Math.abs(z) > 0.15 ? -Math.sign(z) * 127 : 0 };
      if (answers && t > late) { if (u.stage === SubStage.Setup) i[D] = { b: Btn.Guard | (t === late + 3 ? Btn.Sub : 0), mx: 0, mz: 0 }; else { if (++held > 30 + (seed % 5) * 6 && r < 0.5) { way = -way; held = 0; } i[D] = { b: r > 0.62 && t % 8 < 4 ? Btn.Sub : 0, mx: axis ? way * 127 : 0, mz: axis ? 0 : way * 127 }; } }
      stepMatch(s, i);
    }
    return s.fighters[D].mode !== Mode.Grappling;
  };
  const rate = (a: number, d: number, answers: boolean, late: number): number => { let n = 0, f = 0; for (const [p, r, x] of [[Pos.Mount, 0, Sub.Armbar], [Pos.BackControl, 0, Sub.RearNakedChoke], [Pos.HalfGuard, 0, Sub.Kimura], [Pos.FullGuard, 1, Sub.Triangle]] as const) for (let k = 1; k <= 12; k++) { n++; if (duel(p, r, x, a, d, answers, late, k)) f++; } return f / n; };
  it('can be survived by answering late, and not by doing nothing, whoever is attacking', () => {
    const subs = [0, 1, 2, 3].sort((p, q) => ROSTER[q].attr.submissions - ROSTER[p].attr.submissions), ace = subs[0], worst = [0, 1, 2, 3].filter((x) => x !== ace).sort((p, q) => ROSTER[p].attr.submissionDefense - ROSTER[q].attr.submissionDefense)[0];
    expect(rate(ace, worst, false, 24)).toBeGreaterThan(0.95);
    for (const late of [10, 14]) { const best = rate(ace, worst, true, late), even = rate(subs[1], subs[2], true, late); expect(best, `ace, ${late} ticks late`).toBeLessThan(0.8); expect(even, `even, ${late} ticks late`).toBeLessThan(0.65); expect(best + even, `${late}`).toBeGreaterThan(0.05); }
  }, 60000);
});
