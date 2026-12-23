/**
 * Does the CPU learn? People with one habit each against every level, minute by minute and repetition by repetition.
 *   npx tsx tools/probe/habits.ts [--only lowKick,mixer] [--level 2 | 0,1,2,3] [--hand quick] [--n 8] [--secs 120] [--rounds 3] [--ways] [--each] [--skill 'learn:0.9,defend:0.7'] [--short]
 * landed: clean or partly. right: checked, parried, caught, slipped, blocked, shot stuffed. short: he was not there. hit: he was hit back
 * during it or within 0.75 s. Columns: minute 1, then minute 3 and later. "by repetition" counts his attempts from the first bell.
 */
import { fightersIn } from '../../src/data/roster';
import { runBundled } from '../../tests/bundled/run';
import { DRILLS, HABITS } from './players';
import { StrikeId } from '../../src/shared/ids';
import { Way, type HabitJob, type HabitReport, type Try } from './habitsJob';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const N = +opt('n', '8'), seed0 = +opt('seed', '1'), only = opt('only', ''), names = only ? only.split(',') : [...Object.keys(HABITS), ...Object.keys(DRILLS)], levels = opt('level', '2').split(',').map(Number), hands = opt('hand', 'quick').split(',');
/** Every pairing in every class, in an order that is balanced early. */
const PAIRS = [0, 1, 2, 3, 4].flatMap((w) => fightersIn(w).flatMap((x) => fightersIn(w).filter((y) => y !== x).map((y) => [x, y] as const)));
const jobs: HabitJob[] = [];
for (const hand of hands) for (const level of levels) for (const habit of names) for (let k = 0; k < N; k++) { const [me, cpu] = PAIRS[(k * 7) % PAIRS.length]; jobs.push({ habit, hand, level, me, cpu, seed: seed0 * 1000 + k * 37 + 11, secs: +opt('secs', '120'), rounds: +opt('rounds', '3'), skill: opt('skill', '') }); }
const out = await runBundled<HabitJob, HabitReport>('tools/probe/habitsJob.ts', jobs);
const pc = (x: number, n: number): string => (n ? `${Math.round((100 * x) / n)}` : '-').padStart(3), cnt = (l: Try[], ...w: Way[]): number => l.filter((t) => w.includes(t.way)).length;
const say = (l: Try[]): string => `${pc(cnt(l, Way.Clean, Way.Partial, Way.Taken), l.length)} ${pc(cnt(l, Way.Checked, Way.Parried, Way.Caught, Way.Slipped, Way.Blocked, Way.Stuffed), l.length)} ${pc(cnt(l, Way.Short), l.length)} ${pc(l.filter((t) => t.hit).length, l.length)}`;
let i = 0;
for (const hand of hands) for (const level of levels) {
  console.log(`\nlevel ${level}, ${hand} hand, ${N} fights each        minute 1          minute 3+         | landed at try 1-4 5-10 11-20 21+ | damage given:taken/min  first, later | won  stopped him/her avg min`);
  if (!a.includes('--short')) console.log(`                                       n  land right short hit   n  land right short hit`);
  for (const habit of names) {
    const rs = out.slice(i, i + N); i += N; const t = rs.flatMap((r) => r.tries), one = t.filter((x) => x.min < 1), late = t.filter((x) => x.min >= 2), rep = (lo: number, hi: number): string => { const l = t.filter((x) => x.n >= lo && x.n <= hi); return pc(cnt(l, Way.Clean, Way.Partial, Way.Taken), l.length); };
    if (DRILLS[habit]) { console.log(`${habit.padEnd(14)} on the floor: works in try 1-4 ${rep(0, 3)}%  5-10 ${rep(4, 9)}%  11-24 ${rep(10, 30)}%   (${t.length} tries)`); continue; }
    if (a.includes('--short')) { console.log(`  ${habit.padEnd(10)} ${pc(rs.reduce((x, r) => x + r.won, 0), N)}%  lands ${pc(cnt(one, Way.Clean, Way.Partial, Way.Taken), one.length)} then ${pc(cnt(late, Way.Clean, Way.Partial, Way.Taken), late.length)}  stopped ${rs.filter((r) => r.finish <= 6 && r.won === 1).length}/${rs.filter((r) => r.finish <= 6 && r.won === 0).length}  ${(rs.reduce((x, r) => x + r.mins, 0) / N).toFixed(1)} min`); continue; }
    const sum = (k: 'given' | 'taken', lo: number, hi: number): string => { let x = 0, m = 0; for (const r of rs) for (let q = lo; q < Math.min(hi, r.mins); q++) { x += r[k][q] ?? 0; m += Math.min(1, r.mins - q); } return m ? (x / m).toFixed(1) : '-'; };
    console.log(`${habit.padEnd(14)}               ${String(one.length).padStart(5)}  ${say(one)}  ${String(late.length).padStart(5)}  ${say(late)}  |   ${rep(0, 3)} ${rep(4, 9)} ${rep(10, 19)} ${rep(20, 999)}  | ${sum('given', 0, 1)}:${sum('taken', 0, 1)}  ${sum('given', 2, 99)}:${sum('taken', 2, 99)} | ${pc(rs.reduce((x, r) => x + r.won, 0), N)}%  ${rs.filter((r) => r.finish <= 6 && r.won === 1).length}/${rs.filter((r) => r.finish <= 6 && r.won === 0).length} (KO/TKO ${rs.filter((r) => r.finish <= 2 && r.won === 0).length} sub ${rs.filter((r) => r.finish >= 3 && r.finish <= 4 && r.won === 0).length})  ${(rs.reduce((x, r) => x + r.mins, 0) / N).toFixed(1)}`);
    if (a.includes('--each')) for (const id of [...new Set(t.map((x) => x.id))].sort((x, y) => t.filter((q) => q.id === y).length - t.filter((q) => q.id === x).length).slice(0, 6)) for (const [nm, l] of [['first', one], ['later', late]] as const) { const q = l.filter((x) => x.id === id); console.log(`   ${(id < 0 ? 'shot' : StrikeId[id]).padEnd(14)} ${nm} n ${String(q.length).padStart(4)}  ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => `${Way[w]} ${pc(cnt(q, w), q.length).trim()}`).join('  ')}`); }
    if (a.includes('--ways')) for (const [nm, l] of [['  first', one], ['  later', late]] as const) console.log(`${nm.padEnd(14)} ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((w) => `${Way[w]} ${pc(cnt(l, w), l.length).trim()}`).join('  ')}`);
  }
}
