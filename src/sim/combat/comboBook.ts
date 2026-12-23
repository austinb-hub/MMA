/**
 * THE COMBO BOOK. Every combination there is, by name: nothing else chains. `steps` are the strikes as their buttons give them; where `ends` is set
 * the last button, pressed in its place, throws that instead. The simulation, the CPU, the hints, the lessons and the controls screen all read this
 * table. Rules (tests/unit/combination.test.ts): two to five steps, no two with the same buttons, and an end is always the end.
 */
import { StrikeId as S } from '../../shared/ids';

export interface BookCombo { name: string; steps: readonly S[]; ends?: S }
const c = (name: string, steps: readonly S[], ends?: S): BookCombo => ({ name, steps, ends });
export const COMBO_BOOK: readonly BookCombo[] = [
  // --- two
  c('Double jab', [S.Jab, S.Jab]),
  c('One-two', [S.Jab, S.Cross]),
  c('Jab, hook off the jab', [S.Jab, S.LeadHook]),
  c('Cross, hook', [S.Cross, S.LeadHook]),
  c('Hook, cross', [S.LeadHook, S.Cross]),
  c('High, low', [S.Jab, S.BodyCross]),
  c('Low, high', [S.BodyCross, S.LeadHook]),
  c('Body jab, overhand', [S.BodyJab, S.Overhand]),
  c('Jab, overhand', [S.Jab, S.Overhand]),
  c('Body hook, head hook', [S.LeadBodyHook, S.LeadHook]),
  c('Rear body hook, hook', [S.RearBodyHook, S.LeadHook]),
  c('Body hook, uppercut', [S.LeadBodyHook, S.RearUppercut]),
  c('Uppercut, hook', [S.RearUppercut, S.LeadHook]),
  c('Hook, uppercut', [S.LeadHook, S.RearUppercut]),
  c('Overhand, body hook', [S.Overhand, S.LeadBodyHook]),
  c('Elbow, elbow', [S.RearElbow, S.LeadElbow]),
  c('Lead elbow, rear elbow', [S.LeadElbow, S.RearElbow]),
  c('Jab, low kick', [S.Jab, S.RearLowKick]),
  c('Jab, inside low kick', [S.Jab, S.LeadLowKick]),
  c('Cross, inside low kick', [S.Cross, S.LeadLowKick]),
  c('Hook, low kick', [S.LeadHook, S.RearLowKick]),
  c('Jab, body kick', [S.Jab, S.RearBodyKick]),
  c('Jab, head kick', [S.Jab, S.RearHeadKick]),
  c('Cross, lead head kick', [S.Cross, S.LeadHeadKick]),
  c('Teep, cross', [S.LeadTeep, S.Cross]),
  c('Teep, low kick', [S.LeadTeep, S.RearLowKick]),
  // --- three and more, straight out of the gym
  c('One-two-three', [S.Jab, S.Cross, S.LeadHook]),
  c('Double jab, cross', [S.Jab, S.Jab, S.Cross]),
  c('One-two, low kick', [S.Jab, S.Cross, S.RearLowKick]),
  c('Cross, hook, body kick', [S.Cross, S.LeadHook, S.RearBodyKick]),
  c('Cross, hook, low kick', [S.Cross, S.LeadHook, S.RearLowKick]),
  c('Cross, hook, uppercut', [S.Cross, S.LeadHook, S.RearUppercut]),
  c('Hook, uppercut, hook', [S.LeadHook, S.RearUppercut, S.LeadHook]),
  c('Dutch', [S.Jab, S.Cross, S.LeadHook, S.RearLowKick]),
  c('One-two-three-two', [S.Jab, S.Cross, S.LeadHook, S.Cross]),
  // --- and those that end in something you will not see anywhere else
  c('Gazelle', [S.Jab, S.Jab, S.LeadHook], S.GazelleHook),
  c('Dig and leap', [S.Cross, S.LeadBodyHook, S.LeadHook], S.GazelleHook),
  c('Bolo', [S.Jab, S.LeadHook, S.Cross], S.BoloPunch),
  c('Body, head, bolo', [S.LeadBodyHook, S.LeadHook, S.Cross], S.BoloPunch),
  c('Liver hunter', [S.Jab, S.Cross, S.LeadBodyHook], S.ShovelHook),
  c('The long way down', [S.Jab, S.Cross, S.LeadHook, S.RearUppercut, S.LeadBodyHook], S.ShovelHook),
  c('Trapdoor', [S.Jab, S.BodyCross, S.LeadHook, S.Overhand], S.FallingOverhand),
  c('Down, up, over', [S.BodyJab, S.Jab, S.Overhand], S.FallingOverhand),
  c('Can opener', [S.Jab, S.LeadHook, S.RearHook], S.RisingElbow),
  c('Elbow room', [S.LeadElbow, S.RearElbow, S.LeadBodyHook, S.RearHook], S.RisingElbow),
  c('Skyfall', [S.Jab, S.RearUppercut, S.LeadHook], S.LeapingElbow),
  c('Teep and fly', [S.LeadTeep, S.Cross, S.LeadHook], S.LeapingElbow),
  c('Question mark', [S.Jab, S.Cross, S.LeadHook, S.RearHeadKick], S.QuestionMarkKick),
  c('Low, low, high', [S.RearLowKick, S.LeadHook, S.RearHeadKick], S.QuestionMarkKick),
  c('Switch', [S.Jab, S.Cross, S.LeadBodyKick], S.SwitchKick),
  c('Hook, cross, switch', [S.LeadHook, S.Cross, S.LeadBodyKick], S.SwitchKick),
  c('The axe', [S.Jab, S.Cross, S.LeadHeadKick], S.AxeKick),
  c('Teep and axe', [S.LeadTeep, S.Cross, S.LeadHeadKick], S.AxeKick),
  c('Tornado', [S.LeadLowKick, S.Cross, S.LeadHook, S.RearHeadKick], S.TornadoKick),
  c('Eye of the storm', [S.Jab, S.Jab, S.Cross, S.LeadLowKick, S.RearHeadKick], S.TornadoKick),
  c('Battering ram', [S.Jab, S.Jab, S.RearTeep], S.SideKick),
  c('Teep, jab, ram', [S.LeadTeep, S.Jab, S.RearTeep], S.SideKick),
  c('Lift-off', [S.Jab, S.Cross, S.LeadTeep], S.SwitchKnee),
  c('Up the stairs', [S.Cross, S.LeadHook, S.Cross, S.LeadTeep], S.SwitchKnee),
];

