import { describe, expect, it } from 'vitest';
import { HeldFrame, toFighterFrame } from '../../src/input/direction';
import { Operator, subject, type Subject } from '../../src/render/gfx/camera';
import { createMatch, DEFAULT_CONFIG } from '../../src/sim';

/** A man as the operator sees him. */
const put = (s: Subject, x: number, z: number, lying = false): void => { s.x = x; s.z = z; s.top = lying ? 0.4 : 1.8; s.sx = lying ? 1 : 0; s.sz = 0; s.n = s.core = 2; s.pts.set([x, 0.1, z, 0.1, x, lying ? 0.3 : 1.75, z, 0.1]); };
/** Runs `where(t)` through the operator; returns seconds during which man `local` was on the right, and the fastest turn without a cut. */
function film(where: (t: number, S: [Subject, Subject]) => number, seconds: number, local: 0 | 1, fps = 60, pos: (t: number) => number = () => 0): { wrong: number; turn: number; cuts: number } {
  const op = new Operator(), S: [Subject, Subject] = [subject(), subject()], s = createMatch(DEFAULT_CONFIG); let wrong = 0, turn = 0, cuts = 0, yaw = 0; op.cam.aspect = 16 / 9;
  for (let i = 0; i < seconds * fps; i++) { const t = i / fps, ground = where(t, S); s.grapple.pos = pos(t); op.update(1 / fps, S, local, s, ground); const side = (q: Subject): number => -(q.x - op.cam.position.x) * Math.cos(op.yaw) + (q.z - op.cam.position.z) * Math.sin(op.yaw); if (!s.grapple.pos && side(S[local]) > side(S[1 - local])) wrong += 1 / fps; if (op.cutNow) { if (i) cuts++; } else turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(op.yaw - yaw), Math.cos(op.yaw - yaw))) * fps); yaw = op.yaw; }
  return { wrong, turn, cuts };
}
describe('a player\'s own man stays on the left', () => {
  for (const local of [0, 1] as const) {
    it(`when they run past each other (player ${local})`, () => { const r = film((t, S) => { const k = Math.min(1, Math.max(0, (t - 1) / 0.35)); put(S[0], 0.3 * k * (1 - k), -0.8 + 1.6 * k); put(S[1], -0.3 * k * (1 - k), 0.8 - 1.6 * k); return 0; }, 4, local); expect(r.wrong).toBeLessThan(0.55); expect(r.turn).toBeLessThan(1.75); expect(r.cuts).toBeLessThanOrEqual(1); });
    it(`when they come up from the floor the other way round (player ${local})`, () => { const r = film((t, S) => { const up = t > 2; put(S[0], 0, up ? 0.7 : -0.2, !up); put(S[1], 0, up ? -0.7 : 0.2, !up); return up ? 0 : 1; }, 5, local, 60, (t) => (t <= 2 ? 14 : 0)); expect(r.wrong).toBeLessThan(0.3); expect(r.turn).toBeLessThan(1.75); });
    it(`when one of them is down and the other walks round him (player ${local})`, () => { const r = film((t, S) => { put(S[0], 0, 0, true); const a = Math.max(0, t - 1) * 1.1; put(S[1], Math.sin(a) * 1.4, Math.cos(a) * 1.4); return 1; }, 7, local); expect(r.wrong).toBeLessThan(0.4); });
    it(`on a machine that shows a picture every two seconds (player ${local})`, () => { const r = film((t, S) => { const f = Math.floor(t / 2) % 2 ? 1 : -1; put(S[0], 0, 0.8 * f); put(S[1], 0, -0.8 * f); return 0; }, 20, local, 0.5); expect(r.wrong).toBe(0); });
  }
});
describe('a held key keeps its meaning', () => {
  const P = Math.PI, at = (h: HeldFrame, sx: number, sy: number, cam: number, face: number): { mx: number; mz: number } => toFighterFrame(sx, sy, h.yaw(sx, sy, cam, face), face, true);
  it('toward stays toward while they change sides and while the picture cuts, until the next press', () => {
    const h = new HeldFrame(); expect(at(h, 1, 0, P / 2, 0).mx).toBe(127); // facing +Z, camera looking along +X: the other man is on the right
    for (let k = 0; k <= 20; k++) expect(at(h, 1, 0, P / 2, (P * k) / 20).mx).toBeGreaterThan(60); // he turns round; the camera has not moved yet
    expect(at(h, 1, 0, -P / 2, P).mx).toBe(127); expect(at(h, 0, 0, -P / 2, P)).toEqual({ mx: 0, mz: 0 }); expect(at(h, 1, 0, -P / 2, P).mx).toBe(127); expect(at(h, -1, 0, -P / 2, P).mx).toBe(-127);
  });
  it('a press while the sides are wrong follows the picture, and is not turned over by the cut', () => { const h = new HeldFrame(); expect(at(h, 1, 0, P / 2, P).mx).toBe(-127); expect(at(h, 1, 0, -P / 2, P).mx).toBe(-127); });
  it('a direction held since before the bell takes its meaning from the round, not from the camera of the introduction', () => {
    const h = new HeldFrame(), read = (cam: number, live: boolean): number => toFighterFrame(1, 0, h.yaw(1, 0, cam, 0, live), 0, true).mx; // he faces +Z; the round is seen along +X
    expect(read(-P / 2, false)).toBe(127); expect(read(2.6, false)).toBe(127); expect(read(P / 2, true)).toBe(127); expect(read(P / 2 + 0.3, true)).toBe(127); expect(read(-P / 2, true)).toBe(127); // and from there on it is held as before
  });
  it('small turns of the camera are followed', () => { const h = new HeldFrame(); at(h, 0, 1, P / 2, 0); expect(h.yaw(0, 1, P / 2 + 0.4, 0)).toBeCloseTo(P / 2 + 0.4); });
});
