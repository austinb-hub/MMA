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

/** How far the picture may turn against the fighter before a held key keeps the meaning it had when it was pressed. */
const TURNED = (55 * Math.PI) / 180;
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
/**
 * Holding "toward" must stay "toward". Normally the player's man stands on the left and looks right, and small turns of
 * the camera are followed. But when the two run past each other, or the picture cuts to the other side, left and right
 * change places in a moment: a key that was already down then goes on meaning what it meant when it was pressed, and
 * the new picture counts from the next press.
 * That starts with the bell. The cameras of the introductions and the breaks look from anywhere, so a key that was already
 * down then takes its meaning from the first picture of the round.
 */
export class HeldFrame {
  private key = ''; private at = 0;
  /** Camera direction to read this screen direction with. */
  yaw(sx: number, sy: number, cameraYaw: number, fighterYaw: number, live = true, /** From the way he looks to the way the camera does. */ ahead = Math.PI / 2): number {
    if (!live) { this.key = ''; return fighterYaw + ahead; } // no picture of this round yet: every round is first seen with his man on the left, looking right
    const key = Math.hypot(sx, sy) < 0.3 ? '' : String(Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) & 7), now = wrap(cameraYaw - fighterYaw); // an eighth of a turn: a stick is never quite still
    if (key !== this.key) { this.key = key; this.at = now; }
    return key === '' || Math.abs(wrap(now - this.at)) < TURNED ? cameraYaw : fighterYaw + this.at;
  }
}