/** A step in the book and what the same button gives at another distance: close up a hook is an elbow and a teep a knee, from outside a low kick goes to the calf. */
const ALSO: Partial<Record<S, S>> = { [S.LeadHook]: S.LeadElbow, [S.RearHook]: S.RearElbow, [S.RearLowKick]: S.CalfKick, [S.LeadTeep]: S.LeadKnee, [S.RearTeep]: S.RearKnee };
export const matches = (step: S, thrown: number): boolean => step === thrown || ALSO[step] === thrown;

/** `seq` holds the strikes of the combination so far, the latest in the low six bits. */
const SIX = 64;
export const addToSeq = (seq: number, id: number): number => seq * SIX + id;
/** Strikes in a combination. */
export function seqLength(seq: number): number { let n = 0; for (let q = seq; q > 0; q = Math.floor(q / SIX)) n++; return n; }
/** The `i`th strike of `n`. */
const at = (seq: number, n: number, i: number): number => { let q = seq; for (let k = n - 1; k > i; k--) q = Math.floor(q / SIX); return q % SIX; };
const begins = (b: BookCombo, seq: number, n: number): boolean => { if (b.steps.length <= n) return false; for (let i = 0; i < n; i++) if (!matches(b.steps[i], at(seq, n, i))) return false; return true; };

/**
 * What comes out when `next` is pressed behind `seq`: `next` itself, the special strike a combination ends in, or 0 when no combination goes on like that.
 */
export function follow(seq: number, next: number): number {
  const n = seqLength(seq); if (n === 0) return 0; let plain = 0;
  for (let k = 0; k < COMBO_BOOK.length; k++) {
    const b = COMBO_BOOK[k]; if (!begins(b, seq, n) || !matches(b.steps[n], next)) continue;
    if (b.ends !== undefined && b.steps.length === n + 1) return b.ends; plain = next;
  }
  return plain;
}
/** Everything that can come next, best known first: the button's strike and what it turns into. For the hints. */
export function continuations(seq: number): { step: S; gives: S }[] {
  const n = seqLength(seq), out: { step: S; gives: S }[] = []; if (n === 0) return out;
  for (const b of COMBO_BOOK) if (begins(b, seq, n)) { const step = b.steps[n], gives = b.ends !== undefined && b.steps.length === n + 1 ? b.ends : step, had = out.find((x) => x.step === step); if (!had) out.push({ step, gives }); else if (gives !== step) had.gives = gives; }
  return out;
}
/** The name of a finished combination, or ''. */
export function nameOf(seq: number): string {
  const n = seqLength(seq); let i: number;
  for (const b of COMBO_BOOK) { if (b.steps.length !== n) continue; for (i = 0; i < n; i++) { const t = at(seq, n, i); if (!(i === n - 1 && b.ends !== undefined ? t === b.ends : matches(b.steps[i], t))) break; } if (i === n) return b.name; }
  return '';
}
/** The buttons' strikes, one after another: do they go together? For tables, tests and the CPU's corner. */
export function isCombination(ids: readonly number[]): boolean { let seq = 0; for (const id of ids) { const g = seq > 0 ? follow(seq, id) : id; if (!g) return false; seq = addToSeq(seq, g); } return true; }
