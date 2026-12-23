/**
 * The timed sprawl. A shot from the outside gives the man in front of it one try to throw his hips back, and what decides is when they get there:
 * too soon and they are on their way home again when the shoulder comes, too late and his legs are gone. In time it stops nearly every shot.
 * Breath sets the difficulty on both sides: a fresh shooter is on the hips sooner and leaves little time, a tired one can be seen coming;
 * a tired man gets his own hips back later. All in ticks of `grapple.hold`, which counts from the moment the two come together.
 */
import type { FighterState, MatchState } from '../../shared/state';
import { ActionKind, Move as M, Pos as P } from '../../shared/ids';
import { clamp, clamp01 } from '../../shared/math';
import { attrOf } from './contest';

export const SP = {
  /** When his shoulder arrives: a fresh shooter, and what an empty tank adds. */
  meet: 14, meetTired: 8,
  /** How much sooner, and how much later, the hips may get there. */
  early: 4, earlyTired: 6, late: 3.5, lateTired: 6.5,
  /** From the press until the hips are back: fresh, and what an empty tank adds. */
  hips: 4, hipsTired: 5.5,
  /** Caught swinging, or behind a punch that landed. */
  busy: 5,
  /** In time it nearly always works; with his head ringing a good deal less. */
  sure: 0.96, hurt: 0.6,
  /** This many ticks outside the window it still makes a fight of it. */
  near: 5, nearWorth: 0.4,
  cost: 0.012,
} as const;
/** 0 with breath to spare, 1 with next to nothing left. */
export const spent = (f: FighterState): number => clamp01((0.88 - f.stamina) / 0.68);
export const hipsTake = (f: FighterState): number => Math.round(SP.hips + SP.hipsTired * spent(f));
/** First and last tick at which the hips of `who` may arrive, against the shot that is on its way. */
export function sprawlWindow(s: MatchState, who: number): { from: number; to: number } {
  const w = spent(s.fighters[1 - who]), k = 1 + clamp((attrOf(s, who).takedownDefense - attrOf(s, 1 - who).takedowns) / 130, -0.22, 0.22), at = SP.meet + SP.meetTired * w;
  return { from: Math.round(at - (SP.early + SP.earlyTired * w) * k), to: Math.round(at + (SP.late + SP.lateTired * w) * k) };
}
/** A shot from the outside that has not got there yet. */
export const shotComing = (s: MatchState): boolean => { const g = s.grapple; return g.entry === 1 && ((g.move === M.ShootDouble && g.pos === P.DoubleLegShot) || (g.move === M.ShootSingle && g.pos === P.SingleLegShot)); };
/** Would a press on this tick be in time? 0 yes, below 0 too soon by so much, above 0 too late. For the hint and for the CPU. */
export function sprawlOff(s: MatchState, who: number): number {
  const f = s.fighters[who], w = sprawlWindow(s, who), t = s.grapple.hold + hipsTake(f) + s.grapple.slow; return t < w.from ? t - w.from : t > w.to ? t - w.to : 0;
}
/** Already going back when the shot came: how many ticks until his hips are there (0 = not sprawling, -1 = they were back already). */
export function alreadyBack(f: FighterState): number { const a = f.action; return a.kind !== ActionKind.Sprawl ? 0 : a.t < a.startup ? a.startup - a.t : -1; }
