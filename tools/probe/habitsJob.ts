/** One fight (or one drill on the floor) of a scripted person against the CPU for tools/probe/habits.ts. The person is always fighter 0 or 1 by `flip`. */
import { createMatch, stepMatch } from '../../src/sim';
import { SKILLS, createCpu, type Level } from '../../src/sim/ai';
import { placeInPosition } from '../../src/sim/grapple';
import { ActionKind, HitResult, MatchPhase, Mode, Phase } from '../../src/shared/ids';
import { ROSTER } from '../../src/data/roster';
import { DRILLS, HABITS, HANDS, driller, person } from './players';
export interface HabitJob { habit: string; hand: string; level: number; me: number; cpu: number; seed: number; secs: number; rounds: number; /** 'learn:0.9,defend:0.7': this level with other numbers */ skill?: string }
/** How one attempt went. The first seven are HitResult's meanings under names a table can carry. */
export enum Way { Clean, Partial, Blocked, Checked, Parried, Caught, Slipped, Short, Spoiled, Taken, Stuffed }
export interface Try { min: number; n: number; way: Way; /** he was hit cleanly from the start of it to 45 ticks after */ hit: number; id: number }
export interface HabitReport { tries: Try[]; given: number[]; taken: number[]; won: number; finish: number; mins: number; kd: number }
const WAY: Record<number, Way> = { [HitResult.Miss]: Way.Short, [HitResult.Clean]: Way.Clean, [HitResult.Partial]: Way.Partial, [HitResult.Blocked]: Way.Blocked, [HitResult.Checked]: Way.Checked, [HitResult.Parried]: Way.Parried, [HitResult.Caught]: Way.Caught, [HitResult.Slipped]: Way.Slipped };

