/** The finish has to be shown again on every machine, not only on one that never drops a frame. */
import { describe, expect, it } from 'vitest';
import { REPLAY, Tape } from '../../src/render/gfx/tape';
import { createMatch, stepMatch } from '../../src/sim';
import { Mode } from '../../src/shared/ids';

const N = { b: 0, mx: 0, mz: 0 };
/** Plays to a knockout at tick `ko`, drawing only when `draws(tick)`, and returns the tape two seconds after it. */
function film(draws: (t: number) => boolean, ko = 400): { tape: Tape; end: number } {
  const s = createMatch({ seed: 2, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 60 }), tape = new Tape(); let end = -1;
  for (let t = 1; t < ko + 125; t++) { if (t === ko) s.fighters[1].mode = Mode.Unconscious; stepMatch(s, [N, N]); if (s.finish && end < 0) end = s.tick; if (draws(t)) tape.record(s); }
  return { tape, end };
}
function show(tape: Tape, dt: number): number[] { const seen: number[] = []; for (let v = tape.view(dt); v; v = tape.view(dt)) { expect(v.alpha).toBeGreaterThanOrEqual(0); expect(v.alpha).toBeLessThanOrEqual(1); expect(v.curr.tick).toBeGreaterThan(v.prev.tick); seen.push(v.prev.tick + v.alpha * (v.curr.tick - v.prev.tick)); if (seen.length > 5000) throw new Error('never ends'); } return seen; }

describe('replay', () => {
  const rates: [string, (t: number) => boolean, number][] = [['60 pictures a second', () => true, 1 / 60], ['30', (t) => t % 2 === 0, 1 / 30], ['20 and uneven', (t) => t % 3 === 0 && t % 7 !== 0, 1 / 20], ['60 with a hitch of a third of a second just before the end', (t) => t < 375 || t > 393, 1 / 60]];
  for (const [name, draws, dt] of rates) it(`plays through at ${name}`, () => {
    const { tape, end } = film(draws); expect(tape.start()).toBe(true); const seen = show(tape, dt);
    expect(seen[0]).toBeLessThan(end - 80); expect(seen.at(-1)!).toBeGreaterThan(end + 45); expect(tape.playing).toBe(false);
    for (let i = 1; i < seen.length; i++) { expect(seen[i]).toBeGreaterThan(seen[i - 1]); expect(seen[i] - seen[i - 1]).toBeLessThan(60 * dt * REPLAY.speed + 0.01); }
  });
  it('shows nothing when there is nothing to show', () => {
    expect(new Tape().start()).toBe(false); expect(film((t) => t % 40 === 0).tape.start()).toBe(false); expect(film(() => true, 20).tape.start()).toBe(true);
    const early = film((t) => t > 395 && t < 415).tape; expect(early.start()).toBe(false);
  });
  it('forgets what a correction took back', () => {
    const s = createMatch({ seed: 2, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 60 }), tape = new Tape(); for (let t = 0; t < 200; t++) { stepMatch(s, [N, N]); tape.record(s); }
    const wrong = structuredClone(s); wrong.tick = 210; tape.record(wrong); stepMatch(s, [N, N]); tape.record(s); for (let t = 0; t < 40; t++) { stepMatch(s, [N, N]); if (s.tick !== 210) tape.record(s); }
    s.fighters[1].mode = Mode.Unconscious; for (let t = 0; t < 90; t++) { stepMatch(s, [N, N]); tape.record(s); } expect(tape.start()).toBe(true); for (let v = tape.view(1 / 60); v; v = tape.view(1 / 60)) { expect(v.prev).not.toMatchObject({ tick: 210 }); expect(v.curr).not.toMatchObject({ tick: 210 }); }
  });
});
