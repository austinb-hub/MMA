/** Lengths of everything around the fighting, in ticks. The HUD, renderer and audio time themselves from these. */
import { secs } from '../../shared/constants';

export const INTRO = {
  /** Blue is introduced, then red, then both walk to the referee. */
  blue: 0, red: secs(5), centre: secs(10),
  /** Gloves meet. */
  touch: secs(13.2),
  /** Both are back on their marks and the referee has raised a hand. */
  marks: secs(15.8), fight: secs(17.2),
} as const;
export const BREAK = { walkOut: secs(54), end: secs(60), /** The doctor finishes looking. */ doctor: secs(9) } as const;
/** After a stoppage: long enough for the wave-off, the winner's reaction and the replay. */
export const STOPPED_TICKS = secs(8);
/** Reading the scorecards. The winner is announced at `reveal`. */
export const DECISION = { reveal: secs(6), end: secs(11) } as const;
/** Presses are ignored this long into a scripted phase, so mashing at the horn cannot skip it. */
export const SKIP_AFTER = secs(1.5);

export type IntroBeat = 'blue' | 'red' | 'centre' | 'touch' | 'marks';
export const introBeat = (phaseT: number): IntroBeat =>
  phaseT < INTRO.red ? 'blue' : phaseT < INTRO.centre ? 'red' : phaseT < INTRO.touch ? 'centre' : phaseT < INTRO.marks ? 'touch' : 'marks';
