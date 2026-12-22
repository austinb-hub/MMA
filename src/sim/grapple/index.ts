/** OWNER: Agent 2. FOUNDATION STUB: enters a collar tie and can break it. Replace. */
import type { InputFrame } from '../../shared/input';
import { Btn, held } from '../../shared/input';
import type { Emit, GrappleState, MatchState } from '../../shared/state';
import { Mode, Pos } from '../../shared/ids';

export function createGrappleState(): GrappleState {
  return {
    pos: 0, top: 0, side: 0, t: 0, x: 0, z: 0, yaw: 0,
    move: 0, mover: 0, to: 0, toTop: 0, toSide: 0, mt: 0, mdur: 0, contest: 0, success: -1,
    control: 0, posture: 0, pressure: 0, fence: 0, stall: 0,
    sub: { id: 0, attacker: -1, stage: 0, t: 0, progress: 0, tightness: 0, defense: 0, ax: 0, ay: 0, dx: 0, dy: 0, danger: 0 },
  };
}
/**
 * CONTRACT with combat. Combat calls this (it never writes grapple state itself) when a fighter commits
 * to a tie-up/shot, a kick is caught, or a knockdown is followed to the floor. Returns true if grappling began.
 */
export type GrappleEntry = 'tieUp' | 'shootDouble' | 'shootSingle' | 'caughtKick' | 'knockdownFollow' | 'thaiPlum' | 'guillotinePull';
export function tryEnterGrapple(s: MatchState, who: number, _entry: GrappleEntry, _emit: Emit): boolean {
  const a = s.fighters[who], b = s.fighters[1 - who], g = s.grapple;
  g.pos = Pos.CollarTie; g.top = who; g.t = 0;
  g.x = (a.x + b.x) / 2; g.z = (a.z + b.z) / 2; g.yaw = a.yaw;
  a.mode = b.mode = Mode.Grappling; a.modeT = b.modeT = 0;
  return true;
}
export function stepGrapple(s: MatchState, inputs: readonly [InputFrame, InputFrame], _emit: Emit): void {
  const g = s.grapple; g.t++;
  for (let i = 0; i < 2; i++) if (held(inputs[i], Btn.Disengage) && g.t > 30) {
    g.pos = Pos.None; for (const f of s.fighters) { f.mode = Mode.Standing; f.modeT = 0; }
    return;
  }
}
