import type { Limb, StrikeId, Weapon, Zone } from './ids';
/** Static data for one technique. The table lives in src/sim/combat/strikes.ts and drives BOTH hit registration and animation timing. */
export interface StrikeDef {
  id: StrikeId; name: string;
  limb: Limb; weapon: Weapon; zone: Zone;
  /** Base ticks at average speed, fresh. */
  startup: number; active: number; recovery: number;
  /** Extra recovery on a clean miss. */
  whiff: number;
  /** Centre-to-centre distance (m) for a 1.80 m / 1.83 m reach fighter: too close / best / longest. */
  minRange: number; bestRange: number; maxRange: number;
  /** Damage at best range, clean, average power. 1.0 = an average cross. */
  damage: number;
  /** 0..1 how much of the energy is concussive vs cutting vs bruising */
  concussive: number; cutting: number;
  stamina: number;
  /** How much balance is committed (0..1); heavy = punished when it misses or is caught. */
  commit: number;
  /** -1 pure straight .. path shape: lateral arc and vertical arc in metres. */
  arcSide: number; arcUp: number;
  /** Contact height as a fraction of the VICTIM's standing height. */
  height: number;
  /** Forward step of the root during startup (m). */
  step: number;
  /** Hip/shoulder rotation peak in radians: animation and power both use it. */
  hipTurn: number;
  /** Weight shift at contact: -1 rear .. +1 lead. */
  weight: number;
  spinning: boolean; airborne: boolean;
}
