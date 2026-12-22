/** Both players must see the same man fall the same way and come to rest in the same place, whatever their machines are doing. */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import type { MatchState } from '../../src/shared/state';
import { Mode } from '../../src/shared/ids';
import { knockDown, knockOut } from '../../src/sim/combat/condition';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

const none = { b: 0, mx: 0, mz: 0 }, clips = nodeClips();
/** A fight in which fighter 1 is dropped at tick 40: every state of it, as both clients have them. */
function record(F: [number, number], out: boolean, dir: number, region = 0): MatchState[] {
  const s = createMatch({ seed: 5, weightClass: F[0] > 3 ? 1 : 0, fighters: F, rounds: 3, roundSeconds: 300 }), all: MatchState[] = []; s.fighters[0].z = -0.5; s.fighters[1].z = 0.5;
  for (let t = 0; t < 260; t++) {
    if (t === 40) { const v = s.fighters[1]; Object.assign(v.react, { t: 0, dur: 30, region, mag: 1.1, dx: Math.sin(dir), dy: 0.1, dz: Math.cos(dir), result: 1, strike: 3 }); if (out) knockOut(s, 0, 1, 3, () => {}); else knockDown(s, 0, 1, 400, () => {}); }
    stepMatch(s, [t > 60 ? { b: 0, mx: 90, mz: 40 } : none, none]); all.push(cloneState(s));
  }
  return all;
}
/** One screen. `hz` pictures a second, from tick `from`, some of them never drawn, everybody else drawn `off` metres from where he is. Returns the masses at tick 239. */
function screen(all: MatchState[], F: [number, number], hz: number, from: number, drop: (n: number) => boolean, off: number): { masses: number[]; hips: number[]; head: number[] } {
  const an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips); let last = from, n = 0;
  const shift = (s: MatchState): MatchState => { if (!off) return s; const c = cloneState(s); c.fighters[0].x += off; return c; };
  for (let clock = from + 0.5; clock <= 239 + 1e-9; clock += 60 / hz) { if (drop(n++) && clock + 60 / hz <= 239) continue; const c = Math.min(239, Math.ceil(clock)), al = 1 - (c - clock); an.update(shift(all[c - 1]), shift(all[c]), al, (clock - last) / 60 || 1 / hz); last = clock; }
  an.update(shift(all[238]), shift(all[239]), 1, 1 / hz); const f = an.f[1], P = f.pose; return { masses: (f as unknown as { fell: { at(t: number): ArrayLike<number>[] } }).fell.at(all[239].fighters[1].modeT / 60).flatMap((v) => [...(v as unknown as number[])]), hips: [...P.P[0]], head: [...P.P[P.rig.id.head]] };
}
describe('falls are the same on every screen', () => {
  for (const [name, F, out, dir, region] of [['knocked out', [0, 1], true, 0.4, 0], ['knocked down', [5, 4], false, -1.8, 0], ['folded by a body shot', [2, 3], false, 0.2, 1]] as [string, [number, number], boolean, number, number][])
    it(`${name}: 30, 60, 90 and 144 pictures a second, dropped pictures, joining late, the others drawn 15 cm away`, () => {
      const all = record(F, out, dir, region), a = screen(all, F, 60, 1, () => false, 0); expect(all[239].fighters[1].mode).toBe(out ? Mode.Unconscious : Mode.KnockedDown); expect(all[60].fighters[1].fall.n).toBe(1);
      for (const [what, b] of [['30', screen(all, F, 30, 1, () => false, 0)], ['90', screen(all, F, 90, 1, () => false, 0)], ['144', screen(all, F, 144, 1, () => false, 0)], ['every third picture', screen(all, F, 60, 1, (n) => n % 3 !== 0, 0)], ['joined at tick 200', screen(all, F, 60, 200, () => false, 0)], ['others elsewhere', screen(all, F, 60, 1, () => false, 0.15)]] as [string, typeof a][]) {
        expect(b.masses, `${what}: masses, to the bit`).toEqual(a.masses); for (let i = 0; i < 3; i++) { expect(Math.abs(b.hips[i] - a.hips[i]), `${what}: hips as drawn`).toBeLessThan(0.004); expect(Math.abs(b.head[i] - a.head[i]), `${what}: head as drawn`).toBeLessThan(0.02); }
      }
    }, 60000);
});
