import { createMatch, stepMatch } from '../../src/sim'; import { createCpu, type Level } from '../../src/sim/ai'; import { MatchPhase, Pos } from '../../src/shared/ids'; import { ROSTER } from '../../src/data/roster';
import { POSITIONS } from '../../src/sim/grapple'; import { HABITS, HANDS, person } from './players'; import { masher } from './masher';
export interface WinsJob { habit: string; hand: string; level: number; me: number; cpu: number; seed: number; secs: number }
export interface WinsReport { won: number; secs: number; thrown: number; landed: number; taken: number; lost: number; cpuLost: number; shot: number[]; in: number[] }
/** `lost`: times his next strike did not follow (offbeat). `shot`, `in`: shots from the outside, and those after which he was on top. */
export function run(j: WinsJob): WinsReport {
  const s = createMatch({ seed: j.seed, weightClass: ROSTER[j.me].weightClass, fighters: [j.me, j.cpu], rounds: 3, roundSeconds: j.secs }), c = createCpu(1, j.level as Level, j.seed + 77), m = masher(j.seed), p = j.habit === 'masher' ? () => m() : person(HABITS[j.habit], HANDS[j.hand], j.seed);
  const r: WinsReport = { won: 0, secs: 0, thrown: 0, landed: 0, taken: 0, lost: 0, cpuLost: 0, shot: [0, 0], in: [0, 0] }; let was = [0, 0], open = -1, t = 0;
  while (s.phase !== MatchPhase.Over && t++ < 60 * 1500) {
    stepMatch(s, [p(s, 0), c.think(s)], (e) => { if (e.type === 'grapple' && e.outcome === 'start' && s.grapple.entry === 0 && s.grapple.t === 0 && s.fighters[e.who].stats.tdAttempts > was[e.who] && (s.grapple.pos === Pos.DoubleLegShot || s.grapple.pos === Pos.SingleLegShot)) { r.shot[e.who]++; open = e.who; } });
    was = [s.fighters[0].stats.tdAttempts, s.fighters[1].stats.tdAttempts]; if (s.phase === MatchPhase.Fighting) r.secs += 1 / 60;
    for (let i = 0; i < 2; i++) { const o = (s.fighters[i] as { offbeat?: number }).offbeat ?? 0; if (o === 18 && s.fighters[i].action.kind !== 0 && last[i] !== 18) i ? r.cpuLost++ : r.lost++; last[i] = o; }
    if (open >= 0) { const g = s.grapple; if (!g.pos) open = -1; else if (!POSITIONS[g.pos].standing && g.pos !== Pos.SprawlPos) { if (g.top === open) r.in[open]++; open = -1; } else if (g.pos === Pos.SprawlPos) open = -1; }
  }
  last[0] = last[1] = 0; const f = s.fighters; r.won = s.winner === 0 ? 1 : 0; r.thrown = f[0].stats.thrown; r.landed = f[0].stats.landed; r.taken = f[1].stats.landed; return r;
}
const last = [0, 0];
