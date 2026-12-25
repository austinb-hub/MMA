/**
 * From the numbers of the creator (`custom.ts`) to a fighter the simulation can use, and whether he is allowed. Both players
 * and whoever runs the match do this for themselves from the same short code: whole numbers in, whole numbers out, so nobody
 * can arrive at another man, and nobody has to believe what the other one says his fighter can do.
 */
import { LIMIT, RANGE, classOf, customId, decodeCustom, encodeCustom, fatRange, isFoul, muscleOf, weightRange, type CustomError, type CustomSpec, type Field } from './custom';
import type { Attributes, FighterDef } from './fighter';
import { Stance, WeightClass } from './ids';

export const SKILLS = ['handSpeed', 'handPower', 'accuracy', 'kickSpeed', 'kickPower', 'headMovement', 'blocking', 'footwork', 'chin', 'bodyToughness', 'legToughness', 'cardio', 'recovery', 'strength', 'explosiveness', 'balance', 'clinch', 'takedowns', 'takedownDefense', 'topControl', 'gnp', 'guardWork', 'getUps', 'submissions', 'submissionDefense'] as const satisfies readonly (keyof Attributes & Field)[];
export type Skill = (typeof SKILLS)[number];

// ------------------------------------------------------------------------------------------------ what skills cost
/** Price of the next point, in tenths of a point. It rises, but gently: were the top much dearer, the best man would be one who is the same at everything. The first points are cheap, so that little is won by letting something go altogether. */
const STEP = (v: number): number => (v < 45 ? 4 : v < 60 ? 8 : v < 75 ? 10 : v < 85 ? 12 : v < 90 ? 15 : 24);
const LADDER: readonly number[] = ((): number[] => { const o: number[] = []; let c = 0; for (let v = 0; v <= 100; v++) { o.push(c); if (v >= RANGE.handSpeed[0]) c += STEP(v); } return o; })();
/** How much a skill decides, per cent of the usual price. Measured with tools/probe/custom.ts, see docs/FIGHTERS.md. */
export const WORTH: Record<Skill, number> = { handSpeed: 205, handPower: 250, accuracy: 180, kickSpeed: 105, kickPower: 165, headMovement: 75, blocking: 75, footwork: 110, chin: 125, bodyToughness: 125, legToughness: 65, cardio: 245, recovery: 65, strength: 95, explosiveness: 65, balance: 65, clinch: 245, takedowns: 85, takedownDefense: 95, topControl: 155, gnp: 65, guardWork: 65, getUps: 65, submissions: 70, submissionDefense: 65 };
export const costOf = (k: Skill, v: number): number => Math.round((LADDER[Math.max(0, Math.min(100, v))] * WORTH[k]) / 1000);
/** How far a class is from lightweight (0) to heavyweight (1). */
const UP: Record<WeightClass, number> = { [WeightClass.Lightweight]: 0, [WeightClass.Welterweight]: 0.16, [WeightClass.Middleweight]: 0.33, [WeightClass.LightHeavyweight]: 0.54, [WeightClass.Heavyweight]: 1 };
const along = (c: WeightClass, light: number, heavy: number): number => light + (heavy - light) * UP[c];
/** Points to spend, before the body is paid for. Set by class so that a man who spreads them evenly is about as good as the four the game comes with. */
const BUDGET: Record<WeightClass, number> = { [WeightClass.Lightweight]: 1120, [WeightClass.Welterweight]: 1170, [WeightClass.Middleweight]: 1186, [WeightClass.LightHeavyweight]: 1206, [WeightClass.Heavyweight]: 1190 };
export const budgetIn = (c: WeightClass): number => BUDGET[c];
/** The height a class is measured from, cm. */
export const usual = (c: WeightClass): number => Math.round(along(c, 178, 190));
/** Points that a longer reach and a longer body take away, or a shorter one gives back. */
export function bodyPrice(s: CustomSpec): number { const r = s.height + s.ape - usual(classOf(s)) - 4; return Math.round(r * (r > 0 ? 4.5 : 2)); }
export const budgetOf = (s: CustomSpec): number => budgetIn(classOf(s)) - bodyPrice(s);
export const spentOf = (s: CustomSpec): number => { let c = 0; for (const k of SKILLS) c += costOf(k, s[k]); return c; };

