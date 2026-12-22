/**
 * Can one trick win fights? Adversarial scripted players against the CPU, and the CPU's own ladder of levels.
 *   npx tsx tools/probe/duel.ts [--level 2] [--n 3] [--only name]     each exploit, all pairings, both corners
 *   npx tsx tools/probe/duel.ts --ladder [--n 4]                       each level against the one below it
 * The exploits react 13 ticks late, like a sharp human; --delay 0 makes them superhuman.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { Finish, MatchPhase } from '../../src/shared/ids';
import type { InputFrame } from '../../src/shared/input';
import type { MatchState } from '../../src/shared/state';
import { EXPLOITS, eyes } from './exploits';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '3'), seed0 = +opt('seed', '0');
export type Player = (s: MatchState, me: number) => InputFrame;
export const cpu = (level: number, seed: number): Player => { let c: ReturnType<typeof createCpu> | null = null; return (s, me) => (c ??= createCpu(me as 0 | 1, level as Level, seed)).think(s); };
export function play(f: [number, number], p: [Player, Player], seed: number): MatchState {
  const s = createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300 });
  while (s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Decision && s.phase !== MatchPhase.Stopped) stepMatch(s, [p[0](s, 0), p[1](s, 1)]);
  while (!s.finish && s.phase !== MatchPhase.Over) stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: 0, mx: 0, mz: 0 }]);
  return s;
}
eyes.delay = +opt('delay', '13');
const pct = (x: number, n: number): string => `${Math.round((100 * x) / Math.max(1, n))}%`.padStart(4);
function series(name: string, mine: (def: number, seed: number) => Player, his: (seed: number) => Player): void {
  let w = 0, fin = 0, lostEarly = 0, n = 0, mins = 0, thrown = 0, landed = 0, taken = 0; const by: Record<string, number[]> = {};
  for (const wc of [0, 1]) for (const x of fightersIn(wc)) for (const y of fightersIn(wc)) if (x !== y || a.includes('--ladder')) for (let k = 0; k < N; k++) {
    const seed = (seed0 * 1000 + k) * 7919 + x * 131 + y * 17 + 3, flip = k & 1, A = mine(x, seed), B = his(seed + 9), s = play(flip ? [y, x] : [x, y], flip ? [B, A] : [A, B], seed), won = s.winner === (flip ? 1 : 0), me = s.fighters[flip];
    n++; if (won) w++; const stop = s.finish <= Finish.CornerStoppage; if (stop) won ? fin++ : lostEarly++; mins += ((s.round - 1) * 18000 + 18000 - s.clock) / 3600; thrown += me.stats.thrown; landed += me.stats.sigLanded; taken += s.fighters[1 - flip].stats.sigLanded; (by[ROSTER[x].last] ??= [0, 0])[won ? 0 : 1]++;
  }
  console.log(`${name.padEnd(18)} wins ${pct(w, n)}  by stoppage ${pct(fin, n)}  stopped ${pct(lostEarly, n)}  avg ${(mins / n).toFixed(1)} min  thrown/min ${(thrown / mins).toFixed(1).padStart(5)}  landed ${(landed / mins).toFixed(1)} taken ${(taken / mins).toFixed(1)}   ${Object.entries(by).map(([k, v]) => `${k.slice(0, 5)} ${pct(v[0], v[0] + v[1]).trim()}`).join(' ')}`);
}
if (process.argv[1]?.endsWith('duel.ts')) {
  if (a.includes('--ladder')) for (const [hi, lo] of [[1, 0], [2, 1], [3, 2], [2, 0], [3, 1], [3, 0]]) series(`level ${hi} v ${lo}`, (_, seed) => cpu(hi, seed), (seed) => cpu(lo, seed));
  else { const lv = +opt('level', '2'), only = opt('only', '').split(',').filter(Boolean); console.log(`exploits against CPU level ${lv}`); for (const [name, make] of Object.entries(EXPLOITS)) if (!only.length || only.includes(name)) series(name, () => make(), (seed) => cpu(lv, seed)); }
}
