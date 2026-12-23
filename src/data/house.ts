/**
 * Twelve more invented fighters, four in each class between lightweight and heavyweight, so that nobody who weighs in there
 * stands alone. They are made of nothing but what the creator offers (shared/custom.ts): same rules, same points, same
 * bodies. Their skills are not written down here; their style spends the points for them.
 */
import { freshSpec, type CustomSpec } from '../shared/custom';
import { STYLES, buildDef, spendFor } from '../shared/customBuild';
import type { FighterDef } from '../shared/fighter';

export interface HouseMan { id: string; record: string; bio: string; spec: CustomSpec }
/** `arch` first: the way he fights sets how he stands and moves, the rest is his own. */
const man = (id: string, record: string, bio: string, arch: number, o: Partial<CustomSpec>): HouseMan => { const like = STYLES[arch].like, s: CustomSpec = { ...freshSpec(), arch, moves: like, manner: like, stage: like, ...STYLES[arch].s, ...o }; return { id, record, bio, spec: { ...s, ...spendFor(s) } }; };

export const HOUSE: readonly HouseMan[] = [
  // ---------------------------------------------------------------- WELTERWEIGHT (170 lb / 77 kg)
  man('szalai', '18-5-0', 'Grew up on a karate floor above a bakery. Side on, in and out, and gone before you answer.', 9, { first: 'Bence', last: 'Szalai', nick: 'Northlight', from: 'Szeged, Hungary', height: 181, ape: 4, legs: 562, weight: 771, fat: 9 }),
  man('okonjo', '20-6-0', 'Hits first, hits hard, and asks how you are afterwards.', 8, { first: 'Dele', last: 'Okonjo', nick: 'Market Day', from: 'Ibadan, Nigeria', height: 177, ape: 8, legs: 556, weight: 771, fat: 10 }),
  man('lindqvist', '16-3-1', 'Twelve years on the national mat. Would rather hit you down there than hold you.', 10, { first: 'Aron', last: 'Lindqvist', nick: 'The Sawmill', from: 'Umeå, Sweden', height: 179, ape: 2, legs: 545, weight: 771, fat: 10, stance: 1 }),
  man('yamagata', '22-7-2', 'Small, calm and always one grip ahead. Most of his wins end with somebody tapping.', 3, { first: 'Haruki', last: 'Yamagata', nick: 'Still Water', from: 'Niigata, Japan', height: 175, ape: 3, legs: 540, weight: 771, fat: 11 }),
  // ---------------------------------------------------------------- MIDDLEWEIGHT (185 lb / 84 kg)
  man('ferreira', '24-6-0', 'Has kicked the bark off every tree behind his gym. Your legs are next.', 11, { first: 'Davi', last: 'Ferreira-Lobo', nick: 'Barefoot', from: 'Recife, Brazil', height: 186, ape: 6, legs: 566, weight: 839, fat: 10 }),
  man('mwangi', '17-4-0', 'Waits with his hands low until you believe him.', 4, { first: 'Joseph', last: 'Mwangi', nick: 'Slow Clock', from: 'Nakuru, Kenya', height: 188, ape: 10, legs: 572, weight: 839, fat: 8 }),
  man('petkov', '19-5-1', 'Throws people for a living, and they land where he wants them.', 7, { first: 'Iliya', last: 'Petkov', nick: 'The Cellar', from: 'Plovdiv, Bulgaria', height: 180, ape: 1, legs: 540, weight: 839, fat: 15, stance: 1 }),
  man('callaghan', '21-8-0', 'Ribs, ribs, ribs, chin. In that order, for fifteen minutes.', 1, { first: 'Eoin', last: 'Callaghan', nick: 'Last Orders', from: 'Limerick, Ireland', height: 182, ape: 3, legs: 550, weight: 839, fat: 12 }),
  // ---------------------------------------------------------------- LIGHT HEAVYWEIGHT (205 lb / 93 kg)
  man('tupuola', '15-2-0', 'Does everything, and does it going forward.', 6, { first: 'Sione', last: 'Tupuola', nick: 'Trade Wind', from: 'Apia, Samoa', height: 187, ape: 5, legs: 552, weight: 930, fat: 14 }),
  man('reinholt', '25-9-0', 'Long legs, long arms, long evenings for whoever stands at the end of them.', 0, { first: 'Matthis', last: 'Reinholt', nick: 'Lighthouse', from: 'Bremerhaven, Germany', height: 194, ape: 7, legs: 570, weight: 930, fat: 10 }),
  man('dautov', '19-1-0', 'One takedown a round is all he needs. He usually gets three.', 2, { first: 'Ruslan', last: 'Dautov', nick: 'The Winch', from: 'Karaganda, Kazakhstan', height: 185, ape: 3, legs: 545, weight: 930, fat: 12, stance: 1 }),
  man('beaumont', '23-10-0', 'Learned to clinch as a doorman. Knees first, questions later.', 5, { first: 'Marcel', last: 'Beaumont', nick: 'Closing Time', from: 'Trois-Rivières, Canada', height: 190, ape: 4, legs: 558, weight: 930, fat: 14 }),
];
export const houseDefs = (): FighterDef[] => HOUSE.map((h) => ({ ...buildDef(h.spec), id: h.id, record: h.record, bio: h.bio }));
