/**
 * A fighter somebody made: the numbers behind every control of the creator, how they travel as a short code, and what is
 * allowed. Only whole numbers in fixed ranges and four short names, so a code either describes a fighter or is refused;
 * there is nothing in between that could be tampered with. What the numbers mean in a fight is worked out from them in
 * `customBuild.ts`, by everybody for himself and with the same result.
 */
import { faceOf } from './customFace';
import { INK_PLACES, SCAR_PLACES, kitOf, shortsText, type InkField, type ScarField } from './customKit';
import { WeightClass } from './ids';

/** [lowest, highest, to begin with]. APPEND ONLY, under a new version: codes from older versions leave out what came later. */
const V1 = {
  // --- the man on the scales: cm, cm longer than he is tall, leg length in thousandths of his height, tenths of a kilo, per cent
  height: [160, 208, 178], ape: [-6, 16, 4], legs: [525, 585, 555], weight: [580, 1202, 703], fat: [6, 34, 10],
  shoulders: [-100, 100, 0], chest: [-100, 100, 0], back: [-100, 100, 0], waist: [-100, 100, 0], hips: [-100, 100, 0], neck: [-100, 100, 0], necklen: [-100, 100, 0], traps: [-100, 100, 0],
  arms: [-100, 100, 0], forearms: [-100, 100, 0], thighs: [-100, 100, 0], calves: [-100, 100, 0], hands: [-100, 100, 0], feet: [-100, 100, 0], cut: [0, 100, 50],
  // --- head and face
  euro: [0, 100, 60], afro: [0, 100, 20], asia: [0, 100, 20], age: [18, 45, 27], form: [0, 6, 0], formk: [0, 100, 40],
  headw: [-100, 100, 0], headh: [-100, 100, 0], headd: [-100, 100, 0], facefat: [-100, 100, 0], foreh: [-100, 100, 0], foreslope: [-100, 100, 0], temples: [-100, 100, 0],
  browridge: [-100, 100, 0], browh: [-100, 100, 0], browtilt: [-100, 100, 0],
  eyesize: [-100, 100, 0], eyeopen: [-100, 100, 0], eyegap: [-100, 100, 0], eyeslant: [-100, 100, 0], eyedeep: [-100, 100, 0], eyebags: [-100, 100, 0], eyefold: [-100, 100, 0],
  nosel: [-100, 100, 0], nosew: [-100, 100, 0], nosetop: [-100, 100, 0], nosemid: [-100, 100, 0], nosesize: [-100, 100, 0], nosecurve: [-100, 100, 0], nosehump: [-100, 100, 0], nosetip: [-100, 100, 0], tipw: [-100, 100, 0], flare: [-100, 100, 0], noseout: [-100, 100, 0], broken: [-100, 100, 0],
  mouthw: [-100, 100, 0], lipup: [-100, 100, 0], liplow: [-100, 100, 0], mouthtilt: [-100, 100, 0], mouthout: [-100, 100, 0],
  jaw: [-100, 100, 0], chinw: [-100, 100, 0], chinh: [-100, 100, 0], chinout: [-100, 100, 0], cleft: [0, 100, 0], jawdrop: [-100, 100, 0], taper: [0, 100, 0], underchin: [0, 100, 0],
  cheekb: [-100, 100, 0], cheekv: [-100, 100, 0], ears: [-100, 100, 0], earwing: [-100, 100, 0], cauli: [0, 100, 0], lop: [0, 7, 0], uneven: [0, 100, 40],
  // --- skin and hair
  tone: [0, 100, 30], warmth: [-100, 100, 0], freckles: [0, 100, 0], moles: [0, 100, 20], hairy: [0, 100, 15], scars: [0, 255, 0], eyes: [0, 9, 0],
  hair: [0, 15, 3], hairc: [0, 0xffffff, 0x2a1c12], beard: [0, 9, 1], brows: [0, 4, 0],
  // --- ink: what, where, how big (per cent), turned by (5 degrees), how dark
  t1: [0, 15, 0], t1at: [0, 15, 0], t1size: [40, 160, 100], t1turn: [-36, 36, 0], t2: [0, 15, 0], t2at: [0, 15, 0], t2size: [40, 160, 100], t2turn: [-36, 36, 0],
  t3: [0, 15, 0], t3at: [0, 15, 0], t3size: [40, 160, 100], t3turn: [-36, 36, 0], t4: [0, 15, 0], t4at: [0, 15, 0], t4size: [40, 160, 100], t4turn: [-36, 36, 0],
  t5: [0, 15, 0], t5at: [0, 15, 0], t5size: [40, 160, 100], t5turn: [-36, 36, 0], ink: [30, 100, 85], inkc: [0, 3, 0],
  // --- what he wears
  shorts: [0, 2, 0], pattern: [0, 7, 1], main: [0, 0xffffff, 0x1d6f78], trim: [0, 0xffffff, 0xf4efe6], third: [0, 0xffffff, 0x0e1a1e], print: [0, 3, 1],
  gloves: [0, 0xffffff, 0x1b1c20], glovet: [0, 0xffffff, 0xe2e2dc], knees: [0, 3, 0], ankles: [0, 3, 0], guard: [0, 7, 0],
  // --- how he fights
  stance: [0, 1, 0], arch: [0, 11, 6], moves: [0, 7, 6], manner: [0, 7, 6], stage: [0, 7, 6],
  width: [0, 100, 50], crouch: [0, 100, 30], bounce: [0, 100, 40], guardh: [0, 100, 75], lead: [0, 100, 35], blade: [0, 100, 40], rhythm: [70, 125, 100], swagger: [0, 100, 25],
  aggression: [0, 100, 55], counter: [0, 100, 45], clinchb: [0, 100, 25], takedownb: [0, 100, 20], kickb: [0, 100, 35], subb: [0, 100, 20],
  // --- what he has trained
  handSpeed: [20, 99, 68], kickSpeed: [20, 99, 66], handPower: [20, 99, 68], kickPower: [20, 99, 66], accuracy: [20, 99, 70], headMovement: [20, 99, 66], blocking: [20, 99, 70], footwork: [20, 99, 70],
  chin: [20, 99, 74], bodyToughness: [20, 99, 72], legToughness: [20, 99, 70], cardio: [20, 99, 72], recovery: [20, 99, 70], strength: [20, 99, 70], explosiveness: [20, 99, 70], balance: [20, 99, 72],
  clinch: [20, 99, 68], takedowns: [20, 99, 64], takedownDefense: [20, 99, 68], topControl: [20, 99, 62], guardWork: [20, 99, 56], getUps: [20, 99, 68], submissions: [20, 99, 52], submissionDefense: [20, 99, 62], gnp: [20, 99, 66],
} as const satisfies Record<string, readonly [number, number, number]>;
/** Since 24 December 2026 heads, hair and beards are those of the people package. What an older code says about a face is turned into these by `faceOf` in customFace.ts; its own numbers stay in the code and are not read any more. */
const V2 = {
  // --- characters a face is mixed of, and what is only his
  fsquare: [0, 100, 0], flong: [0, 100, 0], fround: [0, 60, 0], fbrow: [0, 100, 0], fnose: [0, 100, 0], fbroken: [0, 100, 0], flips: [0, 100, 0], own0: [-80, 80, 0], own1: [-80, 80, 0], own2: [-80, 80, 0], own3: [-80, 80, 0],
  // --- parts: 0 as it is, else which one, and how strong
  pnose: [0, 8, 0], pnosek: [0, 100, 60], pmouth: [0, 8, 0], pmouthk: [0, 100, 60], peye: [0, 7, 0], peyek: [0, 100, 60], pbrow: [0, 6, 0], pbrowk: [0, 100, 60], pear: [0, 6, 0], pearout: [0, 100, 20], pearsw: [0, 100, 0], jawfull: [0, 100, 80],
  // --- hair and skin
  cut2: [0, 10, 2], hairline: [-100, 100, 0], beardk: [0, 100, 0], beardcut: [0, 4, 0], browk: [70, 150, 115], skinseed: [0, 1163, 0],
} as const satisfies Record<string, readonly [number, number, number]>;
/** Since 25 December 2026 (version 3 of the package): its tattoos, one for each place, its scars, its shorts. Older codes: `kitOf` in customKit.ts. */
const V3 = {
  ...(Object.fromEntries(INK_PLACES.map(([f]) => [f, [0, 16, 0]])) as unknown as Record<InkField, readonly [0, 16, 0]>), inkold: [0, 100, 30],
  ...(Object.fromEntries(SCAR_PLACES.map(([f]) => [f, [0, 100, 0]])) as unknown as Record<ScarField, readonly [0, 100, 0]>), design: [0, 3, 0],
} as const satisfies Record<string, readonly [number, number, number]>;
export type Field = keyof typeof V1 | keyof typeof V2 | keyof typeof V3;
/** Every field in code order. A later version adds its table behind this one. */
const VERSIONS: readonly (readonly Field[])[] = [Object.keys(V1) as Field[], Object.keys(V2) as Field[], Object.keys(V3) as Field[]];
export const RANGE: Record<Field, readonly [min: number, max: number, start: number]> = { ...V1, ...V2, ...V3 };
export const CUSTOM_VERSION = VERSIONS.length;

