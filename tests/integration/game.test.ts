/**
 * Cross-system behaviour: things no single folder owns. The simulation with the CPU, the rules and the animation all
 * running, as a fight really runs. Each test names the seam it guards.
 */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Finish, HitResult, MatchPhase, Mode, Pos, StrikeId } from '../../src/shared/ids';
import { Btn, type InputFrame } from '../../src/shared/input';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { angleDelta, yawTo } from '../../src/shared/math';
import { runBundled } from '../bundled/run';
import type { FightJob, FightReport } from '../bundled/fight';
import type { ContactJob } from '../bundled/contact';

const N: InputFrame = { b: 0, mx: 0, mz: 0 };
const cpuFight = (f: [number, number], seed: number, each: (s: MatchState, ev: SimEvent[], prev: MatchState) => void, maxTicks = 90000, clone = false): MatchState => {
  const s = createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)];
  while (s.phase !== MatchPhase.Over && s.tick < maxTicks) { const p = clone ? cloneState(s) : s, ev: SimEvent[] = []; stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], (e) => ev.push(e)); each(s, ev, p); }
  return s;
};

describe('input, combat and what the player meant', () => {
  const thrown = (script: (t: number) => InputFrame): number => {
    const s = createMatch({ seed: 2, weightClass: 0, fighters: [0, 1], rounds: 1, roundSeconds: 60 }); s.fighters[0].z = -0.8; s.fighters[1].z = 0.8; let id = 0;
    for (let t = 0; t < 40; t++) stepMatch(s, [script(t), N], (e) => { if (e.type === 'strike' && e.who === 0) id = e.strike; });
    return id;
  };
  it('a jab thrown out of a dash is a jab; the spin needs Technique and Commit together, and forgives a finger that is late', () => {
    expect(thrown((t) => (t === 0 ? { b: Btn.Burst, mx: 127, mz: 0 } : t === 6 ? { b: Btn.LeadPunch, mx: 127, mz: 0 } : { b: 0, mx: 127, mz: 0 }))).toBe(StrikeId.Jab);
    expect(thrown((t) => (t === 0 ? { b: Btn.Burst, mx: 127, mz: 0 } : t === 3 ? { b: Btn.RearPunch, mx: 0, mz: 0 } : N))).toBe(StrikeId.Cross);
    const both = Btn.Mod | Btn.Power, press = (b: number, from: number, first = 0): number => thrown((t) => ({ b: (t < 6 ? b : 0) | (t >= from && t < 8 ? both : t < from ? first : 0), mx: 0, mz: 0 }));
    for (const late of [0, 1, 3]) for (const first of [0, Btn.Mod, Btn.Power]) { expect([StrikeId.SpinningBackfist, StrikeId.SpinningElbow]).toContain(press(Btn.LeadPunch, late, first)); expect(press(Btn.RearPunch, late, first)).toBe(StrikeId.SupermanPunch); expect(press(Btn.LeadKick, late, first)).toBe(StrikeId.FlyingKnee); expect(press(Btn.RearKick, late, first)).toBe(StrikeId.SpinningHeelKick); }
    expect(press(Btn.RearKick | Btn.Body, 0)).toBe(StrikeId.SpinningBackKick); expect(press(Btn.LeadPunch, 12)).toBe(StrikeId.Jab);
  });
});

describe('referee and cameras', () => {
  it('watches from the diagonals: each player sees the fight from the opposite side, and he blocks neither', () => {
    let standing = 0, inLens = 0;
    for (const [f, seed] of [[[0, 1], 3], [[4, 5], 4], [[2, 6 - 4 + 1], 5]] as [[number, number], number][]) cpuFight(f, seed, (s) => {
      const [a, b] = s.fighters; if (s.phase !== MatchPhase.Fighting || s.grapple.pos || a.mode !== Mode.Standing || b.mode !== Mode.Standing || s.rules.stopIn > 0) return;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, off = Math.abs(angleDelta(yawTo(a.x, a.z, b.x, b.z), yawTo(mx, mz, s.ref.x, s.ref.z))), d = Math.hypot(s.ref.x - mx, s.ref.z - mz);
      // Both broadcast cameras look along the perpendicular to the fighters' line. Within 20 degrees of it and close, he is in a lens.
      standing++; if (Math.abs(off - Math.PI / 2) < 0.35 && d < 3.2) inLens++;
    }, 20000);
    expect(standing).toBeGreaterThan(8000); expect(inLens / standing).toBeLessThan(0.2) // measured 14%, and 61% before he was told about the cameras; the renderer fades him for the rest;
  }, 30000);
});

describe('picture and simulation agree', () => {
  it('when a blow lands, the drawn weapon is at the drawn body, standing, in the clinch and on the floor', async () => {
    const parts = await runBundled<ContactJob, [number[], number[]]>('tests/bundled/contact.ts', [{ fighters: [2, 3], seed: 51, ticks: 16000 }, { fighters: [6, 7], seed: 151, ticks: 16000 }, { fighters: [5, 6], seed: 141, ticks: 16000 }, { fighters: [0, 1], seed: 91, ticks: 16000 }, { fighters: [4, 5], seed: 61, ticks: 16000 }, { fighters: [1, 3], seed: 71, ticks: 16000 }]), air = [parts.flatMap((p) => p[0]), parts.flatMap((p) => p[1])];
    const stat = (v: number[]): { med: number; far: number } => { const o = [...v].sort((x, y) => x - y); return { med: o[o.length >> 1], far: v.filter((x) => x > 0.1).length / v.length }; }, up = stat(air[0]), held = stat(air[1]);
    expect(air[0].length).toBeGreaterThan(100); expect(air[1].length).toBeGreaterThan(60);
    // Measured at integration: standing 2.6 cm median and 7% beyond 10 cm; clinch and ground -0.4 cm and 12%. Before: 3.5 / 17% and 10.6 / 52%.
    expect(up.med).toBeLessThan(0.05); expect(up.far).toBeLessThan(0.14); expect(held.med).toBeLessThan(0.05); expect(held.far).toBeLessThan(0.2);
  }, 900000);
});

