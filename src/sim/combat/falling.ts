/** How a man goes down, read from the record of it (FallState). The picture draws it and the simulation takes his root to where he comes to lie, so both have to agree. */
import { CAGE_APOTHEM, CAGE_SIDES } from '../../shared/constants';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z } from '../cage';
import { dcos, dsin } from '../../shared/math';
import { Region } from '../../shared/ids';
import type { FallState } from '../../shared/state';

/** `stiff`: he locks up and goes over like a tree. `drop`: his legs are gone and he comes down on them where he stands. `spin`: turned round by it as he goes. `face`: forward, over his own knees. */
export type FallStyle = 'stiff' | 'drop' | 'spin' | 'face';
/** From where he stands to the fence, the way the blow sends him, m, and which of the eight sides that is. */
export function behind(f: FallState): { room: number; side: number } { let d = 99, n = 0; for (let i = 0; i < CAGE_SIDES; i++) { const c = f.dx * CAGE_NORMALS_X[i] + f.dz * CAGE_NORMALS_Z[i]; if (c <= 0.05) continue; const e = (CAGE_APOTHEM - f.x * CAGE_NORMALS_X[i] - f.z * CAGE_NORMALS_Z[i]) / c; if (e < d) { d = e; n = i; } } return { room: d, side: n }; }
const room = (f: FallState): number => behind(f).room;
/** Seen from him: is he sent back, or across? Hooks turn him, straight ones lay him out, what comes from above folds him forward. */
export function fallStyle(f: FallState): FallStyle {
  if (f.region !== Region.Head) return f.out ? 'face' : 'drop';
  const sn = dsin(f.yaw), cs = dcos(f.yaw), back = -(f.dx * sn + f.dz * cs), side = f.dx * cs - f.dz * sn, going = f.vx * sn + f.vz * cs, u = f.seed;
  if (Math.abs(side) > 0.55) return u < 0.75 ? 'spin' : 'drop';
  if (f.dy < -0.2 || going > 0.5) return u < 0.7 ? 'face' : 'drop';
  return f.out && u < 0.45 && room(f) > 2 ? 'stiff' : back > 0.2 && u > 0.8 ? 'face' : 'drop';
}
/** Ticks a man who is out takes to get there, and how far from where he stood his hips come down, the way the blow sent him, m. */
export const LAND_TICKS = 30;
export function landsAway(f: FallState): number { if (!f.n || !f.out || f.region !== Region.Head) return 0; const h = fallStyle(f); return Math.max(0, Math.min(h === 'stiff' ? 0.9 : h === 'spin' ? 0.45 : 0.35, room(f) - 0.35)); }