export const TEXTS = ['first', 'last', 'nick', 'from', 'band', 'legl', 'legr'] as const;
export type Text = (typeof TEXTS)[number];
/** What is sewn on his shorts: waistband, left leg, right leg. */ export const SEWN: readonly Text[] = ['band', 'legl', 'legr'];
/** Texts of a version: the shorts came with the third. */ const textsOf = (version: number): readonly Text[] => (version < 3 ? TEXTS.slice(0, 4) : TEXTS);
export const LONGEST: Record<Text, number> = { first: 14, last: 14, nick: 20, from: 26, band: 20, legl: 20, legr: 20 };
export type CustomSpec = Record<Field, number> & Record<Text, string>;
export const freshSpec = (): CustomSpec => ({ ...(Object.fromEntries(VERSIONS.flat().map((f) => [f, RANGE[f][2]])) as Record<Field, number>), first: 'New', last: 'Fighter', nick: '', from: '', band: 'HEADKICKED', legl: '', legr: 'HK' });

// ------------------------------------------------------------------------------------------------ height, weight, class
/** Lightest first. Numbers in WeightClass are in the order they were added. */
export const CLASS_ORDER = [WeightClass.Lightweight, WeightClass.Welterweight, WeightClass.Middleweight, WeightClass.LightHeavyweight, WeightClass.Heavyweight] as const;
/** What the scales may show at most, tenths of a kilo: 155, 170, 185, 205 and 265 lb. */
export const LIMIT: Record<WeightClass, number> = { [WeightClass.Lightweight]: 703, [WeightClass.Welterweight]: 771, [WeightClass.Middleweight]: 839, [WeightClass.LightHeavyweight]: 930, [WeightClass.Heavyweight]: 1202 };
/** His class is the first he does not have to lose weight for. */
export const classOf = (s: Pick<CustomSpec, 'weight'>): WeightClass => CLASS_ORDER.find((w) => s.weight <= LIMIT[w]) ?? WeightClass.Heavyweight;
/** The weights a man of this height can have, tenths of a kilo: from as thin as an athlete gets to as heavy as he can be and still fight. Kilos over height squared; tall men are built heavier for their height. */
export function weightRange(height: number): [number, number] { const h2 = (height * height) / 1000; return [Math.max(RANGE.weight[0], Math.ceil(19.3 * h2)), Math.min(RANGE.weight[1], Math.floor((29 + (30 * (height - 160)) / 100) * h2))]; }
/** What he weighs when the cage door closes, kilos: light men dry out for the scales and drink it back. The body in the picture has this mass. */
export const fightKg = (weight: number): number => 78.5 + (weight / 10 - 70.3) * 0.712;
/**
 * Muscle for his size: kilos without fat over height squared, the number doctors use, spread over 0 (slight) .. 1 (as much
 * as a man can carry). Weight, height, fat and muscle are one sum: any three decide the fourth.
 */
