/** Lengths of everything around the fighting, in ticks. The HUD, renderer and audio time themselves from these. */
import { secs } from '../../shared/constants';

export const INTRO = {
  /** Blue is introduced, then red, then both walk to the referee. */
  blue: 0, red: secs(4.6), centre: secs(9.2),
  /** They set off a moment before the picture cuts to both of them: it finds them walking. */
  go: secs(8.4),
  /** They stand in front of him and he tells them the rules (`RULES`). */
  rules: secs(11.2),
  /** "Touch gloves if you want": from here a press holds out the glove. Nobody has to, and nobody has to take it. */
  touch: secs(14.7),
  /** They step apart, hands coming up, eyes on each other. From here nothing stops any more: the bell finds two men in their stance. */
  marks: secs(17.1), fight: secs(18.9),
} as const;
/**
 * The break as it is broadcast: half a minute for the minute it stands for (recovery is a full minute's worth). `up`: seconds out, they stand up and get loose;
 * `walkOut`: they come out of their corners; `cut`: the fight's own camera has them from here on, and a skipped break lands here; the bell goes while they are still coming.
 */
export const BREAK = { up: secs(22.6), /** "You ready?", to the one and to the other. */ ask: secs(27.2), walkOut: secs(28.5), cut: secs(28.85), end: secs(30.7), /** The doctor finishes looking. */ doctor: secs(9) } as const;
/** After a stoppage: long enough for the wave-off, the winner's reaction and the replay. */
export const STOPPED_TICKS = secs(8);
/** Reading the scorecards. The winner is announced at `reveal`. */
export const DECISION = { reveal: secs(6), end: secs(11) } as const;
/** Presses are ignored this long into a scripted phase, so mashing at the horn cannot skip it. */
export const SKIP_AFTER = secs(1.5);

/** The referee's lines before the first round and before every round: ticks after his signal at which each begins. Words (HUD), voice, gestures and who nods all go by these. */
export const RULES = [0, secs(1.2), secs(2.4), secs(3.4)] as const;
export const READY = { /** to blue, to red */ ask: [secs(0.05), secs(0.72)], /** a hand between them */ hand: secs(1.35) } as const;
export type IntroBeat = 'blue' | 'red' | 'centre' | 'touch' | 'marks';
export const introBeat = (phaseT: number): IntroBeat =>
  phaseT < INTRO.red ? 'blue' : phaseT < INTRO.centre ? 'red' : phaseT < INTRO.touch ? 'centre' : phaseT < INTRO.marks ? 'touch' : 'marks';
