/**
 * What to do about each thing he can come with. Which defence works, and how long before contact it has to begin, was measured strike by
 * strike with tools/probe/answers.ts; what each one costs is the simulation's business, and it charges:
 * a lifted shin stands on one leg for 26 ticks, a slip walks into hooks, a duck into knees and uppercuts, low hands leave the chin out,
 * a sprawl puts the face over a knee, and a guess at something that does not come costs all of that for nothing.
 */
import type { FighterDef } from '../../shared/fighter';
import { Btn } from '../../shared/input';
import { StrikeId as S } from '../../shared/ids';
import { Kind } from './model';
import { Entry, type Beat } from './combos';
import type { Dice } from './senses';

export interface Reaction {
  at: number; until: number; b: number; mx: number; mz: number; counter: boolean;
  /** What it is meant for, and how sure he was. A sure man has the next thing ready. */
  kind: Kind; known: number;
  /** Begun before there was anything to see. */
  guess: boolean;
  /** A parry or a catch: worth something only if the hands were not up already. */
  tap: boolean;
}
interface Option { b: number; mx: number; mz: number; /** ticks before contact */ lead: number; /** and after */ hold: number; w: number; /** makes him pay */ sharp: boolean }
const G = Btn.Guard, B = Btn.Body, H = Btn.Head, X = Btn.Burst;

/**
 * `left` ticks until it lands, `known` 0..1 how much it was expected, `nerve` 0..1 how well he times things, `room` metres behind him,
 * `side` the side with more cage. Returns null when nothing can be done any more.
 */
export function answer(kind: Kind, f: FighterDef, now: number, lands: number, known: number, nerve: number, room: number, side: number, dice: Dice): Reaction | null {
  const a = f.attr, left = lands - now, head = a.headMovement * 0.01, block = a.blocking * 0.01, feet = a.footwork * 0.01, list: Option[] = [];
  const put = (b: number, mx: number, mz: number, lead: number, hold: number, w: number, sharp = false, least = lead - 3): void => { if (left >= least && w > 0) list.push({ b, mx, mz, lead, hold, w, sharp }); };
  // Slips and parries belong to people who know what is coming; everyone else covers.
  const sharp = (0.2 + 1.05 * known) * (0.4 + 0.8 * nerve), z = dice.chance(0.5) ? 127 : -127;
  const cover = (low = false): void => put(low ? G | B : G, 0, 0, Math.min(left, 14), Math.round(7 - 5 * known), 1.1 * block), parry = (): void => put(G, 0, 0, 3, 2, 1.1 * sharp * block, true), caught = (): void => put(G | B, 0, 0, 5, 3, 1.3 * sharp * block, true);
  const slip = (w: number, r = z): void => put(H, 0, r, 7, 5, w * sharp * head, true), duck = (w: number): void => put(H, 127, 0, 10, 5, w * sharp * head, true), pull = (w: number): void => put(H, -127, 0, 13, 4, w * sharp * head * (room > 0.5 ? 1 : 0.2), true);
  const back = (w: number): void => put(0, -127, side * 40, Math.max(12, Math.min(left, 24)), 3, w * feet * (room > 0.9 ? 1 : 0.1)), dash = (w: number, mx: number, mz: number): void => put(X, mx, mz, Math.min(left, 17), 0, w * feet * (0.3 + 0.7 * known) * (room > 0.9 || mx === 0 ? 1 : 0));
  switch (kind) {
    case Kind.Jab: parry(); slip(1); cover(); break;
    case Kind.Straight: parry(); slip(1.2); duck(0.4); cover(); break;
    case Kind.Hook: duck(1.1); pull(0.8); cover(); break;
    case Kind.Upper: pull(1.3); slip(0.5, 127); back(0.9); break;
    case Kind.Over: pull(1); duck(0.9); cover(); back(0.6); break;
    case Kind.BodyPunch: cover(true); back(0.5 + 0.5 * known); dash(0.5 * known, -127, side * 70); break;
    case Kind.Low: put(G | Btn.LeadKick, 0, 0, 14, -12, 0.45 + 2.1 * known, true, 4); back(0.75 * (1 - 0.6 * known)); break;
    case Kind.BodyKick: caught(); cover(true); back(0.5); break;
    case Kind.HeadKick: put(G, 0, 0, Math.min(left, 18), 5, 1.8 * block + 0.6); pull(0.7); duck(0.25); back(0.5); break;
    case Kind.Teep: caught(); put(G | Btn.LeadKick, 0, 0, 14, -12, 0.35, false, 4); dash(0.5, 0, side * 127); break;
    case Kind.Elbow: duck(1); pull(0.8); cover(); break;
    case Kind.Knee: cover(true); dash(0.7, -127, side * 60); break;
    case Kind.Shot: put(Btn.Disengage, 0, 0, 9, -7, 1.4, true); put(G | B, -90, 0, 14, 4, 0.5); break;
    default: put(0, -127, side * 90, 12, 4, 1); put(X, -90, side * 127, 9, -7, 0.5 * feet);
  }
  if (!list.length) { if (kind === Kind.Jab || kind === Kind.Straight || kind === Kind.Hook || kind === Kind.Over || kind === Kind.HeadKick || kind === Kind.Elbow) return { at: now, until: lands + 6, b: G, mx: 0, mz: 0, counter: false, kind, known, guess: false, tap: false }; return null; }
  const o = list[dice.pick(list.map((q) => q.w))], err = (1 - nerve) * (1 - 0.6 * known) * 4;
  const at = Math.max(now, Math.round(lands - o.lead + dice.range(-err, err)));
  return { at, until: Math.max(at + 2, lands + o.hold), b: o.b, mx: o.mx, mz: o.mz, counter: o.sharp || dice.chance(0.5), kind, known, guess: false, tap: o.sharp && (o.b & G) !== 0 && (o.b & Btn.LeadKick) === 0 };
}

