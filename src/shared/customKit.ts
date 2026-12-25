/**
 * Tattoos, scars and shorts as the people package (version 3) has them, and what a fighter made before that looks like in them. Whole numbers in, whole numbers out, the same on both sides of
 * an online match. Never change what comes out for a given fighter.
 */
import type { CustomSpec } from './custom';

/** Its drawings, by number. 0 is none. APPEND ONLY, with the package (tests/unit/people.test.ts compares). */
export const DESIGNS = ['None', 'Blade plates', 'Blade fan', 'Blade spine', 'Blade band', 'Tiger stripes', 'Eagle', 'Wings', 'Skull', 'Snake and dagger', 'Rose', 'Swallow', 'Mandala', 'Jewel', 'Diamond band', 'Lotus', 'Compass'] as const;
const ARM = [1, 4, 14, 5, 8, 9, 10, 11, 12, 15, 16], FOREARM = [1, 4, 14, 5, 9, 10, 11, 15, 16], CHEST = [2, 8, 10, 11, 12, 15, 16], MIDDLE = [6, 8, 10, 12, 15, 16], RIBS = [5, 9, 10, 12, 15], THIGH = [4, 14, 5, 8, 9, 10, 12, 15, 16], NECK = [11, 10, 12, 15, 16];
/** Every place that can have one, and which drawings fit there. The order is that of the creator's menu. */
export const INK_PLACES = [
  ['ink_neck_l', 'Neck, left', NECK], ['ink_neck_r', 'Neck, right', NECK], ['ink_arm_l', 'Left upper arm', ARM], ['ink_arm_r', 'Right upper arm', ARM], ['ink_forearm_l', 'Left forearm', FOREARM], ['ink_forearm_r', 'Right forearm', FOREARM],
  ['ink_chest_l', 'Left chest', CHEST], ['ink_chest_r', 'Right chest', CHEST], ['ink_chest', 'Middle of the chest', MIDDLE], ['ink_belly', 'Belly', MIDDLE], ['ink_ribs_l', 'Left ribs', RIBS], ['ink_ribs_r', 'Right ribs', RIBS],
  ['ink_shoulders', 'Upper back', MIDDLE], ['ink_back', 'Whole back', [3, 6, 7, 8, 12, 13]], ['ink_thigh_l', 'Left thigh', THIGH], ['ink_thigh_r', 'Right thigh', THIGH], ['ink_calf_l', 'Left calf', ARM.filter((x) => x !== 11)], ['ink_calf_r', 'Right calf', ARM.filter((x) => x !== 11)],
] as const satisfies readonly (readonly [string, string, readonly number[]])[];
export type InkField = (typeof INK_PLACES)[number][0];
export const SCAR_PLACES = [['scar_brow_l', 'Left eyebrow'], ['scar_brow_r', 'Right eyebrow'], ['scar_cheek_l', 'Left cheekbone'], ['scar_cheek_r', 'Right cheekbone'], ['scar_nose', 'Bridge of the nose'], ['scar_lip', 'Lip'], ['scar_chin', 'Chin'], ['scar_forehead', 'Forehead']] as const;
export type ScarField = (typeof SCAR_PLACES)[number][0];
export const SHORTS_DESIGNS = ['Side stripes', 'Sash', 'Chevrons', 'Hem lines'] as const;

/** For each of our old drawings what of the package comes nearest, best first; for each old place the new one. */
const LIKE: readonly (readonly number[])[] = [[], [14, 4, 5, 12], [4, 14, 5, 12], [4, 1, 5, 8], [5, 14, 10], [10, 9, 15], [5, 15, 14], [12, 16, 15], [16, 12], [1, 4, 3, 6], [7, 6, 11, 10], [14, 12, 15], [11, 6, 10], [12, 15, 16], [1, 2, 3, 5], [9, 10, 5]];
const AT: readonly InkField[] = ['ink_arm_l', 'ink_arm_r', 'ink_forearm_l', 'ink_forearm_r', 'ink_chest', 'ink_chest_l', 'ink_chest_r', 'ink_shoulders', 'ink_back', 'ink_belly', 'ink_ribs_l', 'ink_ribs_r', 'ink_thigh_l', 'ink_thigh_r', 'ink_calf_l', 'ink_calf_r'];
const PATTERN = [0, 0, 0, 3, 1, 1, 2, 2];
export type KitFields = Pick<CustomSpec, InkField | ScarField | 'inkold' | 'design' | 'trim' | 'band' | 'legl' | 'legr'>;
export function kitOf(s: CustomSpec): KitFields {
  const o = { inkold: Math.max(0, Math.min(100, Math.round((100 - s.ink) * 1.2 + 10))), design: PATTERN[s.pattern] ?? 0, trim: s.pattern === 0 ? s.main : s.trim } as KitFields;
  for (const [f] of INK_PLACES) o[f] = 0; SCAR_PLACES.forEach(([f], i) => { o[f] = (s.scars >> i) & 1 ? 75 : 0; });
  for (const k of [1, 2, 3, 4, 5] as const) { const what = s[`t${k}`]; if (!what) continue; const f = AT[s[`t${k}at`]], fits = INK_PLACES.find((p) => p[0] === f)![2] as readonly number[]; o[f] = LIKE[what].find((d) => fits.includes(d)) ?? fits[0]; }
  o.band = s.print === 1 ? 'HEADKICKED' : s.print === 2 ? shortsText(s.last) : s.print === 3 ? shortsText(s.nick || s.last) : ''; o.legl = ''; o.legr = s.print === 1 ? 'HK' : s.print ? shortsText([...s.first][0] ?? '') + shortsText([...s.last][0] ?? '') : ''; return o;
}
/** Capitals, numbers and a few signs: what the package can sew on (`Looks.clean`), at most twenty. */
export const shortsText = (t: string): string => [...t.normalize('NFC').replace(/['`´‘]/g, '’').toUpperCase().replace(/[^A-Z0-9\u00C0-\u00D6\u00D8-\u00DE\u0100-\u017F .!#’-]/g, (c) => c.normalize('NFD').replace(/[^A-Z]/g, '')).replace(/\s+/g, ' ')].slice(0, 20).join('').trim();
