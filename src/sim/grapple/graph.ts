/**
 * OWNER: Agent 2. THE GRAPPLING GRAPH. Every position, and every way out of it, as data.
 * The simulation, the HUD hints, the CPU, the pose library and the tests all read this one table.
 * The control scheme it encodes is explained for players in docs/GRAPPLING.md.
 */
import type { Attributes } from '../../shared/fighter';
import { Move as M, Pos as P } from '../../shared/ids';
import { Dir, DIR_NAMES, Fam } from './scheme';
import { SUB_ENTRIES } from './subTable';
import { PI, dcos, dsin, wrapAngle } from '../../shared/math';

export { Dir, DIR_NAMES, Fam };

// ------------------------------------------------------------------------------------------ positions
/** Where a body's root (pelvis) sits in the grapple frame for side = 0, and which way that fighter faces. */
export interface RootDef { x: number; z: number; yaw: number }
export interface PosDef {
  id: P; name: string; topRole: string; bottomRole: string;
  standing: boolean;
  /** Nobody is on top: control starts even and either side can do everything. */
  neutral: boolean;
  /** Short contested position: resolves by itself after this many ticks (0 = can be held). */
  limit: number;
  top: RootDef; bottom: RootDef;
  /** Can each role punch / elbow / knee or kick from here. */
  strikes: { top: boolean; bottom: boolean };
  /** How dominant the position is: scales control gain, stamina drain and judging. */
  dominance: number;
  /** Furthest points of the pair from the frame origin along +Z and -Z, so nobody is posed through the fence. */
  reachF: number; reachB: number;
}
const F = PI;
const pos = (id: P, name: string, topRole: string, bottomRole: string, standing: boolean, neutral: boolean, limit: number,
  t: [number, number, number], b: [number, number, number], strikes: [number, number], dominance: number, reachF: number, reachB: number): PosDef => ({
  id, name, topRole, bottomRole, standing, neutral, limit,
  top: { x: t[0], z: t[1], yaw: t[2] }, bottom: { x: b[0], z: b[1], yaw: b[2] },
  strikes: { top: strikes[0] === 1, bottom: strikes[1] === 1 }, dominance, reachF, reachB,
});
/**
 * FRAME CONVENTIONS (side = 0; side = 1 mirrors x).
 *  - Face-to-face positions: top at -Z facing +Z, bottom at +Z facing -Z.
 *  - Bottom on their back: pelvis at the origin, head toward +Z.
 *  - Behind (rear standing, turtle, back control, back mount): both face +Z, top behind at -Z.
 *  - Fence positions: the fence is at +Z, behind the bottom fighter.
 */
const list: PosDef[] = [
  pos(P.CollarTie, 'Collar tie', 'Tied up', 'Tied up', true, true, 0, [0, -0.4, 0], [0, 0.4, F], [1, 1], 0.1, 0.65, 0.65),
  pos(P.OverUnder, 'Over-under', 'Over-under', 'Over-under', true, true, 0, [0, -0.25, 0], [0, 0.25, F], [1, 1], 0.1, 0.5, 0.5),
  pos(P.DoubleUnderhooks, 'Double underhooks', 'Both underhooks', 'Overhooking', true, false, 0, [0, -0.23, 0], [0, 0.23, F], [1, 1], 0.35, 0.5, 0.5),
  pos(P.BodyLock, 'Body lock', 'Hands locked', 'Locked up', true, false, 0, [0, -0.2, 0], [0, 0.2, F], [1, 1], 0.45, 0.5, 0.5),
  pos(P.ThaiClinch, 'Thai clinch', 'Double collar tie', 'Head controlled', true, false, 0, [0, -0.32, 0], [0, 0.32, F], [1, 1], 0.45, 0.6, 0.55),
  pos(P.FrontHeadlock, 'Front headlock', 'Has the head', 'Bent over', true, false, 0, [0.02, -0.5, 0], [0, 0.5, F], [1, 0], 0.5, 0.75, 0.6),
  pos(P.RearStanding, 'Standing back control', 'Behind', 'Back taken', true, false, 0, [0, -0.17, 0], [0, 0.13, 0], [1, 0], 0.6, 0.5, 0.5),
  pos(P.SingleLegHold, 'Single leg', 'Has the leg', 'On one leg', true, false, 480, [0.08, -0.36, 0], [0, 0.22, F], [0, 1], 0.4, 0.5, 0.6),
  pos(P.FenceClinch, 'Clinch on the fence', 'Pressing', 'Back to the fence', true, false, 0, [0, -0.2, 0], [0, 0.2, F], [1, 1], 0.35, 0.48, 0.55),
  pos(P.DoubleLegShot, 'Double leg', 'In on the hips', 'Defending', true, false, 110, [0, -0.46, 0], [0, 0.16, F], [0, 1], 0.4, 0.45, 0.8),
  pos(P.SingleLegShot, 'Single leg shot', 'In on the leg', 'Defending', true, false, 60, [0.08, -0.46, 0], [0, 0.18, F], [0, 1], 0.35, 0.45, 0.8),
  pos(P.SprawlPos, 'Sprawl', 'Sprawled on top', 'Shot stuffed', false, false, 0, [0.05, -0.6, 0], [0, 0.62, F], [1, 0], 0.55, 0.95, 1.2),
  pos(P.Scramble, 'Scramble', 'Scrambling', 'Scrambling', false, true, 80, [0, -0.34, 0], [0, 0.34, F], [0, 0], 0, 0.75, 0.75),
  pos(P.FullGuard, 'Full guard', 'In the guard', 'Playing guard', false, false, 0, [0, -0.36, 0], [0, 0, F], [1, 1], 0.3, 0.95, 0.85),
  pos(P.ClosedGuard, 'Closed guard', 'In closed guard', 'Guard closed', false, false, 0, [0, -0.3, 0], [0, 0, F], [1, 1], 0.2, 0.95, 0.85),
  pos(P.HalfGuard, 'Half guard', 'Half passed', 'Holding half guard', false, false, 0, [0.12, -0.12, 0], [0, 0, F], [1, 1], 0.5, 0.95, 1),
  pos(P.SideControl, 'Side control', 'Across the body', 'Pinned', false, false, 0, [0.58, 0.28, -PI / 2], [0, 0, F], [1, 0], 0.75, 0.95, 0.95),
  pos(P.NorthSouth, 'North-south', 'Over the head', 'Pinned', false, false, 0, [0, 1.14, PI], [0, 0, 0], [1, 0], 0.7, 1.7, 0.95),
  pos(P.KneeOnBelly, 'Knee on belly', 'Knee on belly', 'Pinned', false, false, 0, [0.35, 0.2, -PI / 2], [0, 0, F], [1, 0], 0.75, 0.95, 0.95),
  pos(P.Mount, 'Mount', 'Mounted', 'Under mount', false, false, 0, [0, 0.2, 0], [0, 0, F], [1, 0], 0.95, 0.95, 0.95),
  pos(P.BackControl, 'Back control', 'Hooks in', 'Back taken', false, false, 0, [0, -0.24, 0], [0, 0.05, 0], [1, 0], 1, 0.95, 0.8),
  pos(P.BackMount, 'Back mount', 'Flattened them', 'Flattened out', false, false, 0, [0, 0.04, 0], [0, 0, 0], [1, 0], 1, 0.95, 0.95),
  pos(P.Turtle, 'Turtle', 'Riding', 'On hands and knees', false, false, 0, [0.2, -0.38, 0], [0, 0, 0], [1, 0], 0.6, 0.8, 0.75),
  pos(P.SeatedFence, 'Seated on the fence', 'Pinning to the fence', 'Sat against the fence', false, false, 0, [0, -0.42, 0], [0, 0.1, F], [1, 1], 0.32, 0.4, 1),
  pos(P.OpenGuardStanding, 'Standing over the guard', 'Standing over', 'On their back', false, false, 0, [0, -0.72, 0], [0, 0, F], [1, 1], 0.2, 0.95, 1),
  pos(P.ButterflyGuard, 'Butterfly guard', 'In butterfly guard', 'Hooks in', false, false, 0, [0, -0.44, 0], [0, 0, F], [1, 1], 0.2, 0.7, 0.85),
];
const nonePos: PosDef = pos(P.None, '', '', '', true, true, 0, [0, -0.45, 0], [0, 0.45, F], [0, 0], 0, 0.6, 0.6);
export const POSITIONS: readonly PosDef[] = (() => { const t: PosDef[] = new Array(P.COUNT).fill(nonePos); for (const p of list) t[p.id] = p; return t; })();
/**
 * Where each head is in the frame (side 0, 1.80 m body): strikes are aimed at it. Measured from the solved pose library
 * (the face: 8 cm up and 9 cm forward of the skull's joint; mean of eight pairings), one row per position in enum order, top then bottom. tests/unit/grapplePoses.test.ts keeps it honest.
 */
