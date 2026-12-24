/** Striking only: whatever is pressed, nobody ever holds anybody; whoever goes down is left alone and counted. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { knockDown } from '../../src/sim/combat';
import { ActionKind, Finish, MatchPhase, Mode } from '../../src/shared/ids';
import { Btn, type InputFrame } from '../../src/shared/input';
import { ROSTER } from '../../src/data/roster';
import { standingRows } from '../../src/ui/hints';
import type { MatchState } from '../../src/shared/state';

const N: InputFrame = { b: 0, mx: 0, mz: 0 }, make = (f: [number, number], seed = 3): MatchState => createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 120, striking: true });
const held = (s: MatchState): boolean => s.grapple.pos !== 0 || s.fighters.some((f) => f.mode === Mode.Grappling || f.action.kind === ActionKind.Shoot || f.action.kind === ActionKind.TieUp || f.action.kind === ActionKind.Sprawl);
describe('striking only', () => {
  it('the holding buttons do nothing', () => {
    for (const b of [Btn.Grapple, Btn.Grapple | Btn.Body, Btn.Grapple | Btn.Mod, Btn.Sub, Btn.Disengage]) { const s = make([2, 3]); s.fighters[0].z = -0.45; s.fighters[1].z = 0.45; for (let t = 0; t < 300; t++) { const on = t % 20 < 4 ? { b, mx: 127, mz: 0 } : N; stepMatch(s, [on, on]); expect(held(s)).toBe(false); } expect(s.fighters[0].stats.tdAttempts).toBe(0); }
  });
  it('a man who is down is left alone, gets up by himself, or is counted out', () => {
    for (const stun of [0.3, 1]) {
      const s = make([4, 5]); for (let t = 0; t < 30; t++) stepMatch(s, [N, N]); knockDown(s, 0, 1, 90, () => {}); s.fighters[1].body.stun = stun; const hit = s.fighters[0].stats.landed; let up = 0;
      for (let t = 0; t < 700 && !up && s.phase === MatchPhase.Fighting; t++) { if (stun === 1) s.fighters[1].body.stun = 1; stepMatch(s, [t % 9 ? { b: 0, mx: 127, mz: 0 } : { b: Btn.RearPunch, mx: 127, mz: 0 }, N]); if (s.fighters[1].mode === Mode.Standing) up = t; if (t > 150 && !up && s.phase === MatchPhase.Fighting) expect(Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z)).toBeGreaterThan(1.6); }
      expect(s.fighters[0].stats.landed).toBe(hit); if (stun < 1) expect(up).toBeGreaterThan(60); else { expect(s.finish).toBe(Finish.KO); expect(s.winner).toBe(0); }
    }
  });
  it('the hints name nothing that is not allowed', () => { const s = make([0, 1]); s.fighters[0].z = -0.4; s.fighters[1].z = 0.4; s.fighters[0].body.stun = 0.6; for (const r of standingRows(s, 0)) expect(r.bits & (Btn.Grapple | Btn.Sub)).toBe(0); });
  it('every kind of fighter strikes all night, at every level', () => {
    for (const f of [[0, 1], [2, 3], [4, 5], [6, 7]] as [number, number][]) for (const level of [0, 3] as const) {
      const s = make(f, 11 + level), c = [createCpu(0, level, 5), createCpu(1, level, 9)]; let n = 0; while (s.phase !== MatchPhase.Over && n++ < 40000) { stepMatch(s, [c[0].think(s), c[1].think(s)]); if (held(s)) throw new Error(`${ROSTER[f[0]].last} and ${ROSTER[f[1]].last} hold each other at tick ${s.tick}`); }
      expect(s.phase).toBe(MatchPhase.Over); for (const x of s.fighters) expect(x.stats.thrown / Math.max(0.4, s.round)).toBeGreaterThan(level ? 14 : 5);
    }
  }, 120000);
});