const LOW: readonly (readonly Beat[])[] = [[S.RearLowKick], [S.LeadHook, S.RearLowKick], [S.LeadLowKick]], RIBS: readonly (readonly Beat[])[] = [[S.LeadBodyHook, S.LeadHook], [S.BodyCross, S.LeadHook], [S.RearBodyKick]];
/** What goes back, by what was just made to fail. High, low and in the middle: where he has left his hands decides between them. */
export const REPLY: Record<number, readonly (readonly Beat[])[]> = {
  [Kind.Jab]: [[S.Cross], [S.Cross, S.LeadHook], [S.LeadHook], [S.Overhand], ...LOW],
  [Kind.Straight]: [[S.LeadHook, S.Cross], [S.Cross, S.LeadHook], ...RIBS, ...LOW],
  [Kind.Hook]: [[S.Cross], [S.RearUppercut, S.LeadHook], ...RIBS, [S.RearKnee], [Entry.Double]],
  [Kind.Upper]: [[S.Cross, S.LeadHook], [S.LeadHook], [S.Cross], ...RIBS],
  [Kind.Over]: [[S.Cross, S.LeadHook], [S.LeadHook, S.Cross], ...RIBS, [S.RearKnee], [Entry.Double]],
  [Kind.BodyPunch]: [[S.RearUppercut, S.LeadHook], [S.LeadHook, S.Cross], [S.Cross, S.LeadHook], [S.RearKnee], ...LOW, ...RIBS],
  [Kind.Low]: [[S.Cross, S.LeadHook], [S.Cross], [S.Jab, S.Cross], [S.BodyCross, S.LeadHook], [S.RearLowKick]],
  [Kind.BodyKick]: [[S.Cross, S.LeadHook], [S.Cross], [S.LeadHook, S.RearLowKick], [S.BodyCross, S.LeadHook], ...LOW],
  [Kind.HeadKick]: [[S.Cross, S.LeadHook], [S.Cross], [S.BodyCross, S.LeadHook], ...LOW, [Entry.Double]],
  [Kind.Teep]: [[S.Cross, S.LeadHook], [S.Overhand], [S.BodyCross, S.LeadHook], ...LOW],
  [Kind.Elbow]: [[S.RearUppercut, S.LeadHook], [S.Cross], [S.RearKnee], ...RIBS],
  [Kind.Knee]: [[S.Cross, S.LeadHook], [S.RearUppercut, S.LeadHook], [S.LeadHook], ...RIBS],
  [Kind.Shot]: [[S.RearUppercut, S.LeadHook], [S.RearKnee], [S.LeadHook]],
  [Kind.Clinch]: [[S.RearUppercut, S.LeadHook], [S.Cross, S.LeadHook], [S.LeadHook], ...RIBS],
};
/** Thrown before he gets his away: quick and straight, or something in his way. */
export const BEAT_HIM: Record<number, readonly (readonly Beat[])[]> = {
  [Kind.Low]: [[S.Cross], [S.Jab, S.Cross], [S.LeadTeep]], [Kind.BodyKick]: [[S.Cross], [S.Jab, S.Cross]], [Kind.HeadKick]: [[S.Cross], [S.Jab, S.Cross]], [Kind.Teep]: [[S.RearLowKick], [S.Overhand]],
  [Kind.Over]: [[S.Jab, S.Cross], [S.LeadTeep], [S.Cross]], [Kind.Hook]: [[S.Cross], [S.Jab, S.Cross], [S.LeadTeep]], [Kind.Upper]: [[S.Cross], [S.LeadHook]], [Kind.BodyPunch]: [[S.Cross], [S.Jab, S.Cross], [S.LeadTeep]],
  [Kind.Elbow]: [[S.LeadTeep], [S.Cross, S.LeadHook], [S.LeadHook]], [Kind.Knee]: [[S.LeadTeep], [S.Cross, S.LeadHook], [S.LeadHook]], [Kind.Shot]: [[S.RearUppercut], [S.RearKnee], [S.LeadTeep]], [Kind.Clinch]: [[S.RearUppercut, S.LeadHook], [S.LeadTeep], [S.Cross]],
  [Kind.Jab]: [[S.RearLowKick], [S.Cross], [S.LeadTeep]], [Kind.Straight]: [[S.Jab, S.Cross], [S.LeadTeep], [S.LeadLowKick]],
};
