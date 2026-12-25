/**
 * What happens on the canvas, counted. CPU against CPU, or a simple habit against a CPU, from given positions for a while.
 *   npx tsx tools/ground-lab.ts [rounds of the list] [level a] [level b] [habit of a: cpu | mash | press | push | hold | rest]
 */
import { createMatch, stepMatch } from '../src/sim';
import { createCpu } from '../src/sim/ai';
import type { SimEvent } from '../src/shared/state';
import type { InputFrame } from '../src/shared/input';
import { Btn } from '../src/shared/input';
import { Move, Pos } from '../src/shared/ids';
import { POSITIONS, placeInPosition } from '../src/sim/grapple';
import { PROS, ROSTER, fightersIn } from '../src/data/roster';
const N = Number(process.argv[2] ?? 3), LA = Number(process.argv[3] ?? 3), LB = Number(process.argv[4] ?? LA), HABIT = process.argv[5] ?? 'cpu', LONG = 60 * 45;
const FROM = [Pos.FullGuard, Pos.HalfGuard, Pos.SideControl, Pos.Mount, Pos.Turtle, Pos.BackControl, Pos.ClosedGuard, Pos.ButterflyGuard];
const c = { secs: 0, start: 0, ok: 0, fail: 0, change: 0, counter: 0, up: 0, sub: 0, tap: 0, landed: 0, ko: 0, still: 0, aTop: 0, aBetter: 0, stam: 0, runs: 0, reversal: 0 }, time: Record<string, number> = {}, by: Record<string, [number, number]> = {}, first: number[] = [];
for (let r = 0; r < N; r++) for (const [n, pos] of FROM.entries()) for (const top of [0, 1]) {
  const k = r * 16 + n * 2 + top, a = k % PROS, l = fightersIn(ROSTER[a].weightClass).filter((x) => x !== a), seed = 900 + k * 37, s = createMatch({ seed, weightClass: ROSTER[a].weightClass, fighters: [a, l[k % l.length]], rounds: 1, roundSeconds: 300 });
  let g0 = 0; while (s.phase !== 1 && g0++ < 4000) stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: 0, mx: 0, mz: 0 }], () => {}); placeInPosition(s, pos, top);
  const A = createCpu(0, LA as 3, seed), B = createCpu(1, LB as 3, seed + 1); let x = seed; const rnd = (): number => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) / 16777216; }; let hold: InputFrame = { b: 0, mx: 0, mz: 0 }, idle = 0, got = false; c.runs++;
  const habit = (t: number): InputFrame => { const d = [[127, 0], [-127, 0], [0, 127], [0, -127]]; if (HABIT === 'mash') { if (t % 5 === 0) { const q = d[Math.floor(rnd() * 4)]; hold = { b: t % 10 ? 0 : [Btn.Grapple, Btn.RearPunch, Btn.Grapple, Btn.Sub][Math.floor(rnd() * 4)], mx: q[0], mz: q[1] }; } return hold; }
    if (HABIT === 'press') { const q = d[Math.floor(t / 60) % 4]; return { b: t % 60 === 0 ? Btn.Grapple : 0, mx: q[0], mz: q[1] }; } if (HABIT === 'push') { const q = d[Math.floor(t / 80) % 4]; return { b: t % 80 === 40 ? Btn.Grapple : 0, mx: q[0], mz: q[1] }; } if (HABIT === 'hold') return { b: t % 30 === 0 ? Btn.Grapple : 0, mx: 127, mz: 0 }; return { b: 0, mx: 0, mz: 0 }; };
  for (let t = 0; t < LONG && s.phase === 1 && s.grapple.pos !== 0; t++) {
    const g = s.grapple, p = POSITIONS[g.pos]; if (!p.standing) { c.secs += 1 / 60; time[p.name] = (time[p.name] ?? 0) + 1; if (g.top === 0) c.aTop += 1 / 60; if (!p.neutral) c.aBetter += (g.top === 0 ? 1 : -1) * p.dominance / 60; if (!g.move && !g.sub.id && s.fighters.every((f) => !f.action.kind)) idle++; }
    const was = g.move, mover = g.mover, top0 = g.top; stepMatch(s, [HABIT === 'cpu' ? A.think(s) : habit(t), B.think(s)], (e: SimEvent) => {
      if (e.type === 'strike' || e.type === 'contact') { if (e.type === 'contact') c.landed++; }
      if (e.type === 'sub') { if (e.outcome === 'attempt') c.sub++; if (e.outcome === 'finish') c.tap++; }
      if (e.type === 'grapple' && !(POSITIONS[e.from]?.standing)) { const w = (by[`${POSITIONS[e.from].name}: ${Move[e.move]}`] ??= [0, 0]); if (e.outcome === 'start') { c.start++; w[0]++; if (was && mover === e.who) c.change++; else if (was) c.counter++; } if (e.outcome === 'success') { c.ok++; w[1]++; if (g.pos === 0 || POSITIONS[g.pos].standing) { c.up++; if (!got) { got = true; first.push(t / 60); } } else if (g.top !== top0) c.reversal++; } if (e.outcome === 'fail') c.fail++; }
    });
  }
  c.still += idle / 60; c.stam += s.fighters[0].stamina + s.fighters[1].stamina; if (s.phase === 5 && s.finish < 6) c.ko++;
}
const m = c.secs / 60, f = (v: number): string => (v / m).toFixed(1); first.sort((a, b) => a - b);
console.log(`levels ${LA}/${LB} ${HABIT}: ${m.toFixed(1)} min on the canvas. Per minute: moves ${f(c.start)} (work ${Math.round((100 * c.ok) / c.start)}%), gone over ${f(c.change)}, countered ${f(c.counter)}, reversals ${f(c.reversal)}, back to the feet ${f(c.up)}, holds ${f(c.sub)} taps ${f(c.tap)}, blows ${f(c.landed)}; nothing going on ${Math.round((100 * c.still) / c.secs)}%; a on top ${Math.round((100 * c.aTop) / c.secs)}%, a's place ${(c.aBetter / c.secs).toFixed(2)}; stamina left ${(c.stam / 2 / c.runs).toFixed(2)}; stopped ${c.ko}/${c.runs}; first way up ${first.length}/${c.runs}, median ${first[first.length >> 1]?.toFixed(0)} s`);
if (process.argv[6]) { console.log(Object.entries(time).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / 60 / c.secs * 100)}%`).join(', ')); for (const [k, v] of Object.entries(by).sort()) console.log(`  ${k.padEnd(44)} ${v[0]}  ${Math.round((100 * v[1]) / Math.max(1, v[0]))}%`); }
