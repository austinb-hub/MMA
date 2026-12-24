/** Why a fighter was turned down. */
import { CUSTOM_TEXT, type CustomError } from '../shared/custom';
import type { WeightClass } from '../shared/ids';
import { WEIGHT_CLASSES } from '../data/roster';
import type { Own } from '../app/stable';

export function whyNot(e: CustomError, o: Own | undefined, room: WeightClass | undefined): string {
  if (e !== 'wrong-class' || !o || room === undefined) return CUSTOM_TEXT[e];
  return `${o.def.last} is a ${WEIGHT_CLASSES[o.def.weightClass].name.toLowerCase()}. This room is ${WEIGHT_CLASSES[room].name.toLowerCase()}.`;
}