export const LEAN = [18, 27.5] as const;
export const muscleOf = (s: Pick<CustomSpec, 'weight' | 'fat' | 'height'>): number => ((fightKg(s.weight) * (100 - s.fat) * 100) / (s.height * s.height) - LEAN[0]) / (LEAN[1] - LEAN[0]);
/** The body fat, whole per cent, that give a possible man at this height and weight. Always at least one value. */
export function fatRange(height: number, weight: number): [number, number] {
  const at = (lean: number): number => 100 - (lean * height * height) / (fightKg(weight) * 100), lo = Math.max(RANGE.fat[0], Math.min(RANGE.fat[1], Math.ceil(at(LEAN[1])))), hi = Math.min(RANGE.fat[1], Math.floor(at(LEAN[0]))); return [lo, Math.max(hi, lo)];
}

// ------------------------------------------------------------------------------------------------ names
/** Letters the typeface has, and what stands between letters in a name. */
const ALLOWED = /[^A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u017F '’.,-]/g;
/** Without its accent a letter may still be there: Nguyễn becomes Nguyen, not Nguyn. What is in the typeface stays as it is. */
export const cleanText = (t: string, k: Text): string => SEWN.includes(k) ? shortsText(t) : [...t.normalize('NFC').replace(ALLOWED, (c) => c.normalize('NFD').replace(ALLOWED, '')).replace(/\s+/g, ' ')].slice(0, LONGEST[k]).join('');
/** What of a typed text cannot be shown at all: other scripts, digits, signs. */
export const leftOut = (t: string): string => [...new Set(t.normalize('NFC').match(/[^\s]/gu) ?? [])].filter((c) => !cleanText(c, 'from')).join('');
const fnv = (s: string): number => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h >>> 0; };
/** Slurs, as fingerprints, so that nobody has to read them here: anywhere in a name, and only as a whole word. */
const FOUL = new Set<number>([0xa4705559, 0xd9eb56dd, 0x955b3ec5, 0x9deacc93, 0x36c9c3b0, 0x883eef41, 0xfd84968f, 0xf729446a, 0x0a0f8e67, 0x312d9805, 0xd1c0fef2, 0x08249237, 0x36d982e4, 0xf6a4b84e, 0x948002a1, 0xe00925c8, 0xe4f66d39]), FOUL_WORD = new Set<number>([0xb1f8089d, 0x1414e96a, 0xf23e2de2, 0x7df6521e, 0x71f345e8, 0xb90aa4f5, 0x7e8dde33, 0xe00925c8, 0x41ecf2d2, 0xcbedab6c, 0x7c9ae63f, 0xc8c8b2d0, 0xef08753c, 0xf9603045, 0xdc08ae09, 0x853febae]);
export function isFoul(...names: string[]): boolean {
  const flat = names.map((n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()), run = flat.join('').replace(/[^a-z]/g, '');
  for (const w of [run, ...flat.map((n) => n.replace(/[^a-z]/g, ''))]) for (let n = 4; n <= 10; n++) for (let i = 0; i + n <= w.length; i++) if (FOUL.has(fnv(w.slice(i, i + n)))) return true;
  return flat.join(' ').split(/[^a-z]+/).some((w) => FOUL_WORD.has(fnv(w)) || FOUL_WORD.has(fnv(w.replace(/s$/, ''))));
}

// ------------------------------------------------------------------------------------------------ the code
const PREFIX = 'HK', B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
/** No code is longer than this. */
export const MAX_CODE = 960;
const wide = (f: Field): number => { const n = RANGE[f][1] - RANGE[f][0]; return n < 0x100 ? 1 : n < 0x10000 ? 2 : 3; };
const sum16 = (b: readonly number[], n: number): number => { let h = 0x811c9dc5; for (let i = 0; i < n; i++) h = Math.imul(h ^ b[i], 0x01000193); return (h ^ (h >>> 16)) & 0xffff; };
/** The whole fighter as one word that survives a chat window. */
export function encodeCustom(s: CustomSpec): string {
  const b: number[] = [CUSTOM_VERSION];
  for (const f of VERSIONS.flat()) { const v = s[f] - RANGE[f][0]; for (let i = wide(f) - 1; i >= 0; i--) b.push((v >> (8 * i)) & 255); }
  for (const t of TEXTS) { const u = [...new TextEncoder().encode(s[t])]; b.push(u.length, ...u); }
  return seal(b);
}
/** Checksum and letters. The same in every version, so that an old game can tell a newer fighter from a broken code. */
export function seal(bytes: readonly number[]): string {
  const b = [...bytes], c = sum16(b, b.length); b.push(c >> 8, c & 255);
  let o = PREFIX; for (let i = 0; i < b.length; i += 3) { const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0); o += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '') + (i + 2 < b.length ? B64[n & 63] : ''); }
  return o;
}
export type CustomError = 'not-a-code' | 'damaged' | 'newer' | 'out-of-range' | 'no-name' | 'bad-name' | 'wrong-weight' | 'impossible-body' | 'over-budget' | 'wrong-class';
/** What to tell the player. */
export const CUSTOM_TEXT: Record<CustomError, string> = {
  'not-a-code': 'Not a fighter code', damaged: 'The code is incomplete', newer: 'Made in a newer version. Reload the page.',
  'out-of-range': 'Settings not allowed', 'no-name': 'Last name missing', 'bad-name': 'Name not allowed',
  'wrong-weight': 'Weight does not fit his height', 'impossible-body': 'Body fat does not fit his height and weight',
  'over-budget': 'Too many skill points', 'wrong-class': 'Wrong weight class',
};
/** Reads a code of this or any earlier version. Never throws. The result is well-formed, not necessarily allowed: see `checkCustom` in customBuild.ts. */
export function decodeCustom(code: unknown): CustomSpec | CustomError {
  if (typeof code !== 'string' || code.length > MAX_CODE) return 'not-a-code';
  const t = code.trim(); if (!t.startsWith(PREFIX)) return 'not-a-code';
  const b: number[] = []; let acc = 0, bits = 0;
  for (let i = PREFIX.length; i < t.length; i++) { const v = B64.indexOf(t[i]); if (v < 0) return 'damaged'; acc = ((acc << 6) | v) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; b.push((acc >> bits) & 255); } }
  if (b.length < 4) return 'damaged'; const n = b.length - 2, version = b[0];
  if (version < 1 || sum16(b, n) !== ((b[n] << 8) | b[n + 1])) return 'damaged'; if (version > CUSTOM_VERSION) return 'newer';
  const s = freshSpec(); let o = 1;
  for (const f of VERSIONS.slice(0, version).flat()) { let v = 0; for (let i = wide(f); i > 0; i--) { if (o >= n) return 'damaged'; v = v * 256 + b[o++]; } v += RANGE[f][0]; if (v > RANGE[f][1]) return 'out-of-range'; s[f] = v; }
  for (const k of textsOf(version)) {
    const l = b[o++]; if (l === undefined || o + l > n) return 'damaged';
    let raw: string; try { raw = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(b.slice(o, o + l))); } catch { return 'damaged'; }
    o += l; if (raw !== cleanText(raw, k)) return 'bad-name'; s[k] = raw;
  }
  if (version < 2) Object.assign(s, faceOf(s)); if (version < 3) Object.assign(s, kitOf(s)); return o === n ? s : 'damaged';
}
/** Names this fighter wherever something is remembered about him: the same content gives the same name. */
export const customId = (code: string): string => { let a = 0x811c9dc5, b = 0x1000193; for (let i = 0; i < code.length; i++) { a = Math.imul(a ^ code.charCodeAt(i), 0x01000193); b = Math.imul(b ^ code.charCodeAt(i), 0x5bd1e995); b ^= b >>> 13; } return `own-${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`; };
