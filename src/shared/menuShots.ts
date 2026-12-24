/** Where the camera stands behind the menus. The renderer flies there; the menus lay their text on the mat by the same numbers, also before there is a picture. */
import type { MenuShot } from './renderer';

/** What it looks at (metres), from which way (radians), how far, how wide. `side`: how far right of the middle that stands, shares of half the picture. `wide`: needs the width of a 16:9 picture. */
export interface Shot { x: number; y: number; z: number; yaw: number; pitch: number; d: number; fov: number; soft: number; side: number; wide: boolean }
/** Half the distance between the two men: where the introduction begins as well (sim/match/staging.ts). */
const HOME = 1.45;
export const MENU_SHOTS: Readonly<Record<MenuShot, Shot>> = {
  top: { x: 0, y: 0, z: 0, yaw: Math.PI / 2, pitch: 1.5692, d: 5.95, fov: 43.96, soft: 0.004, side: 0, wide: true },
  face: { x: -0.12, y: 0.3, z: 0, yaw: Math.PI / 2, pitch: 0.6386, d: 5.704, fov: 40, soft: 0.006, side: 0, wide: true },
  blue: { x: 0, y: 0.98, z: -HOME, yaw: 2.2, pitch: 0.05, d: 4.5, fov: 29, soft: 0.0085, side: 0.6, wide: false },
  red: { x: 0, y: 0.98, z: HOME, yaw: 0.94, pitch: 0.05, d: 4.5, fov: 29, soft: 0.0085, side: 0.6, wide: false },
};
export const shotDistance = (s: Shot, aspect: number): number => s.d * (s.wide ? Math.max(1, 16 / 9 / aspect) : 1);
/** Pixels of the menus' own drawing to a metre of mat, and where its corner is. */
export const MAT = { px: 300, x: 1.6, z: -4 } as const;
/** From a view-projection matrix to the CSS matrix that lays such a drawing on the mat. */
export function matMatrix(e: ArrayLike<number>, w: number, h: number, out: number[]): number[] {
  const S = 1 / MAT.px, col = (k: number, ax: number, az: number, aw: number): void => { const cx = e[0] * ax + e[8] * az + e[12] * aw, cy = e[1] * ax + e[9] * az + e[13] * aw, cw = e[3] * ax + e[11] * az + e[15] * aw; out[k] = (w / 2) * (cx + cw); out[k + 1] = (h / 2) * (cw - cy); out[k + 2] = 0; out[k + 3] = cw; };
  col(0, 0, S, 0); col(4, -S, 0, 0); out[8] = out[9] = out[11] = 0; out[10] = 1; col(12, MAT.x, MAT.z, 1); return out;
}
/** The same for a shot that nobody has flown to yet. */
export function shotMatrix(m: MenuShot, w: number, h: number, out: number[]): number[] {
  const s = MENU_SHOTS[m], a = w / Math.max(1, h), d = shotDistance(s, a), sy = Math.sin(s.yaw), cy = Math.cos(s.yaw), sp = Math.sin(s.pitch), cp = Math.cos(s.pitch), F = [sy * cp, -sp, cy * cp], R = [-cy, 0, sy], U = [sy * sp, cp, cy * sp], P = [s.x - F[0] * d, s.y - F[1] * d, s.z - F[2] * d], f = 1 / Math.tan((s.fov * Math.PI) / 360), dot = (v: number[]): number => v[0] * P[0] + v[1] * P[1] + v[2] * P[2], e = new Array<number>(16).fill(0);
  for (let k = 0; k < 3; k++) { e[k * 4] = (f / a) * R[k] + s.side * F[k]; e[k * 4 + 1] = f * U[k]; e[k * 4 + 3] = F[k]; } e[12] = -(f / a) * dot(R) - s.side * dot(F); e[13] = -f * dot(U); e[15] = -dot(F); return matMatrix(e, w, h, out);
}
