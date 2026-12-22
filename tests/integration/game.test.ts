/**
 * Cross-system behaviour: things no single folder owns. The simulation with the CPU, the rules and the animation all
 * running, as a fight really runs. Each test names the seam it guards.
 */
import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { STRIKES } from '../../src/sim/combat';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Finish, HitResult, Limb, MatchPhase, Mode, Pos, StrikeId } from '../../src/shared/ids';
import { Btn, type InputFrame } from '../../src/shared/input';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { angleDelta, yawTo } from '../../src/shared/math';
import { MatchAnim } from '../../src/render/anim/match';
import { PAIR_SPECS, SPECS } from '../../src/render/anim/strikeSpecs';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { v3 } from '../../src/render/core/q';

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
  it('a jab thrown out of a dash is a jab; the spin needs Burst held as the punch is pressed', () => {
    expect(thrown((t) => (t === 0 ? { b: Btn.Burst, mx: 127, mz: 0 } : t === 6 ? { b: Btn.LeadPunch, mx: 127, mz: 0 } : { b: 0, mx: 127, mz: 0 }))).toBe(StrikeId.Jab);
    expect(thrown((t) => (t === 0 ? { b: Btn.Burst, mx: 127, mz: 0 } : t === 3 ? { b: Btn.RearPunch, mx: 0, mz: 0 } : N))).toBe(StrikeId.Cross);
    expect([StrikeId.SpinningBackfist, StrikeId.SpinningElbow]).toContain(thrown((t) => (t === 0 ? { b: Btn.Burst | Btn.LeadPunch, mx: 0, mz: 0 } : N)));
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
  });
});

describe('picture and simulation agree', () => {
  it('when a blow lands, the drawn weapon is at the drawn body, standing, in the clinch and on the floor', () => {
    const tip = v3(), air: number[][] = [[], []], clips = nodeClips();
    const segPt = (p: ArrayLike<number>, a: ArrayLike<number>, b: ArrayLike<number>): number => { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2], t = l > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l)) : 0; return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); };
    for (const [f, seed] of [[[2, 3], 51], [[6, 7], 151], [[5, 6], 141]] as [[number, number], number][]) {
      const an = new MatchAnim([nodeRig(f[0]), nodeRig(f[1])], f, clips);
      cpuFight(f, seed, (s, ev, p) => {
        an.update(p, s, 1, 1 / 60);
        for (const e of ev) {
          if (e.type !== 'contact' || e.result === HitResult.Slipped || e.result === HitResult.Miss) continue;
          const sp = (s.grapple.pos ? PAIR_SPECS[e.strike as StrikeId] : undefined) ?? SPECS[e.strike as StrikeId]; if (!sp) continue;
          const sd = STRIKES[e.strike], lead = s.fighters[e.who].stance === 0 ? 0 : 1, rear = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg; an.f[e.who].tip(tip, sp, rear ? 1 - lead : lead);
          const caps = an.f[e.victim].solver.caps; caps.update(); let d = 9; for (const c of caps.all) d = Math.min(d, segPt(tip, c.a, c.b) - c.r); air[s.grapple.pos ? 1 : 0].push(d);
        }
      }, 22000, true);
    }
    const stat = (v: number[]): { med: number; far: number } => { const o = [...v].sort((x, y) => x - y); return { med: o[o.length >> 1], far: v.filter((x) => x > 0.1).length / v.length }; }, up = stat(air[0]), held = stat(air[1]);
    expect(air[0].length).toBeGreaterThan(100); expect(air[1].length).toBeGreaterThan(60);
    // Measured at integration: standing 2.6 cm median and 7% beyond 10 cm; clinch and ground -0.4 cm and 12%. Before: 3.5 / 17% and 10.6 / 52%.
    expect(up.med).toBeLessThan(0.05); expect(up.far).toBeLessThan(0.14); expect(held.med).toBeLessThan(0.05); expect(held.far).toBeLessThan(0.2);
  }, 120000);
});

