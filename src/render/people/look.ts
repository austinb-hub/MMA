/** A fighter's settings (shared/custom.ts) in the words of the package. What the package does not have, or not as far as our numbers go, is done in build.ts. */
import type { CustomSpec } from '../../shared/custom';
import { muscleOf } from '../../shared/custom';
import { EYES, hex, skinOf } from '../../shared/customBuild';
import { INK_PLACES, SCAR_PLACES } from '../../shared/customKit';
import { GUARDS } from '../../shared/customLooks';
import type { Looks, Option, PersonData } from '../../../vendor/mmanager-people/looks.js';

const h6 = (n: number): string => hex(n).slice(1), rgb6 = (c: readonly number[]): string => c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
/** What can be sculpted on a body: our slider, and how much of it is taken when all of him gets heavier or lighter. */
export const PARTS: readonly (readonly [his: string, ours: 'chest' | 'back' | 'waist' | 'hips' | 'neck' | 'traps' | 'arms' | 'forearms' | 'thighs' | 'calves', girth: number])[] = [['chest', 'chest', 0.8], ['back', 'back', 0.8], ['waist', 'waist', 1], ['hips', 'hips', 1], ['neck', 'neck', 0.8], ['traps', 'traps', 0.5], ['arms', 'arms', 0.9], ['forearms', 'forearms', 0.8], ['thighs', 'thighs', 1], ['calves', 'calves', 0.8]];
/** `girth` -1..1: thinner or heavier all over, whatever his weight asks for (build.ts finds it). */
export function personOf(looks: Looks, s: CustomSpec, girth = 0): PersonData {
  const p = looks.plain('man'), by = new Map<string, Option>(looks.options('man').map((o) => [o.id, o])), put = (id: string, v: unknown): void => { const o = by.get(id); if (o) looks.put(p, o, v); }, sum = s.euro + s.afro + s.asia || 1, part = (id: string, n: number, k: number): void => { const o = by.get(id); if (o && n > 0 && o.values[n - 1]) looks.put(p, o, [o.values[n - 1].value, k / 100]); };
  put('bulk', 1 + 0.07 * girth); for (const [his, ours, k] of PARTS) put('body.' + his, Math.max(-1, Math.min(1, (s[ours] / 100) * 0.75 + girth * k))); put('body.shoulders', s.shoulders / 100); put('body.muscle', Math.max(-1, Math.min(1, (muscleOf(s) - 0.5) * 1.6 + (s.cut - 50) / 120 - (s.fat - 14) / 40)));
  put('age', s.age); put('face.african', s.afro / sum); put('face.asian', s.asia / sum); for (const [id, f] of [['face.square', 'fsquare'], ['face.long', 'flong'], ['face.round', 'fround'], ['face.brow', 'fbrow'], ['face.nose', 'fnose'], ['face.broken', 'fbroken'], ['face.lips', 'flips'], ['face.own0', 'own0'], ['face.own1', 'own1'], ['face.own2', 'own2'], ['face.own3', 'own3'], ['face.ear_out', 'pearout'], ['face.ear_swollen', 'pearsw'], ['face.jaw_full', 'jawfull']] as const) put(id, s[f] / 100);
  part('part.nose', s.pnose, s.pnosek); part('part.mouth', s.pmouth, s.pmouthk); part('part.eye', s.peye, s.peyek); part('part.brow', s.pbrow, s.pbrowk); part('part.ear', s.pear, 100);
  put('style', s.cut2); put('hair', h6(s.hairc)); put('recede', s.hairline / 100); put('brow', s.browk / 100); put('beard', s.beardk / 100); put('beard_cut', s.beardcut); put('seed', s.skinseed);
  put('skin', rgb6(skinOf(s))); put('eyes', rgb6(EYES[s.eyes].slice(1) as number[])); put('guard', GUARDS[s.guard][1].slice(1)); put('shorts', h6(s.main)); put('trim', h6(s.trim)); put('corner', h6(s.glovet));
  put('design', s.design); for (const [f] of INK_PLACES) put(f, s[f]); put('ink_old', s.inkold / 100); for (const [f] of SCAR_PLACES) put(f, s[f] / 100);
  looks.putName(p, 'band', s.band); looks.putName(p, 'left', s.legl); looks.putName(p, 'right', s.legr); return p;
}
