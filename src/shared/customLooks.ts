/** Names of what the creator can draw, in code order. The creator lists them, src/render/gfx draws them. APPEND ONLY. */
export const MOTIFS = ['None', 'Lattice', 'Bands', 'Teeth', 'Swell', 'Vine', 'Ripples', 'Sun', 'North star', 'Ridge line', 'Wings', 'Knot', 'Feather', 'Round of dots', 'Scales', 'Bramble'] as const;
/** These join up left and right and go all the way round a limb. */
export const ROUND = new Set([1, 2, 3, 4, 14, 15]);
export const INKS = ['Black', 'Green black', 'Brown', 'Red'] as const;
/** Where ink can go. */
export const SITES = ['Left upper arm', 'Right upper arm', 'Left forearm', 'Right forearm', 'Middle of the chest', 'Left chest', 'Right chest', 'Upper back', 'Whole back', 'Belly', 'Left ribs', 'Right ribs', 'Left thigh', 'Right thigh', 'Left calf', 'Right calf'] as const;
export const SCARS = ['Left eyebrow', 'Right eyebrow', 'Left cheek', 'Right cheek', 'Bridge of the nose', 'Lip', 'Chin', 'Forehead'] as const;
export const PATTERNS = ['Plain', 'Side panel', 'Twin stripes', 'Hem band', 'Two halves', 'Sash', 'Arrowheads', 'Splinter'] as const;
export const PRINTS = ['Nothing', 'HEADKICKED', 'Last name', 'Nickname'] as const;
export const GUARDS: readonly (readonly [string, string])[] = [['White', '#e4e0d6'], ['Black', '#1e1f23'], ['Red', '#96242a'], ['Blue', '#24489a'], ['Gold', '#b98a24'], ['Green', '#1f6b3c'], ['Orange', '#c4561a'], ['Pink', '#c0607c']];
