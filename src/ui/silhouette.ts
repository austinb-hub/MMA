/**
 * The body tells the story. A big head over a small body, because most of the story is on the face: each part goes
 * from chalk to near-black as it takes punishment, eyes close, cuts open and run, and whatever was just hit flashes.
 * Drawn as if the fighter faces us, so his left side is on our right.
 */
import type { FighterState } from '../shared/state';
import { HitResult, Region, Spot } from '../shared/ids';
import { styler, svg, toggler } from './dom';

/** Light to dark, so it reads the same with any colour vision. */
const RAMP: [number, number, number][] = [[243, 244, 240], [244, 200, 128], [226, 120, 58], [178, 38, 34], [84, 12, 22]];
/**
 * Fights live at the low end of the scale: after a hard round a body is at 0.2 and an arm at 0.15 (measured over 24
 * CPU fights). A straight ramp left all of that nearly white, so the first damage gets most of the colour.
 */
export function damageColour(v: number): string {
  const x = Math.max(0, Math.min(0.999, v) ** 0.62) * (RAMP.length - 1), i = Math.floor(x), t = x - i, a = RAMP[i], b = RAMP[i + 1];
  return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * t)).join(' ')})`;
}
const PART = {
  rightLeg: 'M31 113h17.500l-1.500 25-4 19h-9l-1.500-19z',
  leftLeg: 'M69 113H51.500l1.500 25 4 19h9l1.500-19z',
  rightArm: 'M29 72c-7 1-10.500 5-12 12l-5 20c-1.200 6 .5 10.500 5 11.500 4.500.8 7.500-2 8.500-7l4-17 3-10z',
  leftArm: 'M71 72c7 1 10.500 5 12 12l5 20c1.200 6-.5 10.500-5 11.500-4.500.8-7.500-2-8.500-7l-4-17-3-10z',
  body: 'M40 66h20c7 1.500 11 3.500 13 7l-4.500 21L69 114H31l.500-20L27 73c2-3.500 6-5.500 13-7z',
  head: 'M50 3c14.500 0 22.500 9.500 21.800 25.500C71.200 45 62.500 60 50 60S28.800 45 28.200 28.500C27.500 12.500 35.500 3 50 3z',
} as const;
type Part = keyof typeof PART;
const PARTS = Object.keys(PART) as Part[];
const OF_REGION: Record<number, Part> = { [Region.Head]: 'head', [Region.Body]: 'body', [Region.LeftLeg]: 'leftLeg', [Region.RightLeg]: 'rightLeg', [Region.LeftArm]: 'leftArm', [Region.RightArm]: 'rightArm' };
const INK = 'var(--ink)', BLOOD = 'rgb(150 0 14)';

export function silhouette(): { el: SVGSVGElement; update(f: FighterState): void } {
  const el = svg('svg', { viewBox: '4 0 92 160', class: 'sil', 'aria-hidden': 'true' });
  const paint = {} as Record<Part, ReturnType<typeof styler>>, flash = {} as Record<Part, ReturnType<typeof toggler>>;
  for (const p of PARTS) { const n = svg('path', { d: PART[p], stroke: INK, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }); el.append(n); paint[p] = styler(n, 'fill'); flash[p] = toggler(n, 'hit'); }
  // The face. An eye is a slit that closes under a growing purple lid.
  const eye = (cx: number): { open: ReturnType<typeof styler>; lid: ReturnType<typeof styler>; size: ReturnType<typeof styler> } => {
    const white = svg('ellipse', { cx, cy: 27, rx: 5, ry: 3, fill: '#fff', stroke: INK, 'stroke-width': 1.2 }), iris = svg('circle', { cx, cy: 27, r: 1.9, fill: INK });
    const lid = svg('ellipse', { cx, cy: 27, rx: 7.6, ry: 6.4, fill: 'rgb(112 52 104)', stroke: INK, 'stroke-width': 1.2, style: `transform-origin:${cx}px 27px` }), slit = svg('path', { d: `M${cx - 5} 28q5 2.500 10 0`, stroke: '#000', 'stroke-width': 1.6, fill: 'none', 'stroke-linecap': 'round' });
    const shut = svg('g', {}, lid, slit); el.append(white, iris, shut);
    return { open: styler(white, 'visibility'), lid: styler(shut, 'opacity'), size: styler(lid, 'transform') };
  };
  const right = eye(40), left = eye(60);
  el.append(svg('path', { d: 'M50 28.500v9.500h-3.500M42.500 47.500q7.500 3 15 0', stroke: INK, 'stroke-width': 1.7, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  const mark = (d: string, w: number): ReturnType<typeof styler> => { const n = svg('path', { d, stroke: BLOOD, 'stroke-width': w, 'stroke-linecap': 'round', fill: 'none' }); el.append(n); return styler(n, 'opacity'); };
  /** Each cut is a gash; a worse one also runs. */
  const cuts: [Spot, ReturnType<typeof styler>, ReturnType<typeof styler>][] = [
    [Spot.RightEye, mark('M34 20.500l10-2.500', 3), mark('M36 21c-2 7-1 13-3 20', 2.6)], [Spot.LeftEye, mark('M56 18l10 2.500', 3), mark('M64 21c2 7 1 13 3 20', 2.6)],
    [Spot.Forehead, mark('M45 11.500l11 1', 3), mark('M50 13c-1.500 5 .5 8-.5 13', 2.6)], [Spot.Nose, mark('M48 39.500v3M52 39.500v3', 2.6), mark('M48 41v11M52.500 41v14', 2.6)],
    [Spot.Mouth, mark('M54 48.500l4 1', 3), mark('M56.500 49.500l1 8', 2.6)], [Spot.RightCheek, mark('M34 36l7 2', 2.6), mark('M37 38l-.5 10', 2.4)], [Spot.LeftCheek, mark('M59 38l7-2', 2.6), mark('M63 38l.5 10', 2.4)],
  ];
  let next = 0;
  return { el, update(f) {
    const r = f.react, lit = r.t < 14 && r.mag > 0.12 && (r.result === HitResult.Clean || r.result === HitResult.Partial) ? OF_REGION[r.region] : null;
    for (const p of PARTS) flash[p](p === lit);
    if (next-- > 0) return; next = 6;
    for (const p of PARTS) paint[p](damageColour(p === 'head' ? 0.55 * Math.max(f.body.head, f.body.trauma * 0.9) : f.body[p])); // the skin stops short of black, or a beaten face would hide its own cuts and eyes
    for (const [e, v] of [[right, f.swelling[Spot.RightEye]], [left, f.swelling[Spot.LeftEye]]] as const) {
      const on = v > 0.18; e.open(v > 0.6 ? 'hidden' : 'visible'); e.lid(on ? Math.min(1, 0.45 + v * 0.7).toFixed(2) : '0'); e.size(`scale(${(0.6 + 0.5 * v).toFixed(2)})`);
    }
    for (const [spot, gash, run] of cuts) { const v = f.cuts[spot]; gash(v < 0.12 ? '0' : '1'); run(v < 0.3 ? '0' : Math.min(1, 0.4 + v * 0.5 + f.body.bleed * 0.3).toFixed(2)); }
  } };
}
/** The one thing a commentator would mention about this fighter's condition right now. */
export function conditionNote(f: FighterState, leadIsLeft: boolean): string {
  const b = f.body, c = f.cuts, w = f.swelling, notes: [number, string][] = [];
  const leg = (left: boolean): void => { const v = left ? b.leftLeg : b.rightLeg; if (v > 0.2) notes.push([v * 1.05, `${left === leadIsLeft ? 'Lead' : 'Rear'} leg ${v > 0.7 ? 'nearly gone' : v > 0.45 ? 'badly hurt' : 'marked up'}`]); };
  if (b.stun > 0.45) notes.push([2, 'Hurt']);
  leg(true); leg(false);
  if (b.body > 0.28) notes.push([b.body, b.body > 0.6 ? 'Body badly hurt' : 'Feeling the body shots']);
  if (Math.max(c[Spot.LeftEye], c[Spot.RightEye]) > 0.3) notes.push([0.9, `Cut over the ${c[Spot.LeftEye] > c[Spot.RightEye] ? 'left' : 'right'} eye`]);
  if (Math.max(w[Spot.LeftEye], w[Spot.RightEye]) > 0.45) notes.push([0.85, `${w[Spot.LeftEye] > w[Spot.RightEye] ? 'Left' : 'Right'} eye closing`]);
  if (c[Spot.Nose] > 0.3) notes.push([0.5, 'Bleeding from the nose']);
  if (Math.max(b.leftArm, b.rightArm) > 0.35) notes.push([Math.max(b.leftArm, b.rightArm) * 0.9, 'Arms taking damage']);
  if (b.head > 0.6 || b.trauma > 0.6) notes.push([0.95 * Math.max(b.head, b.trauma), 'Has taken a lot to the head']);
  if (f.stamina < 0.22) notes.push([1.1, 'Exhausted']); else if (b.wind > 0.6) notes.push([0.45, 'Breathing hard']); else if (f.staminaMax < 0.55) notes.push([0.4, 'Tank running low']);
  notes.sort((x, y) => y[0] - x[0]);
  return notes[0]?.[1] ?? '';
}
