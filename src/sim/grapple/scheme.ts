/** OWNER: Agent 2. How buttons and stick become grappling commands. See docs/GRAPPLING.md for the player's view. */
import type { InputFrame } from '../../shared/input';
import { Btn } from '../../shared/input';

/** Which button family asks for it. Burst + direction = the G row done explosively. */
export enum Fam { G = 0, /** Mod + Grapple */ Alt = 1, /** Disengage */ D = 2, /** Sub */ S = 3 }
/** Stick direction, from that fighter's point of view. No direction counts as Toward. */
export enum Dir { Toward = 0, Away = 1, Side = 2 }
export const DIR_NAMES = ['toward', 'away', 'side'] as const;
/** Stick further than this counts as held. Low enough for a lazy thumb, high enough to ignore drift. */
export const STICK_MIN = 45;

/** -1 when the stick is centred. */
export function stickDir(i: InputFrame): number {
  const ax = i.mx < 0 ? -i.mx : i.mx, az = i.mz < 0 ? -i.mz : i.mz;
  if (ax < STICK_MIN && az < STICK_MIN) return -1;
  if (az > ax) return Dir.Side;
  return i.mx > 0 ? Dir.Toward : Dir.Away;
}
/** Commands are buffered as one small integer: 1 + fam | dir << 2 | burst << 4 | right << 5 | alt << 6. 0 = none. */
export function readCommand(i: InputFrame, prev: number): number {
  const fresh = i.b & ~prev;
  if ((fresh & (Btn.Grapple | Btn.Sub | Btn.Burst | Btn.Disengage)) === 0) return 0;
  const d = stickDir(i), dir = d < 0 ? 0 : d, alt = (i.b & Btn.Mod) !== 0 ? 1 : 0;
  let fam: Fam, burst = 0;
  if (fresh & Btn.Sub) fam = Fam.S;
  else if (fresh & Btn.Disengage) { fam = Fam.D; burst = i.b & Btn.Burst ? 1 : 0; }
  else { fam = alt ? Fam.Alt : Fam.G; burst = i.b & Btn.Burst ? 1 : 0; }
  return 1 + (fam | (dir << 2) | (burst << 4) | ((i.mz > 0 ? 1 : 0) << 5) | (alt << 6));
}
export const cmdFam = (c: number): Fam => (c - 1) & 3;
export const cmdDir = (c: number): Dir => ((c - 1) >> 2) & 3;
export const cmdBurst = (c: number): boolean => (((c - 1) >> 4) & 1) === 1;
export const cmdRight = (c: number): boolean => (((c - 1) >> 5) & 1) === 1;
export const cmdAlt = (c: number): boolean => (((c - 1) >> 6) & 1) === 1;
