import { describe, expect, it } from 'vitest';
import { MatchPhase, Move, Pos, StrikeId, Sub } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import type { InputFrame } from '../../src/shared/input';
import { Btn } from '../../src/shared/input';
import { cloneState } from '../../src/shared/stateCodec';
import { stepMatch } from '../../src/sim';
import { POSITIONS, availableMoves, breakIn, placeInPosition } from '../../src/sim/grapple';
import { IDLE, standing } from './grappleHelpers';

const at = (pos: Pos, z: number, ticks = 30): MatchState | null => { const s = standing(2, 0, 7, 0.9, 0, z); placeInPosition(s, pos, 0); for (let t = 0; t < ticks; t++) stepMatch(s, [IDLE, IDLE]); return s.grapple.pos === pos && s.grapple.move === Move.None ? s : null; };
const press = (s: MatchState, who: number, b: number, mx: number, mz: number): MatchState => { const c = cloneState(s), i: [InputFrame, InputFrame] = [IDLE, IDLE]; i[who] = { b, mx: mx * 127, mz: mz * 127 }; stepMatch(c, i); return c; };

describe('what the screen says you can do', () => {
  it('is what happens when you press it: every position, both men, open cage and fence, either side', () => {
    const lies: string[] = []; let n = 0;
    for (const p of POSITIONS) if (p.id) for (const z of [0, 4]) for (const who of [0, 1]) {
      const s = at(p.id, z); if (!s) continue;
      for (const m of availableMoves(s, who)) for (const side of m.mz ? [1, -1] : [1]) {
        n++; const c = press(s, who, m.b, m.mx, m.mz * side), did = m.kind === 'move' ? c.grapple.move : m.kind === 'sub' ? c.grapple.sub.id : c.fighters[who].action.strike;
        if (did !== m.id) lies.push(`${Pos[p.id]} ${who ? 'bottom' : 'top'}${z ? ' fence' : ''}: ${m.label} -> ${Move[c.grapple.move]} ${Sub[c.grapple.sub.id]} ${StrikeId[c.fighters[who].action.strike]}`);
      }
    }
    expect(lies).toEqual([]); expect(n).toBeGreaterThan(800);
  }, 60000);
  it('stays on screen while he has to wait, with the wait', () => {
    const s = at(Pos.BackControl, 0)!, now = availableMoves(s, 1).map((m) => m.label).sort(); s.grapple.cd[1] = 25; const later = availableMoves(s, 1);
    expect(later.map((m) => m.label).sort()).toEqual(now); expect(later.every((m) => m.wait === 25)).toBe(true);
    expect(press(s, 1, later[0].b, later[0].mx, later[0].mz).grapple.move).toBe(Move.None);
  });
  it('Mod where there is no alternate technique does the plain one', () => {
    const s = at(Pos.Mount, 0)!; expect(press(s, 1, Btn.Grapple | Btn.Mod, 1, 0).grapple.move).toBe(Move.BridgeAndRoll);
    const f = at(Pos.BackControl, 0)!; expect(press(f, 0, Btn.Sub | Btn.Mod, 1, 0).grapple.sub.id).toBe(Sub.RearNakedChoke);
  });
});
describe('the referee\'s clock', () => {
  it('counts down to the tick he really breaks a clinch, and stands up a stalled floor', () => {
    for (const [pos, stall, clinch] of [[Pos.OverUnder, 400, 0], [Pos.OverUnder, 0, 32 * 60 - 120], [Pos.HalfGuard, 1000, 0]] as const) {
      const s = at(pos, 0)!; s.grapple.stall = stall; s.grapple.clinchT = clinch; s.phase = MatchPhase.Fighting; const said = breakIn(s); let t = 0;
      while (s.grapple.pos !== Pos.None && t < 2000) { stepMatch(s, [IDLE, IDLE]); t++; }
      expect(said, Pos[pos]).toBeGreaterThan(0); expect(Math.abs(t - said), `${Pos[pos]} said ${said}, was ${t}`).toBeLessThanOrEqual(2);
    }
    expect(breakIn(standing(2, 0))).toBe(-1);
  });
});
