import { describe, expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, SKILLS, type Level } from '../../src/sim/ai';
import { pressFor } from '../../src/sim/ai/combos';
import { mapStrike } from '../../src/sim/combat';
import { Btn, sanitizeInput, type InputFrame } from '../../src/shared/input';
import { ActionKind, MatchPhase, Phase, StrikeId } from '../../src/shared/ids';
import { cloneState, hashState } from '../../src/shared/stateCodec';
import { ROSTER, fightersIn } from '../../src/data/roster';
import type { MatchState } from '../../src/shared/state';

interface Run { s: MatchState; frames: number; actions: string }
function fight(a: number, b: number, la: Level, lb: Level, seed: number, o: { rounds?: number; secs?: number; each?: (s: MatchState, i: readonly [InputFrame, InputFrame]) => void } = {}): Run {
  const s = createMatch({ seed, weightClass: ROSTER[a].weightClass, fighters: [a, b], rounds: o.rounds ?? 1, roundSeconds: o.secs ?? 120 });
  const A = createCpu(0, la, seed), B = createCpu(1, lb, seed + 1); let frames = 0, h = 0;
  while (s.phase !== MatchPhase.Over && frames < 60 * 1500) {
    const i: [InputFrame, InputFrame] = [A.think(s), B.think(s)];
    o.each?.(s, i); h = (Math.imul(h, 31) + i[0].b * 7 + i[0].mx + i[1].b * 3 + i[1].mz) | 0;
    stepMatch(s, i); frames++;
  }
  return { s, frames, actions: String(h) };
}

describe('CPU opponent', () => {
  it('sends only legal frames, never touches the state, and replays exactly', () => {
    const run = (): [number, string] => {
      const r = fight(2, 3, 2, 2, 5, { each: (s, i) => {
        for (const f of i) expect(sanitizeInput(f)).toEqual({ b: f.b, mx: f.mx, mz: f.mz });
        if (s.tick % 97 === 0) { const c = createCpu(0, 3, 1), before = hashState(s); c.think(s); expect(hashState(s)).toBe(before); }
      } });
      return [hashState(r.s), r.actions];
    };
    expect(run()).toEqual(run());
  });
  it('does not react to something it cannot have seen yet', () => {
    // Two identical worlds, except that in one the opponent starts a head kick now.
    for (const level of [0, 1, 2, 3] as Level[]) {
      const s = createMatch({ seed: 3, weightClass: 0, fighters: [1, 0], rounds: 1, roundSeconds: 300 }), a = createCpu(0, level, 9), b = createCpu(0, level, 9);
      s.fighters[0].z = -0.6; s.fighters[1].z = 0.6;
      for (let t = 0; t < 60; t++) { a.think(s); b.think(s); s.tick++; }
      for (let t = 0; t < SKILLS[level].delay; t++) {
        const kick = cloneState(s), k = kick.fighters[1].action; Object.assign(k, { kind: ActionKind.Strike, strike: StrikeId.RearHeadKick, phase: Phase.Startup, t: t + 1, startup: 24, active: 4, recovery: 34 });
        expect(b.think(kick), `level ${level}, ${t} ticks after`).toEqual(a.think(s)); s.tick++;
      }
    }
  });
  it('can ask for every standing strike in its lists with real buttons', () => {
    for (const [id, d] of [[StrikeId.Jab, 1.1], [StrikeId.LeadElbow, 0.7], [StrikeId.LeadHook, 0.95], [StrikeId.RearHeadKick, 1.2], [StrikeId.CalfKick, 1.45], [StrikeId.RearLowKick, 1.1], [StrikeId.RearKnee, 0.8], [StrikeId.RearTeep, 1.4], [StrikeId.FrontKickHead, 1.3], [StrikeId.RearUppercut, 0.8], [StrikeId.RearBodyHook, 0.8]] as const) {
      const b = pressFor(id, d, false), button = b & (Btn.LeadPunch | Btn.RearPunch | Btn.LeadKick | Btn.RearKick);
      expect(b, StrikeId[id]).toBeGreaterThan(0); expect(mapStrike(button, b & ~button, d, false)).toBe(id);
    }
  });
  it('every fighter at every level gets through a fight', () => {
    for (const wc of [0, 1]) { const f = fightersIn(wc); f.forEach((a, i) => { const r = fight(a, f[(i + 1) % 4], (i % 4) as Level, ((i + 1) % 4) as Level, 40 + i, { secs: 60, rounds: 3 }); expect(r.s.phase).toBe(MatchPhase.Over); expect(r.s.finish).toBeGreaterThan(0); }); }
  }, 60000);
  it('a champion beats a sparring partner with the same body', () => {
    let wins = 0, n = 0;
    for (const f of [0, 1, 2, 3, 4, 5, 6, 7]) for (let k = 0; k < 3; k++) { const flip = k & 1, r = fight(f, f, flip ? 0 : 3, flip ? 3 : 0, 100 + k * 17 + f, { secs: 180, rounds: 3 }); n++; if (r.s.winner === (flip ? 1 : 0)) wins++; }
    expect(wins / n).toBeGreaterThanOrEqual(0.6);
  }, 60000);
  it('fights like the man it is', () => {
    const tally = (me: number, them: number, fights = 4): { kicks: number; punches: number; td: number; subs: number; thrown: number } => {
      const out = { kicks: 0, punches: 0, td: 0, subs: 0, thrown: 0 };
      for (let k = 0; k < fights; k++) { let last = 0; const r = fight(me, them, 2, 2, 7 + k * 31, { secs: 120, rounds: 2, each: (s) => { const a = s.fighters[0].action; const id = a.kind === ActionKind.Strike ? a.strike : 0; if (id && id !== last) { if (id >= StrikeId.LeadTeep && id <= StrikeId.SpinningHeelKick) out.kicks++; else if (id < StrikeId.LeadTeep) out.punches++; } last = id; } }); out.td += r.s.fighters[0].stats.tdAttempts; out.subs += r.s.fighters[0].stats.subAttempts; out.thrown += r.s.fighters[0].stats.thrown; }
      return out;
    };
    const kicker = tally(0, 1), boxer = tally(1, 0), wrestler = tally(2, 0), grappler = tally(3, 0, 12);
    expect(kicker.kicks / (kicker.punches + 1)).toBeGreaterThan(2 * (boxer.kicks / (boxer.punches + 1)));
    expect(wrestler.td).toBeGreaterThan(kicker.td + boxer.td);
    // about one attempt every other short fight, so four fights can pass without any: twelve cannot. The strikers have a third as many fights each.
    expect(grappler.subs).toBeGreaterThan(3 * (kicker.subs + boxer.subs) + 2);
  }, 60000);
});
