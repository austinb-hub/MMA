/**
 * The body tells the story: each region darkens as it takes punishment, and cuts and closing eyes show on the
 * face. Drawn as if the fighter faces us, so his left side is on our right.
 */
import type { FighterState } from '../shared/state';
import { Spot } from '../shared/ids';
import { styler, svg } from './dom';

/** Light to dark, so it reads the same with any colour vision. */
const RAMP: [number, number, number][] = [[243, 244, 240], [235, 208, 165], [208, 131, 72], [150, 52, 36], [74, 16, 20]];
export function damageColour(v: number): string {
  const x = Math.max(0, Math.min(0.999, v)) * (RAMP.length - 1), i = Math.floor(x), t = x - i, a = RAMP[i], b = RAMP[i + 1];
  return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * t)).join(' ')})`;
}
const PART: Record<string, string> = {
  head: 'M30 3c5.4 0 8.6 3.7 8.4 9.2-.2 5.2-2.7 9.6-5.3 11.3v3h-6.2v-3c-2.6-1.7-5.1-6.1-5.3-11.3C21.400 6.700 24.600 3 30 3z',
  body: 'M26 27.500h8c5 1.200 9.300 2 11.600 4.400L43 45c-1 5.500-2.600 9-2.600 13.500L41.500 67h-23l1.100-8.500C19.600 54 18 50.500 17 45l-2.600-13.100C16.700 29.500 21 28.700 26 27.500z',
  rightArm: 'M13.300 32.800c-3 1.500-4.500 4.700-4.900 8.800L6.800 55 5.200 69c-.3 3 .5 5.600 2.300 5.800 2 .2 3.200-2 3.600-4.800l2-13.500 3.400-12.200z',
  leftArm: 'M46.700 32.800c3 1.500 4.500 4.700 4.900 8.800L53.200 55l1.600 14c.3 3-.5 5.600-2.300 5.800-2 .2-3.200-2-3.600-4.800l-2-13.500-3.400-12.200z',
  rightLeg: 'M18.300 69h11.100l-.9 20.500-2 13.500-.6 12.600c0 1.500-7.700 1.500-8 0l.5-13-1.100-14.600z',
  leftLeg: 'M41.700 69H30.600l.9 20.500 2 13.500.6 12.600c0 1.500 7.700 1.500 8 0l-.5-13 1.100-14.600z',
};
type Part = 'head' | 'body' | 'leftArm' | 'rightArm' | 'leftLeg' | 'rightLeg';
const PARTS: Part[] = ['head', 'body', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

export function silhouette(): { el: SVGSVGElement; update(f: FighterState): void } {
  const el = svg('svg', { viewBox: '0 0 60 118', class: 'sil', 'aria-hidden': 'true' });
  const paint = PARTS.map((p) => { const n = svg('path', { d: PART[p], stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }); el.append(n); return styler(n, 'fill'); });
  const eye = (cx: number): SVGElement => { const n = svg('ellipse', { cx, cy: 11, rx: 2.3, ry: 1.9, fill: 'rgb(74 16 20)' }); el.append(n); return n; };
  const gash = (d: string): SVGElement => { const n = svg('path', { d, stroke: 'rgb(140 12 18)', 'stroke-width': 1.7, 'stroke-linecap': 'round', fill: 'none' }); el.append(n); return n; };
  const marks: [ReturnType<typeof styler>, (f: FighterState) => number][] = [
    [styler(eye(26.6), 'opacity'), (f) => f.swelling[Spot.RightEye]], [styler(eye(33.4), 'opacity'), (f) => f.swelling[Spot.LeftEye]],
    [styler(gash('M24.500 8.300l4-.9'), 'opacity'), (f) => f.cuts[Spot.RightEye]], [styler(gash('M31.500 7.400l4 .9'), 'opacity'), (f) => f.cuts[Spot.LeftEye]],
    [styler(gash('M28 5.300h4.500'), 'opacity'), (f) => f.cuts[Spot.Forehead]], [styler(gash('M30 12.500v3'), 'opacity'), (f) => f.cuts[Spot.Nose]],
  ];
  let next = 0;
  return { el, update(f) {
    if (next-- > 0) return; next = 6;
    PARTS.forEach((p, i) => paint[i](damageColour(p === 'head' ? Math.max(f.body.head, f.body.trauma * 0.9) : f.body[p])));
    for (const [set, get] of marks) { const v = get(f); set(v < 0.15 ? '0' : Math.min(1, 0.35 + v).toFixed(2)); }
  } };
}
/** The one thing a commentator would mention about this fighter's condition right now. */
export function conditionNote(f: FighterState, leadIsLeft: boolean): string {
  const b = f.body, c = f.cuts, w = f.swelling, notes: [number, string][] = [];
  const leg = (left: boolean): void => { const v = left ? b.leftLeg : b.rightLeg; if (v > 0.35) notes.push([v * 1.05, `${left === leadIsLeft ? 'Lead' : 'Rear'} leg ${v > 0.75 ? 'nearly gone' : v > 0.55 ? 'badly hurt' : 'marked up'}`]); };
  if (b.stun > 0.45) notes.push([2, 'Hurt']);
  leg(true); leg(false);
  if (b.body > 0.4) notes.push([b.body, b.body > 0.7 ? 'Body badly hurt' : 'Feeling the body shots']);
  if (Math.max(c[Spot.LeftEye], c[Spot.RightEye]) > 0.4) notes.push([0.9, `Cut over the ${c[Spot.LeftEye] > c[Spot.RightEye] ? 'left' : 'right'} eye`]);
  if (Math.max(w[Spot.LeftEye], w[Spot.RightEye]) > 0.5) notes.push([0.85, `${w[Spot.LeftEye] > w[Spot.RightEye] ? 'Left' : 'Right'} eye closing`]);
  if (c[Spot.Nose] > 0.4) notes.push([0.5, 'Bleeding from the nose']);
  if (Math.max(b.leftArm, b.rightArm) > 0.45) notes.push([Math.max(b.leftArm, b.rightArm) * 0.9, 'Arms taking damage']);
  if (b.head > 0.6 || b.trauma > 0.6) notes.push([0.95 * Math.max(b.head, b.trauma), 'Has taken a lot to the head']);
  if (f.stamina < 0.22) notes.push([1.1, 'Exhausted']); else if (f.staminaMax < 0.65) notes.push([0.6, 'Tank running low']); else if (b.wind > 0.6) notes.push([0.45, 'Breathing hard']);
  notes.sort((x, y) => y[0] - x[0]);
  return notes[0]?.[1] ?? '';
}