describe('whole fights', () => {
  it('CPU fights across the roster use the whole game, always end, and are stopped by the referee as well as by knockout', () => {
    const strikes = new Set<number>(), pos = new Set<number>(), subs = new Set<number>(), fin = new Map<number, number>(), results = new Set<number>(); let longestClinch = 0, clinch = 0, fights = 0;
    for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) {
      const s = cpuFight([w * 4 + i, w * 4 + j], 700 + w * 100 + i * 10 + j, (m, ev) => {
        if (m.grapple.pos) pos.add(m.grapple.pos); clinch = m.grapple.pos && m.grapple.pos < Pos.DoubleLegShot ? clinch + 1 : 0; longestClinch = Math.max(longestClinch, clinch);
        for (const e of ev) { if (e.type === 'contact') { results.add(e.result); if (e.result === HitResult.Clean) strikes.add(e.strike); } else if (e.type === 'sub' && e.outcome === 'attempt') subs.add(e.sub); }
        for (const f of m.fighters) expect(Number.isFinite(f.x + f.z + f.yaw + f.stamina)).toBe(true);
      });
      expect(s.phase, `${i} v ${j}`).toBe(MatchPhase.Over); fin.set(s.finish, (fin.get(s.finish) ?? 0) + 1); fights++;
    }
    const n = (k: Finish): number => fin.get(k) ?? 0, dec = n(Finish.UnanimousDecision) + n(Finish.SplitDecision) + n(Finish.MajorityDecision) + n(Finish.Draw);
    expect(strikes.size).toBeGreaterThanOrEqual(36); expect(pos.size).toBeGreaterThanOrEqual(20); expect(subs.size).toBeGreaterThanOrEqual(8);
    for (const r of [HitResult.Clean, HitResult.Partial, HitResult.Blocked, HitResult.Checked, HitResult.Parried, HitResult.Caught, HitResult.Slipped]) expect(results.has(r), HitResult[r]).toBe(true);
    expect(n(Finish.KO)).toBeGreaterThan(0); expect(n(Finish.TKO)).toBeGreaterThan(0); expect(n(Finish.Submission)).toBeGreaterThan(0); expect(dec).toBeGreaterThan(fights * 0.2); expect(dec).toBeLessThan(fights * 0.7);
    // The referee breaks a clinch that goes nowhere (48 s on the fence), plus the time a move in progress is allowed to finish.
    expect(longestClinch).toBeLessThan(60 * 60);
  }, 120000);

  it('no fighter is a walkover or unbeatable when the CPU plays both corners', () => {
    for (const wc of [0, 1]) {
      const ids = fightersIn(wc), wins = ids.map(() => 0), played = ids.map(() => 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== j) for (let k = 0; k < 6; k++) {
        const s = cpuFight([ids[i], ids[j]], 9000 + wc * 1000 + k * 97 + i * 13 + j, () => {});
        played[i]++; played[j]++; if (s.winner === 0) wins[i]++; else if (s.winner === 1) wins[j]++; else { wins[i] += 0.5; wins[j] += 0.5; }
      }
      // 36 fights each: one standard error is about 8 points. Measured at integration: every fighter between 40 and 60 over 768 fights a division.
      ids.forEach((id, i) => { const r = wins[i] / played[i]; expect(r, ROSTER[id].last).toBeGreaterThan(0.24); expect(r, ROSTER[id].last).toBeLessThan(0.76); });
    }
  }, 180000);

  it('a man knocked down by a body shot is given his four seconds, and the CPU uses them', () => {
    // The jiu-jitsu specialist's CPU likes to stay on its back. From a body-shot knockdown that used to lose him the fight.
    const s = createMatch({ seed: 9, weightClass: 0, fighters: [3, 0], rounds: 1, roundSeconds: 120 }), cpu = createCpu(0, 2, 5), f = s.fighters[0];
    for (let t = 0; t < 30; t++) stepMatch(s, [N, N]);
    f.mode = Mode.KnockedDown; f.modeT = 0; f.downT = 150; f.react.region = 1; f.react.t = 0; f.action.kind = ActionKind.None; s.fighters[1].x = 3; s.fighters[1].z = 3;
    for (let t = 0; t < 400 && s.finish === 0 && f.mode !== Mode.Standing; t++) stepMatch(s, [cpu.think(s), N]);
    expect(s.finish).toBe(Finish.None); expect(f.mode).toBe(Mode.Standing);
  });
});
