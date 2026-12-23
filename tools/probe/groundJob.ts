/** What happens on the floor in one fight, for tools/probe/ground.ts. */
import { ROSTER } from '../../src/data/roster';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Finish, MatchPhase, Mode, Move, Pos, RefSignal, Sub } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { masher } from './masher';
import { HABITS, HANDS, person } from './players';

type Man = (s: MatchState, me: number) => InputFrame;
export interface GroundJob { man: number; cpu: number; who: string; level: number; seed: number; rounds: number; secs: number }
/** One stay on the floor. `top`: who had the top when it began. `how` it ended. Landed and thrown: by whoever was on top at the time, and by the one below. */
export interface Spell { secs: number; top: number; how: string; topLanded: number; topThrown: number; lowLanded: number; lowThrown: number; damage: number }
export interface GroundReport { secs: number; spells: Spell[]; /** [who, move, outcome 0 start 1 success 2 fail] */ moves: [number, number, number][]; /** [who, move, 1 he ended on top on the floor] from the first grab of a shot */ shots: [number, number, number][]; subs: [number, number, number][]; winner: number; finish: number; /** [who, on the floor] */ breaks: [number, number][]; /** he went down or out on his feet, or was rocked: [who, his stamina before, 0 rocked 1 down 2 out] */ hurt: [number, number, number][]; /** seconds spent at each fifth of the tank, both men */ tank: number[] }
/** People on the floor: `masher` hits everything; `normal` picks something from the list on screen, late; `shooter` the same and shoots all night; `taught` shoots and knows the ground as the contender does. */
export const PEOPLE: Record<string, (seed: number) => Man> = {
  masher: (seed) => { const m = masher(seed + 1); return () => m(); },
  normal: (seed) => person(HABITS.mixer, HANDS.normal, seed),
  shooter: (seed) => person(HABITS.shoot, HANDS.normal, seed),
  /** Covers all night and nothing else. */
  shells: () => (s) => ({ b: Btn.Guard | (s.tick % 200 < 60 ? Btn.Body : 0), mx: 0, mz: 0 }),
  taught: (seed) => { const p = person(HABITS.setter, HANDS.expert, seed), c = createCpu(0, 2, seed + 77); return (s, me) => { const floor = c.think(s), up = p(s, me); return s.grapple.pos ? floor : up; }; },
};
const floor = (pos: number): boolean => pos >= Pos.FullGuard;
export function run(j: GroundJob): GroundReport {
  const s = createMatch({ seed: j.seed, weightClass: ROSTER[j.cpu].weightClass, fighters: [j.man, j.cpu], rounds: j.rounds, roundSeconds: j.secs }), c = createCpu(1, j.level as Level, j.seed * 5 + 2), foe = j.who === 'computer' ? createCpu(0, j.level as Level, j.seed * 3 + 1) : null, man: Man = foe ? (q) => foe.think(q) : PEOPLE[j.who](j.seed);
  const out: GroundReport = { secs: 0, spells: [], moves: [], shots: [], subs: [], winner: -1, finish: 0, breaks: [], hurt: [], tank: [0, 0, 0, 0, 0] };
  let sp: Spell | null = null, off = 0, last = '', shot: [number, number] | null = null, was = [0, 0], hit = [0, 0], over = false;
  const end = (how: string): void => { if (sp) { sp.how = how; out.spells.push(sp); } sp = null; last = ''; };
  while (s.phase !== MatchPhase.Over) {
    const f = s.fighters[0], i = f.mode === Mode.KnockedDown ? { b: Btn.Guard | Btn.Disengage, mx: -127, mz: 0 } : s.phase !== MatchPhase.Fighting ? { b: s.phaseT % 30 === 5 && s.phaseT > 95 ? Btn.LeadPunch : 0, mx: 0, mz: 0 } : man(s, 0), top = s.grapple.top, pos = s.grapple.pos, tank = s.fighters.map((q) => q.stamina);
    if (s.phase === MatchPhase.Fighting) for (const t of tank) out.tank[Math.min(4, Math.floor(t * 5))] += 1 / 60;
    stepMatch(s, [i, c.think(s)], (e) => {
      if (e.type === 'grapple') {
        out.moves.push([e.who, e.move, e.outcome === 'start' ? 0 : e.outcome === 'success' ? 1 : 2]);
        if (!shot && e.outcome === 'start' && (e.move === Move.ShootDouble || e.move === Move.ShootSingle)) shot = [e.who, e.move];
        if (e.outcome === 'success' && !e.to && floor(e.from)) last = e.move === Move.LetUp ? (e.who === top ? 'let up' : 'got up') : 'got up';
      } else if (e.type === 'guardBreak') out.breaks.push([e.who, floor(s.grapple.pos) ? 1 : 0]);
      else if (e.type === 'rocked') out.hurt.push([e.who, tank[e.who], 0]);
      else if (e.type === 'knockdown') out.hurt.push([e.who, tank[e.who], s.fighters[e.who].mode === Mode.Unconscious ? 2 : 1]);
      else if (e.type === 'sub') out.subs.push([e.who, e.sub, e.outcome === 'attempt' ? 0 : e.outcome === 'advance' ? 1 : e.outcome === 'escaped' ? 2 : 3]);
      else if (e.type === 'ref' && e.signal === RefSignal.StandUp) last = 'referee';
    });
    if (s.phase === MatchPhase.Fighting) out.secs += 1 / 60;
    const g = s.grapple, st = s.fighters.map((q) => q.stats), thrown = st.map((q, k) => q.thrown - was[k]), landed = st.map((q, k) => q.landed - hit[k]); was = st.map((q) => q.thrown); hit = st.map((q) => q.landed);
    if (shot && (floor(g.pos) || !g.pos && !g.move)) { out.shots.push([shot[0], shot[1], floor(g.pos) && g.top === shot[0] ? 1 : 0]); shot = null; }
    if (!over && floor(g.pos) && (sp || s.phase === MatchPhase.Fighting && !s.finish)) { off = 0; sp ??= { secs: 0, top: g.top, how: '', topLanded: 0, topThrown: 0, lowLanded: 0, lowThrown: 0, damage: 0 }; }
    if (s.finish && !sp) over = true;
    if (sp) {
      if (floor(g.pos) || floor(pos)) { sp.secs += 1 / 60; const t = floor(g.pos) ? g.top : top; sp.topLanded += landed[t]; sp.topThrown += thrown[t]; sp.lowLanded += landed[1 - t]; sp.lowThrown += thrown[1 - t]; }
      if (s.finish && !over) { over = true; end(s.finish === Finish.Submission || s.finish === Finish.TechnicalSubmission ? 'submission' : 'stoppage'); }
      else if (s.phase !== MatchPhase.Fighting && !floor(g.pos)) end(last === 'referee' ? 'referee' : 'bell');
      else if (!floor(g.pos) && ++off > 45) end(last === 'referee' ? 'referee' : last || (g.pos === Pos.Scramble || !g.pos ? 'scramble' : 'up into a clinch'));
    }
  }
  end('bell'); out.winner = s.winner; out.finish = s.finish; void Sub; return out;
}
