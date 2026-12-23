import type { FighterDef, Attributes } from '../shared/fighter';
import { Stance, WeightClass } from '../shared/ids';
import { houseDefs } from './house';

/** Original, fictional fighters: eight here, twelve more in house.ts. Attribute order is spelled out so balance passes diff cleanly. */
const attr = (a: Attributes): Attributes => a;

export const ROSTER: readonly FighterDef[] = [
  // ------------------------------------------------------------------ LIGHTWEIGHT (155 lb / 70 kg)
  {
    id: 'achterberg', first: 'Ruben', last: 'Achterberg', nickname: 'The Metronome', from: 'Groningen, Netherlands', record: '17-3-0',
    weightClass: WeightClass.Lightweight, stance: Stance.Orthodox,
    bio: 'Kickboxing champion who scores in combinations and always ends on a kick. Reads rhythm, then breaks it.',
    strengths: ['Combinations into low kicks', 'Range control', 'Clean defence'], weaknesses: ['Flat on his back', 'Hurt when caught clean'],
    physique: { heightM: 1.81, reachM: 1.85, massKg: 70.3, legM: 1.02, muscle: 0.62, fat: 0.12, shoulders: 0.5, limbLength: 0.62 },
    attr: attr({ handSpeed: 80, kickSpeed: 88, handPower: 65, kickPower: 80, accuracy: 85, headMovement: 71, blocking: 79, footwork: 86, chin: 69, bodyToughness: 74, legToughness: 86, cardio: 82, recovery: 72, strength: 60, explosiveness: 72, balance: 84, clinch: 62, takedowns: 48, takedownDefense: 66, topControl: 45, guardWork: 46, getUps: 80, submissions: 34, submissionDefense: 58, gnp: 55 }),
    style: { archetype: 'Technical kickboxer', stanceWidth: 0.4, crouch: 0.15, bounce: 0.6, handHeight: 0.9, leadHandExtend: 0.35, bladed: 0.4, rhythm: 1.05, swagger: 0.2, aggression: 0.33, counter: 0.5, clinchBias: 0.1, takedownBias: 0.03, kickBias: 0.6, subBias: 0.05 },
    look: { skin: [0.87, 0.68, 0.56], ethnicity: { african: 0, asian: 0, caucasian: 1 }, age: 29, hair: 'short', hairColor: [0.55, 0.42, 0.24], beard: 'stubble', brokenNose: 0.35, cauliflowerEars: 0.05, tattoo: 'geoSleeveLeft', shorts: { cut: 'muayThai', main: '#e8681a', trim: '#f4efe6' }, gloves: '#1b1c20', kneeSleeves: false, ankleSupports: true },
  },
  {
    id: 'quintanal', first: 'Dario', last: 'Quintanal', nickname: 'Bell to Bell', from: 'Rosario, Argentina', record: '21-5-0',
    weightClass: WeightClass.Lightweight, stance: Stance.Orthodox,
    bio: 'Short, square and always in front of you. Walks men to the fence and takes their ribs apart.',
    strengths: ['Body punching', 'Relentless pace', 'Iron chin'], weaknesses: ['Short reach', 'Eats low kicks on the lead leg'],
    physique: { heightM: 1.70, reachM: 1.74, massKg: 70.3, legM: 0.92, muscle: 0.78, fat: 0.2, shoulders: 0.72, limbLength: 0.3 },
    attr: attr({ handSpeed: 82, kickSpeed: 52, handPower: 73, kickPower: 48, accuracy: 76, headMovement: 82, blocking: 72, footwork: 84, chin: 82, bodyToughness: 90, legToughness: 62, cardio: 90, recovery: 88, strength: 72, explosiveness: 74, balance: 78, clinch: 74, takedowns: 46, takedownDefense: 73, topControl: 60, guardWork: 47, getUps: 84, submissions: 33, submissionDefense: 60, gnp: 74 }),
    style: { archetype: 'Pressure boxer', stanceWidth: 0.35, crouch: 0.6, bounce: 0.3, handHeight: 0.85, leadHandExtend: 0.05, bladed: 0.3, rhythm: 1.2, swagger: 0.35, aggression: 0.92, counter: 0.3, clinchBias: 0.2, takedownBias: 0.06, kickBias: 0.08, subBias: 0.03 },
    look: { skin: [0.76, 0.56, 0.42], ethnicity: { african: 0.05, asian: 0.15, caucasian: 0.8 }, age: 32, hair: 'buzz', hairColor: [0.09, 0.07, 0.06], beard: 'full', brokenNose: 0.8, cauliflowerEars: 0.15, tattoo: 'chestBand', shorts: { cut: 'board', main: '#7a1420', trim: '#d9b36a' }, gloves: '#1b1c20', kneeSleeves: false, ankleSupports: false },
  },
  {
    id: 'varnhagen', first: 'Cole', last: 'Varnhagen', nickname: 'The Thresher', from: 'Decorah, Iowa, USA', record: '15-2-0',
    weightClass: WeightClass.Lightweight, stance: Stance.Southpaw,
    bio: 'Two-time collegiate wrestling finalist. Level change, chain, mat return, repeat until you stop getting up.',
    strengths: ['Chain takedowns', 'Top pressure', 'Scrambles'], weaknesses: ['Predictable hands', 'Leaves his neck out on shots'],
    physique: { heightM: 1.75, reachM: 1.78, massKg: 70.3, legM: 0.96, muscle: 0.88, fat: 0.08, shoulders: 0.8, limbLength: 0.42 },
    attr: attr({ handSpeed: 64, kickSpeed: 54, handPower: 72, kickPower: 52, accuracy: 62, headMovement: 58, blocking: 62, footwork: 78, chin: 77, bodyToughness: 80, legToughness: 74, cardio: 88, recovery: 82, strength: 90, explosiveness: 90, balance: 90, clinch: 84, takedowns: 93, takedownDefense: 94, topControl: 90, guardWork: 40, getUps: 92, submissions: 52, submissionDefense: 58, gnp: 84 }),
    style: { archetype: 'Dominant wrestler', stanceWidth: 0.7, crouch: 0.85, bounce: 0.35, handHeight: 0.45, leadHandExtend: 0.45, bladed: 0.2, rhythm: 1.1, swagger: 0.05, aggression: 0.69, counter: 0.2, clinchBias: 0.35, takedownBias: 0.6, kickBias: 0.08, subBias: 0.15 },
    look: { skin: [0.9, 0.7, 0.6], ethnicity: { african: 0, asian: 0, caucasian: 1 }, age: 27, hair: 'mohawk', hairColor: [0.42, 0.24, 0.12], beard: 'none', brokenNose: 0.2, cauliflowerEars: 0.95, tattoo: 'none', shorts: { cut: 'vale', main: '#14315c', trim: '#e8c23a' }, gloves: '#1b1c20', kneeSleeves: true, ankleSupports: false },
  },
  {
    id: 'valadao', first: 'Ícaro', last: 'Valadão', nickname: 'Cipó', from: 'Belém, Brazil', record: '19-4-1',
    weightClass: WeightClass.Lightweight, stance: Stance.Orthodox,
    bio: 'All limbs and patience. Happy to be taken down, happier once you are inside his guard. Cipó means vine.',
    strengths: ['Triangles and armbars off his back', 'Back takes', 'Long frame'], weaknesses: ['Soft to the body', 'Weak takedown defence'],
    physique: { heightM: 1.85, reachM: 1.93, massKg: 70.3, legM: 1.06, muscle: 0.45, fat: 0.1, shoulders: 0.35, limbLength: 0.85 },
    attr: attr({ handSpeed: 74, kickSpeed: 72, handPower: 70, kickPower: 78, accuracy: 78, headMovement: 71, blocking: 77, footwork: 72, chin: 82, bodyToughness: 64, legToughness: 66, cardio: 86, recovery: 70, strength: 62, explosiveness: 70, balance: 66, clinch: 76, takedowns: 86, takedownDefense: 48, topControl: 80, guardWork: 97, getUps: 62, submissions: 97, submissionDefense: 96, gnp: 58 }),
    style: { archetype: 'Jiu-jitsu specialist', stanceWidth: 0.45, crouch: 0.3, bounce: 0.2, handHeight: 0.7, leadHandExtend: 0.6, bladed: 0.45, rhythm: 0.85, swagger: 0.25, aggression: 0.58, counter: 0.35, clinchBias: 0.8, takedownBias: 0.6, kickBias: 0.35, subBias: 0.95 },
    look: { skin: [0.5, 0.32, 0.21], ethnicity: { african: 0.5, asian: 0.1, caucasian: 0.4 }, age: 30, hair: 'curly', hairColor: [0.05, 0.035, 0.03], beard: 'goatee', brokenNose: 0.1, cauliflowerEars: 0.75, tattoo: 'backVine', shorts: { cut: 'board', main: '#0f5b41', trim: '#e9e3d2' }, gloves: '#1b1c20', kneeSleeves: false, ankleSupports: false },
  },
  // ------------------------------------------------------------------ HEAVYWEIGHT (up to 265 lb / 120 kg)
  {
    id: 'obiora', first: 'Emeka', last: 'Obiora-Lund', nickname: 'Cold Front', from: 'Bergen, Norway', record: '14-2-0',
    weightClass: WeightClass.Heavyweight, stance: Stance.Southpaw,
    bio: 'Waits. Waits longer. One step back, one left hand, and the arena goes quiet.',
    strengths: ['One-shot counter power', 'Reach', 'Burst speed'], weaknesses: ['Low output', 'Fades after round two'],
    physique: { heightM: 1.95, reachM: 2.08, massKg: 107, legM: 1.11, muscle: 0.86, fat: 0.1, shoulders: 0.78, limbLength: 0.78 },
    attr: attr({ handSpeed: 90, kickSpeed: 78, handPower: 97, kickPower: 82, accuracy: 89, headMovement: 88, blocking: 76, footwork: 88, chin: 85, bodyToughness: 70, legToughness: 64, cardio: 66, recovery: 66, strength: 82, explosiveness: 96, balance: 78, clinch: 62, takedowns: 43, takedownDefense: 90, topControl: 56, guardWork: 36, getUps: 86, submissions: 26, submissionDefense: 50, gnp: 88 }),
    style: { archetype: 'Explosive counter striker', stanceWidth: 0.6, crouch: 0.25, bounce: 0.25, handHeight: 0.3, leadHandExtend: 0.7, bladed: 0.85, rhythm: 0.8, swagger: 0.7, aggression: 0.19, counter: 0.95, clinchBias: 0.05, takedownBias: 0.02, kickBias: 0.25, subBias: 0.02 },
    look: { skin: [0.33, 0.2, 0.135], ethnicity: { african: 0.85, asian: 0, caucasian: 0.15 }, age: 28, hair: 'cornrows', hairColor: [0.04, 0.03, 0.03], beard: 'none', brokenNose: 0.05, cauliflowerEars: 0.05, tattoo: 'calfBands', shorts: { cut: 'board', main: '#dfe6ec', trim: '#2a66b8' }, gloves: '#1b1c20', kneeSleeves: false, ankleSupports: false },
  },
  {
    id: 'vaskelis', first: 'Anton', last: 'Vaskelis', nickname: 'The Quarry', from: 'Klaipėda, Lithuania', record: '23-7-0',
    weightClass: WeightClass.Heavyweight, stance: Stance.Orthodox,
    bio: 'Twelve years of Muay Thai in a dockyard gym. If he locks his hands behind your head, the knees do not stop.',
    strengths: ['Thai clinch and knees', 'Elbows', 'Punishing kicks'], weaknesses: ['Upright: open to the double leg', 'Slow feet'],
    physique: { heightM: 1.97, reachM: 2.02, massKg: 114, legM: 1.12, muscle: 0.7, fat: 0.2, shoulders: 0.62, limbLength: 0.7 },
    attr: attr({ handSpeed: 66, kickSpeed: 78, handPower: 78, kickPower: 91, accuracy: 78, headMovement: 53, blocking: 78, footwork: 56, chin: 86, bodyToughness: 88, legToughness: 94, cardio: 71, recovery: 74, strength: 84, explosiveness: 66, balance: 80, clinch: 96, takedowns: 51, takedownDefense: 57, topControl: 60, guardWork: 42, getUps: 64, submissions: 37, submissionDefense: 54, gnp: 82 }),
    style: { archetype: 'Muay Thai specialist', stanceWidth: 0.25, crouch: 0.05, bounce: 0.15, handHeight: 1, leadHandExtend: 0.5, bladed: 0.15, rhythm: 0.75, swagger: 0.1, aggression: 0.65, counter: 0.4, clinchBias: 0.86, takedownBias: 0.05, kickBias: 0.6, subBias: 0.03 },
    look: { skin: [0.9, 0.73, 0.64], ethnicity: { african: 0, asian: 0.05, caucasian: 0.95 }, age: 35, hair: 'bald', hairColor: [0.6, 0.5, 0.36], beard: 'full', brokenNose: 0.7, cauliflowerEars: 0.2, tattoo: 'none', shorts: { cut: 'muayThai', main: '#17181c', trim: '#b3202a' }, gloves: '#1b1c20', kneeSleeves: false, ankleSupports: true },
  },
  {
    id: 'rawhiti', first: 'Tane', last: 'Rawhiti-Cole', nickname: 'High Tide', from: 'Gisborne, New Zealand', record: '18-3-0',
    weightClass: WeightClass.Heavyweight, stance: Stance.Orthodox,
    bio: 'Former loose forward who does everything well and nothing carelessly. Mixes levels until something gives.',
    strengths: ['No weak phase', 'Strikes into takedowns', 'Composure'], weaknesses: ['No single overwhelming weapon'],
    physique: { heightM: 1.88, reachM: 1.94, massKg: 110, legM: 1.04, muscle: 0.8, fat: 0.24, shoulders: 0.85, limbLength: 0.5 },
    attr: attr({ handSpeed: 78, kickSpeed: 72, handPower: 84, kickPower: 78, accuracy: 80, headMovement: 72, blocking: 76, footwork: 78, chin: 84, bodyToughness: 80, legToughness: 80, cardio: 73, recovery: 80, strength: 84, explosiveness: 80, balance: 82, clinch: 78, takedowns: 80, takedownDefense: 77, topControl: 77, guardWork: 60, getUps: 80, submissions: 71, submissionDefense: 79, gnp: 84 }),
    style: { archetype: 'Complete mixed martial artist', stanceWidth: 0.5, crouch: 0.4, bounce: 0.45, handHeight: 0.7, leadHandExtend: 0.3, bladed: 0.45, rhythm: 1, swagger: 0.3, aggression: 0.6, counter: 0.5, clinchBias: 0.25, takedownBias: 0.22, kickBias: 0.35, subBias: 0.3 },
    look: { skin: [0.58, 0.4, 0.28], ethnicity: { african: 0.15, asian: 0.5, caucasian: 0.35 }, age: 31, hair: 'topknot', hairColor: [0.06, 0.045, 0.04], beard: 'stubble', brokenNose: 0.4, cauliflowerEars: 0.5, tattoo: 'waveShoulderRight', shorts: { cut: 'board', main: '#1d6f78', trim: '#0e1a1e' }, gloves: '#1b1c20', kneeSleeves: false, ankleSupports: false },
  },
  {
    id: 'kobakhia', first: 'Levan', last: 'Kobakhia', nickname: 'Stone House', from: 'Kutaisi, Georgia', record: '16-3-1',
    weightClass: WeightClass.Heavyweight, stance: Stance.Southpaw,
    bio: 'Judo and freestyle base. Lets you come to him, takes your balance, and lies on you like a collapsed building.',
    strengths: ['Throws from the body lock', 'Nearly impossible to take down', 'Smothering control'], weaknesses: ['Short, slow on the outside', 'Rarely hunts the finish'],
    physique: { heightM: 1.83, reachM: 1.86, massKg: 120, legM: 0.98, muscle: 0.85, fat: 0.48, shoulders: 1, limbLength: 0.25 },
    attr: attr({ handSpeed: 58, kickSpeed: 44, handPower: 75, kickPower: 58, accuracy: 62, headMovement: 52, blocking: 74, footwork: 54, chin: 87, bodyToughness: 94, legToughness: 78, cardio: 66, recovery: 78, strength: 98, explosiveness: 76, balance: 97, clinch: 92, takedowns: 81, takedownDefense: 93, topControl: 81, guardWork: 56, getUps: 80, submissions: 64, submissionDefense: 88, gnp: 78 }),
    style: { archetype: 'Defensive grappler', stanceWidth: 0.75, crouch: 0.5, bounce: 0.05, handHeight: 0.55, leadHandExtend: 0.55, bladed: 0.2, rhythm: 0.7, swagger: 0, aggression: 0.35, counter: 0.6, clinchBias: 0.65, takedownBias: 0.27, kickBias: 0.05, subBias: 0.25 },
    look: { skin: [0.84, 0.64, 0.51], ethnicity: { african: 0, asian: 0.1, caucasian: 0.9 }, age: 33, hair: 'buzz', hairColor: [0.08, 0.06, 0.05], beard: 'full', brokenNose: 0.5, cauliflowerEars: 1, tattoo: 'none', shorts: { cut: 'vale', main: '#4b1118', trim: '#cfcfcf' }, gloves: '#1b1c20', kneeSleeves: true, ankleSupports: false },
  },
];

