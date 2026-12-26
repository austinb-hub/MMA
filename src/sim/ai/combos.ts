/** What each fighter likes to throw, and how to ask for it with buttons. */
import type { FighterDef } from '../../shared/fighter';
import { Btn } from '../../shared/input';
import { StrikeId as S, Weapon, Zone } from '../../shared/ids';
import { COMBO_BOOK } from '../combat/comboBook';
import { STRIKES, isFinisher, isKick, isLegStrike } from '../combat/strikes';
import { STRIKE_MAP, buttonsFor, mapStrike } from '../combat/strikemap';

/** Grappling entries that can end a combination. Negative so they never collide with a StrikeId. */
export enum Entry { TieUp = -1, Double = -2, Single = -3, Plum = -4, Guillotine = -5 }
export type Beat = S | Entry;
export const ENTRY_BITS: Record<Entry, number> = { [Entry.TieUp]: Btn.Grapple, [Entry.Double]: Btn.Grapple | Btn.Body, [Entry.Single]: Btn.Grapple | Btn.Body | Btn.Mod, [Entry.Plum]: Btn.Grapple | Btn.Mod, [Entry.Guillotine]: Btn.Sub };
export const isEntry = (b: Beat): b is Entry => b < 0;

/** Buttons that give `id` at this (range-scaled) distance, or 0 if nothing does from here. */
export function pressFor(id: S, scaled: number, load: boolean): number {
  let found = 0; if (isFinisher(id)) return buttonsFor(id);
  for (const e of STRIKE_MAP) {
    if (e.strike !== id && e.close !== id && e.far !== id) continue;
    if (mapStrike(e.button, e.mods, scaled, false) !== id) continue;
    if (!found || ((e.mods & (Btn.Power | Btn.Burst)) !== 0) === load) found = e.button | e.mods;
    if (!load && (e.mods & (Btn.Power | Btn.Burst)) === 0) break;
  }
  return found;
}

