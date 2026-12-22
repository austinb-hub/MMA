/** The finish has to be shown again on every machine, and it has to be the same finish. */
import { describe, expect, it } from 'vitest';
import { TAKES, Tape } from '../../src/render/gfx/tape';
import { createMatch, stepMatch, type MatchConfig } from '../../src/sim';
import { MatchPhase, Mode } from '../../src/shared/ids';
import { ConfirmedReel, REEL_TICKS } from '../../src/net/reel';
import { cloneState, hashState } from '../../src/shared/stateCodec';
import type { MatchState } from '../../src/shared/state';

const N = { b: 0, mx: 0, mz: 0 }, C: MatchConfig = { seed: 2, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 60 };
/** Plays to a knockout at tick `ko`; `see` gets every tick from then on, and the reel as a session would keep it from tick `joined`. */
function play(ko: number, joined: number, see: (s: MatchState, reel: ConfirmedReel, end: number) => void): void {
  const s = createMatch(C), reel = new ConfirmedReel(C); let end = -1;
  while (s.phase !== MatchPhase.Over) { if (s.tick === ko - 1) s.fighters[1].mode = Mode.Unconscious; stepMatch(s, [N, N]); if (s.tick >= joined) reel.put(s); if (s.finish) { if (end < 0) end = s.tick; see(s, reel, end); } }
}
interface Frame { at: number; hash: number; take: number }
/** Every picture a screen draws of the replay, `per` pictures a tick. */
function film(per: number, o: { ko?: number; joined?: number; from?: number } = {}): { frames: Map<string, Frame>; end: number } {
  const frames = new Map<string, Frame>(), tape = new Tape(); let e = 0;
  play(o.ko ?? 400, o.joined ?? 0, (s, reel, end) => { e = end; if (s.tick < (o.from ?? 0)) return; for (let n = 0; n < per; n++) { const alpha = per < 1 ? 1 : (n + 1) / per; if (per < 1 && s.tick % Math.round(1 / per)) continue; const v = tape.view(s, alpha, reel); if (v) { expect(v.alpha).toBeGreaterThanOrEqual(0); expect(v.alpha).toBeLessThanOrEqual(1); frames.set(`${s.tick - 1 + alpha}`, { at: v.prev.tick + v.alpha * (v.curr.tick - v.prev.tick), hash: hashState(v.curr), take: v.take }); } } });
  return { frames, end: e };
}
const longest = Math.max(...TAKES.map((k) => k.ticks));

describe('replay', () => {
  it('covers the finish from well before to after it, in every take, at its speed', () => {
    const { frames, end } = film(1); for (const [i, k] of TAKES.entries()) { const f = [...frames.values()].filter((x) => x.take === i); expect(f.length).toBe(k.ticks); expect(f[0].at).toBeLessThan(end - (i ? 10 : 40)) /* the first take tells the story, the second dwells on the blow */; expect(f.at(-1)!.at).toBeGreaterThan(end); for (let n = 1; n < f.length; n++) expect(f[n].at - f[n - 1].at).toBeCloseTo(k.speed, 6); }
  });
  it('is the same picture at the same tick on screens of 30, 60 and 120 pictures a second', () => {
    const a = film(1).frames; for (const per of [0.5, 2]) { let both = 0; for (const [t, x] of film(per).frames) { const y = a.get(t); if (y) { both++; expect(x).toEqual(y); } } expect(both).toBeGreaterThan(longest / 3); }
  });
  it('a player who comes back in the middle of it sees the same picture', () => {
    const whole = film(1).frames, { frames } = film(1, { from: 400 + TAKES[0].start + 60 }); expect(frames.size).toBeGreaterThan(20); for (const [t, x] of frames) expect(x).toEqual(whole.get(t));
  });
  it('a player who was not there for the build-up sees what he can, in step', () => {
    const whole = film(1).frames, { frames, end } = film(1, { joined: 340 }); let same = 0; for (const [t, x] of frames) { expect(x.at).toBeGreaterThanOrEqual(339); if (whole.get(t)!.at >= 341) { same++; expect(x).toEqual(whole.get(t)); } } expect(same).toBeGreaterThan(20); expect(end).toBeGreaterThanOrEqual(400);
  });
  it('shows nothing when there is nothing to show, and copes with a stoppage at the bell', () => {
    expect(new Tape().view(createMatch(C), 1)).toBeNull(); expect(film(1, { ko: 20 }).frames.size).toBe(0); expect(film(1, { ko: 60 }).frames.size).toBeGreaterThan(20);
    expect(film(1, { joined: 390 }).frames.size).toBe(0);
  });
  it('reaches back far enough for every take', () => { for (const k of TAKES) expect(k.start + k.ticks - k.from).toBeLessThan(REEL_TICKS); });
  it('plays without a reel from whatever was drawn', () => {
    const s = createMatch(C), tape = new Tape(), seen: number[] = [], takes: number[] = [];
    while (s.phase !== MatchPhase.Over) { if (s.tick === 399) s.fighters[1].mode = Mode.Unconscious; stepMatch(s, [N, N]); if (s.tick % 3) continue; tape.record(cloneState(s)); const v = tape.view(s, 1); if (v) { seen.push(v.prev.tick + v.alpha * (v.curr.tick - v.prev.tick)); takes.push(v.take); } }
    expect(seen.length).toBeGreaterThan(60); for (let i = 1; i < seen.length; i++) if (takes[i] === takes[i - 1]) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]); expect(new Set(takes).size).toBe(TAKES.length);
  });
});
