/** OWNER: Agent 5. FOUNDATION STUB: clock only. Replace with full rules, referee, scoring, stoppages. */
import type { InputFrame } from '../../shared/input';
import type { Emit, MatchState } from '../../shared/state';
import { JUDGES, MAX_ROUNDS } from '../../shared/state';
import { MatchPhase } from '../../shared/ids';
import { TICK_RATE } from '../../shared/constants';
import type { MatchConfig } from '../index';

export function createMatchFields(c: MatchConfig): Omit<MatchState, 'fighters' | 'grapple'> {
  return {
    tick: 0, rng: c.seed >>> 0, phase: MatchPhase.Fighting, phaseT: 0, round: 1, rounds: c.rounds,
    clock: c.roundSeconds * TICK_RATE, weightClass: c.weightClass,
    ref: { x: 0, z: -2.2, yaw: 0, signal: 0, t: 0 },
    finish: 0, finishStrike: 0, finishSub: 0, winner: -1,
    scoreA: new Array(JUDGES * MAX_ROUNDS).fill(0), scoreB: new Array(JUDGES * MAX_ROUNDS).fill(0),
    intelligentDefense: 0, readyMask: 0,
  };
}
export function stepRules(s: MatchState, _in: readonly [InputFrame, InputFrame], emit: Emit): void {
  s.phaseT++;
  if (s.phase === MatchPhase.Fighting && s.clock > 0 && --s.clock === 0) emit({ type: 'bell', tick: s.tick, kind: 'end' });
}