export interface Combo { beats: readonly Beat[]; weight: number }
/** Bread and butter. Everyone knows these; attributes and bias decide how often they come out. */
const COMMON: readonly Beat[][] = [
  [S.Jab], [S.Jab, S.Jab], [S.Jab, S.Cross], [S.Cross], [S.Jab, S.Cross, S.LeadHook], [S.Jab, S.BodyCross], [S.LeadHook, S.Cross], [S.Cross, S.LeadHook],
  [S.RearLowKick], [S.CalfKick], [S.LeadLowKick], [S.Jab, S.RearLowKick], [S.Jab, S.LeadLowKick], [S.Cross, S.LeadLowKick], [S.Jab, S.CalfKick], [S.LeadTeep], [S.RearBodyKick], [S.Overhand], [S.Jab, S.Overhand], [S.LeadBodyHook, S.LeadHook], [S.RearUppercut, S.LeadHook],
];
/** What you would recognise them by with the sound off. */
const SIGNATURE: Record<string, readonly Beat[][]> = {
  achterberg: [[S.Jab, S.Cross, S.RearLowKick], [S.Jab, S.Cross, S.LeadHook, S.RearLowKick], [S.LeadHook, S.RearLowKick], [S.Cross, S.LeadHook, S.RearBodyKick], [S.Jab, S.RearHeadKick], [S.LeadTeep, S.Cross], [S.Jab, S.RearBodyKick], [S.RearLowKick], [S.Cross, S.LeadHeadKick], [S.RearLowKick, S.SpinningBackKick]],
  quintanal: [[S.Jab, S.LeadHook], [S.LeadBodyHook, S.LeadHook], [S.RearBodyHook, S.LeadHook], [S.LeadBodyHook, S.RearUppercut], [S.Jab, S.Cross, S.LeadHook, S.Cross], [S.BodyJab, S.Overhand], [S.RearBodyHook, S.LeadHook]],
  varnhagen: [[S.Jab, Entry.Double], [S.Cross, Entry.Double], [S.Jab, S.Cross, Entry.Single], [S.Overhand, Entry.Double], [Entry.Single], [S.Jab, S.Jab, Entry.Double], [S.Jab, S.Overhand]],
  valadao: [[S.LeadTeep], [S.RearBodyKick], [S.FrontKickHead], [S.Jab, Entry.TieUp], [S.Jab, S.Cross, Entry.TieUp], [S.Cross, Entry.Single], [S.LeadTeep, S.Cross], [S.LeadLowKick], [S.Jab, S.FlyingKnee], [S.LeadHeadKick]],
  obiora: [[S.Cross], [S.Cross, S.LeadHook], [S.Jab], [S.RearHeadKick], [S.LeadHook], [S.SupermanPunch], [S.RearTeep], [S.SpinningBackfist], [S.SpinningBackKick], [S.LeadHeadKick], [S.SpinningHeelKick], [S.FlyingKnee]],
  vaskelis: [[S.RearLowKick], [S.Cross, S.LeadHook, S.RearBodyKick], [S.LeadTeep, S.RearLowKick], [S.Jab, Entry.Plum], [S.Cross, Entry.Plum], [S.LeadElbow, S.RearElbow], [S.RearKnee], [S.LeadElbow, S.RearElbow], [S.RearBodyKick], [Entry.Plum], [S.LeadKnee], [S.Jab, S.SpinningElbow], [S.FlyingKnee]],
  rawhiti: [[S.Jab, S.Cross, S.RearLowKick], [S.Jab, S.Cross, Entry.Double], [S.Overhand, S.LeadBodyHook], [S.Jab, S.RearBodyKick], [S.LeadHook, Entry.TieUp], [S.Jab, S.LeadHook], [S.Cross, S.LeadHook, S.RearLowKick], [S.LeadTeep]],
  kobakhia: [[Entry.TieUp], [S.Overhand, Entry.TieUp], [S.Jab, Entry.TieUp], [S.LeadHook, Entry.TieUp], [S.Overhand], [S.RearHook, Entry.TieUp], [S.LeadHook, S.RearUppercut]],
};
/** Somebody nobody has seen before: the schools his style comes from, each as far as he belongs to it. */
const SCHOOLS: readonly { list: readonly Beat[][]; of: (f: FighterDef) => number }[] = [
  { of: (f) => f.style.kickBias * 1.5, list: [[S.Jab, S.Cross, S.RearLowKick], [S.LeadHook, S.RearLowKick], [S.Cross, S.LeadHook, S.RearBodyKick], [S.Jab, S.RearHeadKick], [S.LeadTeep, S.Cross], [S.Jab, S.RearBodyKick], [S.RearLowKick], [S.LeadHeadKick]] },
  { of: (f) => 1.1 - f.style.kickBias - 0.6 * f.style.takedownBias, list: [[S.LeadBodyHook, S.LeadHook], [S.LeadBodyHook, S.RearUppercut], [S.Jab, S.Cross, S.LeadHook], [S.BodyJab, S.Overhand], [S.RearBodyHook, S.LeadHook], [S.LeadHook, S.Cross]] },
  { of: (f) => f.style.takedownBias * 1.6, list: [[S.Jab, Entry.Double], [S.Cross, Entry.Double], [S.Overhand, Entry.Double], [S.Jab, S.Cross, Entry.Single], [Entry.Single], [S.Jab, S.Overhand]] },
  { of: (f) => f.style.clinchBias * 1.2, list: [[S.Jab, Entry.TieUp], [S.Cross, Entry.TieUp], [S.LeadHook, Entry.TieUp], [Entry.TieUp], [S.LeadElbow, S.RearElbow], [S.RearKnee]] },
  { of: (f) => f.style.clinchBias * f.attr.clinch * 0.008 * (f.style.kickBias + 0.3), list: [[S.Jab, Entry.Plum], [S.Cross, Entry.Plum], [Entry.Plum]] },
  { of: (f) => f.style.swagger * 0.7, list: [[S.SupermanPunch], [S.SpinningBackfist], [S.SpinningBackKick], [S.Jab, S.FlyingKnee], [S.SpinningHeelKick]] },
];
/** Counters: quick, straight at the opening. */
export const COUNTERS: readonly Beat[][] = [[S.Cross], [S.Cross, S.LeadHook], [S.LeadHook], [S.RearUppercut, S.LeadHook], [S.Jab, S.Cross], [S.RearLowKick], [S.Overhand]];
/** For a man coming in with his hands reaching. */
export const INTERCEPT: readonly Beat[][] = [[S.RearUppercut], [S.Cross, S.LeadHook], [S.RearKnee], [S.LeadHook], [S.RearTeep], [S.Jab, S.Cross]];
/** Chest to chest there is no room for a straight punch. */
export const INSIDE: readonly Beat[][] = [[S.RearElbow, S.LeadElbow], [S.LeadElbow, S.RearUppercut], [S.RearUppercut, S.LeadHook], [S.RearKnee], [S.LeadBodyHook, S.RearUppercut], [S.LeadUppercut]];
export const SWARM: readonly Beat[][] = [[S.Cross, S.LeadHook, S.BoloPunch], [S.LeadHook, S.RearUppercut, S.LeadHook], [S.Jab, S.Cross, S.LeadHook, S.Cross], [S.LeadBodyHook, S.LeadHook, S.Cross], [S.RearElbow, S.LeadElbow]];

