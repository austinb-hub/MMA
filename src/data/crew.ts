/** The people round the fight who are not in it: the referee and those who work the corners. They come from MMAnager's staff and are described like fighters of the creator, plus what they wear. */
import { freshSpec, type CustomSpec } from '../shared/custom';
import { EYES, skinOf } from '../shared/customBuild';
import { mixHeads } from './faces';

export interface Person { spec: CustomSpec & { /** 0 a man's body, 1 a woman's */ femme?: number }; /** colour of shirt and trousers; without a shirt colour he gets that of his corner */ top?: number; bottom: number; /** REFEREE on his back */ letters?: boolean; /** thin black gloves */ latex?: boolean }
const hex = (h: string): [number, number, number] => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];
/** The complexion of the creator nearest to a colour. */
function toneOf(h: string): { tone: number; warmth: number } { const c = hex(h); let best = 9, o = { tone: 30, warmth: 0 }; for (let tone = 0; tone <= 100; tone += 2) for (let warmth = -80; warmth <= 80; warmth += 20) { const s = skinOf({ tone, warmth }), d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2; if (d < best) { best = d; o = { tone, warmth }; } } return o; }
const HAIR = { shaved: 1, buzz: 2, crop: 4, curls: 8, mohawk: 13, back: 3, tied: 11 }, BEARD = { none: 0, stubble: 1, full: 4, boxed: 9 };
const person = (skin: string, hair: string, height: number, kg: number, age: number, face: Record<string, number>, o: Partial<Person['spec']> = {}): Person => ({ bottom: 0x1b1c21, spec: { ...freshSpec(), ...toneOf(skin), ...mixHeads(face), hairc: parseInt(hair, 16), height, weight: Math.round(kg * 10), fat: 20, age, legs: 553, ape: 2, cut: 20, hairy: 20, moles: 25, guard: 0, ...o } });
export const REFEREE_MAN: Person = { ...person('b98566', '3a3230', 183, 85, 44, { Square: 0.6, 'Heavy brow': 0.4 }, { hair: HAIR.buzz, beard: BEARD.boxed, euro: 80, afro: 0, asia: 20, eyes: 1, fat: 13 }), top: 0x101114, bottom: 0x131419, letters: true, latex: true };
/** Coaches first; the last two are the ones who stop blood. */
export const STAFF: Readonly<Record<string, Person>> = {
  hank: person('6b4a36', 'b9b4ac', 180, 92, 62, { Square: 0.5, Battered: 0.6 }, { hair: HAIR.buzz, beard: BEARD.full, euro: 25, afro: 75, asia: 0, eyes: 0 }),
  duda: person('d3a78a', '6a4526', 184, 100, 41, { Square: 1, Battered: 0.9, 'Heavy brow': 0.8 }, { hair: HAIR.buzz, beard: BEARD.full, euro: 100, afro: 0, asia: 0, eyes: 7, fat: 24 }),
  rosa: person('b98a68', '1c1613', 168, 62, 38, { Long: 0.5, 'Big nose': 0.3 }, { femme: 1, hair: HAIR.tied, beard: 0, brows: 1, euro: 75, afro: 0, asia: 25, eyes: 1, hairy: 0, fat: 20 }),
  amado: person('8d5f42', '14100e', 166, 61, 33, { Round: 0.3, 'Full lips': 0.5 }, { femme: 1, hair: HAIR.tied, beard: 0, brows: 1, euro: 50, afro: 50, asia: 0, eyes: 0, hairy: 0, fat: 20 }),
  marsh: person('c08a68', '7d4a26', 186, 86, 36, { Long: 0.6, 'Heavy brow': 0.5 }, { hair: HAIR.back, beard: BEARD.stubble, euro: 100, afro: 0, asia: 0, eyes: 5, freckles: 40 }),
  cho: { ...person('d9b08c', '120f0e', 167, 60, 34, {}, { femme: 1, hair: HAIR.tied, beard: 0, brows: 1, euro: 0, afro: 0, asia: 100, eyes: 0, hairy: 0, fat: 19 }), latex: true },
  lou: { ...person('c79a7c', '6d655e', 176, 76, 58, { Long: 0.9, 'Big nose': 0.8 }, { hair: HAIR.back, beard: BEARD.stubble, euro: 100, afro: 0, asia: 0, eyes: 7, fat: 17 }), latex: true },
};
void EYES;
/** Who stands in each corner: coach, cutman, second. The same on both screens, another pair of teams with other fighters. */
export function teams(f: readonly [number, number]): [string[], string[]] {
  const coaches = ['hank', 'duda', 'rosa', 'marsh', 'amado'], k = (f[0] * 7 + f[1] * 3) % 5, a = coaches[k], b = coaches[(k + 1 + ((f[0] + f[1]) % 3)) % 5], rest = coaches.filter((x) => x !== a && x !== b); return [[a, 'lou', rest[0]], [b, 'cho', rest[1]]];
}
