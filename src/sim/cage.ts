/** Cage geometry shared by combat, grappling, AI and the renderer. Panel k's outward normal points at angle k*45deg (yaw convention). */
import { CAGE_APOTHEM, CAGE_SIDES, FENCE_BODY_MARGIN } from '../shared/constants';
import { TAU, dcos, dsin } from '../shared/math';
const NX: number[] = [], NZ: number[] = [];
for (let k = 0; k < CAGE_SIDES; k++) { NX.push(dsin((k * TAU) / CAGE_SIDES)); NZ.push(dcos((k * TAU) / CAGE_SIDES)); }
export const CAGE_NORMALS_X: readonly number[] = NX, CAGE_NORMALS_Z: readonly number[] = NZ;
/** Distance from a point to the nearest fence panel (negative = outside) and that panel's index. */
export function fenceDistance(x: number, z: number): { dist: number; panel: number } {
  let dist = 1e9, panel = 0;
  for (let k = 0; k < CAGE_SIDES; k++) { const d = CAGE_APOTHEM - (x * NX[k] + z * NZ[k]); if (d < dist) { dist = d; panel = k; } }
  return { dist, panel };
}
/** Push a body back inside and kill outward velocity. Returns the speed at which it hit the fence (0 = no contact). */
export function constrainToCage(f: { x: number; z: number; vx: number; vz: number }, margin = FENCE_BODY_MARGIN): number {
  let hit = 0;
  for (let k = 0; k < CAGE_SIDES; k++) {
    const over = f.x * NX[k] + f.z * NZ[k] - (CAGE_APOTHEM - margin);
    if (over <= 0) continue;
    f.x -= NX[k] * over; f.z -= NZ[k] * over;
    const v = f.vx * NX[k] + f.vz * NZ[k];
    if (v > 0) { f.vx -= NX[k] * v; f.vz -= NZ[k] * v; if (v > hit) hit = v; }
  }
  return hit;
}
