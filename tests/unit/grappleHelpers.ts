/** Drives grappling through the real inputs and stepMatch. */
import { createMatch, stepMatch } from '../../src/sim';
import type { MatchState, SimEvent } from '../../src/shared/state';
import type { InputFrame } from '../../src/shared/input';
import { Btn } from '../../src/shared/input';
import { MatchPhase, Mode, Move, Pos } from '../../src/shared/ids';
import { POSITIONS, tryEnterGrapple } from '../../src/sim/grapple';
import type { GrappleEntry } from '../../src/sim/grapple';
import { By, Dir, EDGES, Fam, PLAYER_EDGE_COUNT } from '../../src/sim/grapple/graph';
import type { Edge } from '../../src/sim/grapple/graph';
import { ROSTER } from '../../src/data/roster';

export const IDLE: InputFrame = { b: 0, mx: 0, mz: 0 };
export const STICK: [number, number][] = [[127, 0], [-127, 0], [0, 127]];
export const FAM_BTN = [Btn.Grapple, Btn.Grapple | Btn.Mod, Btn.Disengage, Btn.Sub];
export const press = (fam: Fam, dir: Dir, right = true, extra = 0): InputFrame => ({ b: FAM_BTN[fam] | extra, mx: STICK[dir][0], mz: right ? STICK[dir][1] : -STICK[dir][1] });

export function standing(a: number, b: number, seed = 1, gap = 0.9, x = 0, z = 0): MatchState {
  const s = createMatch({ seed, weightClass: ROSTER[a].weightClass, fighters: [a, b], rounds: 3, roundSeconds: 300 });
  s.phase = MatchPhase.Fighting; s.phaseT = 0;
  const [p, q] = s.fighters;
  p.mode = q.mode = Mode.Standing; p.x = q.x = x; p.z = z - gap / 2; q.z = z + gap / 2; p.yaw = 0; q.yaw = Math.PI;
  return s;
}
/** What a run has been through. */
export class Log { ev: SimEvent[] = []; readonly emit = (e: SimEvent): void => { this.ev.push(e); }; did(m: Move): boolean { return this.ev.some((e) => e.type === 'grapple' && e.move === m && e.outcome === 'success'); } }

const ENTRIES: [GrappleEntry, Pos][] = [['tieUp', Pos.CollarTie], ['thaiPlum', Pos.ThaiClinch], ['shootDouble', Pos.DoubleLegShot], ['shootSingle', Pos.SingleLegHold]];
/** Shortest list of player edges from an entry to a position, with the wanted fighter (0) in the wanted role. */
export function routeTo(target: number, wantTop: boolean): { entry: GrappleEntry; path: Edge[] } | null {
  type N = { pos: number; top0: boolean; path: Edge[]; entry: GrappleEntry };
  const q: N[] = ENTRIES.map(([entry, pos]) => ({ pos, top0: true, path: [], entry })), seen = new Set(q.map((n) => `${n.pos}${n.top0}`));
  while (q.length) {
    const n = q.shift()!;
    if (n.pos === target && n.top0 === wantTop) return { entry: n.entry, path: n.path };
    for (const e of EDGES) {
      if (e.i >= PLAYER_EDGE_COUNT || e.from !== n.pos || e.to === Pos.None || e.fence || e.fam === Fam.S) continue;
      // both fighters co-operate: either role may take the next step
      for (const role of e.by === By.Either ? [0, 1] : [e.by]) {
        const mover0 = (role === 0) === n.top0, top0 = e.moverTop ? mover0 : !mover0, k = `${e.to}${top0}`;
        if (seen.has(k)) continue;
        seen.add(k); q.push({ pos: e.to, top0, path: [...n.path, e], entry: n.entry });
      }
    }
  }
  return null;
}
/** Play one edge against a passive opponent. True once it has gone through. */
export function play(s: MatchState, e: Edge, mover: number, log: Log, tries = 14, right = true): boolean {
  const g = s.grapple;
  for (let k = 0; k < tries; k++) {
    const n0 = log.ev.length;
    for (let t = 0; t < 420; t++) {
      if (g.pos === Pos.None && e.to !== Pos.None) return false;
      // on the canvas each side is a move of its own, and the weight goes first
      const down = e.lane ? e.lane > 0 : right, go = press(e.fam, e.dir, down), drive: InputFrame = { b: 0, mx: STICK[e.dir][0], mz: down ? STICK[e.dir][1] : -STICK[e.dir][1] }, early = t < 30 && e.fam === Fam.G && !POSITIONS[e.from].standing;
      const inp = g.move === Move.None && g.sub.id === 0 ? (early ? drive : t % 2 === 0 ? go : IDLE) : drive;
      stepMatch(s, mover === 0 ? [inp, IDLE] : [IDLE, inp], log.emit);
      const r = log.ev.slice(n0).find((x) => x.type === 'grapple' && x.who === mover && x.move === e.move && x.outcome !== 'start');
      if (r && r.type === 'grapple') { if (r.outcome === 'success') return true; break; }
    }
    if (g.pos !== e.from || (g.top === mover ? 0 : 1) !== e.by && e.by !== By.Either) return false;
    // breathe: these are tests of the graph, not of cardio
    for (const f of s.fighters) { f.stamina = 1; f.staminaMax = 1; }
  }
  return false;
}
/** Standing -> entry -> route, all by input. Null when luck went the other way; callers try another seed. */
export function reach(target: number, wantTop: boolean, seed: number, a = 6, b = 6): { s: MatchState; log: Log } | null {
  const r = routeTo(target, wantTop); if (!r) return null;
  const s = standing(a, b, seed), log = new Log(), g = s.grapple;
  if (!tryEnterGrapple(s, 0, r.entry, log.emit)) return null;
  for (let t = 0; t < 300 && g.move !== Move.None; t++) stepMatch(s, [{ b: 0, mx: 127, mz: 0 }, IDLE], log.emit);
  for (const e of r.path) {
    if (g.pos !== e.from) return null;
    const mover = e.by === By.Either ? (e.moverTop === (nextTop0(r.path, e, wantTop)) ? 0 : 1) : e.by === By.Top ? g.top : 1 - g.top;
    if (!play(s, e, mover, log)) return null;
    for (let t = 0; t < 8; t++) stepMatch(s, [IDLE, IDLE], log.emit);
  }
  return g.pos === target && (g.top === 0) === wantTop && g.move === Move.None ? { s, log } : null;
}
/** Is fighter 0 on top after this step, given where the route ends? Walk back from the end. */
function nextTop0(path: Edge[], at: Edge, wantTop: boolean): boolean {
  let top0 = wantTop;
  for (let i = path.length - 1; i >= 0 && path[i] !== at; i--) {
    const e = path[i];
    if (e.by === By.Either) continue; // the mover is chosen to suit
    const same = e.by === By.Top ? e.moverTop : !e.moverTop;
    if (!same) top0 = !top0;
  }
  return top0;
}