/** Division-wide physics: what makes heavyweights feel different, not just heavier. */
export interface WeightClassDef {
  id: WeightClass; name: string; limit: string;
  moveSpeed: number;      // m/s baseline forward
  accel: number;          // m/s^2
  strikeTime: number;     // multiplier on strike ticks. A measured jab needs 0.2 s from the first visible movement and 0.4 s in all, a round kick half a second and more
  power: number;          // multiplier on damage
  staminaCost: number;    // multiplier
  grappleTime: number;    // multiplier on transition ticks
  scramble: number;       // chance/speed of scrambles
  getUp: number;          // multiplier on getting up from bottom
  /** How much more it takes to hurt them: head (rock, drop, out), body, legs. Bigger people hit harder AND absorb more; the two do not cancel. */
  chin: number; trunk: number; legs: number;
  shove: number;          // how far a blow moves them
  turn: number;           // multiplier on turning speed
  weight: number;         // multiplier on what lying under them costs, and on how settled a top position gets
}
export const WEIGHT_CLASSES: readonly WeightClassDef[] = [
  { id: WeightClass.Lightweight, name: 'Lightweight', limit: '155 lb', moveSpeed: 1.6, accel: 7, strikeTime: 1.28, power: 1.04, staminaCost: 1, grappleTime: 1, scramble: 1, getUp: 1, chin: 1.03, trunk: 1, legs: 1, shove: 1, turn: 1, weight: 1 },
  { id: WeightClass.Heavyweight, name: 'Heavyweight', limit: '265 lb', moveSpeed: 1.28, accel: 5.4, strikeTime: 1.44, power: 1.47, staminaCost: 1.35, grappleTime: 1.22, scramble: 0.6, getUp: 0.75, chin: 1.25, trunk: 1.38, legs: 1.42, shove: 0.62, turn: 0.8, weight: 1.25 },
];
/**
 * The classes between them: everything that makes a heavyweight different comes in with the kilos, so each number lies as far
 * between the two rows above as the men do. 112 kg is what heavyweights usually weigh.
 */
