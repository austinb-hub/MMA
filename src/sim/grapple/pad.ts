/**
 * What the four directions mean to one man on the canvas right now. The screen draws this, the CPU thinks with it and the lessons teach it, so there is one truth.
 * Always the same four places: forward, back, and to either side.
 */
import type { MatchState } from '../../shared/state';
import { Mode, Move, Sub, SubStage } from '../../shared/ids';
import { clamp01 } from '../../shared/math';
import { NEAR_FENCE } from './hints';
import type { Edge } from './graph';
import { Dir, Fam, POSITIONS, activeEdge, findEdge } from './graph';
import { GT, advantage, oddsFrom, roleOf } from './contest';
import { ST, subAdvantage } from './subs';
import { SUB_DEFS, chainTarget, findSub, type SubEntry } from './subTable';
import { WT, lies, seenBy } from './weight';

export interface PadMove {
  /** Stick, as he holds it: forward/back and right/left. */
  mx: number; mz: number; dir: Dir; lane: number;
  /** What Grapple does this way, if anything; and what Sub does. */
  label: string; edge: Edge | null; sub: string; entry: SubEntry | null;
  /** The weight lies this way, -1..1. */
  lies: number; /** rough odds of the move, 0..1 */ chance: number;
  /** on: can be done. open: the weight is there, now. off: against the weight, or not possible yet. stop: push here, he is going the other way. now: this is the move he is in. */
  state: 'on' | 'open' | 'off' | 'stop' | 'now';
}
export interface GroundPad {
  moves: PadMove[];
  /** The weight as he sees it: forward and to his right, -1..1. */
  x: number; z: number;
  /** settled | he is moving | the other man is moving | he has a submission on | he is caught in one | nothing to be done just now */
  phase: 'free' | 'mine' | 'his' | 'attack' | 'caught' | 'wait';
  /** What is going on, in a word or two: the move or the submission. */
  doing: string;
}
const FOUR: readonly [number, number, Dir, number][] = [[1, 0, Dir.Toward, 0], [-1, 0, Dir.Away, 0], [0, -1, Dir.Side, -1], [0, 1, Dir.Side, 1]];

/** Null when they are not on the canvas together. */
export function groundPad(s: MatchState, who: number): GroundPad | null {
  const g = s.grapple; if (g.pos === 0 || POSITIONS[g.pos].standing || s.fighters[0].mode !== Mode.Grappling || s.fighters[1].mode !== Mode.Grappling) return null;
  const role = roleOf(s, who), k = seenBy(g, who), near = g.fence > NEAR_FENCE, u = g.sub, pad: GroundPad = { moves: [], x: g.wx * k, z: g.wz * k, phase: 'free', doing: '' };
  const cell = (n: number): PadMove => { const [mx, mz, dir, lane] = FOUR[n]; return { mx, mz, dir, lane, label: '', edge: null, sub: '', entry: null, lies: lies(g, who, dir, lane), chance: 0, state: 'off' }; };
  if (u.id !== Sub.None) {
    const mine = u.attacker === who; pad.phase = mine ? 'attack' : 'caught'; pad.doing = SUB_DEFS[u.id].name;
    for (let n = 0; n < 4; n++) {
      const c = cell(n); pad.moves.push(c); if (u.stage === SubStage.Setup) continue;
      if (mine) { const t = chainTarget(g.pos, role, u.id, c.dir); if (t !== Sub.None) { c.label = SUB_DEFS[t].name; c.state = u.cdA > 0 ? 'off' : c.lies > 0.25 ? 'open' : 'off'; c.chance = clamp01(0.35 + 0.4 * u.defense); } if (c.lies < -0.3 && c.state !== 'open') { c.label = 'Hold him'; c.state = 'stop'; } }
      else { c.label = c.lies > ST.held ? 'Out this way' : 'Push out'; c.state = c.lies > ST.held ? 'open' : c.lies < -0.3 ? 'off' : 'on'; }
    }
    return pad;
  }
  const running = g.move !== Move.None ? activeEdge(g.pos, g.move, g.to, roleOf(s, g.mover)) : null, p = running ? g.mt / Math.max(1, g.mdur) : 0, over = g.success >= 0;
  if (running) { pad.phase = over ? 'wait' : g.mover === who ? 'mine' : 'his'; pad.doing = running.label; }
  for (let n = 0; n < 4; n++) {
    const c = cell(n), e = findEdge(g.pos, role, Fam.G, c.dir, near, c.lane), sub = findSub(g.pos, role, c.dir, false, c.lane); pad.moves.push(c);
    if (e && e.dir === c.dir) { c.edge = e; c.label = e.label; c.chance = oddsFrom(advantage(s, who, e, c.lane)); }
    if (sub) { c.entry = sub; c.sub = SUB_DEFS[sub.sub].name; }
    if (!running) { c.state = g.cd[who] > 8 ? 'off' : c.lies > WT.on ? 'open' : c.lies < WT.off ? 'off' : 'on'; continue; }
    c.entry = null; c.sub = '';
    if (over) { c.state = 'off'; continue; }
    if (g.mover === who) {
      // The move that is on its way keeps its place; the others can still be gone over into.
      const same = c.dir === running.dir && (c.dir !== Dir.Side || c.lane === g.lane); if (same) { c.label = running.label; c.state = 'now'; continue; }
      c.state = p > GT.switchBy || g.hold < 9 || !e || g.links >= GT.links ? 'off' : c.lies > 0.12 ? 'open' : c.lies < -0.12 ? 'off' : 'on'; continue;
    }
    // His way is mine turned round, so what stops him has the same name for both of us: he goes forward, I push forward.
    const against = c.dir === running.dir && (c.dir !== Dir.Side || c.lane === g.lane), along = c.dir === Dir.Side ? running.dir === Dir.Side && c.lane !== g.lane : c.dir + running.dir === Dir.Toward + Dir.Away;
    if (against) { c.state = 'stop'; c.edge = null; c.label = 'Push back'; } else c.state = along && c.lies > GT.withIt && p < 0.7 && g.cd[who] === 0 && g.links < GT.links ? 'open' : 'off';
  }
  return pad;
}
/** The likeliest odds this move can have with the weight where it should be. */
export const planned = (s: MatchState, who: number, c: PadMove, open: number): number => (c.edge ? oddsFrom(advantage(s, who, c.edge, c.lane, open)) : 0);
export const plannedSub = (s: MatchState, who: number, c: PadMove, open: number): number => (c.entry ? clamp01(0.3 + 0.55 * (subAdvantage(s, who, c.entry.sub, c.entry.ease) + 0.4 * open)) : 0);
