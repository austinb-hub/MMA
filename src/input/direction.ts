import { forwardX, forwardZ, rightX, rightZ } from '../shared/math';

/** Within this angle of the line between the fighters, a digital "toward" means exactly toward. */
const SNAP = Math.cos((32 * Math.PI) / 180);

/**
 * Turn a screen direction into the fighter-relative movement the simulation expects.
 * sx: right on screen, sy: up on screen (away from the camera). Lengths 0..1.
 */
export function toFighterFrame(sx: number, sy: number, cameraYaw: number, fighterYaw: number, digital: boolean): { mx: number; mz: number } {
  const len = Math.hypot(sx, sy);
  if (len < 1e-3) return { mx: 0, mz: 0 };
  const k = 1 / Math.max(1, len);
  const wx = (rightX(cameraYaw) * sx + forwardX(cameraYaw) * sy) * k;
  const wz = (rightZ(cameraYaw) * sx + forwardZ(cameraYaw) * sy) * k;
  let mx = wx * forwardX(fighterYaw) + wz * forwardZ(fighterYaw);
  let mz = wx * rightX(fighterYaw) + wz * rightZ(fighterYaw);
  if (digital) {
    // The camera trails the fighters a little. Without this, holding "toward" slowly walks a player off the line.
    const m = Math.hypot(mx, mz) || 1;
    if (Math.abs(mx) / m > SNAP) { mx = Math.sign(mx) * m; mz = 0; } else if (Math.abs(mz) / m > SNAP) { mz = Math.sign(mz) * m; mx = 0; }
  }
  const q = (v: number): number => Math.max(-127, Math.min(127, Math.round(v * 127))) || 0;
  return { mx: q(mx), mz: q(mz) };
}
