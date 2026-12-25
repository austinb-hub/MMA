/**
 * OWNER: Agent 2. Every submission: where it can start, how hard it is, how fast it finishes, what it turns into,
 * and where the fighters end up when it fails.
 */
import { Move as M, Pos as P, Sub as S } from '../../shared/ids';
import { Dir } from './scheme';
import { PI } from '../../shared/math';

export interface SubEntry {
  sub: S; pos: P;
  /** 0 top, 1 bottom does it. */
  role: number;
  dir: Dir;
  /** Mod held with Sub (on the feet only). */
  alt: boolean;
  /** Which way sideways on the canvas: -1 up, 1 down, 0 either. */
  lane: number;
  /** Extra ease of getting it from exactly here. */
  ease: number;
  /** How the defender gets out: the move they play and where it leaves both. `defTop` = defender ends on top. null = position kept. */
  out: { move: M; to: P; defTop: boolean; rot: number } | null;
}
export interface SubDef {
  id: S; name: string;
  /** Choke = goes to sleep if they will not tap. Joint = injury. */
  kind: 'choke' | 'joint';
  /** Catching it, contest units. */
  ease: number;
  /** Danger per tick once finishing at full tightness. */
  bite: number;
  /** Escape progress multiplier for the defender. */
  slip: number;
  /** Attacker stamina per tick while squeezing. */
  burn: number;
  /** Grapple + direction while it is on: change to... (same position, same attacker). */
  chain: readonly [S, S, S];
}
const N = S.None;
const D: readonly [S, string, 'choke' | 'joint', number, number, number, number, [S, S, S]][] = [
  // id, name, kind, ease, bite, slip, burn, chains by [toward, away, side]
  [S.RearNakedChoke, 'Rear naked choke', 'choke', 0.05, 0.007, 0.95, 0.0007, [N, S.Armbar, N]],
  [S.Guillotine, 'Guillotine', 'choke', 0, 0.007, 1.1, 0.0011, [S.Triangle, S.Kimura, N]],
  [S.Armbar, 'Armbar', 'joint', -0.02, 0.0095, 1.1, 0.0008, [S.Triangle, S.Omoplata, N]],
  [S.Triangle, 'Triangle choke', 'choke', 0, 0.0065, 0.95, 0.0008, [S.Armbar, S.Omoplata, N]],
  [S.Kimura, 'Kimura', 'joint', 0.05, 0.007, 1.05, 0.0009, [S.Armbar, S.Guillotine, N]],
  [S.Americana, 'Americana', 'joint', 0.05, 0.0065, 1.15, 0.0009, [S.Armbar, S.ArmTriangle, S.Kimura]],
  [S.Darce, 'D\'Arce choke', 'choke', -0.05, 0.0075, 0.95, 0.001, [N, S.Guillotine, S.Anaconda]],
  [S.Anaconda, 'Anaconda choke', 'choke', -0.05, 0.0075, 0.95, 0.001, [N, S.Guillotine, S.Darce]],
  [S.ArmTriangle, 'Arm triangle', 'choke', 0, 0.0065, 0.9, 0.0009, [N, S.Americana, S.Kimura]],
  [S.Kneebar, 'Kneebar', 'joint', -0.12, 0.0095, 1.2, 0.0009, [N, N, S.HeelHook]],
  [S.HeelHook, 'Heel hook', 'joint', -0.15, 0.012, 1.25, 0.0008, [N, N, S.Kneebar]],
  [S.Omoplata, 'Omoplata', 'joint', -0.02, 0.0055, 1.2, 0.0006, [S.Triangle, S.Armbar, N]],
  [S.NorthSouthChoke, 'North-south choke', 'choke', -0.05, 0.007, 0.95, 0.001, [S.Kimura, N, N]],
];
const none: SubDef = { id: N, name: '', kind: 'choke', ease: 0, bite: 0, slip: 1, burn: 0, chain: [N, N, N] };
export const SUB_DEFS: readonly SubDef[] = (() => {
  const t: SubDef[] = new Array(S.COUNT).fill(none);
  for (const [id, name, kind, ease, bite, slip, burn, chain] of D) t[id] = { id, name, kind, ease, bite, slip, burn, chain };
  return t;
})();

