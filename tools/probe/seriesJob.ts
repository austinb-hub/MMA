/** Ten fights in a row by one scripted person against a computer that remembers him, for tools/probe/series.ts. */
import { ROSTER } from '../../src/data/roster';
import { MatchPhase } from '../../src/shared/ids';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Learned, type Level } from '../../src/sim/ai';
import { HABITS, HANDS, person } from './players';
export interface SeriesJob { habit: string; /** what he does from fight six on; the same when empty */ then: string; hand: string; level: number; me: number; cpu: number; seed: number; fights: number; remember: boolean }
export function run(j: SeriesJob): number[] {
  const won: number[] = []; let learned: Learned | null = null;
  for (let k = 0; k < j.fights; k++) {
    const seed = j.seed + k * 7919, s = createMatch({ seed, weightClass: ROSTER[j.me].weightClass, fighters: [j.me, j.cpu], rounds: 3, roundSeconds: 120 }), man = person(HABITS[k >= 5 && j.then ? j.then : j.habit], HANDS[j.hand], seed * 7 + 1), cpu = createCpu(1, j.level as Level, seed * 5 + 2, learned);
    while (s.phase !== MatchPhase.Over) stepMatch(s, [man(s, 0), cpu.think(s)]);
    won.push(s.winner === 0 ? 1 : s.winner < 0 ? 0.5 : 0); if (j.remember) learned = JSON.parse(JSON.stringify(cpu.remember())) as Learned;
  }
  return won;
}
