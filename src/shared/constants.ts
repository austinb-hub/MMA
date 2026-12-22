/** Simulation runs at a fixed 60 Hz everywhere (client prediction, server authority, tests). */
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;
/** Seconds -> whole ticks. */
export const secs = (s: number): number => Math.round(s * TICK_RATE);

/** Eight-sided cage. Apothem = centre to middle of a fence panel (metres). 30 ft across flats. */
export const CAGE_APOTHEM = 4.57;
export const CAGE_SIDES = 8;
/** A fighter's root is kept this far off the fence, so the back rests on the mesh rather than inside it. */
export const FENCE_BODY_MARGIN = 0.28;

export const ROUND_SECONDS = 300;
export const ROUND_BREAK_SECONDS = 60;
export const DEFAULT_ROUNDS = 3;
