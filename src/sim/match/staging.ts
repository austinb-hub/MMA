/** Walking fighters around while nobody is fighting: introductions, corners, back to the marks. */
import type { FighterState, MatchState } from '../../shared/state';
import { Mode } from '../../shared/ids';
import { DT } from '../../shared/constants';
import { RISE_ON } from './timing';
import { PI, angleDelta, approach, clamp, dcos, yawTo } from '../../shared/math';

export const CORNER_Z = 3.65;
export const MARK_Z = 1.6;
/** Where each stands when the night begins: face to face in the middle, as the menus show them (render/gfx/renderer.ts, `idle`). */
export const HOME_Z = 1.45;
/** Half the distance between two fighters touching gloves. */
export const TOUCH_Z = 0.62;
/** Blue starts at -Z. */
export const sideOf = (i: number): number => (i === 0 ? -1 : 1);

/** Clears anything mid-swing. Condition, damage and stats are untouched. */
export function settle(f: FighterState, mode: Mode): void {
  if (f.mode !== mode) { f.mode = mode; f.modeT = 0; }
  const a = f.action;
  a.kind = a.strike = a.phase = a.t = a.startup = a.active = a.recovery = a.power = a.zone = a.dir = a.combo = a.seq = 0;
  a.resolved = -1;
  f.guard = f.guardT = f.headMove = f.headT = f.hx = f.hy = f.hz = f.weight = 0;
  f.buffer = f.bufferT = f.next = f.offbeat = 0;
  f.balance = 1; f.kx = f.kz = 0;
}
/** A skipped introduction or break: they are on their way out already, so nothing has to start from standing. */
export function placeComing(s: MatchState): void { for (let i = 0; i < 2; i++) { const f = s.fighters[i]; settle(f, Mode.Walkout); placeAt(f, i, CORNER_Z - 0.35); f.vz = -sideOf(i) * 1.05; } }
export function placeAt(f: FighterState, i: number, z: number): void {
  f.x = 0; f.z = sideOf(i) * z; f.vx = f.vz = f.kx = f.kz = 0; f.yaw = i === 0 ? 0 : PI;
}
const WALK = 1.3, WALK_ACCEL = 1.8, TURN = 3.2;

/** One tick of walking to a spot, then turning to face `faceZ` on the centre line. */
export function walkTo(f: FighterState, x: number, z: number, faceZ: number, faceX = 0): boolean {
  const dx = x - f.x, dz = z - f.z, d = Math.sqrt(dx * dx + dz * dz), there = d < 0.05;
  // Ease off over the last stride so nobody stops dead.
  const sp = there ? 0 : clamp(d * 2.2, 0.18, WALK + clamp((d - 2.5) * 0.3, 0, 0.7)) * (d > 0.45 ? clamp(0.25 + 1.1 * dcos(angleDelta(f.yaw, yawTo(f.x, f.z, x, z))), 0.12, 1) : 1); // he turns first and then walks
  f.kx = f.kz = 0; f.vx = approach(f.vx, there ? 0 : (dx / d) * sp, WALK_ACCEL * DT);
  f.vz = approach(f.vz, there ? 0 : (dz / d) * sp, WALK_ACCEL * DT);
  f.x += f.vx * DT; f.z += f.vz * DT;
  const want = d > 0.45 ? yawTo(f.x, f.z, x, z) : yawTo(f.x, f.z, faceX, faceZ);
  f.yaw += clamp(angleDelta(f.yaw, want), -TURN * DT, TURN * DT);
  return there;
}
/** Getting loose: a step to the side, a step back, never far from the spot. Metres, left and right of it and towards the middle; a new one about every second. */
const LOOSE = [[0, 0], [0.24, 0.1], [-0.1, 0.24], [-0.3, 0.12], [-0.04, 0.02], [0.2, 0.22], [0.32, 0.06], [0.02, 0.16]] as const;
/** On his feet in front of his corner, facing the other man and never quite still. `t` ticks of it so far. */
export function getLoose(f: FighterState, i: number, z: number, t: number): void {
  const [x, on] = LOOSE[Math.floor(t / 62 + i * 3) & 7], e = sideOf(i);
  glide(f, x * e, e * (z - on), 0.75, 2.6);
}
/** Off the stool: `u` 0..1 of the way from it to where he stands. */
export function offStool(f: FighterState, i: number, u: number, rate: number): void {
  const e = sideOf(i), k = u * u * (3 - 2 * u); f.kx = f.kz = 0; f.vx = 0; f.vz = -e * RISE_ON * 6 * u * (1 - u) * rate; f.x *= 0.94; f.z = e * (CORNER_Z - RISE_ON * k); f.yaw += clamp(angleDelta(f.yaw, f.z < 0 ? 0 : PI), -TURN * DT, TURN * DT);
}
/** Goes to a spot with his eyes on the other corner: sideways, backwards or forwards, it is all footwork. */
function glide(f: FighterState, x: number, z: number, most: number, accel: number, brake = 2.6): void {
  const dx = x - f.x, dz = z - f.z, d = Math.sqrt(dx * dx + dz * dz), sp = d < 0.02 ? 0 : Math.min(most, d * brake);
  f.kx = f.kz = 0; f.vx = approach(f.vx, sp ? (dx / d) * sp : 0, accel * DT); f.vz = approach(f.vz, sp ? (dz / d) * sp : 0, accel * DT);
  f.x += f.vx * DT; f.z += f.vz * DT; f.yaw += clamp(angleDelta(f.yaw, f.z < 0 ? 0 : PI), -TURN * DT, TURN * DT);
}
/** The last seconds before a bell, `left` ticks of them: to his mark in his stance. Coming out of his corner he is still moving when it goes. */
export function comeOut(s: MatchState, left: number): void {
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], e = sideOf(i), on = f.z * e > MARK_Z - 0.02 && left > 0 && f.vz * e < 0.05 && (f.z * e > MARK_Z + 0.25 || f.vz * e < -0.2); // still to come, not to step back
    // he walks through his mark as the bell goes, he does not stop on it
    if (on) glide(f, 0, e * (MARK_Z - 0.2), clamp((f.z * e - MARK_Z + 0.2) / (left * DT + 0.35), 0.35, 1.7), 4, 9); else glide(f, 0, e * MARK_Z, 0.78, 4);
  }
}
/** For the cards: one on either side of the referee, all three towards the same side of the hall. */
export function lineUp(s: MatchState): void {
  for (let i = 0; i < 2; i++) walkTo(s.fighters[i], 0, sideOf(i) * 0.74, sideOf(i) * 0.25, 2.4);
}
/** Both walk to `z` on their own side of the cage and face the middle. */
export function walkBoth(s: MatchState, z: number): void {
  for (let i = 0; i < 2; i++) walkTo(s.fighters[i], 0, sideOf(i) * z, -sideOf(i) * 0.01);
}
