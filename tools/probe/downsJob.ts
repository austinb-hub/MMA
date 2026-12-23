/** One fight of a scripted person against the CPU for tools/probe/downs.ts: every time somebody goes down or out, what he was doing and what hit him. */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { ActionKind, MatchPhase, Phase, StrikeId } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import { HABITS, HANDS, person } from './players';
import type { HabitJob } from './habitsJob';
export interface Down { /** 1: the person went down, 0: the computer */ me: number; min: number; doing: string; by: string; out: number; stun: number; stamina: number; guard: number }
export function run(j: HabitJob): Down[] {
  const w = j.seed & 1, F: [number, number] = w ? [j.cpu, j.me] : [j.me, j.cpu], s = createMatch({ seed: j.seed, weightClass: ROSTER[j.me].weightClass, fighters: F, rounds: j.rounds, roundSeconds: j.secs }), man = person(HABITS[j.habit], HANDS[j.hand], j.seed * 7 + 1), cpu = createCpu((1 - w) as 0 | 1, j.level as Level, j.seed * 5 + 2), out: Down[] = []; let t = 0;
  while (s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Decision && s.phase !== MatchPhase.Stopped) {
    const was = s.fighters.map((f) => ({ a: { ...f.action }, guard: f.guard, stun: f.body.stunTicks, stamina: f.stamina })); let fresh: Down | null = null; if (s.phase === MatchPhase.Fighting) t++;
    stepMatch(s, [w ? cpu.think(s) : man(s, 0), w ? man(s, 1) : cpu.think(s)], (e) => {
      // The blow is told right after the fall it caused.
      if (e.type === 'contact' && fresh) { fresh.by = StrikeId[e.strike]; fresh = null; }
      if (e.type !== 'knockdown') return; const f = was[e.who], a = f.a;
      out.push(fresh = { me: e.who === w ? 1 : 0, min: Math.floor(t / 3600), doing: a.kind === ActionKind.Strike ? `${StrikeId[a.strike]} ${Phase[a.phase]}` : a.kind ? ActionKind[a.kind] : f.guard ? 'guard' : 'nothing', by: 'body, a moment later', out: s.fighters[e.who].mode === 6 ? 1 : 0, stun: f.stun > 0 ? 1 : 0, stamina: f.stamina, guard: f.guard });
    });
  }
  return out;
}
