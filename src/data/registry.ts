/**
 * Room behind the fighters of the game for fighters somebody made. The simulation, the animation and every screen look a man up as
 * `ROSTER[number]`, and the number is part of the state that both players and the authority compare, so for a fight all
 * three must give him the same one. The authority hands the numbers out, one per seat, for as long as somebody uses them;
 * the men saved in this browser have numbers of their own further down that never leave the page.
 *
 *   0..19       the eight and the twelve of house.ts
 *   31          whoever is in the creator
 *   32..79      saved in this browser
 *   96..        given out by an authority: a process with many rooms never gives one number to two of them at a time
 */
import type { FighterDef } from '../shared/fighter';
import { ROSTER } from './roster';

export const DRAFT = 31, OWN_FROM = 32, OWN_MAX = 48, ROOM_FROM = 96;
/** Far more seats than a server has rooms for (400), and few enough for a plain array. */
const ROOM_SLOTS = 1000;
const all = ROSTER as FighterDef[];
export const isRoomSlot = (i: number): boolean => Number.isInteger(i) && i >= ROOM_FROM && i < ROOM_FROM + ROOM_SLOTS;

export function putFighter(i: number, d: FighterDef): void { if (i < DRAFT || i >= ROOM_FROM + ROOM_SLOTS || !Number.isInteger(i)) throw new Error(`no fighter may stand at ${i}`); all[i] = d; }
export const dropFighter = (i: number): void => { if (i >= DRAFT) delete all[i]; };

/** For whoever runs matches: which numbers are in use. */
const taken = new Set<number>();
/** A number of his own for `d`, or -1 when there is none left. The lowest free one: the list stays short, and short lists are quick to look things up in. */
export function takeSlot(d: FighterDef): number {
  for (let i = 0; i < ROOM_SLOTS; i++) if (!taken.has(i)) { taken.add(i); putFighter(ROOM_FROM + i, d); return ROOM_FROM + i; }
  return -1;
}
/** Only when no fight that could still be stepped has him in it. */
export function freeSlot(i: number): void { if (taken.delete(i - ROOM_FROM)) dropFighter(i); }
export const slotsInUse = (): number => taken.size;
