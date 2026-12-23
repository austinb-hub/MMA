/** Why a fighter was turned down, with the numbers that decide it. */
import { CLASS_ORDER, CUSTOM_TEXT, LIMIT, type CustomError } from '../shared/custom';
import type { WeightClass } from '../shared/ids';
import { WEIGHT_CLASSES } from '../data/roster';
import type { Own } from '../app/stable';
import { weighText } from './text';

export function whyNot(e: CustomError, o: Own | undefined, room: WeightClass | undefined, units: 'metric' | 'imperial'): string {
  if (e !== 'wrong-class' || !o || room === undefined) return CUSTOM_TEXT[e];
  const i = CLASS_ORDER.indexOf(room), under = CLASS_ORDER[i - 1], most = weighText(LIMIT[room], units);
  return `${o.def.last} weighs ${weighText(o.spec.weight, units)} and fights at ${WEIGHT_CLASSES[o.def.weightClass].name.toLowerCase()}. This room is ${WEIGHT_CLASSES[room].name.toLowerCase()}: ${under === undefined ? `up to ${most}` : `over ${weighText(LIMIT[under], units)}, up to ${most}`}.`;
}
