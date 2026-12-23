/**
 * What the fight has done to him, at a glance: his face as it looks this minute, cuts, swelling and blood included, and
 * his own body from the front, each part going from steel to dark red as it takes punishment. Both pictures come from the
 * renderer (gfx/portrait.ts), so they are the man himself and not a symbol. He faces us: his left side is on our right.
 */
import type { FighterState } from '../shared/state';
import type { PortraitKind } from '../shared/renderer';
import { HitResult, Region, Spot } from '../shared/ids';
import { h, toggler } from './dom';

/** Light to dark, so it reads the same with any colour vision. */
const RAMP: [number, number, number][] = [[232, 238, 241], [240, 186, 96], [230, 118, 52], [184, 34, 32], [96, 8, 22]];
/**
 * Fights live at the low end of the scale: after a hard round a body is at 0.2 and an arm at 0.15 (measured over 24
 * CPU fights). A straight ramp left all of that nearly white, so the first damage gets most of the colour.
 */
function ramp(v: number): [number, number, number] {
  const x = Math.max(0, Math.min(0.999, v) ** 0.62) * (RAMP.length - 1), i = Math.floor(x), t = x - i, a = RAMP[i], b = RAMP[i + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export const damageColour = (v: number): string => `rgb(${ramp(v).map(Math.round).join(' ')})`;

export type Joints = Record<string, [number, number]>;
export type Photograph = (who: 0 | 1, kind: PortraitKind, into: HTMLCanvasElement, done?: (j: Joints) => void) => void;
const PARTS = ['head', 'body', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const;
const OF_REGION: Record<number, number> = { [Region.Head]: 0, [Region.Body]: 1, [Region.LeftArm]: 2, [Region.RightArm]: 3, [Region.LeftLeg]: 4, [Region.RightLeg]: 5 };
/** Which bones make up a part and how thick it is around them, as shares of the picture's height. */
const LINES: [number, string[], number][] = [[0, ['neck', 'head'], 0.05], [1, ['neck', 'upper', 'spine3', 'hips'], 0.078], [2, ['uarmL', 'farmL', 'handL'], 0.02], [3, ['uarmR', 'farmR', 'handR'], 0.02], [4, ['thighL', 'shinL', 'footL', 'toeL'], 0.036], [5, ['thighR', 'shinR', 'footR', 'toeR'], 0.036]];
/** Seconds between two pictures of the same face, however fast it changes. */
const FACE_GAP = 0.7;

export interface Condition { el: HTMLElement; /** `f` is confirmed, so nothing here is ever taken back, not even the flash of a hit. */ update(f: FighterState, tick: number, dt: number): void }
/** A canvas forgets its picture when its size changes: the old one stands in, stretched, until the new one has been taken. */
function resize(c: HTMLCanvasElement, w: number, h: number): void {
  const old = c.dataset.taken && c.width && c.height ? document.createElement('canvas') : null; if (old) { old.width = c.width; old.height = c.height; old.getContext('2d')!.drawImage(c, 0, 0); }
  c.width = w; c.height = h; if (old) c.getContext('2d')!.drawImage(old, 0, 0, w, h);
}
export function condition(who: 0 | 1, photograph: Photograph | undefined): Condition {
  const face = h('canvas', { class: 'face' }), body = h('canvas', { class: 'whole' }), el = h('div', { class: 'cond2', 'aria-hidden': 'true' }, face, body), struck = toggler(face, 'hit');
  /** The body as it was photographed: brightness and coverage per pixel, and how much each pixel belongs to each part. */
  let plate: { w: number; h: number; lum: Float32Array; alpha: Uint8ClampedArray; share: Float32Array } | null = null, bodyKey = '', faceKey = '', faceWait = 0, sizeWait = 0;
  const develop = (j: Joints): void => {
    const w = body.width, hh = body.height, src = body.getContext('2d')!.getImageData(0, 0, w, hh).data, n = w * hh, lum = new Float32Array(n), alpha = new Uint8ClampedArray(n), share = new Float32Array(n * PARTS.length), seg = LINES.map(([p, names, r]) => ({ p, r: r * hh, at: names.filter((k) => j[k]).map((k) => [j[k][0] * w, j[k][1] * hh]) })); let sum = 0, count = 0;
    for (let i = 0; i < n; i++) { alpha[i] = src[i * 4 + 3]; lum[i] = (0.3 * src[i * 4] + 0.59 * src[i * 4 + 1] + 0.11 * src[i * 4 + 2]) / 255; if (alpha[i] > 128) { sum += lum[i]; count++; } }
    // Dark and light men are shown in the same steel: what counts here is form.
    const mean = sum / Math.max(1, count) || 0.3; for (let i = 0; i < n; i++) lum[i] = Math.min(1.5, 0.3 + 0.7 * Math.pow(lum[i] / mean, 0.8));
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; if (!alpha[i]) continue; let total = 0;
      for (const { p, r, at } of seg) { let d = 1e9; for (let k = 0; k + 1 < at.length; k++) { const [ax, ay] = at[k], bx = at[k + 1][0] - ax, by = at[k + 1][1] - ay, t = Math.max(0, Math.min(1, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1))); d = Math.min(d, Math.hypot(x - ax - bx * t, y - ay - by * t)); } const s = Math.exp(-Math.max(0, d - r) / (0.011 * hh)); share[i * PARTS.length + p] = s; total += s; }
      for (let p = 0; p < PARTS.length; p++) share[i * PARTS.length + p] /= total || 1;
    }
    plate = { w, h: hh, lum, alpha, share }; bodyKey = '';
  };
  const colour = (f: FighterState, lit: number): void => {
    if (!plate) return; const { w, h: hh, lum, alpha, share } = plate, ctx = body.getContext('2d')!, img = ctx.createImageData(w, hh), o = img.data, c = PARTS.map((p, k) => { const q = ramp(p === 'head' ? 0.8 * Math.max(f.body.head, f.body.trauma * 0.9) : f.body[p]); return k === lit ? q.map((v) => v * 0.35 + 255 * 0.65) : q; });
    for (let i = 0; i < alpha.length; i++) { if (!alpha[i]) continue; let r = 0, g = 0, b = 0; for (let p = 0; p < c.length; p++) { const s = share[i * c.length + p]; r += c[p][0] * s; g += c[p][1] * s; b += c[p][2] * s; } const l = lum[i] * 0.86; o[i * 4] = r * l; o[i * 4 + 1] = g * l; o[i * 4 + 2] = b * l; o[i * 4 + 3] = alpha[i]; }
    ctx.putImageData(img, 0, 0);
  };
  return { el, update(f, tick, dt) {
    faceWait -= dt;
    if ((sizeWait -= dt) <= 0) {
      sizeWait = 0.5; const k = Math.min(3, devicePixelRatio || 1);
      for (const [c, kind] of [[face, 'face'], [body, 'body']] as const) { const w = Math.round(c.clientWidth * k), hh = Math.round(c.clientHeight * k); if (!w || (c.width === w && c.height === hh && c.dataset.taken)) continue; if (!photograph) return; resize(c, w, hh); c.dataset.taken = '1'; if (kind === 'body') { plate = null; photograph(who, 'body', c, develop); } else faceKey = ''; }
    }
    const r = f.react, lit = r.t < 14 && r.mag > 0.12 && (r.result === HitResult.Clean || r.result === HitResult.Partial) ? OF_REGION[r.region] ?? -1 : -1, step = (v: number): number => Math.round(v * 24);
    struck(lit === 0); const levels = PARTS.map((p) => step(f.body[p])).concat(step(f.body.trauma)).join(), key = `${levels}/${lit}`; if (plate && key !== bodyKey) { bodyKey = key; colour(f, lit); }
    let look = `${Math.floor(tick / 900)}/${step(f.body.bleed)}`; for (let k = 0; k <= Spot.RightEar; k++) look += `,${step(f.cuts[k])}.${step(f.swelling[k])}.${step(f.bruises[k])}`;
    if (look !== faceKey && faceWait <= 0 && face.dataset.taken && photograph) { faceKey = look; faceWait = FACE_GAP; photograph(who, 'face', face); }
    el.dataset.v = `${levels} ${look}`;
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
