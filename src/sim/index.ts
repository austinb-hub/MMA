/**
 * The simulation's only public entry point. Pure: stepMatch(state, inputs) mutates the given state
 * by exactly one tick using nothing but its arguments. Same start + same inputs = same bits.
 */
import type { InputFrame } from '../shared/input';
import type { Emit, MatchState } from '../shared/state';
import { MatchPhase, Mode, WeightClass } from '../shared/ids';
import { createFighterState, stepCombat } from './combat';
import { createGrappleState, stepGrapple } from './grapple';
import { createMatchFields, stepRules } from './match';

export interface MatchConfig {
  seed: number;
  weightClass: WeightClass;
  /** ROSTER indices. fighters[0] is the blue corner, [1] red. */
  fighters: [number, number];
  rounds: number;
  roundSeconds: number;
}
export const DEFAULT_CONFIG: MatchConfig = { seed: 1, weightClass: WeightClass.Lightweight, fighters: [0, 1], rounds: 3, roundSeconds: 300 };

export function createMatch(c: MatchConfig): MatchState {
  return {
    ...createMatchFields(c),
    fighters: [createFighterState(c.fighters[0], 0), createFighterState(c.fighters[1], 1)],
    grapple: createGrappleState(),
  };
}

const noop: Emit = () => {};
/** ORDER IS PART OF THE CONTRACT: rules (clock, ref, phase) -> combat -> grapple. */
export function stepMatch(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit = noop): void {
  s.tick++;
  stepRules(s, inputs, emit);
  if (s.phase === MatchPhase.Fighting || s.phase === MatchPhase.Stopped) {
    if (s.grapple.pos === 0) stepCombat(s, inputs, emit);
    else stepGrapple(s, inputs, emit);
  }
  for (let i = 0; i < 2; i++) s.fighters[i].prevButtons = inputs[i].b;
}
export const isGrappling = (s: MatchState): boolean => s.fighters[0].mode === Mode.Grappling;
