/**
 * One player's input for one tick. 6 bytes on the wire. This is the ONLY thing a client may send
 * that affects the fight.
 *
 * Movement is fighter-relative: mx +1 = toward opponent, -1 = away; mz +1 = fighter's own right.
 * The input layer (src/input) converts screen directions to this frame.
 */
export const Btn = {
  LeadPunch: 1 << 0,
  RearPunch: 1 << 1,
  LeadKick: 1 << 2,
  RearKick: 1 << 3,
  /** Hold: aim at the body (punch/kick), or low (with kicks see STRIKE MAP). */
  Body: 1 << 4,
  /** Hold: technique modifier. Turns straights into hooks, kicks into knees/spins etc. */
  Mod: 1 << 5,
  /** Hold: commit. More power, more startup, more stamina, more risk. */
  Power: 1 << 6,
  /** Hold: high guard. With Body: low guard. Tap (<=8 ticks) at the right moment: parry / kick catch. */
  Guard: 1 << 7,
  /** With a direction: slip (mz), pull (mx-), duck/roll (mx+). */
  Head: 1 << 8,
  /** Tie up / shoot / grapple advance. */
  Grapple: 1 << 9,
  /** Submission attempt or stage advance (attacker); escape commit (defender). */
  Sub: 1 << 10,
  /** Explosive movement standing; explosive transition/escape on the ground. */
  Burst: 1 << 11,
  SwitchStance: 1 << 12,
  /** Disengage: break clinch, stand up, let opponent up. */
  Disengage: 1 << 13,
} as const;
export type BtnBit = (typeof Btn)[keyof typeof Btn];

export interface InputFrame {
  /** Bitfield of Btn. */
  b: number;
  /** -127..127 */
  mx: number;
  /** -127..127 */
  mz: number;
}
export const NEUTRAL_INPUT: Readonly<InputFrame> = Object.freeze({ b: 0, mx: 0, mz: 0 });
export const inputEquals = (a: InputFrame, b: InputFrame): boolean => a.b === b.b && a.mx === b.mx && a.mz === b.mz;
/** Clamp anything received from a client into a legal frame. */
export function sanitizeInput(i: { b?: unknown; mx?: unknown; mz?: unknown }): InputFrame {
  const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : 0);
  const c = (v: number): number => (v < -127 ? -127 : v > 127 ? 127 : v);
  return { b: n(i.b) & 0x3fff, mx: c(n(i.mx)), mz: c(n(i.mz)) };
}
export const held = (i: InputFrame, b: number): boolean => (i.b & b) !== 0;
/** Pressed this tick: down now, up last tick (FighterState.prevButtons). */
export const pressed = (i: InputFrame, prev: number, b: number): boolean => (i.b & b) !== 0 && (prev & b) === 0;
export const released = (i: InputFrame, prev: number, b: number): boolean => (i.b & b) === 0 && (prev & b) !== 0;