describe('whole fights', () => {
  it('CPU fights across the roster use the whole game, always end, and are stopped by the referee as well as by knockout', async () => {
    // Every pairing of every class. The rarest ending, a submission, comes in 8 to 16 fights of 100 and a referee's stoppage in about 15: 24 fights were few enough to miss one of them now and then, 60 are not.
    const jobs: FightJob[] = []; for (let w = 0; w < 5; w++) { const ids = fightersIn(w); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) jobs.push({ fighters: [ids[i], ids[j]], seed: 700 + w * 100 + i * 10 + j }); }
    const all = await runBundled<FightJob, FightReport>('tests/bundled/fight.ts', jobs), fights = all.length, set = (k: 'strikes' | 'positions' | 'subs' | 'results'): Set<number> => new Set(all.flatMap((r) => r[k]));
    const strikes = set('strikes'), pos = set('positions'), subs = set('subs'), results = set('results'), fin = new Map<number, number>(), longestClinch = Math.max(...all.map((r) => r.longestClinch));
    all.forEach((r, i) => { expect(r.phase, `${jobs[i].fighters}`).toBe(MatchPhase.Over); expect(r.finite, `${jobs[i].fighters}`).toBe(true); fin.set(r.finish, (fin.get(r.finish) ?? 0) + 1); });
    const n = (k: Finish): number => fin.get(k) ?? 0, dec = n(Finish.UnanimousDecision) + n(Finish.SplitDecision) + n(Finish.MajorityDecision) + n(Finish.Draw);
    expect(strikes.size).toBeGreaterThanOrEqual(36); expect(pos.size).toBeGreaterThanOrEqual(20); expect(subs.size).toBeGreaterThanOrEqual(8);
    for (const r of [HitResult.Clean, HitResult.Partial, HitResult.Blocked, HitResult.Checked, HitResult.Parried, HitResult.Caught, HitResult.Slipped]) expect(results.has(r), HitResult[r]).toBe(true);
    expect(n(Finish.KO)).toBeGreaterThan(0); expect(n(Finish.TKO)).toBeGreaterThan(0); expect(n(Finish.Submission)).toBeGreaterThan(0); expect(dec).toBeGreaterThan(fights * 0.13); expect(dec).toBeLessThan(fights * 0.7);
    // The referee breaks a clinch that goes nowhere (48 s on the fence), plus the time a move in progress is allowed to finish.
    expect(longestClinch).toBeLessThan(60 * 60);
  }, 120000);

  it('no fighter is a walkover or unbeatable when the CPU plays both corners', async () => {
    for (const wc of [0, 1]) {
      const ids = fightersIn(wc), wins = ids.map(() => 0), played = ids.map(() => 0), pairs: [number, number][] = [], jobs: FightJob[] = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) for (let k = 0; k < 15; k++) { pairs.push([i, j]); jobs.push({ fighters: [ids[i], ids[j]], seed: 9000 + wc * 1000 + k * 97 + i * 13 + j }); }
      (await runBundled<FightJob, FightReport>('tests/bundled/fight.ts', jobs)).forEach((r, n) => { const [i, j] = pairs[n]; played[i]++; played[j]++; if (r.winner === 0) wins[i]++; else if (r.winner === 1) wins[j]++; else { wins[i] += 0.5; wins[j] += 0.5; } });
      // 90 fights each: one standard error is about 5 points. With 36 a man who wins 58 of 100 was now and then a "walkover".
      ids.forEach((id, i) => { const r = wins[i] / played[i]; expect(r, ROSTER[id].last).toBeGreaterThan(0.22); expect(r, ROSTER[id].last).toBeLessThan(0.86); });
    }
  }, 400000);

  it('a man knocked down by a body shot is given his four seconds, and the CPU uses them', () => {
    // The jiu-jitsu specialist's CPU likes to stay on its back. From a body-shot knockdown that used to lose him the fight.
    const s = createMatch({ seed: 9, weightClass: 0, fighters: [3, 0], rounds: 1, roundSeconds: 120 }), cpu = createCpu(0, 2, 5), f = s.fighters[0];
    for (let t = 0; t < 30; t++) stepMatch(s, [N, N]);
    f.mode = Mode.KnockedDown; f.modeT = 0; f.downT = 150; f.react.region = 1; f.react.t = 0; f.action.kind = ActionKind.None; s.fighters[1].x = 3; s.fighters[1].z = 3;
    for (let t = 0; t < 400 && s.finish === 0 && f.mode !== Mode.Standing; t++) stepMatch(s, [cpu.think(s), N]);
    expect(s.finish).toBe(Finish.None); expect(f.mode).toBe(Mode.Standing);
  });
});
