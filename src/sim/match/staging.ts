/** Walking fighters around while nobody is fighting: introductions, corners, back to the marks. */
import type { FighterState, MatchState } from '../../shared/state';
import { Mode } from '../../shared/ids';
import { DT } from '../../shared/constants';
import { PI, angleDelta, approach, clamp, yawTo } from '../../shared/math';

export const CORNER_Z = 3.65;
export const MARK_Z = 1.6;
/** Half the distance between two fighters touching gloves. */
export const TOUCH_Z = 0.62;
/** Blue starts at -Z. */
export const sideOf = (i: number): number => (i === 0 ? -1 : 1);

/** Clears anything mid-swing. Condition, damage and stats are untouched. */
export function settle(f: FighterState, mode: Mode): void {
  if (f.mode !== mode) { f.mode = mode; f.modeT = 0; }
  const a = f.action;
  a.kind = a.strike = a.phase = a.t = a.startup = a.active = a.recovery = a.power = a.zone = a.dir = a.combo = 0;
  a.resolved = -1;
  f.guard = f.guardT = f.headMove = f.headT = f.hx = f.hy = f.hz = f.weight = 0;
  f.buffer = f.bufferT = 0;
  f.balance = 1;
}
export function placeAt(f: FighterState, i: number, z: number): void {
  f.x = 0; f.z = sideOf(i) * z; f.vx = f.vz = 0; f.yaw = i === 0 ? 0 : PI;
}
const WALK = 1.25, WALK_ACCEL = 3.2, TURN = 4.5;

/** One tick of walking to a spot, then turning to face `faceZ` on the centre line. */
export function walkTo(f: FighterState, x: number, z: number, faceZ: number): boolean {
  const dx = x - f.x, dz = z - f.z, d = Math.sqrt(dx * dx + dz * dz), there = d < 0.05;
  // Ease off over the last stride so nobody stops dead.
  const sp = there ? 0 : clamp(d * 2.2, 0.18, WALK);
  f.vx = approach(f.vx, there ? 0 : (dx / d) * sp, WALK_ACCEL * DT);
  f.vz = approach(f.vz, there ? 0 : (dz / d) * sp, WALK_ACCEL * DT);
  f.x += f.vx * DT; f.z += f.vz * DT;
  const want = d > 0.45 ? yawTo(f.x, f.z, x, z) : yawTo(f.x, f.z, 0, faceZ);
  f.yaw += clamp(angleDelta(f.yaw, want), -TURN * DT, TURN * DT);
  return there;
}
/** Two men who lay on each other make room: slowly apart along the line between them, until each has space to stand in. */
export function stepApart(s: MatchState): void {
  const [a, b] = s.fighters; let dx = b.x - a.x, dz = b.z - a.z; const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 0.02) { dx = 0; dz = 1; } else { dx /= d; dz /= d; }
  const v = clamp((1.1 - d) * 1.6, 0, 0.55);
  for (let i = 0; i < 2; i++) { const f = s.fighters[i], e = i === 0 ? -1 : 1; f.vx = approach(f.vx, dx * v * e, WALK_ACCEL * DT); f.vz = approach(f.vz, dz * v * e, WALK_ACCEL * DT); f.x += f.vx * DT; f.z += f.vz * DT; }
}
/** Both walk to `z` on their own side of the cage and face the middle. */
export function walkBoth(s: MatchState, z: number): void {
  for (let i = 0; i < 2; i++) walkTo(s.fighters[i], 0, sideOf(i) * z, -sideOf(i) * 0.01);
}
