/** Turns 25 attributes into nine things a fight fan would actually say about someone. */
import type { Attributes, FighterDef } from '../shared/fighter';
import { ROSTER, fightersIn } from '../data/roster';

type Mix = Partial<Record<keyof Attributes, number>>;
export interface Phase { id: string; name: string; hint: string; mix: Mix }
export const PHASES: readonly Phase[] = [
  { id: 'hands', name: 'Hands', hint: 'Speed, power and accuracy of the punches', mix: { handSpeed: 3, handPower: 3, accuracy: 2 } },
  { id: 'kicks', name: 'Kicks', hint: 'Speed and power of the legs', mix: { kickSpeed: 1, kickPower: 1 } },
  { id: 'defence', name: 'Defence', hint: 'Head movement, guard and feet', mix: { headMovement: 1, blocking: 1, footwork: 1 } },
  { id: 'clinch', name: 'Clinch', hint: 'Winning the tie-up', mix: { clinch: 3, strength: 1 } },
  { id: 'wrestling', name: 'Takedowns', hint: 'Putting people on the floor', mix: { takedowns: 3, explosiveness: 1 } },
  { id: 'tdd', name: 'Staying up', hint: 'Takedown defence and getting back up', mix: { takedownDefense: 2, getUps: 1, balance: 1 } },
  { id: 'ground', name: 'Ground', hint: 'Top pressure, guard and ground strikes', mix: { topControl: 2, guardWork: 1, gnp: 1 } },
  { id: 'subs', name: 'Submissions', hint: 'Finding the finish and escaping it', mix: { submissions: 3, submissionDefense: 1 } },
  { id: 'engine', name: 'Engine', hint: 'Cardio and recovery between rounds', mix: { cardio: 3, recovery: 1 } },
  { id: 'chin', name: 'Durability', hint: 'Chin, body and legs', mix: { chin: 2, bodyToughness: 1, legToughness: 1 } },
];
export function score(f: FighterDef, p: Phase): number {
  let sum = 0, w = 0;
  for (const [k, m] of Object.entries(p.mix) as [keyof Attributes, number][]) { sum += f.attr[k] * m; w += m; }
  return sum / w;
}
export interface Rating { phase: Phase; value: number; rank: number; field: number[]; word: string }
/** Where a fighter stands against the rest of the division. */
export function ratings(index: number): Rating[] {
  const f = ROSTER[index], field = fightersIn(f.weightClass);
  return PHASES.map((phase) => {
    const value = score(f, phase), all = field.map((i) => score(ROSTER[i], phase));
    const rank = 1 + all.filter((v) => v > value + 0.01).length;
    const word = value >= 86 ? 'Elite' : value >= 76 ? 'Strong' : value >= 64 ? 'Solid' : value >= 52 ? 'Limited' : 'Weak';
    return { phase, value, rank, field: all, word };
  });
}