const HEAD_ROWS: readonly (readonly [number, number, number])[] = [
  [0, 1.6, 0], [0, 1.6, 0], // None
  [-0.01, 1.47, -0.14], [0.06, 1.54, 0.13],
  [-0.06, 1.50, -0.08], [0.06, 1.49, 0.07],
  [-0.21, 1.47, -0.12], [-0.02, 1.63, -0.04],
  [-0.16, 1.48, -0.11], [0.00, 1.54, 0.05],
  [0.00, 1.60, -0.19], [0.00, 1.38, -0.07],
  [0.09, 1.21, 0.13], [-0.06, 0.80, -0.13],
  [0.15, 1.44, 0.17], [-0.03, 1.46, 0.52],
  [0.06, 1.34, -0.08], [0.14, 1.50, -0.10],
  [-0.07, 1.50, -0.15], [-0.01, 1.61, 0.00],
  [0.20, 1.12, -0.03], [-0.06, 1.28, -0.28],
  [0.11, 1.16, -0.14], [-0.04, 1.31, -0.27],
  [0.07, 0.39, 0.10], [0.00, 0.12, -0.01],
  [-0.08, 1.12, -0.03], [0.08, 1.12, 0.03],
  [0.00, 0.95, 0.03], [0.00, 0.35, 0.49],
  [0.00, 0.63, 0.29], [0.00, 0.38, 0.51],
  [0.09, 0.48, 0.58], [0.02, 0.29, 0.66],
  [-0.01, 0.41, 0.53], [0.08, 0.22, 0.69],
  [0.04, 0.47, 0.40], [-0.04, 0.19, 0.79],
  [-0.09, 1.02, 0.24], [0.02, 0.20, 0.75],
  [0.01, 0.81, 0.69], [0.00, 0.22, 0.73],
  [0.18, 0.80, -0.30], [-0.14, 0.76, -0.09],
  [0.00, 0.78, 0.60], [0.03, 0.18, 0.77],
  [0.17, 0.85, 0.28], [0.00, 0.14, 0.67],
  [-0.22, 0.98, -0.13], [-0.07, 0.82, -0.12],
  [0.00, 1.34, -0.36], [0.00, 0.54, 0.54],
  [-0.17, 0.90, -0.10], [0.08, 0.80, -0.18],
];
export const HEADS: readonly { x: number; y: number; z: number }[] = HEAD_ROWS.map(([x, y, z]) => ({ x, y, z }));
/** Positions where the bottom fighter's hips are free: legs can fight, strikes from the bottom matter. */
export const isGuard = (p: number): boolean => p === P.FullGuard || p === P.ClosedGuard || p === P.ButterflyGuard || p === P.HalfGuard || p === P.OpenGuardStanding || p === P.SeatedFence;
/** Top is behind. */
export const isRear = (p: number): boolean => p === P.RearStanding || p === P.Turtle || p === P.BackControl || p === P.BackMount;

// ------------------------------------------------------------------------------------------ moves
type A = keyof Attributes;
type Mix = readonly (readonly [A, number])[];
export interface MoveDef {
  id: M; dur: number; cost: number; atk: Mix; def: Mix;
  /** Ease before any fighter is considered, in contest units. About +0.6 routine, 0 even, -0.5 a gamble. */
  ease: number;
}
const TD: Mix = [['takedownDefense', 0.6], ['balance', 0.25], ['strength', 0.15]];
const TDA: Mix = [['takedowns', 0.65], ['explosiveness', 0.2], ['strength', 0.15]];
const THROW: Mix = [['takedowns', 0.35], ['clinch', 0.35], ['strength', 0.3]];
const CL: Mix = [['clinch', 0.75], ['strength', 0.25]];
const TOP: Mix = [['topControl', 0.75], ['strength', 0.25]];
const GRD: Mix = [['guardWork', 0.8], ['balance', 0.2]];
const SWP: Mix = [['guardWork', 0.75], ['explosiveness', 0.25]];
const UPS: Mix = [['getUps', 0.7], ['explosiveness', 0.3]];
const ESC: Mix = [['getUps', 0.5], ['submissionDefense', 0.3], ['strength', 0.2]];
const HOLD: Mix = [['topControl', 0.7], ['balance', 0.3]];
const MV: readonly [M, number, number, Mix, Mix, number][] = [
  // move, ticks, stamina, attack, defence, ease
  [M.EnterCollarTie, 24, 0.008, CL, CL, 0.35], [M.EnterOverUnder, 28, 0.012, CL, CL, 0.36], [M.EnterThai, 28, 0.013, CL, CL, 0.02],
  [M.PummelDoubleUnder, 30, 0.014, CL, CL, 0], [M.LockBody, 24, 0.012, CL, CL, 0.12], [M.SnapDown, 42, 0.016, CL, TD, -0.08],
  [M.ArmDragToBack, 36, 0.018, [['clinch', 0.5], ['takedowns', 0.5]], TD, -0.15], [M.PushToFence, 26, 0.01, CL, CL, 0.6], [M.TurnOffFence, 38, 0.018, CL, CL, 0.1],
  [M.ShootDouble, 30, 0.03, TDA, TD, 0.36], [M.ShootSingle, 28, 0.024, TDA, TD, 0.36], [M.SprawlDefend, 32, 0.022, TD, TDA, 0.04],
  [M.BreakClinch, 26, 0.012, CL, CL, 0.45], [M.CatchKickSweep, 38, 0.016, THROW, TD, 0.35],
  [M.FinishDouble, 48, 0.028, TDA, TD, 0.2], [M.FinishSingle, 52, 0.024, TDA, TD, 0.14], [M.RunThePipe, 56, 0.024, TDA, TD, 0.1],
  [M.BodyLockTakedown, 54, 0.028, THROW, TD, 0.1], [M.OutsideTrip, 54, 0.022, THROW, TD, -0.08], [M.InsideTrip, 54, 0.022, THROW, TD, -0.06],
  [M.HipThrow, 58, 0.034, THROW, TD, -0.08], [M.LateralDrop, 58, 0.034, THROW, TD, -0.25], [M.MatReturn, 58, 0.03, THROW, TD, 0.12],
  [M.SuplexThrow, 68, 0.05, THROW, TD, -0.25], [M.Foot_Sweep, 42, 0.014, [['clinch', 0.6], ['balance', 0.4]], TD, -0.15],
  [M.PassToHalf, 74, 0.02, TOP, GRD, -0.1], [M.PassToSide, 86, 0.024, TOP, GRD, -0.22], [M.PassToMount, 80, 0.024, TOP, GRD, -0.34],
  [M.ToNorthSouth, 68, 0.012, TOP, ESC, 0.22], [M.ToKneeOnBelly, 48, 0.012, TOP, ESC, 0.12], [M.ToMount, 72, 0.02, TOP, ESC, -0.2],
  [M.TakeBack, 80, 0.02, [['topControl', 0.5], ['submissions', 0.5]], ESC, -0.12], [M.FlattenOut, 60, 0.018, TOP, ESC, -0.08],
  [M.OpenGuard, 58, 0.016, TOP, GRD, 0.14], [M.BackToSide, 60, 0.012, TOP, ESC, 0.35], [M.PostureUp, 38, 0.008, TOP, GRD, 0.4],
  [M.StandInGuard, 60, 0.018, UPS, GRD, 0.12], [M.DropIntoGuard, 46, 0.012, TOP, GRD, 0.4],
  [M.RecoverGuard, 74, 0.022, GRD, HOLD, 0.36], [M.RecoverHalf, 66, 0.018, GRD, HOLD, 0.48], [M.HipEscape, 48, 0.014, GRD, HOLD, 0.55],
  [M.BridgeAndRoll, 66, 0.032, ESC, HOLD, -0.05], [M.ScissorSweep, 70, 0.024, SWP, HOLD, -0.04], [M.HipBumpSweep, 66, 0.028, SWP, HOLD, -0.04],
  [M.ButterflySweep, 68, 0.026, SWP, HOLD, 0.14], [M.CloseGuard, 36, 0.008, GRD, TOP, 0.4], [M.HookButterfly, 46, 0.01, GRD, TOP, 0.3],
  [M.ToTurtle, 60, 0.018, ESC, HOLD, 0.44], [M.SitOut, 54, 0.022, UPS, HOLD, 0.14], [M.GranbyRoll, 62, 0.024, UPS, HOLD, 0.28],
  [M.WallWalk, 78, 0.026, UPS, HOLD, 0.3], [M.TechnicalStandup, 66, 0.022, UPS, HOLD, 0.28], [M.StandFromTurtle, 66, 0.026, UPS, HOLD, 0.36],
  [M.ShakeOffBack, 78, 0.026, ESC, HOLD, 0.2], [M.TurnInFromBack, 74, 0.026, ESC, HOLD, 0.12], [M.UnderhookGetUp, 76, 0.026, UPS, HOLD, 0.32],
  [M.LetUp, 62, 0.008, HOLD, UPS, 0.9], [M.Stalemate, 30, 0, CL, CL, 1],
  [M.KnockdownFollow, 44, 0.012, TOP, GRD, 0.7], [M.GuillotinePull, 54, 0.02, [['submissions', 1]], [['submissionDefense', 1]], 0.15],
];
const noneMove: MoveDef = { id: M.None, dur: 1, cost: 0, atk: [], def: [], ease: 0 };
export const MOVE_DEFS: readonly MoveDef[] = (() => {
  const t: MoveDef[] = new Array(M.COUNT).fill(noneMove);
  for (const [id, dur, cost, atk, def, ease] of MV) t[id] = { id, dur, cost, atk, def, ease };
  return t;
})();