// ------------------------------------------------------------------------------------------------ what the body does to them
/** Points a body adds to what has been trained, or takes away. Nothing is free: what helps in one place hurts in another. */
export function bodyEffects(s: CustomSpec): Partial<Record<Skill, number>> {
  // against the usual man of his class: muscle, fat, height, arms, legs, and how much of the limit he uses
  const c = classOf(s), m = Math.max(0, Math.min(1, muscleOf(s))) - along(c, 0.42, 0.68), fat = Math.max(-4, s.fat - along(c, 11, 16)) / 100, tall = (s.height - usual(c)) / 10, long = (s.ape - 4) / 10, leg = (s.legs - 555) / 25, big = (s.weight - (c === WeightClass.Heavyweight ? 1110 : LIMIT[c])) / along(c, 70, 130);
  const raw: Partial<Record<Skill, number>> = {
    strength: 14 * m + 4 * big, handPower: 8 * m + 3 * big - 10 * fat, kickPower: 5 * m + 2 * leg + 2 * big, explosiveness: 5 * m - 40 * fat, bodyToughness: 4 * m + 26 * fat, legToughness: 4 * m + 10 * fat, topControl: 3 * big + 16 * fat,
    cardio: -13 * m - 48 * fat - 3 * big, recovery: -5 * m - 24 * fat, footwork: -5 * m - 42 * fat - 3 * big, handSpeed: -4 * m - 3 * tall - 4 * long - 2 * big, kickSpeed: -2 * tall - 2 * leg - 22 * fat, headMovement: -3 * tall - 26 * fat,
    balance: -4 * tall - leg + 10 * fat, takedownDefense: -3 * tall + 2 * big, getUps: -2 * tall - 34 * fat, submissions: 3 * long + 2 * tall, guardWork: 3 * long + 2 * leg - 12 * fat,
  };
  const o: Partial<Record<Skill, number>> = {}; for (const k of SKILLS) { const v = Math.round(raw[k] ?? 0); if (v) o[k] = v; } return o;
}
/** What he brings into the cage. */
export function skillsOf(s: CustomSpec): Attributes { const e = bodyEffects(s); return Object.fromEntries(SKILLS.map((k) => [k, Math.max(20, Math.min(99, s[k] + (e[k] ?? 0)))])) as unknown as Attributes; }

// ------------------------------------------------------------------------------------------------ allowed?
/** The first thing that is wrong with him, or null. `room`: the class he wants to fight in. */
export function checkCustom(s: CustomSpec, room?: WeightClass): CustomError | null {
  for (const f of Object.keys(RANGE) as Field[]) if (!Number.isInteger(s[f]) || s[f] < RANGE[f][0] || s[f] > RANGE[f][1]) return 'out-of-range';
  if (!/[A-Za-z\u00C0-\u017F]/.test(s.last)) return 'no-name';
  if (s.first !== s.first.trim() || s.last !== s.last.trim() || s.nick !== s.nick.trim() || s.from !== s.from.trim() || isFoul(s.first, s.last, s.nick, s.from) || isFoul(s.band) || isFoul(s.legl) || isFoul(s.legr)) return 'bad-name';
  const [thin, most] = weightRange(s.height); if (s.weight < thin || s.weight > most) return 'wrong-weight';
  const [lo, hi] = fatRange(s.height, s.weight); if (s.fat < lo || s.fat > hi) return 'impossible-body';
  if (s.euro + s.afro + s.asia === 0) return 'out-of-range';
  if (spentOf(s) > budgetOf(s)) return 'over-budget';
  return room !== undefined && classOf(s) !== room ? 'wrong-class' : null;
}
/** Everything a stranger's code has to pass. */
export function readCustom(code: unknown, room?: WeightClass): FighterDef | CustomError { const s = decodeCustom(code); if (typeof s === 'string') return s; return checkCustom(s, room) ?? buildDef(s); }

