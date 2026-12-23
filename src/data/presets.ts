/**
 * Everybody the game comes with, in the terms of the creator: to load, to look at, to change. For the twelve of `house.ts`
 * that is what they are made of anyway. The eight are older than the creator; what they can do is read back out of the roster,
 * and what they look like is written here, fitted to their own bodies with tools/assets/fitcreator.ts.
 */
import { freshSpec, type CustomSpec, type Field } from '../shared/custom';
import { BEARDS, CUTS, HAIRS, SKILLS, STYLES, bodyEffects } from '../shared/customBuild';
import { Stance } from '../shared/ids';
import { HOUSE } from './house';
import { EIGHT, ROSTER } from './roster';

const num = (h: string): number => parseInt(h.slice(1), 16), byte = (c: readonly number[]): number => c.reduce((a, v) => a * 256 + Math.round(v * 255), 0), pc = (v: number): number => Math.round(v * 100);
/** Body fat in per cent, and everything about the eight that only the eye can tell. */
const LOOKS: readonly (Partial<CustomSpec> & { fat: number })[] = [
  { fat: 10 }, { fat: 15 }, { fat: 8 }, { fat: 9 }, { fat: 8 }, { fat: 15 }, { fat: 19 }, { fat: 27 },
];
const made = new Map<number, CustomSpec>();
/** Any of the twenty as a definition of the creator. */
export function presetOf(i: number): CustomSpec {
  if (i >= EIGHT) return { ...HOUSE[i - EIGHT].spec };
  const old = made.get(i); if (old) return { ...old };
  const f = ROSTER[i], p = f.physique, st = f.style, l = f.look, cm = Math.round(p.heightM * 100), arch = STYLES.findIndex((x) => x.name === st.archetype || x.like === i);
  const s: CustomSpec = {
    ...freshSpec(), first: f.first, last: f.last, nick: f.nickname, from: f.from, stance: f.stance === Stance.Southpaw ? 1 : 0, arch, moves: i, manner: i, stage: i,
    height: cm, ape: Math.round(p.reachM * 100) - cm, legs: Math.round((p.legM / p.heightM) * 1000), weight: Math.round(p.massKg * 10),
    width: pc(st.stanceWidth), crouch: pc(st.crouch), bounce: pc(st.bounce), guardh: pc(st.handHeight), lead: pc(st.leadHandExtend), blade: pc(st.bladed), rhythm: pc(st.rhythm), swagger: pc(st.swagger), aggression: pc(st.aggression), counter: pc(st.counter), clinchb: pc(st.clinchBias), takedownb: pc(st.takedownBias), kickb: pc(st.kickBias), subb: pc(st.subBias),
    euro: pc(l.ethnicity.caucasian), afro: pc(l.ethnicity.african), asia: pc(l.ethnicity.asian), age: l.age, cauli: pc(l.cauliflowerEars), broken: pc(l.brokenNose), hair: HAIRS.findIndex((h) => h.as === l.hair), hairc: byte(l.hairColor), beard: BEARDS.findIndex((b) => b.as === l.beard),
    shorts: CUTS.indexOf(l.shorts.cut), main: num(l.shorts.main), trim: num(l.shorts.trim), gloves: num(l.gloves), knees: l.kneeSleeves ? 3 : 0, ankles: l.ankleSupports ? 3 : 0, ...LOOKS[i],
  };
  // What the body adds is taken off again, so that he ends up exactly as good as he is.
  const e = bodyEffects(s); for (const k of SKILLS) (s as Record<Field, number>)[k] = f.attr[k] - (e[k] ?? 0);
  made.set(i, s); return { ...s };
}
