/**
 * What happens to somebody who does nothing? Champion to sparring partner against a man who stands there, only covers, only backs off or mashes.
 *   npx tsx tools/probe/idle.ts [--level 3,2,1,0] [--who idle,cover,back,hurt] [--n 40] [--secs 300]
 */
import { createMatch, stepMatch } from '../../src/sim'; import { createCpu, type Level } from '../../src/sim/ai'; import { Btn, type InputFrame } from '../../src/shared/input'; import { Finish, MatchPhase, Mode } from '../../src/shared/ids'; import { ROSTER, fightersIn } from '../../src/data/roster';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '40'), secs = +opt('secs', '300');
const WHO: Record<string, (t: number, s: ReturnType<typeof createMatch>) => InputFrame> = { idle: () => ({ b: 0, mx: 0, mz: 0 }), cover: () => ({ b: Btn.Guard, mx: 0, mz: 0 }), back: () => ({ b: 0, mx: -127, mz: 60 }), up: (_t, s) => ({ b: s.fighters[0].mode === Mode.KnockedDown || s.grapple.pos ? (s.tick % 20 < 3 ? Btn.Disengage : 0) : 0, mx: -127, mz: 0 }) };
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const)));
for (const level of opt('level', '3,2,1,0').split(',').map(Number)) for (const who of opt('who', 'idle,cover').split(',')) {
  const times: number[] = [], how: Record<string, number> = {}; let landed = 0, mins = 0, kd = 0, r1 = 0, most = 0; const runs: number[] = [];
  for (let k = 0; k < N; k++) {
    const [x, y] = PAIRS[(k * 7) % PAIRS.length], s = createMatch({ seed: k * 131 + 9, weightClass: ROSTER[x].weightClass, fighters: [x, y], rounds: 3, roundSeconds: secs }), c = createCpu(1, level as Level, k + 77); let t = 0, live = 0, run = 0, down = 0;
    while (s.phase < MatchPhase.Stopped && s.phase !== MatchPhase.Decision && t++ < 60 * secs * 4) { stepMatch(s, [WHO[who](t, s), c.think(s)], (e) => { if (e.type === 'contact' && e.who === 1 && (e.result === 1 || e.result === 2)) run++; if (e.type === 'knockdown' && e.who === 0) down++; if (e.type === 'strike' && e.who === 0) run = 0; }); if (s.phase === MatchPhase.Fighting) live++; }
    if (s.finish && s.finish < 7) { times.push(live / 60); if (s.round === 1) r1++; runs.push(run); } how[Finish[s.finish] ?? s.finish] = (how[Finish[s.finish] ?? s.finish] ?? 0) + 1; landed += s.fighters[1].stats.landed; mins += live / 3600; kd += down; most = Math.max(most, run);
  }
  times.sort((p, q) => p - q); runs.sort((p, q) => p - q); const q = (l: number[], f: number): string => (l.length ? l[Math.min(l.length - 1, Math.floor(l.length * f))].toFixed(0) : '-');
  console.log(`level ${level} v ${who.padEnd(6)} stopped ${times.length}/${N}, in round one ${r1}; after ${q(times, 0.1)} / ${q(times, 0.5)} / ${q(times, 0.9)} s; landed before it ${q(runs, 0.1)} / ${q(runs, 0.5)} / ${q(runs, 0.9)}; lands ${(landed / mins).toFixed(1)} a minute, knockdowns ${(kd / N).toFixed(1)}; ${Object.entries(how).map(([h, n]) => `${h} ${n}`).join(', ')}`);
}
