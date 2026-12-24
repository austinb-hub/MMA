/**
 * Everybody the game comes with, in the terms of the creator: to load, to look at, to change. For the twelve of `house.ts`
 * that is what they are made of anyway. The eight are older than the creator; what they can do is read back out of the roster,
 * and what they look like is written here, fitted by numbers to the bodies they first had.
 */
import { encodeCustom, freshSpec, type CustomSpec, type Field } from '../shared/custom';
import { faceOf } from '../shared/customFace';
import { BEARDS, CUTS, HAIRS, SKILLS, STYLES, bodyEffects } from '../shared/customBuild';
import { Stance } from '../shared/ids';
import { HOUSE } from './house';
import { EIGHT, ROSTER } from './roster';

const num = (h: string): number => parseInt(h.slice(1), 16), byte = (c: readonly number[]): number => c.reduce((a, v) => a * 256 + Math.round(v * 255), 0), pc = (v: number): number => Math.round(v * 100);
/** Body fat in per cent, and everything about the eight that only the eye can tell. */
const LOOKS: readonly (Partial<CustomSpec> & { fat: number })[] = [
  /* Achterberg: skin 0.9 mm apart in the middle, 2.8 at nine in ten; face 1.4 and 2.8; 79 kg */
  { chest: -12, back: 25, waist: -10, hips: -41, neck: 40, traps: -2, arms: 3, forearms: -2, thighs: 29, calves: 28, feet: 1, headw: -88, headh: -71, headd: -73, facefat: 12, foreh: 9, foreslope: 21, temples: 12, browridge: -61, browh: 27, browtilt: -2, eyesize: -10, eyeopen: -10, eyegap: 18, eyeslant: 4, eyedeep: -54, eyebags: -24, eyefold: 12, nosel: 50, nosew: 4, nosetop: 1, nosemid: 3, nosesize: -1, nosecurve: -17, nosehump: 14, nosetip: 8, tipw: -4, flare: -2, noseout: -49, broken: -1, mouthw: 18, lipup: -23, liplow: -18, mouthtilt: 15, mouthout: -56, jaw: 3, chinw: 19, chinh: 53, chinout: 20, jawdrop: 6, taper: 1, cheekb: 47, cheekv: -38, ears: -1, earwing: 69, cauli: 5, formk: 0, uneven: 67, fat: 7, tone: 18, warmth: 5, eyes: 7, freckles: 35, hairy: 28, t1: 1, t1at: 0, t1size: 130, t2: 1, t2at: 2, t2size: 120, third: 0x904110 },
  /* Quintanal: skin 0.7 mm apart in the middle, 2.5 at nine in ten; face 0.2 and 0.6; 81 kg */
  { shoulders: -32, chest: -6, back: 13, waist: -15, hips: -12, neck: 79, traps: 31, arms: 59, forearms: 54, thighs: 25, calves: 26, hands: -35, feet: 1, headw: 51, headh: 4, headd: -2, facefat: 6, foreh: -27, foreslope: 4, temples: 1, browridge: 25, browh: -70, browtilt: -2, eyesize: -1, eyeopen: -31, eyegap: 2, eyeslant: -1, eyebags: 38, eyefold: -1, nosel: -30, nosew: 41, nosetop: 21, nosemid: 53, nosesize: 25, nosecurve: -28, nosehump: 1, tipw: 2, flare: -4, noseout: 5, broken: -10, mouthw: 48, liplow: -1, mouthtilt: -1, mouthout: 3, jaw: 71, chinw: 82, chinh: -19, chinout: 2, jawdrop: 8, taper: 4, cheekb: 12, cheekv: 4, ears: -29, earwing: -2, cauli: 15, formk: 1, lop: 1, uneven: 67, fat: 14, tone: 37, warmth: 5, eyes: 1, hairy: 55, hair: 2, brows: 4, scars: 1, t1: 2, t1at: 4, t1size: 50, ink: 100 },
  /* Varnhagen: skin 1.0 mm apart in the middle, 3.4 at nine in ten; face 1.0 and 1.9; 84 kg */
  { shoulders: 22, chest: 3, back: 58, waist: -27, hips: -26, neck: 81, traps: 42, arms: 44, forearms: 23, thighs: 63, calves: 35, hands: -32, headw: -39, headh: -44, headd: -40, foreh: -8, foreslope: 13, temples: 61, browridge: -50, browh: 25, eyesize: -7, eyeopen: 7, eyegap: -19, eyeslant: -15, eyedeep: -30, eyebags: -20, eyefold: 7, nosel: -45, nosew: -4, nosetop: 3, nosesize: -5, nosecurve: -33, nosehump: -13, nosetip: 41, tipw: -4, flare: -2, noseout: -33, mouthw: -33, liplow: 6, mouthtilt: 13, mouthout: -36, chinw: 41, chinh: 15, chinout: 19, cleft: 38, jawdrop: 6, taper: 7, cheekb: 3, cheekv: -18, ears: -6, earwing: 28, cauli: 95, formk: 27, lop: 2, uneven: 67, fat: 6, tone: 14, warmth: -5, eyes: 6, freckles: 45, hairy: 10, knees: 1 },
  /* Valadão: skin 0.9 mm apart in the middle, 3.0 at nine in ten; face 1.0 and 2.2; 76 kg */
  { shoulders: -1, chest: -29, waist: -10, hips: -16, neck: 31, traps: -41, arms: 2, thighs: -3, calves: -13, feet: -5, headw: -99, headh: -48, headd: -45, foreh: 3, foreslope: 13, temples: 28, browridge: -46, browh: 25, eyeopen: 25, eyegap: -11, eyeslant: 3, eyedeep: -46, eyebags: -17, eyefold: 6, nosel: -11, nosew: 31, nosetop: 2, nosemid: -5, nosesize: 4, nosecurve: -7, nosehump: -6, nosetip: 13, tipw: 8, flare: 21, noseout: -34, mouthw: -12, lipup: 8, liplow: 18, mouthtilt: 10, mouthout: -42, jaw: 1, chinw: -4, chinh: 16, chinout: -12, jawdrop: 17, taper: 61, cheekb: 51, cheekv: -51, ears: -5, earwing: 86, cauli: 75, formk: 61, lop: 3, uneven: 67, fat: 10, tone: 67, warmth: 25, eyes: 1, hairy: 10, t1: 5, t1at: 8, t1size: 115 },
  /* Obiora-Lund: skin 0.5 mm apart in the middle, 5.1 at nine in ten; face 0.4 and 0.8; 102 kg */
  { shoulders: 43, chest: -21, back: 46, waist: -28, hips: -22, neck: 20, traps: -52, arms: -54, forearms: -52, thighs: -24, calves: -71, hands: 10, feet: 5, headw: 8, headh: 4, headd: 7, facefat: 2, foreh: 11, foreslope: 4, temples: 13, browridge: -9, browh: 20, eyesize: 2, eyeopen: -25, eyeslant: 19, eyedeep: 1, eyebags: -5, nosel: 3, nosew: -4, nosetop: 1, nosemid: -6, nosesize: -5, nosecurve: 8, nosetip: 11, tipw: -3, flare: -3, noseout: -3, mouthw: -3, lipup: 2, liplow: -13, mouthtilt: -1, mouthout: -8, jaw: 30, chinw: 24, chinh: -8, chinout: 18, jawdrop: 12, taper: 7, cheekb: 63, cheekv: -28, ears: -32, earwing: 10, cauli: 5, formk: 21, lop: 4, uneven: 67, fat: 6, tone: 86, warmth: 0, eyes: 0, hairy: 6, brows: 3, t1: 2, t1at: 14, t2: 2, t2at: 15 },
  /* Vaskelis: skin 0.6 mm apart in the middle, 4.0 at nine in ten; face 0.4 and 0.9; 106 kg */
  { shoulders: 3, chest: -18, back: 19, waist: -23, hips: -14, neck: 28, traps: -33, arms: -38, forearms: 23, thighs: -20, calves: 31, hands: 12, feet: 41, headh: 39, headd: -7, facefat: 12, foreh: -9, foreslope: 6, browridge: 32, browh: -47, browtilt: -3, eyesize: -34, eyeopen: -33, eyegap: 1, eyeslant: -1, eyedeep: 8, eyebags: 41, eyefold: 6, nosel: 13, nosew: 14, nosetop: 5, nosemid: 8, nosesize: 28, nosecurve: -1, nosehump: 46, nosetip: -6, tipw: -3, noseout: 27, broken: 17, mouthw: -6, lipup: -27, liplow: -21, mouthtilt: 2, mouthout: 3, jaw: 70, chinw: 43, chinh: -6, jawdrop: 33, taper: 4, cheekb: 42, cheekv: -48, ears: 54, earwing: -5, cauli: 20, formk: 1, lop: 5, uneven: 67, fat: 20, tone: 9, warmth: -5, eyes: 7, hairy: 50, beard: 4 },
  /* Rawhiti-Cole: skin 0.6 mm apart in the middle, 2.7 at nine in ten; face 0.5 and 1.0; 113 kg */
  { shoulders: 1, chest: -6, back: 34, waist: -25, hips: -11, neck: 54, traps: -15, arms: 49, forearms: -15, thighs: 83, calves: 67, hands: -1, feet: 1, headw: 19, headh: 3, headd: 9, facefat: 3, foreh: -40, foreslope: -5, temples: -16, browridge: 1, eyesize: 1, eyeopen: -5, eyegap: -4, eyeslant: 11, eyebags: -1, eyefold: -2, nosel: -4, nosew: 66, nosetop: -3, nosemid: 23, nosesize: 20, nosecurve: 2, nosehump: -2, nosetip: 9, tipw: 10, flare: 33, noseout: 10, mouthw: 40, lipup: 33, liplow: 34, mouthtilt: -4, mouthout: 15, jaw: 5, chinw: 50, chinh: -8, chinout: 2, jawdrop: 10, taper: 16, cheekb: 47, cheekv: 27, ears: -2, cauli: 50, formk: 39, lop: 6, uneven: 67, fat: 21, tone: 58, warmth: 0, eyes: 1, hairy: 12, t1: 4, t1at: 1, t1size: 130 },
  /* Kobakhia: skin 0.9 mm apart in the middle, 4.6 at nine in ten; face 0.3 and 0.9; 122 kg */
  { shoulders: -45, chest: 18, back: 32, waist: -22, hips: 17, neck: 90, traps: 7, arms: 100, forearms: 72, thighs: 58, calves: 5, hands: -19, feet: 41, headw: 41, headh: -13, headd: -16, facefat: 47, foreh: -53, foreslope: 5, temples: -6, browridge: 32, browtilt: -36, eyesize: -1, eyeopen: -13, eyegap: -4, eyeslant: 5, eyedeep: 2, eyebags: 24, nosel: 46, nosew: 10, nosetop: 5, nosemid: 10, nosesize: 29, nosecurve: -1, nosehump: 67, nosetip: -41, tipw: -1, noseout: -7, broken: -3, mouthw: -7, lipup: -8, liplow: -5, mouthtilt: -2, mouthout: -1, jaw: 1, chinw: 50, jawdrop: 5, taper: 4, underchin: 28, cheekv: 41, ears: 13, earwing: 6, cauli: 100, formk: 29, lop: 7, uneven: 67, fat: 27, tone: 25, warmth: 0, eyes: 3, hairy: 95, hair: 2, brows: 2 },
];
/** What the package has for each of the eight beyond what follows from his old face. */
const FACES: readonly Partial<CustomSpec>[] = [{ cut2: 9 }, { cut2: 1, beardk: 45 }, { cut2: 1 }, { cut2: 3 }, {}, { cut2: 5, beardk: 100 }, { cut2: 10 }, { beardk: 100 }];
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
  Object.assign(s, faceOf(s), FACES[i]);
  // What the body adds is taken off again, so that he ends up exactly as good as he is.
  const e = bodyEffects(s); for (const k of SKILLS) (s as Record<Field, number>)[k] = f.attr[k] - (e[k] ?? 0);
  made.set(i, s); return { ...s };
}

const codes = new Map<number, string>();
/** The code everybody who is seen is built from: his own, or that of the creator's copy of him. */
export function codeOf(i: number): string { const f = ROSTER[i]; if (f.code) return f.code; let c = codes.get(i); if (!c) codes.set(i, (c = encodeCustom(presetOf(i)))); return c; }
