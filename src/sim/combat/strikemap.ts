/**
 * OWNER: Agent 1. THE STRIKE MAP: which buttons give which technique. The table is data so the controls screen, the
 * tutorial, the AI and the tests all read the same truth as the simulation. Documented for players in docs/COMBAT.md.
 *
 * One idea per modifier:  Body = go to the body.  Mod = bend the limb (hook/elbow, teep/knee).
 *                         Power = commit.          Mod and Power together = spin, or leave your feet.
 *                         Burst = the loaded hook, the front kick to the face.
 * And distance picks the tool: the same Mod+punch is a hook at arm's length and an elbow in the pocket.
 */
import { Btn } from '../../shared/input';
import { StrikeId as S } from '../../shared/ids';
import { endingButtons } from './comboBook';

export interface StrikeMapEntry {
  /** One of LeadPunch / RearPunch / LeadKick / RearKick. */
  button: number;
  /** Exact set of Body | Mod | Power | Burst held. */
  mods: number;
  strike: S;
  /** In the pocket (centre distance under `closeUnder`), when different. */
  close?: S; closeUnder?: number;
  /** From the outside (centre distance over `farOver`), when different. */
  far?: S; farOver?: number;
}
const { LeadPunch: LP, RearPunch: RP, LeadKick: LK, RearKick: RK, Body: B, Mod: M, Power: P, Burst: X } = Btn;
/** Distances (m) that switch technique, for average-sized fighters. mapStrike() expects distance already divided by range scale. */
export const ELBOW_RANGE = 0.84, KNEE_RANGE = 1.0, CALF_RANGE = 1.3, SPIN_ELBOW_RANGE = 0.95;

export const STRIKE_MAP: readonly StrikeMapEntry[] = [
  { button: LP, mods: 0, strike: S.Jab },
  { button: RP, mods: 0, strike: S.Cross },
  { button: LP, mods: M, strike: S.LeadHook, close: S.LeadElbow, closeUnder: ELBOW_RANGE },
  { button: RP, mods: M, strike: S.RearHook, close: S.RearElbow, closeUnder: ELBOW_RANGE },
  { button: LP, mods: B, strike: S.BodyJab },
  { button: RP, mods: B, strike: S.BodyCross },
  { button: LP, mods: B | M, strike: S.LeadBodyHook },
  { button: RP, mods: B | M, strike: S.RearBodyHook },
  { button: LP, mods: P, strike: S.LeadUppercut },
  { button: RP, mods: P, strike: S.Overhand },
  { button: LP, mods: P | B, strike: S.LeadUppercut },
  { button: RP, mods: P | B, strike: S.RearUppercut },
  { button: LP, mods: P | M, strike: S.SpinningBackfist, close: S.SpinningElbow, closeUnder: SPIN_ELBOW_RANGE },
  { button: RP, mods: P | M, strike: S.SupermanPunch },
  { button: LP, mods: P | B | M, strike: S.LeadBodyHook },
  { button: RP, mods: P | B | M, strike: S.RearBodyHook },
  { button: LP, mods: X, strike: S.LeadHook },
  { button: RP, mods: X, strike: S.RearHook },

  { button: LK, mods: 0, strike: S.LeadLowKick },
  { button: RK, mods: 0, strike: S.RearLowKick, far: S.CalfKick, farOver: CALF_RANGE },
  { button: LK, mods: B, strike: S.LeadBodyKick },
  { button: RK, mods: B, strike: S.RearBodyKick },
  { button: LK, mods: P, strike: S.LeadHeadKick },
  { button: RK, mods: P, strike: S.RearHeadKick },
  { button: LK, mods: P | B, strike: S.LeadBodyKick },
  { button: RK, mods: P | B, strike: S.RearBodyKick },
  { button: LK, mods: M, strike: S.LeadTeep, close: S.LeadKnee, closeUnder: KNEE_RANGE },
  { button: RK, mods: M, strike: S.RearTeep, close: S.RearKnee, closeUnder: KNEE_RANGE },
  { button: LK, mods: P | M, strike: S.FlyingKnee },
  { button: RK, mods: P | M, strike: S.SpinningHeelKick },
  { button: LK, mods: P | B | M, strike: S.FlyingKnee },
  { button: RK, mods: P | B | M, strike: S.SpinningBackKick },
  { button: LK, mods: X, strike: S.FrontKickHead, close: S.LeadKnee, closeUnder: KNEE_RANGE },
  { button: RK, mods: X, strike: S.FrontKickHead, close: S.RearKnee, closeUnder: KNEE_RANGE },
];
export const STRIKE_BUTTONS = LP | RP | LK | RK;

/** Every modifier combination resolved once, so odd grips (three modifiers on a keyboard) still do the sensible thing. */
const lookup: StrikeMapEntry[][] = [LP, RP, LK, RK].map((button) => {
  const row: StrikeMapEntry[] = [];
  const drop = [0, M, B, B | M, P, P | M, P | B, P | B | M];
  for (let k = 0; k < 16; k++) {
    const mods = (k & 1 ? B : 0) | (k & 2 ? M : 0) | (k & 4 ? P : 0) | (k & 8 ? X : 0);
    for (const d of drop) {
      const hit = STRIKE_MAP.find((e) => e.button === button && e.mods === (mods & ~d));
      if (hit) { row.push(hit); break; }
    }
  }
  return row;
});
/**
 * Technique for a strike button. `buttons` supplies the modifiers; `dist` is centre distance divided by the fighter's
 * range scale;
 * `ducked` turns plain punches into uppercuts, because that is what comes naturally from down there.
 */
export function mapStrike(button: number, buttons: number, dist: number, ducked: boolean): S {
  const bi = button === LP ? 0 : button === RP ? 1 : button === LK ? 2 : 3;
  const x = (buttons & X) !== 0;
  if (ducked && bi < 2 && !x && (buttons & (B | M | P)) === 0) return bi === 0 ? S.LeadUppercut : S.RearUppercut;
  const e = lookup[bi][(buttons & B ? 1 : 0) | (buttons & M ? 2 : 0) | (buttons & P ? 4 : 0) | (x ? 8 : 0)];
  if (e.close !== undefined && dist < e.closeUnder!) return e.close;
  if (e.far !== undefined && dist > e.farOver!) return e.far;
  return e.strike;
}
/** The buttons for a strike, without Burst where there is a way, and with as little else as possible. */
export function buttonsFor(step: S): number {
  const own = STRIKE_MAP.find((e) => e.strike === step && !(e.mods & X)) ?? STRIKE_MAP.find((e) => (e.close === step || e.far === step) && !(e.mods & X)) ?? STRIKE_MAP.find((e) => e.strike === step); return own ? own.button | own.mods : endingButtons(step);
}