const between = (id: WeightClass, name: string, limit: string, kg: number): WeightClassDef => {
  const [a, b] = WEIGHT_CLASSES as unknown as Record<string, number>[], t = (kg - 70.3) / (112 - 70.3), o: Record<string, number> = {}; for (const k in a) if (typeof a[k] === 'number') o[k] = Math.round((a[k] + (b[k] - a[k]) * t) * 1000) / 1000;
  return { ...(o as unknown as WeightClassDef), id, name, limit };
};
(WEIGHT_CLASSES as WeightClassDef[]).push(between(WeightClass.Welterweight, 'Welterweight', '170 lb', 77.1), between(WeightClass.Middleweight, 'Middleweight', '185 lb', 83.9), between(WeightClass.LightHeavyweight, 'Light heavyweight', '205 lb', 93));
/** The eight with bodies of their own, first in ROSTER. */
export const EIGHT = ROSTER.length;
(ROSTER as FighterDef[]).push(...houseDefs());
/** Everybody the game comes with. Fighters somebody made stand behind them in ROSTER while they are needed: `registry.ts`. */
export const PROS = ROSTER.length;
export const fightersIn = (w: WeightClass): number[] => ROSTER.slice(0, PROS).map((f, i) => (f.weightClass === w ? i : -1)).filter((i) => i >= 0);
/** Whose habits (`manner`) or entrance (`stage`) a man uses: those of the eight are kept by number. */
export const likeOf = (i: number, what: 'manner' | 'stage'): number => ROSTER[i]?.[what] ?? i % EIGHT;