// ------------------------------------------------------------------------------------------ edges
export enum By { Top = 0, Bottom = 1, Either = 2 }
export interface Edge {
  /** Index in EDGES. */
  i: number;
  from: P; by: By; fam: Fam; dir: Dir; move: M; to: P;
  /** Who is `top` afterwards: 1 = the fighter doing the move. */
  moverTop: boolean;
  label: string;
  /** Turn of the frame, radians, mover = top (see edgeFrame for mover = bottom in an Either row). */
  rot: number;
  /** Extra travel of the pair over the canvas, start-frame metres. */
  dz: number;
  /** Extra ease on top of the move's own. */
  ease: number;
  /** Only near the fence. */
  fence: boolean;
  /** Stick left/right chooses which side it ends on. */
  pick: boolean;
  /** May be launched while the opponent is in the middle of one of their moves. */
  counter: boolean;
  /** Feet to floor: scored as a takedown, lands with force. */
  takedown: boolean;
  /** Fighter roots walk round each other instead of through, metres of bulge. */
  arc: number;
  /** Direction the opponent holds with Guard to stop it. */
  stop: Dir;
  /** Index of the edge the OPPONENT gets for free if this one fails badly, or -1. */
  punish: number;
}
type Opt = Partial<Pick<Edge, 'rot' | 'dz' | 'ease' | 'fence' | 'pick' | 'counter' | 'takedown' | 'arc'>>;
const T = By.Top, B = By.Bottom, E = By.Either;
const { G, Alt, D, S } = Fam;
const { Toward: tw, Away: aw, Side: sd } = Dir;
const me = true, op = false;
const PICK: Opt = { pick: true };
const TK: Opt = { takedown: true };
const R: readonly [P, By, Fam, Dir, M, P, boolean, string, Opt?][] = [
  // ============================ CLINCH
  [P.CollarTie, E, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Pummel inside'],
  [P.CollarTie, E, G, aw, M.SnapDown, P.FrontHeadlock, me, 'Snap down'],
  [P.CollarTie, E, G, sd, M.ArmDragToBack, P.RearStanding, me, 'Arm drag to the back', { rot: PI, arc: 0.45, pick: true }],
  [P.CollarTie, E, Alt, tw, M.EnterThai, P.ThaiClinch, me, 'Double collar tie'],
  [P.CollarTie, E, Alt, aw, M.ShootDouble, P.DoubleLegShot, me, 'Level change to the double', { ease: 0.05 }],
  [P.CollarTie, E, Alt, sd, M.ShootSingle, P.SingleLegHold, me, 'Snatch the single', { ease: -0.12, pick: true }],
  [P.CollarTie, E, S, aw, M.GuillotinePull, P.ClosedGuard, op, 'Pull guillotine', { rot: PI, ease: -0.35 }],
  [P.CollarTie, E, D, aw, M.BreakClinch, P.None, me, 'Push off', { ease: 0.25 }],

  [P.OverUnder, E, G, tw, M.PummelDoubleUnder, P.DoubleUnderhooks, me, 'Pummel to double underhooks'],
  [P.OverUnder, E, G, aw, M.SnapDown, P.FrontHeadlock, me, 'Snap down', { ease: -0.1 }],
  [P.OverUnder, E, G, sd, M.OutsideTrip, P.HalfGuard, me, 'Outside trip', { ...TK, pick: true }],
  [P.OverUnder, E, Alt, tw, M.LockBody, P.BodyLock, me, 'Lock the hands'],
  [P.OverUnder, E, Alt, aw, M.LateralDrop, P.SideControl, me, 'Lateral drop', { ...TK, rot: PI }],
  [P.OverUnder, E, Alt, sd, M.HipThrow, P.SideControl, me, 'Hip throw', { ...TK, rot: PI / 2 }],
  [P.OverUnder, E, D, aw, M.BreakClinch, P.None, me, 'Break the clinch'],

  [P.DoubleUnderhooks, T, G, tw, M.LockBody, P.BodyLock, me, 'Lock the hands', { ease: 0.15 }],
  [P.DoubleUnderhooks, T, G, aw, M.ArmDragToBack, P.RearStanding, me, 'Slide to the back', { rot: PI, arc: 0.4, ease: 0.1 }],
  [P.DoubleUnderhooks, T, G, sd, M.InsideTrip, P.HalfGuard, me, 'Inside trip', { ...TK, pick: true, ease: 0.1 }],
  [P.DoubleUnderhooks, T, Alt, tw, M.ShootDouble, P.DoubleLegShot, me, 'Drop to the legs', { ease: 0.15 }],
  [P.DoubleUnderhooks, T, Alt, sd, M.HipThrow, P.SideControl, me, 'Hip throw', { ...TK, rot: PI / 2, ease: 0.1 }],
  [P.DoubleUnderhooks, T, D, aw, M.BreakClinch, P.None, me, 'Let go', { ease: 0.5 }],
  [P.DoubleUnderhooks, B, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Pummel one back', { rot: PI }],
  [P.DoubleUnderhooks, B, G, aw, M.EnterCollarTie, P.CollarTie, me, 'Frame and back out', { rot: PI, ease: -0.2 }],
  [P.DoubleUnderhooks, B, G, sd, M.HipThrow, P.SideControl, me, 'Whizzer throw', { ...TK, rot: -PI / 2, ease: -0.12 }],
  [P.DoubleUnderhooks, B, Alt, tw, M.LateralDrop, P.SideControl, me, 'Lateral drop', { ...TK, ease: 0.05 }],
  [P.DoubleUnderhooks, B, D, aw, M.BreakClinch, P.None, me, 'Break the grip', { ease: -0.2 }],

  [P.BodyLock, T, G, tw, M.BodyLockTakedown, P.HalfGuard, me, 'Body lock takedown', { ...TK, dz: 0.2, ease: 0.1 }],
  [P.BodyLock, T, G, aw, M.ArmDragToBack, P.RearStanding, me, 'Slide to the back', { rot: PI, arc: 0.4, ease: 0.15 }],
  [P.BodyLock, T, G, sd, M.OutsideTrip, P.SideControl, me, 'Outside trip', { ...TK, pick: true, ease: 0.1 }],
  [P.BodyLock, T, Alt, tw, M.SuplexThrow, P.SideControl, me, 'Lift and slam', { ...TK, ease: 0.05 }],
  [P.BodyLock, T, Alt, sd, M.InsideTrip, P.FullGuard, me, 'Inside trip', { ...TK, pick: true, ease: 0.2 }],
  [P.BodyLock, T, D, aw, M.BreakClinch, P.None, me, 'Let go', { ease: 0.5 }],
  [P.BodyLock, B, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Dig an underhook', { rot: PI, ease: -0.08 }],
  [P.BodyLock, B, G, aw, M.EnterCollarTie, P.CollarTie, me, 'Forearm frame, hips back', { rot: PI, ease: -0.3 }],
  [P.BodyLock, B, G, sd, M.HipThrow, P.SideControl, me, 'Whizzer throw', { ...TK, rot: -PI / 2, ease: -0.15 }],
  [P.BodyLock, B, D, aw, M.BreakClinch, P.None, me, 'Peel the hands', { ease: -0.35 }],

  [P.ThaiClinch, T, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Swim to over-under', { ease: 0.2 }],
  [P.ThaiClinch, T, G, aw, M.SnapDown, P.FrontHeadlock, me, 'Snap down', { ease: 0.2 }],
  [P.ThaiClinch, T, G, sd, M.Foot_Sweep, P.OpenGuardStanding, me, 'Turn and dump', { ...TK, pick: true, ease: 0.12 }],
  [P.ThaiClinch, T, D, aw, M.BreakClinch, P.None, me, 'Shove away', { ease: 0.4 }],
  [P.ThaiClinch, B, G, tw, M.LockBody, P.BodyLock, me, 'Get under and lock the body', { rot: PI, ease: -0.05 }],
  [P.ThaiClinch, B, G, aw, M.EnterCollarTie, P.CollarTie, me, 'Swim inside', { rot: PI, ease: -0.1 }],
  [P.ThaiClinch, B, G, sd, M.EnterOverUnder, P.OverUnder, me, 'Pummel in', { rot: PI, ease: -0.1 }],
  [P.ThaiClinch, B, Alt, tw, M.ShootDouble, P.DoubleLegShot, me, 'Duck to the legs', { rot: PI, ease: -0.05 }],
  [P.ThaiClinch, B, D, aw, M.BreakClinch, P.None, me, 'Posture and break', { ease: -0.22 }],

  [P.FrontHeadlock, T, G, tw, M.SnapDown, P.Turtle, me, 'Drive to the mat', { ...TK, rot: PI, ease: 0.12, arc: 0.4 }],
  [P.FrontHeadlock, T, G, aw, M.EnterThai, P.ThaiClinch, me, 'Pull up into the plum', { ease: 0.15 }],
  [P.FrontHeadlock, T, G, sd, M.TakeBack, P.RearStanding, me, 'Go behind', { rot: PI, arc: 0.45, pick: true, ease: 0.05 }],
  [P.FrontHeadlock, T, S, aw, M.GuillotinePull, P.ClosedGuard, op, 'Guillotine to guard', { rot: PI, ease: 0.15 }],
  [P.FrontHeadlock, T, D, aw, M.BreakClinch, P.None, me, 'Let go', { ease: 0.5 }],
  [P.FrontHeadlock, B, G, tw, M.ShootSingle, P.SingleLegHold, me, 'Drive to the single', { rot: PI, ease: -0.15 }],
  [P.FrontHeadlock, B, G, aw, M.EnterCollarTie, P.CollarTie, me, 'Posture out', { rot: PI, ease: -0.2 }],
  [P.FrontHeadlock, B, G, sd, M.SitOut, P.Scramble, op, 'Sit out', { ease: 0.05 }],
  [P.FrontHeadlock, B, D, aw, M.BreakClinch, P.None, me, 'Pop the head free', { ease: -0.3 }],

  [P.RearStanding, T, G, tw, M.MatReturn, P.Turtle, me, 'Mat return', { ...TK }],
  [P.RearStanding, T, G, aw, M.TakeBack, P.BackControl, me, 'Drag down with hooks', { ...TK, dz: -0.15, ease: -0.2 }],
  [P.RearStanding, T, G, sd, M.OutsideTrip, P.BackMount, me, 'Trip from behind', { ...TK, ease: -0.1 }],
  [P.RearStanding, T, Alt, tw, M.SuplexThrow, P.SideControl, me, 'Suplex', { ...TK, rot: PI }],
  [P.RearStanding, T, D, aw, M.BreakClinch, P.None, me, 'Shove off', { ease: 0.5 }],
  [P.RearStanding, B, G, tw, M.TurnInFromBack, P.OverUnder, op, 'Turn in', { ease: 0.25 }],
  [P.RearStanding, B, G, aw, M.BreakClinch, P.None, me, 'Peel the hands', { ease: -0.15 }],
  [P.RearStanding, B, G, sd, M.GranbyRoll, P.Scramble, op, 'Roll through', { ease: 0.05 }],
  [P.RearStanding, B, D, aw, M.BreakClinch, P.None, me, 'Peel the hands and run', { ease: -0.15 }],

  [P.FenceClinch, T, G, tw, M.ShootDouble, P.DoubleLegShot, me, 'Drop to the double', { ease: 0.25 }],
  [P.FenceClinch, T, G, aw, M.EnterThai, P.ThaiClinch, me, 'Take the double collar tie'],
  [P.FenceClinch, T, G, sd, M.InsideTrip, P.HalfGuard, me, 'Trip off the fence', { ...TK, pick: true, dz: -0.35, ease: 0.08 }],
  [P.FenceClinch, T, Alt, tw, M.LockBody, P.BodyLock, me, 'Lock the hands', { ease: 0.1 }],
  [P.FenceClinch, T, Alt, sd, M.ArmDragToBack, P.RearStanding, me, 'Slip to the back', { rot: PI, arc: 0.35, dz: -0.3, pick: true }],
  [P.FenceClinch, T, D, aw, M.BreakClinch, P.None, me, 'Break and step off', { ease: 0.5 }],
  [P.FenceClinch, B, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Win the underhook', { rot: PI, dz: -0.15, ease: -0.05 }],
  [P.FenceClinch, B, G, aw, M.EnterCollarTie, P.CollarTie, me, 'Frame off', { rot: PI, dz: -0.2, ease: -0.2 }],
  [P.FenceClinch, B, G, sd, M.TurnOffFence, P.FenceClinch, me, 'Turn them onto the fence', { arc: 0.38, pick: true }],
  [P.FenceClinch, B, Alt, sd, M.HipThrow, P.SideControl, me, 'Hip throw off the fence', { ...TK, rot: -PI / 2, dz: -0.4, ease: -0.05 }],
  [P.FenceClinch, B, D, aw, M.BreakClinch, P.None, me, 'Frame and circle out', { ease: -0.18 }],

  // ============================ SHOTS
  [P.DoubleLegShot, T, G, tw, M.FinishDouble, P.FullGuard, me, 'Drive through', { ...TK, dz: 0.62, ease: 0.12 }],
  [P.DoubleLegShot, T, G, aw, M.ShootSingle, P.SingleLegHold, me, 'Switch to the single', { ease: 0.25 }],
  [P.DoubleLegShot, T, G, sd, M.RunThePipe, P.SideControl, me, 'Turn the corner', { ...TK, pick: true, dz: 0.15, ease: -0.05 }],
  [P.DoubleLegShot, T, Alt, tw, M.LockBody, P.BodyLock, me, 'Climb to the body lock', { ease: 0.1 }],
  [P.DoubleLegShot, T, Alt, sd, M.InsideTrip, P.HalfGuard, me, 'Hook the far leg', { ...TK, pick: true, dz: 0.2 }],
  [P.DoubleLegShot, T, D, aw, M.BreakClinch, P.None, me, 'Bail out', { ease: 0.1 }],
  [P.DoubleLegShot, B, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Whizzer and lift', { rot: PI, counter: true, ease: -0.12 }],
  [P.DoubleLegShot, B, G, aw, M.SprawlDefend, P.SprawlPos, me, 'Sprawl', { rot: PI, counter: true }],
  [P.DoubleLegShot, B, G, sd, M.TurnOffFence, P.CollarTie, me, 'Circle out', { rot: PI, counter: true, arc: 0.2, ease: -0.3 }],
  [P.DoubleLegShot, B, S, aw, M.GuillotinePull, P.ClosedGuard, op, 'Jump guillotine', { counter: true, ease: 0.05 }],
  [P.DoubleLegShot, B, D, aw, M.SprawlDefend, P.SprawlPos, me, 'Sprawl', { rot: PI, counter: true }],

  [P.SingleLegShot, T, G, tw, M.ShootSingle, P.SingleLegHold, me, 'Finish the entry', { ease: 0.1 }],
  [P.SingleLegShot, T, D, aw, M.BreakClinch, P.None, me, 'Bail out', { ease: 0.1 }],
  [P.SingleLegShot, B, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Whizzer and lift', { rot: PI, counter: true, ease: -0.08 }],
  [P.SingleLegShot, B, G, aw, M.SprawlDefend, P.SprawlPos, me, 'Sprawl', { rot: PI, counter: true }],
  [P.SingleLegShot, B, S, aw, M.GuillotinePull, P.ClosedGuard, op, 'Jump guillotine', { counter: true }],
  [P.SingleLegShot, B, D, aw, M.SprawlDefend, P.SprawlPos, me, 'Sprawl', { rot: PI, counter: true }],

  [P.SingleLegHold, T, G, tw, M.FinishSingle, P.FullGuard, me, 'Dump to the mat', { ...TK, dz: 0.2 }],
  [P.SingleLegHold, T, G, aw, M.TakeBack, P.RearStanding, me, 'Step to the back', { rot: PI, arc: 0.4, ease: -0.05 }],
  [P.SingleLegHold, T, G, sd, M.RunThePipe, P.SideControl, me, 'Run the pipe', { ...TK }],
  [P.SingleLegHold, T, Alt, tw, M.ShootDouble, P.DoubleLegShot, me, 'Switch to the double', { ease: 0.2 }],
  [P.SingleLegHold, T, Alt, aw, M.LockBody, P.BodyLock, me, 'Climb to the body lock', { ease: -0.05 }],
  [P.SingleLegHold, T, Alt, sd, M.CatchKickSweep, P.OpenGuardStanding, me, 'Sweep the standing leg', { ...TK, ease: -0.15 }],
  [P.SingleLegHold, T, D, aw, M.BreakClinch, P.None, me, 'Drop the leg', { ease: 0.5 }],
  [P.SingleLegHold, B, G, tw, M.EnterOverUnder, P.OverUnder, me, 'Whizzer back to the clinch', { rot: PI, counter: true }],
  [P.SingleLegHold, B, G, aw, M.SprawlDefend, P.SprawlPos, me, 'Kick the leg back', { rot: PI, counter: true, ease: -0.12 }],
  [P.SingleLegHold, B, G, sd, M.HipThrow, P.SideControl, me, 'Whizzer kick-over', { ...TK, rot: -PI / 2, ease: -0.1 }],
  [P.SingleLegHold, B, S, aw, M.GuillotinePull, P.ClosedGuard, op, 'Guillotine to guard', { counter: true, ease: -0.05 }],
  [P.SingleLegHold, B, D, aw, M.BreakClinch, P.None, me, 'Limp leg out', { ease: -0.12 }],

  [P.SprawlPos, T, G, tw, M.FlattenOut, P.Turtle, me, 'Ride them down', { rot: PI, arc: 0.55, ease: 0.2 }],
  [P.SprawlPos, T, G, aw, M.SnapDown, P.FrontHeadlock, me, 'Stand up with the head', { ease: 0.35 }],
  [P.SprawlPos, T, G, sd, M.TakeBack, P.BackControl, me, 'Spin to the back', { rot: PI, arc: 0.6, pick: true, ease: -0.12 }],
  [P.SprawlPos, T, S, aw, M.GuillotinePull, P.ClosedGuard, op, 'Guillotine to guard', { rot: PI, ease: 0.15 }],
  [P.SprawlPos, T, D, aw, M.LetUp, P.None, me, 'Back away'],
  [P.SprawlPos, B, G, tw, M.ShootSingle, P.SingleLegHold, me, 'Re-shoot', { rot: PI, ease: -0.2 }],
  [P.SprawlPos, B, G, aw, M.StandFromTurtle, P.CollarTie, me, 'Fight up to the feet', { rot: PI, ease: 0.02 }],
  [P.SprawlPos, B, G, sd, M.SitOut, P.Scramble, op, 'Sit out', { ease: 0.05 }],
  [P.SprawlPos, B, Alt, tw, M.RecoverGuard, P.FullGuard, op, 'Roll to guard', { ease: 0.2 }],
  [P.SprawlPos, B, D, aw, M.StandFromTurtle, P.CollarTie, me, 'Fight up to the feet', { rot: PI, ease: 0.02 }],

  [P.Scramble, E, G, tw, M.PassToSide, P.SideControl, me, 'Win the scramble: top', { pick: true, ease: 0.15 }],
  [P.Scramble, E, G, sd, M.TakeBack, P.Turtle, me, 'Win the scramble: back', { rot: PI, arc: 0.45, ease: 0.15 }],
  [P.Scramble, E, G, aw, M.TechnicalStandup, P.None, me, 'Get to your feet', { ease: 0.45 }],
  [P.Scramble, E, Alt, tw, M.ShootDouble, P.DoubleLegShot, me, 'Shoot out of it', { ease: 0.1 }],
  [P.Scramble, E, D, aw, M.TechnicalStandup, P.None, me, 'Get to your feet', { ease: 0.45 }],

  // ============================ GUARD
  [P.FullGuard, T, G, tw, M.PassToHalf, P.HalfGuard, me, 'Knee through to half guard', PICK],
  [P.FullGuard, T, G, aw, M.PostureUp, P.FullGuard, me, 'Posture up'],
  [P.FullGuard, T, G, sd, M.PassToSide, P.SideControl, me, 'Pass around the legs', PICK],
  [P.FullGuard, T, D, aw, M.StandInGuard, P.OpenGuardStanding, me, 'Stand up', { ease: 0.15 }],
  [P.FullGuard, B, G, tw, M.CloseGuard, P.ClosedGuard, op, 'Close the guard'],
  [P.FullGuard, B, G, aw, M.HookButterfly, P.ButterflyGuard, op, 'Butterfly hooks'],
  [P.FullGuard, B, G, sd, M.ScissorSweep, P.Mount, me, 'Scissor sweep', PICK],
  [P.FullGuard, B, Alt, aw, M.HipEscape, P.FullGuard, op, 'Hip escape, make space'],
  [P.FullGuard, B, Alt, sd, M.HipBumpSweep, P.Mount, me, 'Hip bump sweep', { rot: PI, ease: -0.05 }],
  [P.FullGuard, B, D, aw, M.WallWalk, P.SeatedFence, op, 'Scoot to the fence', { fence: true, ease: 0.2 }],
  [P.FullGuard, B, D, aw, M.TechnicalStandup, P.None, me, 'Technical stand-up', { ease: -0.15 }],

  [P.ClosedGuard, T, G, tw, M.OpenGuard, P.FullGuard, me, 'Break the guard open'],
  [P.ClosedGuard, T, G, aw, M.PostureUp, P.ClosedGuard, me, 'Posture up'],
  [P.ClosedGuard, T, G, sd, M.OpenGuard, P.HalfGuard, me, 'Open and slide the knee', { pick: true, ease: -0.25 }],
  [P.ClosedGuard, T, D, aw, M.StandInGuard, P.OpenGuardStanding, me, 'Stand to open it', { ease: -0.1 }],
  [P.ClosedGuard, B, G, tw, M.TakeBack, P.BackControl, me, 'Arm drag to the back', { ease: 0 }],
  [P.ClosedGuard, B, G, aw, M.HookButterfly, P.ButterflyGuard, op, 'Open to butterfly'],
  [P.ClosedGuard, B, G, sd, M.ScissorSweep, P.Mount, me, 'Scissor sweep', PICK],
  [P.ClosedGuard, B, Alt, aw, M.HipEscape, P.FullGuard, op, 'Open and frame', { ease: 0.2 }],
  [P.ClosedGuard, B, Alt, sd, M.HipBumpSweep, P.Mount, me, 'Hip bump sweep', { rot: PI }],
  [P.ClosedGuard, B, D, aw, M.TechnicalStandup, P.None, me, 'Open and stand up', { ease: -0.25 }],

  [P.ButterflyGuard, T, G, tw, M.PassToHalf, P.HalfGuard, me, 'Flatten into half guard', PICK],
  [P.ButterflyGuard, T, G, aw, M.PostureUp, P.ButterflyGuard, me, 'Posture up'],
  [P.ButterflyGuard, T, G, sd, M.PassToSide, P.SideControl, me, 'Pass around the hooks', { pick: true, ease: 0.02 }],
  [P.ButterflyGuard, T, D, aw, M.StandInGuard, P.OpenGuardStanding, me, 'Stand up', { ease: 0.2 }],
  [P.ButterflyGuard, B, G, tw, M.UnderhookGetUp, P.SingleLegHold, me, 'Come up on the leg', { rot: PI, ease: 0.08 }],
  [P.ButterflyGuard, B, G, aw, M.HipEscape, P.FullGuard, op, 'Back to full guard', { ease: 0.25 }],
  [P.ButterflyGuard, B, G, sd, M.ButterflySweep, P.HalfGuard, me, 'Butterfly sweep', { rot: PI / 2, pick: true }],
  [P.ButterflyGuard, B, Alt, tw, M.CloseGuard, P.ClosedGuard, op, 'Close the guard'],
  [P.ButterflyGuard, B, D, aw, M.TechnicalStandup, P.None, me, 'Technical stand-up', { ease: 0.05 }],

  [P.HalfGuard, T, G, tw, M.PassToMount, P.Mount, me, 'Step through to mount'],
  [P.HalfGuard, T, G, aw, M.PostureUp, P.HalfGuard, me, 'Posture up'],
  [P.HalfGuard, T, G, sd, M.PassToSide, P.SideControl, me, 'Free the knee: side control', { ease: 0.15 }],
  [P.HalfGuard, T, Alt, tw, M.FlattenOut, P.HalfGuard, me, 'Crossface, flatten them'],
  [P.HalfGuard, T, D, aw, M.StandInGuard, P.OpenGuardStanding, me, 'Stand up', { ease: 0.2 }],
  [P.HalfGuard, B, G, tw, M.UnderhookGetUp, P.SingleLegHold, me, 'Underhook, up to the leg', { rot: PI }],
  [P.HalfGuard, B, G, aw, M.RecoverGuard, P.FullGuard, op, 'Recover full guard', { ease: 0.12 }],
  [P.HalfGuard, B, G, sd, M.BridgeAndRoll, P.HalfGuard, me, 'Half guard sweep', { ease: 0.08 }],
  [P.HalfGuard, B, Alt, tw, M.TakeBack, P.BackControl, me, 'Deep half to the back', { ease: -0.02 }],
  [P.HalfGuard, B, Alt, aw, M.HipEscape, P.HalfGuard, op, 'Hip escape, make space'],
  [P.HalfGuard, B, D, aw, M.WallWalk, P.SeatedFence, op, 'Scoot to the fence', { fence: true, ease: 0.1 }],
  [P.HalfGuard, B, D, aw, M.ToTurtle, P.Turtle, op, 'Turn to the knees', { ease: 0.15 }],

  [P.OpenGuardStanding, T, G, tw, M.DropIntoGuard, P.FullGuard, me, 'Drop into the guard'],
  [P.OpenGuardStanding, T, G, aw, M.LetUp, P.None, me, 'Back off, let them up'],
  [P.OpenGuardStanding, T, G, sd, M.PassToSide, P.SideControl, me, 'Throw the legs by', { pick: true, ease: -0.05 }],
  [P.OpenGuardStanding, T, D, aw, M.LetUp, P.None, me, 'Back off, let them up'],
  [P.OpenGuardStanding, B, G, tw, M.HookButterfly, P.ButterflyGuard, op, 'Sit up to butterfly', { ease: 0.05 }],
  [P.OpenGuardStanding, B, G, aw, M.TechnicalStandup, P.None, me, 'Technical stand-up', { ease: 0.3 }],
  [P.OpenGuardStanding, B, G, sd, M.ButterflySweep, P.FullGuard, me, 'Tripod sweep', { rot: PI, ease: -0.08 }],
  [P.OpenGuardStanding, B, D, aw, M.TechnicalStandup, P.None, me, 'Technical stand-up', { ease: 0.3 }],

  [P.SeatedFence, T, G, tw, M.PassToMount, P.Mount, me, 'Drag down and mount', { dz: -0.6, ease: -0.2 }],
  [P.SeatedFence, T, G, aw, M.PostureUp, P.SeatedFence, me, 'Posture up to strike'],
  [P.SeatedFence, T, G, sd, M.MatReturn, P.HalfGuard, me, 'Pull the legs out flat', { pick: true, dz: -0.6, ease: 0.1 }],
  [P.SeatedFence, T, Alt, sd, M.TakeBack, P.Turtle, me, 'Go round to the back', { rot: PI, arc: 0.35, dz: -0.6, ease: -0.1 }],
  [P.SeatedFence, T, D, aw, M.LetUp, P.None, me, 'Back off, let them up'],
  [P.SeatedFence, B, G, tw, M.UnderhookGetUp, P.FenceClinch, op, 'Underhook, slide up', { ease: 0.25 }],
  [P.SeatedFence, B, G, aw, M.WallWalk, P.FenceClinch, op, 'Wall walk', { ease: 0.2 }],
  [P.SeatedFence, B, G, sd, M.TechnicalStandup, P.None, me, 'Post and break away', { ease: -0.08 }],
  [P.SeatedFence, B, D, aw, M.WallWalk, P.FenceClinch, op, 'Wall walk', { ease: 0.2 }],

  // ============================ PINS
  [P.SideControl, T, G, tw, M.ToMount, P.Mount, me, 'Knee across to mount'],
  [P.SideControl, T, G, aw, M.ToKneeOnBelly, P.KneeOnBelly, me, 'Knee on belly'],
  [P.SideControl, T, G, sd, M.ToNorthSouth, P.NorthSouth, me, 'Walk to north-south'],
  [P.SideControl, T, Alt, tw, M.FlattenOut, P.SideControl, me, 'Crossface, settle the weight'],
  [P.SideControl, T, D, aw, M.LetUp, P.None, me, 'Stand up, let them up'],
  [P.SideControl, B, G, tw, M.BridgeAndRoll, P.FullGuard, me, 'Bridge and roll'],
  [P.SideControl, B, G, aw, M.RecoverGuard, P.FullGuard, op, 'Hip escape to guard'],
  [P.SideControl, B, G, sd, M.RecoverHalf, P.HalfGuard, op, 'Catch half guard', { ease: 0.05 }],
  [P.SideControl, B, Alt, aw, M.HipEscape, P.SideControl, op, 'Frame, make space'],
  [P.SideControl, B, Alt, tw, M.UnderhookGetUp, P.SingleLegHold, me, 'Underhook out the back door', { rot: PI, ease: -0.15 }],
  [P.SideControl, B, Alt, sd, M.GranbyRoll, P.Scramble, op, 'Granby roll'],
  [P.SideControl, B, D, aw, M.WallWalk, P.SeatedFence, op, 'Scoot to the fence', { fence: true, ease: -0.05 }],
  [P.SideControl, B, D, aw, M.ToTurtle, P.Turtle, op, 'Turn to the knees'],

  [P.NorthSouth, T, G, tw, M.BackToSide, P.SideControl, me, 'Back to side control', PICK],
  [P.NorthSouth, T, G, aw, M.ToKneeOnBelly, P.KneeOnBelly, me, 'Knee on belly', { ease: -0.1 }],
  [P.NorthSouth, T, G, sd, M.ToMount, P.Mount, me, 'Spin to mount', { ease: -0.2 }],
  [P.NorthSouth, T, D, aw, M.LetUp, P.None, me, 'Stand up, let them up'],
  [P.NorthSouth, B, G, tw, M.BridgeAndRoll, P.SideControl, me, 'Bridge and roll', { ease: -0.05 }],
  [P.NorthSouth, B, G, aw, M.RecoverGuard, P.FullGuard, op, 'Swing the legs back to guard', { rot: PI }],
  [P.NorthSouth, B, G, sd, M.GranbyRoll, P.Scramble, op, 'Roll out', { rot: PI }],
  [P.NorthSouth, B, D, aw, M.ToTurtle, P.Turtle, op, 'Turn to the knees', { ease: 0.05, dz: -0.7, arc: 0.5 }],

  [P.KneeOnBelly, T, G, tw, M.ToMount, P.Mount, me, 'Slide to mount', { ease: 0.15 }],
  [P.KneeOnBelly, T, G, aw, M.PostureUp, P.KneeOnBelly, me, 'Posture up to strike'],
  [P.KneeOnBelly, T, G, sd, M.BackToSide, P.SideControl, me, 'Settle to side control'],
  [P.KneeOnBelly, T, D, aw, M.LetUp, P.None, me, 'Stand up, let them up'],
  [P.KneeOnBelly, B, G, tw, M.UnderhookGetUp, P.SingleLegHold, me, 'Hook the leg, come up', { rot: PI, ease: 0.02 }],
  [P.KneeOnBelly, B, G, aw, M.RecoverGuard, P.FullGuard, op, 'Hip escape to guard', { ease: 0.15 }],
  [P.KneeOnBelly, B, G, sd, M.RecoverHalf, P.HalfGuard, op, 'Catch half guard', { ease: 0.15 }],
  [P.KneeOnBelly, B, D, aw, M.ToTurtle, P.Turtle, op, 'Turn to the knees', { ease: 0.15 }],

  [P.Mount, T, G, tw, M.FlattenOut, P.Mount, me, 'Climb high, settle'],
  [P.Mount, T, G, aw, M.PostureUp, P.Mount, me, 'Posture up to strike'],
  [P.Mount, T, G, sd, M.TakeBack, P.BackControl, me, 'Take the back', { rot: PI, ease: -0.12 }],
  [P.Mount, T, Alt, sd, M.BackToSide, P.SideControl, me, 'Back to side control', PICK],
  [P.Mount, T, D, aw, M.LetUp, P.None, me, 'Stand up, let them up'],
  [P.Mount, B, G, tw, M.BridgeAndRoll, P.FullGuard, me, 'Bridge and roll', { ease: 0.02 }],
  [P.Mount, B, G, aw, M.RecoverGuard, P.FullGuard, op, 'Elbow escape to guard', { ease: -0.12 }],
  [P.Mount, B, G, sd, M.RecoverHalf, P.HalfGuard, op, 'Elbow escape to half guard', { ease: -0.02 }],
  [P.Mount, B, Alt, aw, M.HipEscape, P.Mount, op, 'Frame, make space', { ease: -0.1 }],
  [P.Mount, B, D, aw, M.ToTurtle, P.BackMount, op, 'Turn over (gives the back)', { ease: 0.3 }],

  // ============================ BACK
  [P.Turtle, T, G, tw, M.TakeBack, P.BackControl, me, 'Hooks in', { ease: 0.05 }],
  [P.Turtle, T, G, aw, M.SnapDown, P.FrontHeadlock, me, 'Spin to the head', { rot: PI, arc: 0.55, ease: 0.2 }],
  [P.Turtle, T, G, sd, M.BackToSide, P.SideControl, me, 'Roll them to their back', { ease: -0.2 }],
  [P.Turtle, T, Alt, tw, M.FlattenOut, P.BackMount, me, 'Flatten them out', { ease: -0.2 }],
  [P.Turtle, T, D, aw, M.LetUp, P.None, me, 'Stand up, let them up'],
  [P.Turtle, B, G, tw, M.ShootSingle, P.SingleLegHold, me, 'Turn in on the leg', { rot: PI, ease: -0.2 }],
  [P.Turtle, B, G, aw, M.StandFromTurtle, P.RearStanding, op, 'Stand up', { ease: 0.1 }],
  [P.Turtle, B, G, sd, M.SitOut, P.Scramble, op, 'Sit out', { ease: 0.05 }],
  [P.Turtle, B, Alt, sd, M.GranbyRoll, P.FullGuard, op, 'Granby roll to guard', { ease: 0.15 }],
  [P.Turtle, B, D, aw, M.StandFromTurtle, P.RearStanding, op, 'Stand up', { ease: 0.1 }],

  [P.BackControl, T, G, tw, M.FlattenOut, P.BackMount, me, 'Flatten them out'],
  [P.BackControl, T, G, aw, M.BackToSide, P.SideControl, me, 'Give it up for side control', { rot: PI, pick: true, ease: 0.1 }],
  [P.BackControl, T, G, sd, M.ToMount, P.Mount, me, 'Roll to mount', { rot: PI }],
  [P.BackControl, T, D, aw, M.LetUp, P.None, me, 'Unhook and stand'],
  [P.BackControl, B, G, tw, M.TurnInFromBack, P.FullGuard, me, 'Turn in to their guard', { rot: PI }],
  [P.BackControl, B, G, aw, M.StandFromTurtle, P.RearStanding, op, 'Stand up with them on you', { ease: -0.12 }],
  [P.BackControl, B, G, sd, M.ShakeOffBack, P.HalfGuard, op, 'Slide the hips to the mat', { rot: PI, ease: 0.08 }],
  [P.BackControl, B, D, aw, M.StandFromTurtle, P.RearStanding, op, 'Stand up with them on you', { ease: -0.12 }],

  [P.BackMount, T, G, tw, M.FlattenOut, P.BackMount, me, 'Hips in, flatten'],
  [P.BackMount, T, G, aw, M.PostureUp, P.BackMount, me, 'Posture up to strike'],
  [P.BackMount, T, G, sd, M.BackToSide, P.SideControl, me, 'Slide off to side control', PICK],
  [P.BackMount, T, D, aw, M.LetUp, P.None, me, 'Stand up, let them up'],
  [P.BackMount, B, G, tw, M.TurnInFromBack, P.Mount, op, 'Turn to face them', { ease: 0.25 }],
  [P.BackMount, B, G, aw, M.ToTurtle, P.Turtle, op, 'Get to the knees', { ease: -0.1 }],
  [P.BackMount, B, G, sd, M.ShakeOffBack, P.HalfGuard, op, 'Slide out to half guard', { ease: -0.05 }],
  [P.BackMount, B, D, aw, M.ToTurtle, P.Turtle, op, 'Get to the knees', { ease: -0.1 }],

  // ============================ AUTOMATIC (no input: fam/dir are nominal and never matched, see AUTO)
];
/** Edges the engine starts by itself. Same shape, never offered to a player. */
const AUTO_ROWS: readonly [P, By, M, P, boolean, string, Opt?][] = [
  [P.CollarTie, E, M.PushToFence, P.FenceClinch, me, 'Pressed to the fence', {}],
  [P.OverUnder, E, M.PushToFence, P.FenceClinch, me, 'Pressed to the fence', {}],
  [P.DoubleUnderhooks, E, M.PushToFence, P.FenceClinch, me, 'Pressed to the fence', {}],
  [P.ThaiClinch, E, M.PushToFence, P.FenceClinch, me, 'Pressed to the fence', {}],
  [P.BodyLock, E, M.PushToFence, P.FenceClinch, me, 'Pressed to the fence', {}],
  [P.Scramble, E, M.Stalemate, P.CollarTie, me, 'Both back to the feet', {}],
  [P.SingleLegHold, B, M.Stalemate, P.CollarTie, me, 'Leg lost', { rot: PI }],
  [P.DoubleLegShot, B, M.SprawlDefend, P.SprawlPos, me, 'Stuffed', { rot: PI }],
  [P.SingleLegShot, B, M.SprawlDefend, P.SprawlPos, me, 'Stuffed', { rot: PI }],
  // coming together from standing (see tryEnterGrapple)
  [P.CollarTie, T, M.EnterCollarTie, P.CollarTie, me, 'Tie up', {}],
  [P.ThaiClinch, T, M.EnterThai, P.ThaiClinch, me, 'Double collar tie', {}],
  [P.DoubleLegShot, T, M.ShootDouble, P.DoubleLegShot, me, 'Double leg', {}],
  [P.SingleLegHold, T, M.ShootSingle, P.SingleLegHold, me, 'Catch the kick', {}],
  // the referee stands them up: every ground position needs a way out for the man on top (the others have one of their own)
  [P.FullGuard, T, M.LetUp, P.None, me, 'Stood up', {}],
  [P.ClosedGuard, T, M.LetUp, P.None, me, 'Stood up', {}],
  [P.HalfGuard, T, M.LetUp, P.None, me, 'Stood up', {}],
  [P.ButterflyGuard, T, M.LetUp, P.None, me, 'Stood up', {}],
  [P.OpenGuardStanding, T, M.KnockdownFollow, P.FullGuard, me, 'Follow them down', {}],
  [P.OpenGuardStanding, T, M.KnockdownFollow, P.SideControl, me, 'Follow them down', {}],
  [P.OpenGuardStanding, T, M.KnockdownFollow, P.Mount, me, 'Follow them down', {}],
  // free positions handed to the opponent when a gamble goes wrong
  [P.OverUnder, E, M.TakeBack, P.RearStanding, me, 'Throw blocked: back taken', { rot: PI, arc: 0.4 }],
  [P.BodyLock, T, M.TakeBack, P.RearStanding, me, 'Throw blocked: back taken', { rot: PI, arc: 0.4 }],
  [P.DoubleUnderhooks, E, M.TakeBack, P.RearStanding, me, 'Throw blocked: back taken', { rot: PI, arc: 0.4 }],
  [P.SingleLegHold, T, M.TakeBack, P.RearStanding, me, 'Kick-over blocked: back taken', { rot: PI, arc: 0.4 }],
  [P.FenceClinch, T, M.TakeBack, P.RearStanding, me, 'Throw blocked: back taken', { rot: PI, arc: 0.35, dz: -0.3 }],
];
const mk = (i: number, from: P, by: By, fam: Fam, dir: Dir, move: M, to: P, moverTop: boolean, label: string, o: Opt = {}): Edge => ({
  i, from, by, fam, dir, move, to, moverTop, label, rot: o.rot ?? 0, dz: o.dz ?? 0, ease: o.ease ?? 0, fence: !!o.fence, pick: !!o.pick,
  counter: !!o.counter, takedown: !!o.takedown, arc: o.arc ?? 0, punish: -1,
  // Answer like with like, except a shot: hips go back, whatever the shooter is pressing.
  stop: move === M.ShootDouble || move === M.ShootSingle ? Dir.Away : dir,
});
/** All edges: the ones players choose first, then the automatic ones. */
export const EDGES: readonly Edge[] = [
  ...R.map((r, i) => mk(i, ...r)),
  ...AUTO_ROWS.map(([from, by, move, to, moverTop, label, o], i) => mk(R.length + i, from, by, Fam.G, Dir.Toward, move, to, moverTop, label, o)),
];
// Ways out of a failed submission. Reuse a player's row where the same move already exists.
for (const u of SUB_ENTRIES) if (u.out) {
  const by = 1 - u.role;
  if (!activeEdge(u.pos, u.out.move, u.out.to, by)) (EDGES as Edge[]).push(mk(EDGES.length, u.pos, by, Fam.G, Dir.Toward, u.out.move, u.out.to, u.out.defTop, 'Escape', { rot: u.out.rot }));
}
export const PLAYER_EDGE_COUNT = R.length;

const empty: readonly Edge[] = [];
const byRole: (readonly Edge[])[] = [];
for (let p = 0; p < P.COUNT; p++) for (let role = 0; role < 2; role++) {
  const es = EDGES.filter((e) => e.i < PLAYER_EDGE_COUNT && e.from === p && (e.by === By.Either || e.by === role));
  byRole.push(es.length ? es : empty);
}
/** Everything a role (0 top, 1 bottom) can choose from a position. */
export const edgesFrom = (p: number, role: number): readonly Edge[] => byRole[p * 2 + role];

/** The edge a button family + direction means here. Mod falls back to the plain technique, then to nothing. */
export function findEdge(p: number, role: number, fam: Fam, dir: Dir, nearFence: boolean): Edge | null {
  const es = byRole[p * 2 + role];
  let any: Edge | null = null;
  for (let k = 0; k < es.length; k++) {
    const e = es[k];
    if (e.fam !== fam || (e.fence && !nearFence)) continue;
    if (e.dir === dir) return e;
    if (!any) any = e;
  }
  // Where there is no alternate technique, Mod changes nothing: better the plain one than a button that does nothing.
  if (fam === Fam.Alt) return findEdge(p, role, Fam.G, dir, nearFence);
  // Disengage has one meaning per position, whatever the stick is doing. Everything else must be asked for exactly.
  return fam === Fam.D ? any : null;
}
export function autoEdge(p: number, role: number, move: M): Edge | null {
  for (let k = PLAYER_EDGE_COUNT; k < EDGES.length; k++) { const e = EDGES[k]; if (e.from === p && e.move === move && (e.by === By.Either || e.by === role)) return e; }
  return null;
}
/** The edge currently being played, from what is in the state. */
export function activeEdge(p: number, move: number, to: number, moverRole: number): Edge | null {
  for (let k = 0; k < EDGES.length; k++) { const e = EDGES[k]; if (e.from === p && e.move === move && e.to === to && (e.by === By.Either || e.by === moverRole)) return e; }
  return null;
}
for (const e of EDGES) if (e.move === M.HipThrow || e.move === M.LateralDrop) {
  // the one who defends a throw is on the other role
  const p = EDGES.find((x) => x.i >= PLAYER_EDGE_COUNT && x.from === e.from && x.move === M.TakeBack && (x.by === By.Either || x.by !== e.by));
  if (p) (e as { punish: number }).punish = p.i;
}

// ------------------------------------------------------------------------------------------ frames
/** How the frame moves over one edge, in the START frame. */
export interface FrameDelta { x: number; z: number; yaw: number }
const deltas: FrameDelta[] = [];
/**
 * As a rule the non-mover's root stays where it is in the world (they are the one being acted on), plus the edge's own travel.
 * Index: edge * 8 + moverRole * 4 + fromSide * 2 + toSide.
 */
for (const e of EDGES) for (let mr = 0; mr < 2; mr++) for (let fs = 0; fs < 2; fs++) for (let ts = 0; ts < 2; ts++) {
  const flip = e.by === By.Either && mr === 1 ? PI : 0;
  // The mirrored variant turns the other way round, half turns included.
  const yaw = wrapAngle(flip + e.rot) * (fs === 1 ? -1 : 1);
  const a = POSITIONS[e.from], b = POSITIONS[e.to], s = dsin(yaw), c = dcos(yaw);
  /** Frame shift that leaves this fighter (0 = was top, 1 = was bottom) exactly where they were. */
  const keep = (was: number): [number, number] => {
    const from = was === 0 ? a.top : a.bottom, to = (was === mr) === e.moverTop ? b.top : b.bottom;
    const fx = fs === 1 ? -from.x : from.x, tx = ts === 1 ? -to.x : to.x;
    // rotate the end-frame offset into the start frame: +Z -> (s, c), +X -> (c, -s)
    return [fx - (tx * c + to.z * s), from.z - (-tx * s + to.z * c)];
  };
  let [x, z] = keep(1 - mr);
  // Working free from underneath moves both men; nobody slides a metre along the canvas alone.
  if (mr === 1 && !a.standing && !b.standing) { const own = keep(1); x = (x + own[0]) / 2; z = (z + own[1]) / 2; }
  deltas.push(e.to === P.None ? { x: 0, z: 0, yaw: 0 } : { x, z: z + (e.by === By.Either && mr === 1 ? -e.dz : e.dz), yaw });
}
export const frameDelta = (e: Edge, moverRole: number, fromSide: number, toSide: number): FrameDelta =>
  deltas[e.i * 8 + moverRole * 4 + fromSide * 2 + toSide];
