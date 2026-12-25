/** The people round the fight who are not in it: the referee and those who work the corners. Described in the words of the people package (`looks.options`), like the models they are. */
export interface Person { model: 'referee' | 'coach_man' | 'coach_woman'; /** metres */ height: number; /** what is chosen for them; without a `shirt` they wear the colour of their corner */ look: Readonly<Record<string, unknown>> }
const part = (value: string, much: number): [string, number] => [value, much];
export const REFEREE_MAN: Person = { model: 'referee', height: 1.83, look: { skin: 'b98566', hair: '3a3230', style: 1, beard: 0.7, beard_cut: 0, age: 44, 'face.square': 0.6, 'face.brow': 0.4, 'part.nose': part('nose_straight', 0.6), eyes: '3a2110', seed: 210, 'body.chest': -0.8, 'body.muscle': -0.3 } };
/** Coaches first; the last two are the ones who stop blood. */
export const STAFF: Readonly<Record<string, Person>> = {
  hank: { model: 'coach_man', height: 1.80, look: { skin: '6b4a36', hair: 'b9b4ac', style: 1, beard: 0.95, age: 60, 'face.african': 0.8, 'face.square': 0.5, 'face.broken': 0.4, 'part.nose': part('nose_broad', 0.6), 'body.waist': 0.6, bulk: 1.04, eyes: '2a160b', seed: 77 } },
  duda: { model: 'coach_man', height: 1.84, look: { skin: 'd3a78a', hair: '6a4526', style: 1, beard: 0.95, age: 41, 'face.square': 1, 'face.broken': 0.7, 'face.brow': 0.8, 'part.ear': part('ear_average', 1), 'face.ear_swollen': 0.8, 'body.neck': 0.8, 'body.waist': 0.5, bulk: 1.06, eyes: '5b6b70', seed: 340 } },
  rosa: { model: 'coach_woman', height: 1.68, look: { skin: 'b98a68', hair: '1c1613', style: 13, age: 38, 'face.long': 0.5, 'face.nose': 0.3, eyes: '3a2110', seed: 512 } },
  amado: { model: 'coach_woman', height: 1.66, look: { skin: '8d5f42', hair: '14100e', style: 12, age: 33, 'face.round': 0.3, 'face.african': 0.5, 'face.lips': 0.5, eyes: '2a160b', seed: 905 } },
  marsh: { model: 'coach_man', height: 1.86, look: { skin: 'c08a68', hair: '7d4a26', style: 5, beard: 0.4, age: 36, 'face.long': 0.6, 'face.brow': 0.5, 'part.eye': part('eye_deep', 0.5), eyes: '4c5a34', seed: 128 } },
  cho: { model: 'coach_woman', height: 1.67, look: { skin: 'd9b08c', hair: '120f0e', style: 11, age: 34, 'face.asian': 0.9, eyes: '2a160b', seed: 640 } },
  lou: { model: 'coach_man', height: 1.76, look: { skin: 'c79a7c', hair: '6d655e', style: 5, beard: 0.35, age: 58, 'face.long': 0.9, 'face.nose': 0.8, recede: 0.8, bulk: 0.97, eyes: '5b6b70', seed: 1010 } },
};
/** Who stands in each corner: coach, cutman, second. The same on both screens, another pair of teams with other fighters. */
export function teams(f: readonly [number, number]): [string[], string[]] {
  const coaches = ['hank', 'duda', 'rosa', 'marsh', 'amado'], k = (f[0] * 7 + f[1] * 3) % 5, a = coaches[k], b = coaches[(k + 1 + ((f[0] + f[1]) % 3)) % 5], rest = coaches.filter((x) => x !== a && x !== b); return [[a, 'lou', rest[0]], [b, 'cho', rest[1]]];
}