const OWN = SKILLS.map((k) => ({ ...k }));
export function run(j: HabitJob): HabitReport {
  Object.assign(SKILLS[j.level], OWN[j.level]); for (const kv of (j.skill ?? '').split(',').filter(Boolean)) { const [k, v] = kv.split(':'); if (!(k in OWN[0])) throw new Error(`no skill ${k}`); (SKILLS[j.level] as unknown as Record<string, number>)[k] = Number(v); }
  if (DRILLS[j.habit]) return drill(j);
  const w = j.seed & 1, F: [number, number] = w ? [j.cpu, j.me] : [j.me, j.cpu], s = createMatch({ seed: j.seed, weightClass: ROSTER[j.me].weightClass, fighters: F, rounds: j.rounds, roundSeconds: j.secs });
  const h = HABITS[j.habit], man = person(h, HANDS[j.hand], j.seed * 7 + 1), cpu = createCpu((1 - w) as 0 | 1, j.level as Level, j.seed * 5 + 2), me = s.fighters[w], him = s.fighters[1 - w], is = (b: number): boolean => b < 31 + 1 && (h.is?.(b) ?? true);
  const tries: Try[] = [], given: number[] = [], taken: number[] = []; let open: Try | null = null, until = 0, dg = 0, dt = 0, tick = 0, lastT = -1, kind = 0, shot = 0, tds = 0, watch: Try | null = null;
  while (s.phase !== MatchPhase.Over && s.phase !== MatchPhase.Decision && s.phase !== MatchPhase.Stopped) {
    const m = Math.floor(tick / 3600), i = [w ? cpu.think(s) : man(s, 0), w ? man(s, 1) : cpu.think(s)] as const;
    stepMatch(s, i, (e) => { if (e.type === 'contact' && e.who === 1 - w && (e.result === HitResult.Clean || e.result === HitResult.Partial) && watch && tick <= until) watch.hit = 1; });
    if (s.phase === MatchPhase.Fighting) tick++;
    given[m] = (given[m] ?? 0) + me.stats.damage - dg; taken[m] = (taken[m] ?? 0) + him.stats.damage - dt; dg = me.stats.damage; dt = him.stats.damage;
    const a = me.action;
    if (s.grapple.pos === 0 && a.kind === ActionKind.Strike && a.t < 2 && (lastT !== a.t - 1 || kind !== ActionKind.Strike) && is(a.strike)) { if (open) open = null; open = { min: m, n: tries.length, way: Way.Spoiled, hit: 0, id: a.strike }; tries.push(open); watch = open; until = tick + 200; }
    if (open && a.kind === ActionKind.Strike && a.resolved >= 0) { open.way = WAY[a.resolved]; until = tick + 45; open = null; }
    else if (open && (a.kind !== ActionKind.Strike || me.mode !== Mode.Standing)) { until = tick + 30; if (s.grapple.pos && open.way === Way.Spoiled) open.way = Way.Caught; open = null; }
    lastT = a.kind === ActionKind.Strike ? a.t : -1; kind = a.kind;
    if (me.stats.tdAttempts > shot && s.grapple.mover === w && s.grapple.entry) { tries.push({ min: m, n: tries.length, way: Way.Stuffed, hit: 0, id: -2 }); shot = me.stats.tdAttempts; tds = me.stats.tdLanded; watch = tries[tries.length - 1]; until = tick + 90; } else if (me.stats.tdLanded > tds) { tds = me.stats.tdLanded; const l = tries[tries.length - 1]; if (l?.id === -2) l.way = Way.Taken; } shot = Math.max(shot, me.stats.tdAttempts);
    void Phase;
  }
  while (!s.finish && s.phase !== MatchPhase.Over) stepMatch(s, [{ b: 0, mx: 0, mz: 0 }, { b: 0, mx: 0, mz: 0 }]);
  return { tries, given, taken, won: s.winner === w ? 1 : s.winner < 0 ? 0.5 : 0, finish: s.finish, mins: tick / 3600, kd: me.body.knockdowns - him.body.knockdowns };
}
/** The same position again and again, both fresh: does the CPU stop what it has seen? */
function drill(j: HabitJob): HabitReport {
  const d = DRILLS[j.habit], s = createMatch({ seed: j.seed, weightClass: ROSTER[j.me].weightClass, fighters: [j.me, j.cpu], rounds: 1, roundSeconds: 3000 }), man = driller(d, j.seed * 7 + 1), cpu = createCpu(1, j.level as Level, j.seed * 5 + 2), tries: Try[] = [];
  for (let n = 0, guard = 0; n < 24 && guard < 60 * 900; guard++) {
    const g = s.grapple;
    if (g.t > 900 || !g.pos || g.pos !== d.pos) { s.fighters.forEach((f, k) => { f.mode = Mode.Standing; f.x = 0; f.z = k ? 0.8 : -0.8; f.stamina = f.staminaMax = 1; Object.assign(f.body, { head: 0, body: 0, stun: 0, stunTicks: 0, trauma: 0, wind: 0 }); }); placeInPosition(s, d.pos, d.top ? 0 : 1); s.fighters[0].guard = 0; }
    stepMatch(s, [man(s, 0), cpu.think(s)], (e) => {
      if (e.type === 'grapple' && e.who === 0 && e.outcome !== 'start') { tries.push({ min: 0, n: n++, way: e.outcome === 'success' ? Way.Clean : Way.Stuffed, hit: 0, id: e.move }); }
      if (e.type === 'sub' && e.who === 0 && (e.outcome === 'escaped' || e.outcome === 'finish')) tries.push({ min: 0, n: n++, way: e.outcome === 'finish' ? Way.Clean : e.stage === 1 ? Way.Parried : Way.Stuffed, hit: 0, id: e.sub });
      if (e.type === 'grapple' && e.who === 1 && s.fighters[1].stats.subAttempts) return;
    });
    if (s.phase !== MatchPhase.Fighting) { if (s.phase === MatchPhase.Over || s.phase === MatchPhase.Stopped || s.phase === MatchPhase.Decision) break; }
  }
  return { tries, given: [], taken: [], won: 0, finish: 0, mins: 0, kd: 0 };
}
