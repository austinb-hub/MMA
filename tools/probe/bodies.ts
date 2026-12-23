/** The most unequal two men the creator allows in one class: as tall, long and heavy as it goes, and as short and light. */
import { CLASS_ORDER, LIMIT, RANGE, fatRange, freshSpec, weightRange, type CustomSpec } from '../../src/shared/custom';
import { STYLES, checkCustom, spendFor } from '../../src/shared/customBuild';
import type { WeightClass } from '../../src/shared/ids';
const build = (c: WeightClass, tall: boolean): CustomSpec => {
  const i = CLASS_ORDER.indexOf(c), low = i ? LIMIT[CLASS_ORDER[i - 1]] + 1 : RANGE.weight[0], arch = tall ? 4 : 1; let best: CustomSpec | null = null;
  for (let h = tall ? RANGE.height[1] : RANGE.height[0]; h >= RANGE.height[0] && h <= RANGE.height[1] && !best; h += tall ? -1 : 1) {
    const [w0, w1] = weightRange(h), weight = tall ? Math.min(LIMIT[c], w1) : Math.max(low, w0); if (weight < w0 || weight > w1 || weight < low || weight > LIMIT[c]) continue;
    const [f0] = fatRange(h, weight), s: CustomSpec = { ...freshSpec(), arch, ...STYLES[arch].s, height: h, ape: tall ? RANGE.ape[1] : RANGE.ape[0], weight, fat: f0 }, o = { ...s, ...spendFor(s) }; if (!checkCustom(o)) best = o;
  }
  if (!best) throw new Error(`no body for class ${c}`); return best;
};
export const giant = (c: WeightClass): CustomSpec => build(c, true);
export const small = (c: WeightClass): CustomSpec => build(c, false);