// ------------------------------------------------------------------------------------------------ the fighter
/** Ways of fighting to begin with. `pts`: where the points go, as skills to aim for; `s`: how he carries himself. `like` = moves, habits and entrances, by number in the roster. */
export interface Style { name: string; about: string; like: number; s: Partial<Record<Field, number>>; pts: Partial<Record<Skill, number>> }
const st = (width: number, crouch: number, bounce: number, guardh: number, lead: number, blade: number, rhythm: number, swagger: number, aggression: number, counter: number, clinchb: number, takedownb: number, kickb: number, subb: number): Style['s'] => ({ width, crouch, bounce, guardh, lead, blade, rhythm, swagger, aggression, counter, clinchb, takedownb, kickb, subb });
export const STYLES: readonly Style[] = [
  { name: 'Technical kickboxer', about: 'Combinations from the outside that end on a kick', like: 0, s: st(40, 15, 60, 90, 35, 40, 105, 20, 35, 50, 10, 3, 60, 5), pts: { handSpeed: 80, kickSpeed: 86, kickPower: 80, accuracy: 84, blocking: 78, footwork: 86, headMovement: 72, balance: 80, legToughness: 80, cardio: 80, getUps: 76, takedownDefense: 68 } },
  { name: 'Pressure boxer', about: 'Always in front of you, hands to the body', like: 1, s: st(35, 60, 30, 85, 5, 30, 120, 35, 92, 30, 20, 6, 8, 3), pts: { handSpeed: 82, handPower: 76, accuracy: 78, headMovement: 82, footwork: 82, chin: 80, bodyToughness: 86, cardio: 88, recovery: 84, getUps: 80, takedownDefense: 74, gnp: 72 } },
  { name: 'Dominant wrestler', about: 'Shoots, holds you down, does it again', like: 2, s: st(70, 85, 35, 45, 45, 20, 110, 5, 69, 20, 35, 60, 8, 15), pts: { strength: 86, explosiveness: 86, balance: 86, takedowns: 90, takedownDefense: 88, topControl: 88, clinch: 80, getUps: 84, cardio: 82, gnp: 82, handPower: 70, footwork: 74 } },
  { name: 'Jiu-jitsu specialist', about: 'Long limbs, patience and a finish from anywhere', like: 3, s: st(45, 30, 20, 70, 60, 45, 85, 25, 58, 35, 80, 60, 35, 95), pts: { submissions: 92, guardWork: 92, submissionDefense: 88, takedowns: 82, topControl: 80, clinch: 78, cardio: 80, chin: 78, kickPower: 72, handPower: 70, accuracy: 72 } },
  { name: 'Explosive counter striker', about: 'Waits for the mistake and ends it with one', like: 4, s: st(60, 25, 25, 30, 70, 85, 80, 70, 20, 95, 5, 2, 25, 2), pts: { handSpeed: 88, handPower: 90, accuracy: 87, headMovement: 86, footwork: 84, explosiveness: 80, takedownDefense: 82, getUps: 76, chin: 80, cardio: 74, gnp: 70 } },
  { name: 'Muay Thai specialist', about: 'Kicks, elbows and knees from the clinch', like: 5, s: st(25, 5, 15, 100, 50, 15, 75, 10, 65, 40, 86, 5, 60, 3), pts: { kickPower: 85, kickSpeed: 78, clinch: 83, legToughness: 88, bodyToughness: 82, chin: 80, blocking: 78, accuracy: 76, balance: 78, strength: 78, handPower: 76, cardio: 76, takedownDefense: 72 } },
  { name: 'Complete mixed martial artist', about: 'No hole anywhere, no single weapon either', like: 6, s: st(50, 40, 45, 70, 30, 45, 100, 30, 60, 50, 25, 22, 35, 30), pts: { handSpeed: 74, handPower: 76, kickPower: 72, accuracy: 76, footwork: 75, blocking: 74, chin: 78, cardio: 76, takedowns: 74, takedownDefense: 75, topControl: 73, submissionDefense: 72, submissions: 64, clinch: 74, strength: 76, balance: 76 } },
  { name: 'Defensive grappler', about: 'Ties you up, throws you and stays on top', like: 7, s: st(75, 50, 5, 55, 55, 20, 70, 0, 35, 60, 65, 27, 5, 25), pts: { strength: 90, balance: 90, clinch: 88, takedownDefense: 88, takedowns: 78, topControl: 80, submissionDefense: 82, bodyToughness: 84, chin: 82, handPower: 74, gnp: 76 } },
  { name: 'Brawler', about: 'Throws everything he has and takes what comes back', like: 1, s: st(45, 35, 15, 40, 10, 15, 110, 75, 100, 10, 25, 8, 15, 5), pts: { handPower: 84, chin: 86, handSpeed: 78, accuracy: 74, explosiveness: 78, strength: 78, bodyToughness: 82, cardio: 76, recovery: 76, gnp: 80, takedownDefense: 74 } },
  { name: 'Karate stylist', about: 'Side on, in and out, strange angles', like: 4, s: st(90, 45, 90, 25, 80, 100, 115, 60, 45, 70, 5, 3, 70, 3), pts: { kickSpeed: 86, footwork: 90, kickPower: 80, handSpeed: 80, accuracy: 82, handPower: 74, cardio: 78, chin: 74, headMovement: 76, balance: 74, takedownDefense: 76, getUps: 72 } },
  { name: 'Ground and pound', about: 'Takes you down to hit you, not to hold you', like: 2, s: st(60, 60, 30, 60, 30, 25, 105, 25, 85, 20, 45, 55, 15, 10), pts: { takedowns: 86, topControl: 82, gnp: 90, strength: 84, handPower: 82, explosiveness: 80, cardio: 78, chin: 78, takedownDefense: 78, clinch: 76 } },
  { name: 'Leg kicker', about: 'Takes your legs first, then everything else', like: 0, s: st(35, 20, 40, 80, 45, 35, 95, 30, 60, 35, 15, 5, 100, 3), pts: { kickPower: 85, kickSpeed: 88, balance: 78, legToughness: 78, accuracy: 82, footwork: 80, cardio: 82, blocking: 74, takedownDefense: 78, handSpeed: 74, handPower: 68, chin: 74 } },
];
/** Roster ids in roster order: whose combinations, habits and entrances a style borrows. */
export const LIKE = ['achterberg', 'quintanal', 'varnhagen', 'valadao', 'obiora', 'vaskelis', 'rawhiti', 'kobakhia'] as const;

