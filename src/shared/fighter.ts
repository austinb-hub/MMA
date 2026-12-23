import type { Stance, WeightClass } from './ids';
/** 0..100 each. 50 = regional pro, 75 = contender, 90+ = best in the division. Relative to weight class. */
export interface Attributes {
  handSpeed: number; kickSpeed: number; handPower: number; kickPower: number;
  accuracy: number; headMovement: number; blocking: number; footwork: number;
  chin: number; bodyToughness: number; legToughness: number;
  cardio: number; recovery: number; strength: number; explosiveness: number; balance: number;
  clinch: number; takedowns: number; takedownDefense: number;
  topControl: number; guardWork: number; getUps: number; submissions: number; submissionDefense: number;
  gnp: number;
}
export interface Physique {
  heightM: number; reachM: number; massKg: number; legM: number;
  /** Body-shape targets for the mesh, 0..1 */
  muscle: number; fat: number; shoulders: number; limbLength: number;
}
/** Everything the renderer needs to make them look unique. Invented tattoos only. */
export interface Appearance {
  skin: [number, number, number]; // linear-ish sRGB 0..1 base albedo
  ethnicity: { african: number; asian: number; caucasian: number };
  age: number;                    // years
  hair: 'bald' | 'buzz' | 'short' | 'curly' | 'cornrows' | 'topknot' | 'mohawk' | 'long-tied';
  hairColor: [number, number, number];
  beard: 'none' | 'stubble' | 'goatee' | 'full' | 'moustache';
  brokenNose: number; cauliflowerEars: number;
  tattoo: 'none' | 'geoSleeveLeft' | 'chestBand' | 'backVine' | 'waveShoulderRight' | 'calfBands';
  shorts: { cut: 'board' | 'vale' | 'muayThai'; main: string; trim: string };
  gloves: string; kneeSleeves: boolean; ankleSupports: boolean;
}
/** How they carry themselves. Animation and AI both read this. */
export interface StyleDef {
  archetype: string;
  stanceWidth: number;   // 0 narrow .. 1 very wide
  crouch: number;        // 0 upright .. 1 deep
  bounce: number;        // 0 flat-footed .. 1 constantly bouncing
  handHeight: number;    // 0 hips .. 1 temples
  leadHandExtend: number;// 0 tucked .. 1 long guard
  bladed: number;        // 0 square .. 1 side-on
  rhythm: number;        // idle tempo multiplier
  swagger: number;       // 0 all business .. 1 showman
  aggression: number; counter: number; clinchBias: number; takedownBias: number; kickBias: number; subBias: number; // 0..1 AI
}
export interface FighterDef {
  id: string; first: string; last: string; nickname: string; from: string; record: string;
  weightClass: WeightClass; stance: Stance;
  bio: string;
  strengths: string[]; weaknesses: string[];
  physique: Physique; attr: Attributes; style: StyleDef; look: Appearance;
  /** Only on fighters somebody made (shared/custom.ts): the code he was built from. */ code?: string;
  /** Whose combinations the computer borrows for him (a roster id), whose habits between blows and whose entrance (roster numbers). Without: his own. */
  moves?: string; manner?: number; stage?: number;
}