/** How well one beat suits this man, 0..~1.5. */
function fit(f: FighterDef, b: Beat): number {
  const a = f.attr, st = f.style;
  // Tying up is a plan, not a habit: people who do not want to be there do not go there.
  if (isEntry(b)) return b === Entry.Plum ? 0.75 * st.clinchBias * a.clinch * 0.01 : b === Entry.TieUp ? (st.clinchBias < 0.2 ? 0 : 0.6 * st.clinchBias + 0.25 * st.subBias) : st.takedownBias < 0.1 ? 0 : 1.35 * st.takedownBias * a.takedowns * 0.01 + 0.2 * st.subBias;
  const d = STRIKES[b];
  // The spectacular ones are thrown by men who like being watched, and seldom.
  if (d.spinning || d.airborne) return 0.08 + 0.4 * st.swagger;
  if (isLegStrike(d)) return (isKick(d) ? (d.zone === Zone.Legs ? 1.1 : 0.3) + 1.9 * st.kickBias : 0.3 + 0.8 * st.clinchBias) * (a.kickSpeed + a.kickPower) * 0.006;
  return (0.35 + 0.9 * (1 - st.kickBias)) * (a.handSpeed + a.handPower) * 0.006;
}
/**
 * The combinations with a special end (sim/combat/comboBook.ts). They belong to nobody: everyone who can remember that many beats throws them,
 * each as often as his style asks for hands, legs, elbows or a show. All of it from attributes and style, so it holds for whoever is on the roster.
 */
const SPECIAL = 0.55;
function specials(f: FighterDef): Combo[] {
  const st = f.style; return COMBO_BOOK.filter((b) => b.ends !== undefined).map((b) => { const d = STRIKES[b.ends!], leg = isLegStrike(d), show = d.spinning || d.airborne ? 0.35 + 0.9 * st.swagger : 0.9; return { beats: b.steps, weight: SPECIAL * show * (d.weapon === Weapon.Elbow || d.weapon === Weapon.Knee ? 0.45 + st.clinchBias : leg ? 0.15 + 1.5 * st.kickBias : 1.15 - st.kickBias) }; });
}
export function repertoire(f: FighterDef, maxBeats: number): Combo[] {
  const out: Combo[] = [], add = (list: readonly Beat[][], k: number): void => {
    for (const beats of list) { const cut = beats.slice(0, maxBeats); let sum = 0; for (const b of cut) sum += fit(f, b); const last = cut[cut.length - 1]; out.push({ beats: cut, weight: (isEntry(last) ? fit(f, last) : sum / cut.length) * k }); }
  };
  const own = SIGNATURE[f.moves ?? f.id]; /* a made fighter may box like one of the eight; else by what he is good at */
  add(COMMON, 0.55); if (own) add(own, 1.9); else for (const s of SCHOOLS) { const k = s.of(f); if (k > 0.12) add(s.list, 1.9 * Math.min(1, k)); }
  for (const c of specials(f)) if (c.beats.length <= maxBeats) out.push(c);
  return out;
}
export const firstReach = (b: Beat): number => (isEntry(b) ? (b === Entry.Double || b === Entry.Single ? 1.42 : b === Entry.Plum ? 0.95 : 1.02) : STRIKES[b].maxRange);
export const minReach = (b: Beat): number => (isEntry(b) ? 0 : STRIKES[b].minRange);