/** Spends a man's points the way his style would: towards its aims, then evenly on the rest. Uses all it can and never more. */
export function spendFor(s: CustomSpec, style = STYLES[s.arch]): Partial<Record<Skill, number>> {
  const have = budgetOf(s), at = (k: number): Record<Skill, number> => Object.fromEntries(SKILLS.map((q) => { const aim = style.pts[q] ?? 58; return [q, Math.max(RANGE[q][0], Math.min(RANGE[q][1], Math.round(aim + k)))]; })) as Record<Skill, number>, cost = (o: Record<Skill, number>): number => SKILLS.reduce((a, q) => a + costOf(q, o[q]), 0);
  let k = -45; while (k < 40 && cost(at(k + 0.25)) <= have) k += 0.25;
  const o = at(k); let left = have - cost(o); for (const q of SKILLS) { const c = costOf(q, o[q] + 1) - costOf(q, o[q]); if (o[q] < RANGE[q][1] && c <= left) { o[q]++; left -= c; } } return o;
}

/** Skin from fair to dark, sRGB. */
const TONES = [[0.94, 0.78, 0.7], [0.9, 0.71, 0.61], [0.84, 0.64, 0.51], [0.76, 0.56, 0.42], [0.66, 0.46, 0.33], [0.54, 0.36, 0.25], [0.42, 0.265, 0.18], [0.32, 0.195, 0.13], [0.24, 0.145, 0.1]] as const;
export function skinOf(s: Pick<CustomSpec, 'tone' | 'warmth'>): [number, number, number] {
  const x = (s.tone / 100) * (TONES.length - 1), i = Math.min(TONES.length - 2, Math.floor(x)), t = x - i, w = s.warmth / 100, r3 = (v: number): number => Math.round(Math.max(0.03, Math.min(0.98, v)) * 1000) / 1000, c = [0, 1, 2].map((k) => TONES[i][k] + (TONES[i + 1][k] - TONES[i][k]) * t);
  return [r3(c[0]), r3(c[1] * (1 + (w > 0 ? 0.045 : 0.03) * w)), r3(c[2] * (1 - 0.13 * w))];
}
export const EYES: readonly (readonly [string, number, number, number])[] = [['Dark brown', 0.13, 0.07, 0.04], ['Brown', 0.22, 0.13, 0.065], ['Light brown', 0.33, 0.2, 0.09], ['Hazel', 0.32, 0.27, 0.12], ['Amber', 0.42, 0.27, 0.08], ['Green', 0.26, 0.38, 0.24], ['Grey green', 0.3, 0.42, 0.36], ['Grey', 0.42, 0.47, 0.5], ['Blue', 0.28, 0.42, 0.56], ['Light blue', 0.42, 0.55, 0.66]];
export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
export const rgbOf = (n: number): [number, number, number] => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];

/** Hair and beards the game can grow, in code order. `as` is the nearest of the eight's, for whatever only knows those. */
export const HAIRS = [{ name: 'Bald', as: 'bald' }, { name: 'Shaved', as: 'buzz' }, { name: 'Buzz cut', as: 'buzz' }, { name: 'Short', as: 'short' }, { name: 'High fade', as: 'short' }, { name: 'Receding', as: 'short' }, { name: 'Bald on top', as: 'buzz' }, { name: 'Undercut', as: 'short' }, { name: 'Curly', as: 'curly' }, { name: 'Afro', as: 'curly' }, { name: 'Cornrows', as: 'cornrows' }, { name: 'Tied back', as: 'long-tied' }, { name: 'Topknot', as: 'topknot' }, { name: 'Mohawk', as: 'mohawk' }, { name: 'Wide mohawk', as: 'mohawk' }, { name: 'Flat top', as: 'short' }] as const;
export const BEARDS = [{ name: 'None', as: 'none' }, { name: 'Stubble', as: 'stubble' }, { name: 'Moustache', as: 'moustache' }, { name: 'Goatee', as: 'goatee' }, { name: 'Full beard', as: 'full' }, { name: 'Long beard', as: 'full' }, { name: 'Chin strap', as: 'goatee' }, { name: 'Sideburns', as: 'stubble' }, { name: 'Chin beard', as: 'goatee' }, { name: 'Short boxed', as: 'full' }] as const;
export const CUTS = ['board', 'muayThai', 'vale'] as const;

