/**
 * What a fighter made before the people package looks like in it: his old sliders read as the characters, parts, haircuts and beards the package has. Whole numbers in, whole numbers
 * out, the same on both sides of an online match. Never change what comes out for a given fighter: he would wake up with another face.
 */
import type { CustomSpec } from './custom';

/** What there is to choose from, in the order of the package (tests/unit/people.test.ts compares). Of the parts, 0 is none in particular. */
export const PART_NAMES = {
  pnose: ['As it is', 'Straight', 'Hooked', 'Bony', 'Fleshy', 'Broad', 'Firm', 'Short', 'Crooked'], pmouth: ['As it is', 'Even', 'Full', 'Wide', 'Downturned', 'Thin-lipped', 'Pout', 'Small', 'Thin'],
  peye: ['As they are', 'Deep-set', 'Heavy-lidded', 'Smooth', 'Round', 'Long', 'Drooping', 'Puffy'], pbrow: ['As it is', 'Low', 'High', 'Arched', 'Angled', 'Falling', 'Heavy'], pear: ['As they are', 'Average', 'Narrow', 'Large', 'Small', 'Attached', 'Long-lobed'],
} as const;
export const HAIRCUTS = ['Shaved', 'Buzz cut', 'Crop', 'Curls', 'Mohawk', 'Swept back', 'Tied back', 'Cornrows', 'Afro', 'Side quiff', 'High knot'] as const;
export const BEARD_CUTS = ['Full', 'Goatee', 'No moustache', 'Moustache', 'Long'] as const;

/** Haircut of the package for each of ours, in the order of HAIRS: which, and where the hairline sits. */
const CUT: readonly (readonly [cut: number, line: number])[] = [[0, 0], [0, 0], [1, 0], [2, 0], [9, 0], [2, 100], [1, 100], [5, 0], [3, 0], [8, 0], [7, 0], [6, 0], [10, 0], [4, 0], [4, 40], [2, -60]];
/** Beard of the package for each of ours, in the order of BEARDS: how much, and its cut. */
const BEARD: readonly (readonly [much: number, cut: number])[] = [[0, 0], [35, 0], [85, 3], [80, 1], [95, 0], [100, 4], [70, 2], [25, 2], [75, 1], [70, 0]];
const BROWS = [115, 85, 145, 110, 120], at = (v: number, a = 0, b = 100): number => Math.max(a, Math.min(b, Math.round(v)));
export type FaceFields = Pick<CustomSpec, 'fsquare' | 'flong' | 'fround' | 'fbrow' | 'fnose' | 'fbroken' | 'flips' | 'own0' | 'own1' | 'own2' | 'own3' | 'pnose' | 'pnosek' | 'pmouth' | 'pmouthk' | 'peye' | 'peyek' | 'pbrow' | 'pbrowk' | 'pear' | 'pearout' | 'pearsw' | 'jawfull' | 'cut2' | 'hairline' | 'beardk' | 'beardcut' | 'browk' | 'skinseed'>;
/** The strongest of a few leanings: its number and how strong; 0 when none is worth it. */
function most(l: readonly (readonly [part: number, much: number])[], least = 18): [number, number] { let p = 0, k = 0; for (const [n, v] of l) if (v > k) { p = n; k = v; } return k < least ? [0, 60] : [p, at(30 + k * 0.6)]; }
export function faceOf(s: CustomSpec): FaceFields {
  const form = (n: number): number => (s.form === n ? s.formk : 0), up = (v: number): number => Math.max(0, v), dn = (v: number): number => Math.max(0, -v), lips = (s.lipup + s.liplow) / 2;
  const [pnose, pnosek] = most([[1, 10], [2, up(s.nosecurve) * 0.8 + up(s.nosehump) * 0.7], [3, up(s.nosehump) * 0.8 + dn(s.tipw) * 0.6], [4, up(s.tipw) * 0.9 + up(s.nosesize) * 0.5], [5, up(s.nosew) * 0.8 + up(s.flare) * 0.7 + s.afro * 0.25], [6, up(s.nosemid) * 0.7], [7, dn(s.nosel) * 0.9 + up(s.nosetip) * 0.5], [8, Math.abs(s.broken) * 0.9]]);
  const [pmouth, pmouthk] = most([[2, up(lips) * 0.95 + s.afro * 0.15], [3, up(s.mouthw)], [4, dn(s.mouthtilt) * 0.9], [5, dn(lips) * 0.8], [6, up(s.mouthout) * 0.8], [7, dn(s.mouthw)], [8, dn(lips) * 0.7]]);
  const [peye, peyek] = most([[1, up(s.eyedeep) * 0.9 + up(s.browridge) * 0.3], [2, dn(s.eyeopen) * 0.9], [3, up(s.eyefold) * 0.9 + s.asia * 0.45], [4, up(s.eyeopen) * 0.8 + up(s.eyesize) * 0.6], [5, up(s.eyeslant) * 0.8], [6, dn(s.eyeslant) * 0.9], [7, up(s.eyebags) * 0.9]]);
  const [pbrow, pbrowk] = most([[1, dn(s.browh) * 0.9], [2, up(s.browh) * 0.9], [3, s.brows === 3 ? 60 : 0], [4, up(s.browtilt) * 0.9], [5, dn(s.browtilt) * 0.9], [6, up(s.browridge) * 0.9]]);
  const [cut2, hairline] = CUT[s.hair] ?? CUT[3], [beardk, beardcut] = BEARD[s.beard] ?? BEARD[0];
  return {
    fsquare: at(form(2) * 0.9 + form(4) * 0.5 + up(s.jaw) * 0.35 + up(s.chinw) * 0.2), flong: at(form(3) * 0.9 + form(6) * 0.4 + up(s.headh) * 0.3 + up(s.chinh) * 0.25 + dn(s.headw) * 0.2), fround: at(form(1) * 0.55 + up(s.facefat) * 0.35 + up(s.cheekv) * 0.2, 0, 60),
    fbrow: at(up(s.browridge) * 0.6 + dn(s.browh) * 0.35), fnose: at(up(s.nosesize) * 0.6 + up(s.noseout) * 0.4 + up(s.nosel) * 0.3), fbroken: at(Math.abs(s.broken) * 0.8), flips: at(up(lips) * 0.8),
    own0: at(s.cheekb * 0.45 - s.chinh * 0.25, -80, 80), own1: at(s.nosel * 0.45 + s.mouthw * 0.25, -80, 80), own2: at(s.headd * 0.35 + s.eyegap * 0.4, -80, 80), own3: at(s.chinout * 0.4 - s.cheekv * 0.3 + (s.lop - 3.5) * 6, -80, 80),
    pnose, pnosek, pmouth, pmouthk, peye, peyek, pbrow, pbrowk, pear: s.ears > 40 ? 3 : s.ears < -40 ? 4 : 0, pearout: at(20 + s.earwing * 0.6), pearsw: s.cauli, jawfull: at(75 + s.jaw * 0.25),
    cut2, hairline, beardk, beardcut, browk: BROWS[s.brows] ?? 115, skinseed: (s.lop * 97 + s.uneven * 13 + s.age * 41 + s.headw * 7 + s.nosel * 11 + 5000) % 1164,
  };
}
