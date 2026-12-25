/**
 * HOW STRIKES GO TOGETHER. One rule instead of a list to learn by heart:
 *   1. The other side every time: left, right, left, right. Hand or foot does not matter.
 *   2. Two things more that everybody does without being told: a kick of either leg behind any punch, and the lead hand twice.
 *   3. Four strikes at most, five with a double.
 *   4. From the third on, Commit ends it in a special strike: which one is the button's, and Body and Mod choose between three.
 * The simulation, the CPU, the hints, the lessons and the controls screen all read this file. Tests: tests/unit/combination.test.ts.
 */
import { Btn } from '../../shared/input';
import { StrikeId as S } from '../../shared/ids';
import { STRIKES, isFinisher } from './strikes';

/** Strikes in a combination, not counting the second of a double. */
export const LONGEST = 4;
/** Lead hand, rear hand, lead leg, rear leg: with Commit; with Body as well; with Mod as well. */
export const ENDINGS: readonly (readonly [S, S, S])[] = [
  [S.GazelleHook, S.ShovelHook, S.LeapingElbow],
  [S.FallingOverhand, S.BoloPunch, S.RisingElbow],
  [S.AxeKick, S.SwitchKick, S.SwitchKnee],
  [S.QuestionMarkKick, S.SideKick, S.TornadoKick],
];
export const LIMB_BUTTON = [Btn.LeadPunch, Btn.RearPunch, Btn.LeadKick, Btn.RearKick] as const;
/** The end this button gives with these modifiers. */
export const endingFor = (limb: number, mods: number): S => ENDINGS[limb][mods & Btn.Body ? 1 : mods & Btn.Mod ? 2 : 0];
/** The buttons for a special strike. */
export function endingButtons(id: number): number { for (let l = 0; l < 4; l++) for (let k = 0; k < 3; k++) if (ENDINGS[l][k] === id) return LIMB_BUTTON[l] | Btn.Power | (k === 1 ? Btn.Body : k === 2 ? Btn.Mod : 0); return 0; }

/** `seq` holds the strikes of the combination so far, the latest in the low six bits. */
const SIX = 64;
export const addToSeq = (seq: number, id: number): number => seq * SIX + id;
/** Strikes in a combination. */
export function seqLength(seq: number): number { let n = 0; for (let q = seq; q > 0; q = Math.floor(q / SIX)) n++; return n; }
/** The `i`th strike of `n`. */
const at = (seq: number, n: number, i: number): number => { let q = seq; for (let k = n - 1; k > i; k--) q = Math.floor(q / SIX); return q % SIX; };
/** Has the lead hand gone twice running already? */
function doubled(seq: number): boolean { for (let q = seq; q >= SIX; q = Math.floor(q / SIX)) if (STRIKES[q % SIX].limb === 0 && STRIKES[Math.floor(q / SIX) % SIX].limb === 0) return true; return false; }

/** May this limb go next? */
export function goesOn(seq: number, limb: number): boolean {
  const n = seqLength(seq); if (n === 0) return false; const last = seq % SIX, was = STRIKES[last].limb, twice = doubled(seq);
  if (isFinisher(last) || n >= LONGEST + (twice ? 1 : 0)) return false;
  return ((was ^ limb) & 1) === 1 || (was < 2 && limb >= 2) || (was === 0 && limb === 0 && !twice);
}
/** Can the next one be the special end? */
export const canEnd = (seq: number, limb: number): boolean => seqLength(seq) >= 2 && goesOn(seq, limb);
/** `next` if it goes on from `seq`, or 0. */
export const follow = (seq: number, next: number): number => (goesOn(seq, STRIKES[next].limb) && (!isFinisher(next) || seqLength(seq) >= 2) ? next : 0);
/** The strikes, one after another: do they go together? */
export function isCombination(ids: readonly number[]): boolean { let seq = 0; for (const id of ids) { if (seq > 0 && !follow(seq, id)) return false; seq = addToSeq(seq, id); } return true; }

/**
 * Names for the ones that have a name, and what the CPU practises. Nothing depends on being in here: whatever keeps the rule chains.
 * `ends`: the special strike at the end, which is also the last of `steps`.
 */
