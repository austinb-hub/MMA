/**
 * Whom the body tools may be asked to draw: a number in the roster, or the name of somebody from the ends of the creator's sliders.
 * Everybody in one list may meet: the light ones are lightweights, the big ones heavyweights.
 */
import { DRAFT, putFighter } from '../../src/data/registry';
import { type CustomSpec, type Field, RANGE, fatRange, freshSpec, weightRange } from '../../src/shared/custom';
import { buildDef } from '../../src/shared/customBuild';
import { codeOf } from '../../src/data/presets';
import { nodeReady, nodeRig } from '../../src/render/body/loadNode';
import type { Rig } from '../../src/render/body/rig';

const BODY: readonly Field[] = ['shoulders', 'chest', 'back', 'waist', 'hips', 'neck', 'necklen', 'traps', 'arms', 'forearms', 'thighs', 'calves', 'hands', 'feet'], every = (v: number): Partial<CustomSpec> => Object.fromEntries(BODY.map((f) => [f, v]));
const man = (o: Partial<CustomSpec>): CustomSpec => { const s = { ...freshSpec(), ...o }, [a, b] = weightRange(s.height); s.weight = Math.max(a, Math.min(b, s.weight)); const [lo, hi] = fatRange(s.height, s.weight); s.fat = Math.max(lo, Math.min(hi, s.fat)); return s; };
export const PEOPLE: Readonly<Record<string, CustomSpec>> = {
  // light
  short: man({ height: 160, weight: 703, fat: 10, ape: RANGE.ape[0], legs: RANGE.legs[0], ...every(60) }), tall: man({ height: 190, weight: 700, fat: 6, ape: RANGE.ape[1], legs: RANGE.legs[1], ...every(-60) }), thin: man({ height: 174, weight: 580, fat: 6, ape: 4, legs: 560, ...every(-100) }), stub: man({ height: 176, weight: 700, fat: 14, ape: RANGE.ape[0], legs: RANGE.legs[1] }), long: man({ height: 172, weight: 690, fat: 10, ape: RANGE.ape[1], legs: RANGE.legs[0] }), chubby: man({ height: 166, weight: 703, fat: 34, waist: 100, hips: 60 }),
  // heavy
  belly: man({ height: 178, weight: 1202, fat: 34, ape: -4, legs: 530, waist: 100, chest: 60 }), giant: man({ height: 208, weight: 1202, fat: 10, ape: 16, legs: 585, arms: 100, shoulders: 100 }), lean: man({ height: 206, weight: 940, fat: 6, ape: 12, legs: 585, ...every(-60) }), block: man({ height: 170, weight: 1100, fat: 12, ape: -6, legs: 525, ...every(100) }), pear: man({ height: 186, weight: 1100, fat: 30, hips: 100, thighs: 100, waist: 80, shoulders: -60, arms: -60 }),
};
const names = Object.keys(PEOPLE);
/** '3' or 'giant' to the number under which everything else knows him. */
export function person(x: string): number { if (/^\d+$/.test(x)) return +x; const i = names.indexOf(x); if (i < 0) throw new Error(`nobody is called ${x}: ${names.join(' ')}`); const at = DRAFT + 1 + i; if (!known.has(at)) { known.add(at); putFighter(at, buildDef(PEOPLE[x])); } return at; }
const known = new Set<number>(), rigs = new Map<number, Rig>();
/** nodeRig, remembered: a body out of the creator takes a while. */
export const rigOf = (i: number): Rig => { let r = rigs.get(i); if (!r) rigs.set(i, (r = nodeRig(i))); return r; };
export const pairOf = (p: string): [number, number] => p.split('-').map(person) as [number, number];
export const callOf = (i: number): string => (i > DRAFT && i <= DRAFT + names.length ? names[i - DRAFT - 1] : String(i));
// Whoever is named on the command line is made before anything asks for him.
for (const n of names) if (process.argv.some((x) => new RegExp(`(^|[-,])${n}($|[-,])`).test(x))) await nodeReady(codeOf(person(n)));