const PHASES: readonly [string, string, readonly Skill[]][] = [['Fast, clean hands', 'Predictable hands', ['handSpeed', 'accuracy']], ['Heavy hands', 'No power in his hands', ['handPower']], ['Kicks', 'Hardly kicks', ['kickSpeed', 'kickPower']], ['Hard to hit', 'Easy to find', ['headMovement', 'blocking', 'footwork']], ['Takes a punch', 'Hurt when caught clean', ['chin']], ['Endless tank', 'Fades late', ['cardio', 'recovery']], ['Strong in the clinch', 'Loses the clinch', ['clinch', 'strength']], ['Takedowns', 'Cannot take you down', ['takedowns', 'explosiveness']], ['Hard to take down', 'Open to the takedown', ['takedownDefense', 'balance']], ['Heavy on top', 'Light on top', ['topControl', 'gnp']], ['Dangerous off his back', 'Flat on his back', ['guardWork', 'getUps']], ['Submissions', 'Easy to submit', ['submissions', 'submissionDefense']]];
const known = new Map<string, FighterDef>();
/** Expects somebody who passed `checkCustom`; anybody else gets a def all the same, for the creator to show while he is being made. */
export function buildDef(s: CustomSpec): FighterDef {
  const code = encodeCustom(s), old = known.get(code); if (old) return old;
  const attr = skillsOf(s), H = s.height / 100, style = STYLES[s.arch], p = (v: number): number => v / 100, marks = PHASES.map(([good, bad, k]) => ({ good, bad, v: k.reduce((a, q) => a + attr[q], 0) / k.length })).sort((a, b) => b.v - a.v), m = Math.max(0, Math.min(1, muscleOf(s)));
  const def: FighterDef = {
    id: customId(code), code, first: s.first, last: s.last, nickname: s.nick, from: s.from, record: '', weightClass: classOf(s), stance: s.stance ? Stance.Southpaw : Stance.Orthodox, bio: '',
    strengths: marks.slice(0, 3).map((x) => x.good), weaknesses: marks.slice(-2).reverse().map((x) => x.bad),
    physique: { heightM: H, reachM: (s.height + s.ape) / 100, massKg: s.weight / 10, legM: Math.round((s.height * s.legs) / 1000) / 100, muscle: Math.round((0.3 + 0.75 * Math.min(0.9, m)) * 100) / 100, fat: Math.round(Math.max(0, s.fat * 1.8 - 6)) / 100, shoulders: p(s.shoulders + 100) / 2, limbLength: Math.round(Math.max(0, Math.min(1, 0.45 + s.ape / 25 + (s.legs - 555) / 80)) * 100) / 100 },
    attr,
    style: { archetype: style.name, stanceWidth: p(s.width), crouch: p(s.crouch), bounce: p(s.bounce), handHeight: p(s.guardh), leadHandExtend: p(s.lead), bladed: p(s.blade), rhythm: p(s.rhythm), swagger: p(s.swagger), aggression: p(s.aggression), counter: p(s.counter), clinchBias: p(s.clinchb), takedownBias: p(s.takedownb), kickBias: p(s.kickb), subBias: p(s.subb) },
    look: { skin: skinOf(s), ethnicity: { african: p(s.afro), asian: p(s.asia), caucasian: p(s.euro) }, age: s.age, hair: HAIRS[s.hair].as, hairColor: rgbOf(s.hairc), beard: BEARDS[s.beard].as, brokenNose: Math.abs(p(s.broken)), cauliflowerEars: p(s.cauli), tattoo: 'none', shorts: { cut: CUTS[s.shorts], main: hex(s.main), trim: hex(s.trim) }, gloves: hex(s.gloves), kneeSleeves: s.knees > 0, ankleSupports: s.ankles > 0 },
    moves: LIKE[s.moves], manner: s.manner, stage: s.stage,
  };
  // Menus ask for the same few men over and over. While somebody pulls at a slider every step is a new one.
  if (known.size > 64) known.delete(known.keys().next().value!); known.set(code, def); return def;
}
