/**
 * How well is a shot defended by somebody who presses Disengage once, so many ticks after he could first see it?
 *   npx tsx tools/probe/sprawl.ts [--n 60] [--single] [--jab]      --jab: the shot comes behind a punch
 * Columns: ticks from the first movement of the shot to the press. % of shots that never got to the hips.
 */
import { createMatch, stepMatch } from '../../src/sim'; import { Btn } from '../../src/shared/input'; import { MatchPhase, Move, Pos } from '../../src/shared/ids'; import { ROSTER, fightersIn } from '../../src/data/roster';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '60');
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const))), idle = { b: 0, mx: 0, mz: 0 };
const T = [-20, 0, 4, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 999];
function one(at: number, his: number, mine: number, k: number): boolean {
  const [x, y] = PAIRS[(k * 7) % PAIRS.length], s = createMatch({ seed: k * 131 + 7, weightClass: ROSTER[x].weightClass, fighters: [x, y], rounds: 3, roundSeconds: 300 }); s.phase = MatchPhase.Fighting; const [p, q] = s.fighters; p.mode = q.mode = 0; p.x = q.x = 0; p.z = -0.62; q.z = 0.62; p.yaw = 0; q.yaw = Math.PI;
  const start = 40; let stuffed = false, got = false;
  for (let t = 0; t < 220 && !stuffed && !got; t++) {
    p.stamina = his; q.stamina = mine; const shot = t === start ? { b: Btn.Grapple | Btn.Body | (a.includes('--single') ? Btn.Mod : 0), mx: 127, mz: 0 } : a.includes('--jab') && t === start - 16 ? { b: Btn.LeadPunch, mx: 60, mz: 0 } : idle;
    stepMatch(s, [shot, t === start + at ? { b: Btn.Disengage, mx: 0, mz: 0 } : idle], (e) => { if (e.type === 'grapple' && e.move === Move.SprawlDefend && e.outcome === 'success') stuffed = true; });
    if (s.grapple.pos && s.grapple.move === 0 && t > start) { if (s.grapple.pos === Pos.SprawlPos) stuffed = true; else got = true; }
  }
  return stuffed;
}
console.log(' '.repeat(34) + T.map((t) => (t === 999 ? 'never' : String(t)).padStart(6)).join(''));
for (const [n, his, mine] of [['both fresh', 1, 1], ['shooter half empty', 0.5, 1], ['shooter tired', 0.25, 1], ['both half empty', 0.5, 0.5], ['defender half empty', 1, 0.5], ['defender tired', 1, 0.25], ['both tired', 0.25, 0.25]] as const) console.log(n.padEnd(34) + T.map((t) => { let w = 0; for (let k = 0; k < N; k++) if (one(t, his, mine, k)) w++; return String(Math.round((100 * w) / N)).padStart(6); }).join(''));