export interface BookCombo { name: string; steps: readonly S[]; ends?: S }
const c = (name: string, ...steps: S[]): BookCombo => { const last = steps[steps.length - 1]; return isFinisher(last) ? { name, steps, ends: last } : { name, steps }; };
export const COMBO_BOOK: readonly BookCombo[] = [
  // --- two
  c('Double jab', S.Jab, S.Jab), c('One-two', S.Jab, S.Cross), c('Jab, hook', S.Jab, S.LeadHook), c('Cross, hook', S.Cross, S.LeadHook), c('Hook, cross', S.LeadHook, S.Cross),
  c('High, low', S.Jab, S.BodyCross), c('Low, high', S.BodyCross, S.LeadHook), c('Body jab, overhand', S.BodyJab, S.Overhand), c('Jab, overhand', S.Jab, S.Overhand),
  c('Body hook, hook', S.LeadBodyHook, S.LeadHook), c('Rear body hook, hook', S.RearBodyHook, S.LeadHook), c('Body hook, uppercut', S.LeadBodyHook, S.RearUppercut), c('Uppercut, hook', S.RearUppercut, S.LeadHook),
  c('Hook, uppercut', S.LeadHook, S.RearUppercut), c('Overhand, body hook', S.Overhand, S.LeadBodyHook), c('Elbow, elbow', S.RearElbow, S.LeadElbow), c('Lead elbow, rear elbow', S.LeadElbow, S.RearElbow),
  c('Jab, low kick', S.Jab, S.RearLowKick), c('Jab, inside low kick', S.Jab, S.LeadLowKick), c('Cross, inside low kick', S.Cross, S.LeadLowKick), c('Hook, low kick', S.LeadHook, S.RearLowKick), c('Jab, body kick', S.Jab, S.RearBodyKick),
  c('Jab, head kick', S.Jab, S.RearHeadKick), c('Cross, lead head kick', S.Cross, S.LeadHeadKick), c('Teep, cross', S.LeadTeep, S.Cross), c('Teep, low kick', S.LeadTeep, S.RearLowKick),
  // --- three and more
  c('One-two-three', S.Jab, S.Cross, S.LeadHook), c('Double jab, cross', S.Jab, S.Jab, S.Cross), c('One-two, low kick', S.Jab, S.Cross, S.RearLowKick), c('One-two, body kick', S.Jab, S.Cross, S.RearBodyKick),
  c('One-two, body hook', S.Jab, S.Cross, S.LeadBodyHook), c('Hook, cross, hook', S.LeadHook, S.Cross, S.LeadHook), c('Cross, hook, cross', S.Cross, S.LeadHook, S.Cross), c('Cross, hook, body kick', S.Cross, S.LeadHook, S.RearBodyKick),
  c('Cross, hook, low kick', S.Cross, S.LeadHook, S.RearLowKick), c('Hook, uppercut, hook', S.LeadHook, S.RearUppercut, S.LeadHook), c('Dutch', S.Jab, S.Cross, S.LeadHook, S.RearLowKick), c('One-two-three-two', S.Jab, S.Cross, S.LeadHook, S.Cross),
  // --- with a special end
  ...ENDINGS.flatMap((row, limb) => row.flatMap((e) => (limb & 1 ? [c(`Cross, hook, ${STRIKES[e].name.toLowerCase()}`, S.Cross, S.LeadHook, e), c(`Double jab, ${STRIKES[e].name.toLowerCase()}`, S.Jab, S.Jab, e)] : [c(`One-two, ${STRIKES[e].name.toLowerCase()}`, S.Jab, S.Cross, e), c(`Hook, cross, ${STRIKES[e].name.toLowerCase()}`, S.LeadHook, S.Cross, e)]))),
];
/** What the same button gives at another distance: close up a hook is an elbow and a teep a knee, from outside a low kick goes to the calf. */
const ALSO: Partial<Record<S, S>> = { [S.LeadHook]: S.LeadElbow, [S.RearHook]: S.RearElbow, [S.RearLowKick]: S.CalfKick, [S.LeadTeep]: S.LeadKnee, [S.RearTeep]: S.RearKnee };
/** The name of a combination, or ''. */
export function nameOf(seq: number): string {
  const n = seqLength(seq); let i: number;
  for (const b of COMBO_BOOK) { if (b.steps.length !== n) continue; for (i = 0; i < n; i++) { const t = at(seq, n, i); if (b.steps[i] !== t && ALSO[b.steps[i]] !== t) break; } if (i === n) return b.name; }
  return '';
}