type Out = SubEntry['out'];
const go = (move: M, to: P, defTop: boolean, rot = 0): Out => ({ move, to, defTop, rot });
const { Toward: tw, Away: aw, Side: sd } = Dir;
const T = 0, B = 1;
const E: readonly [P, number, S, Dir, number, Out, boolean?, number?][] = [
  // --- standing and front head
  [P.FrontHeadlock, T, S.Guillotine, tw, 0.15, null], [P.FrontHeadlock, T, S.Darce, sd, 0, null], [P.FrontHeadlock, T, S.Anaconda, tw, 0, null, true],
  [P.SprawlPos, T, S.Guillotine, tw, 0.1, go(M.StandFromTurtle, P.CollarTie, true, PI)], [P.SprawlPos, T, S.Darce, sd, 0.05, null, false, -1], [P.SprawlPos, T, S.Anaconda, sd, 0.1, null, false, 1],
  [P.DoubleLegShot, B, S.Guillotine, tw, 0.05, go(M.FinishDouble, P.FullGuard, true)],
  [P.SingleLegHold, B, S.Guillotine, tw, 0, null], [P.SingleLegHold, B, S.Kimura, sd, -0.05, go(M.RunThePipe, P.SideControl, true)],
  [P.FenceClinch, B, S.Guillotine, tw, -0.2, null], [P.DoubleUnderhooks, B, S.Guillotine, tw, -0.25, null],
  [P.RearStanding, T, S.RearNakedChoke, tw, -0.2, null], [P.RearStanding, B, S.Kimura, tw, -0.05, null], [P.RearStanding, B, S.Kneebar, sd, 0, go(M.BackToSide, P.SideControl, true)],
  // --- on the canvas: at most one per direction, lying where the weight has to be for it
  [P.FullGuard, B, S.Guillotine, aw, -0.05, go(M.PassToHalf, P.HalfGuard, true)], [P.FullGuard, B, S.Triangle, tw, 0, go(M.PassToSide, P.SideControl, true)],
  [P.FullGuard, B, S.Armbar, sd, 0, go(M.PassToHalf, P.HalfGuard, true), false, -1], [P.FullGuard, B, S.Kimura, sd, 0, null, false, 1],
  [P.ClosedGuard, B, S.Guillotine, aw, 0, go(M.PassToHalf, P.HalfGuard, true)], [P.ClosedGuard, B, S.Triangle, tw, 0.08, go(M.PassToSide, P.SideControl, true)],
  [P.ClosedGuard, B, S.Armbar, sd, 0.08, go(M.PassToHalf, P.HalfGuard, true), false, -1], [P.ClosedGuard, B, S.Omoplata, sd, 0.04, go(M.PassToSide, P.SideControl, true), false, 1],
  [P.ButterflyGuard, B, S.Guillotine, aw, 0, go(M.PassToHalf, P.HalfGuard, true)], [P.ButterflyGuard, B, S.HeelHook, tw, 0, go(M.PassToSide, P.SideControl, true)], [P.ButterflyGuard, B, S.Kimura, sd, 0, null],
  [P.HalfGuard, B, S.Guillotine, aw, -0.05, go(M.PassToSide, P.SideControl, true)], [P.HalfGuard, B, S.Kneebar, tw, -0.05, go(M.PassToSide, P.SideControl, true)], [P.HalfGuard, B, S.Kimura, sd, 0, null],
  [P.OpenGuardStanding, B, S.HeelHook, tw, 0, go(M.PassToSide, P.SideControl, true)], [P.OpenGuardStanding, B, S.Kneebar, sd, -0.05, go(M.PassToSide, P.SideControl, true)],
  [P.SeatedFence, B, S.Guillotine, aw, -0.05, null], [P.SeatedFence, B, S.Kimura, sd, 0, null],
  // --- guard, from on top
  [P.FullGuard, T, S.HeelHook, aw, -0.05, go(M.UnderhookGetUp, P.FullGuard, true, PI)],
  [P.ButterflyGuard, T, S.HeelHook, aw, -0.05, go(M.UnderhookGetUp, P.FullGuard, true, PI)],
  [P.OpenGuardStanding, T, S.HeelHook, aw, 0.05, go(M.UnderhookGetUp, P.FullGuard, true, PI)], [P.OpenGuardStanding, T, S.Kneebar, sd, 0, go(M.UnderhookGetUp, P.FullGuard, true, PI)],
  [P.HalfGuard, T, S.ArmTriangle, tw, -0.05, null], [P.HalfGuard, T, S.Americana, aw, -0.05, null], [P.HalfGuard, T, S.Darce, sd, 0.05, null, false, -1], [P.HalfGuard, T, S.Kimura, sd, 0, null, false, 1],
  // --- pins
  [P.SideControl, T, S.Americana, tw, 0.05, null], [P.SideControl, T, S.ArmTriangle, aw, 0.02, null], [P.SideControl, T, S.Kimura, sd, 0.05, null, false, -1], [P.SideControl, T, S.Armbar, sd, 0.02, go(M.RecoverGuard, P.FullGuard, true, PI), false, 1],
  [P.NorthSouth, T, S.NorthSouthChoke, tw, 0.08, null], [P.NorthSouth, T, S.Armbar, aw, 0, go(M.RecoverGuard, P.FullGuard, false)], [P.NorthSouth, T, S.Kimura, sd, 0.1, null],
  [P.KneeOnBelly, T, S.Americana, tw, 0, null], [P.KneeOnBelly, T, S.Kimura, aw, 0, null], [P.KneeOnBelly, T, S.Armbar, sd, 0.1, go(M.RecoverGuard, P.FullGuard, true, PI)],
  [P.Mount, T, S.ArmTriangle, tw, 0.08, null], [P.Mount, T, S.Triangle, aw, -0.05, go(M.BridgeAndRoll, P.ClosedGuard, true)], [P.Mount, T, S.Armbar, sd, 0.12, go(M.RecoverGuard, P.FullGuard, true, PI), false, -1], [P.Mount, T, S.Americana, sd, 0.1, null, false, 1],
  // --- back
  [P.BackControl, T, S.RearNakedChoke, tw, 0.12, null], [P.BackControl, T, S.RearNakedChoke, aw, 0.12, null], [P.BackControl, T, S.Armbar, sd, 0, go(M.TurnInFromBack, P.FullGuard, true, PI)],
  [P.BackMount, T, S.RearNakedChoke, tw, 0.18, null], [P.BackMount, T, S.RearNakedChoke, aw, 0.18, null], [P.BackMount, T, S.Armbar, sd, 0, go(M.TurnInFromBack, P.FullGuard, true, PI)],
  [P.Turtle, T, S.RearNakedChoke, tw, -0.12, null], [P.Turtle, T, S.Anaconda, aw, 0, null], [P.Turtle, T, S.Darce, sd, 0, null, false, -1], [P.Turtle, T, S.Kimura, sd, -0.02, null, false, 1],
  [P.Turtle, B, S.Kneebar, tw, -0.12, go(M.BackToSide, P.SideControl, true)], [P.Turtle, B, S.Kimura, sd, -0.1, null],
];
export const SUB_ENTRIES: readonly SubEntry[] = E.map(([pos, role, sub, dir, ease, out, alt, lane]) => ({ sub, pos, role, dir, alt: !!alt, lane: lane ?? 0, ease, out }));
const byRole: SubEntry[][] = [];
for (let p = 0; p < P.COUNT; p++) for (let r = 0; r < 2; r++) byRole.push(SUB_ENTRIES.filter((e) => e.pos === p && e.role === r));
export const subsFrom = (p: number, role: number): readonly SubEntry[] => byRole[p * 2 + role];
export function findSub(p: number, role: number, dir: Dir, alt: boolean, lane = 0): SubEntry | null {
  const es = byRole[p * 2 + role];
  for (let k = 0; k < es.length; k++) if (es[k].dir === dir && es[k].alt === alt && (lane === 0 || es[k].lane === 0 || es[k].lane === lane)) return es[k];
  return alt ? findSub(p, role, dir, false, lane) : null; // no alternate here: the plain one
}
/** Only one submission here at all: that one, wherever the stick is. Asked last, after moves that share the button. */
export const onlySub = (p: number, role: number): SubEntry | null => { const es = byRole[p * 2 + role]; return es.length === 1 ? es[0] : null; };
/** Entry row for a submission already on (also after a chain, when the exact row may not exist here). */
export function subEntry(p: number, role: number, sub: number): SubEntry | null {
  const es = byRole[p * 2 + role];
  for (let k = 0; k < es.length; k++) if (es[k].sub === sub) return es[k];
  return null;
}
/** What Grapple + direction turns this submission into, only if it exists from this position. */
export function chainTarget(p: number, role: number, sub: number, dir: Dir): number {
  if (dir > Dir.Side) return N; const t = SUB_DEFS[sub].chain[dir as 0 | 1 | 2];
  return t !== N && subEntry(p, role, t) ? t : N;
}
