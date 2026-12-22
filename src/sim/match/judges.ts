/**
 * Three judges, one set of criteria, slightly different eyes.
 * Effective striking and grappling decide a round. Aggression is looked at only if that is level, and
 * cage control only if aggression is level too.
 */
import type { MatchState } from '../../shared/state';
import { JUDGES, MAX_ROUNDS } from '../../shared/state';
import { Finish } from '../../shared/ids';
import { TICK_RATE } from '../../shared/constants';
import { rand } from '../../shared/rng';

/** Stats copied at the start of each round, so a round is judged on its own. */
const MARKED = ['damage', 'knockdowns', 'sigLanded', 'tdLanded', 'subAttempts', 'controlTicks', 'aggression', 'thrown', 'landed', 'tdAttempts', 'headLanded', 'bodyLanded', 'legLanded'] as const;
type Marked = (typeof MARKED)[number];
export const MARKS = MARKED.length;

export function markRound(s: MatchState): void {
  const r = s.rules;
  for (let i = 0; i < 2; i++) {
    MARKED.forEach((k, m) => { r.mark[i * MARKS + m] = s.fighters[i].stats[k]; });
    r.hurtTicks[i] = 0; r.subThreat[i] = 0;
  }
}
/** What fighter `i` has done since the round began. */
export function roundWork(s: MatchState, i: number): Record<Marked, number> {
  return Object.fromEntries(MARKED.map((k, m) => [k, s.fighters[i].stats[k] - s.rules.mark[i * MARKS + m]])) as Record<Marked, number>;
}

interface Eyes { damage: number; volume: number; grappling: number }
export const JUDGE_EYES: readonly Eyes[] = [
  { damage: 1, volume: 1, grappling: 1 },
  { damage: 1.12, volume: 0.85, grappling: 0.8 },
  { damage: 0.92, volume: 1.1, grappling: 1.25 },
];

/** Impact in "clean cross" units: the one number that decides a round. */
export function effective(s: MatchState, i: number, eyes: Eyes = JUDGE_EYES[0]): number {
  const w = roundWork(s, i), hurtThem = s.rules.hurtTicks[1 - i] / TICK_RATE;
  return eyes.damage * (w.damage + 5 * w.knockdowns + 0.5 * Math.min(hurtThem, 12))
    + eyes.volume * 0.12 * w.sigLanded
    + eyes.grappling * (0.9 * w.tdLanded + 0.35 * w.subAttempts + 0.9 * s.rules.subThreat[i] + 0.012 * (w.controlTicks / TICK_RATE));
}

/** Points for [blue, red] from one judge. */
export function scoreRound(s: MatchState, eyes: Eyes, noise: number): [number, number] {
  const a = effective(s, 0, eyes), b = effective(s, 1, eyes), total = a + b;
  const wa = roundWork(s, 0), wb = roundWork(s, 1);
  if (total < 0.25 && wa.aggression === wb.aggression && wa.controlTicks === wb.controlTicks) return [10, 10];
  // Judges miss things. The doubt shrinks as a round gets clearer.
  let margin = a - b + noise * (0.35 + 0.05 * total);
  if (Math.abs(margin) < 0.45) {
    margin = wa.aggression - wb.aggression;
    if (Math.abs(margin) < 0.08 * (wa.aggression + wb.aggression)) margin = wa.controlTicks - wb.controlTicks || noise;
  }
  const lead = margin >= 0 ? 0 : 1, hi = Math.max(a, b), lo = Math.min(a, b);
  const kd = lead === 0 ? wa.knockdowns - wb.knockdowns : wb.knockdowns - wa.knockdowns;
  // 10-8 wants impact AND dominance: a big share of a busy round, or a knockdown on top of clearly winning it.
  const share = hi / (total + 0.01), gap = hi - lo;
  let loser = 9;
  if ((gap > 11 && share > 0.72) || (kd >= 1 && gap > 9 && share > 0.66) || (kd >= 2 && gap > 9)) loser = 8;
  if (gap > 34 && share > 0.86 && kd >= 2) loser = 7;
  return lead === 0 ? [10, loser] : [loser, 10];
}

export function judgeRound(s: MatchState): void {
  for (let j = 0; j < JUDGES; j++) {
    const [a, b] = scoreRound(s, JUDGE_EYES[j], rand(s) * 2 - 1);
    s.scoreA[j * MAX_ROUNDS + s.round - 1] = a;
    s.scoreB[j * MAX_ROUNDS + s.round - 1] = b;
  }
}
export function totals(s: MatchState): [number, number][] {
  const out: [number, number][] = [];
  for (let j = 0; j < JUDGES; j++) {
    let a = 0, b = 0;
    for (let r = 0; r < MAX_ROUNDS; r++) { a += s.scoreA[j * MAX_ROUNDS + r]; b += s.scoreB[j * MAX_ROUNDS + r]; }
    out.push([a, b]);
  }
  return out;
}
export function decide(cards: [number, number][]): { finish: Finish; winner: number } {
  let a = 0, b = 0;
  for (const [x, y] of cards) { if (x > y) a++; else if (y > x) b++; }
  const winner = a > b && a >= 2 ? 0 : b > a && b >= 2 ? 1 : -1;
  if (winner < 0) return { finish: Finish.Draw, winner };
  const loserCards = winner === 0 ? b : a, wins = winner === 0 ? a : b;
  return { winner, finish: wins === JUDGES ? Finish.UnanimousDecision : loserCards > 0 ? Finish.SplitDecision : Finish.MajorityDecision };
}
