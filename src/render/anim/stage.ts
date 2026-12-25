/**
 * What the men do when they are not fighting: introductions, the stare in the middle, gloves, the winner and the loser. Every man
 * has his own way. All of it is a function of the phase clock in the state, so both screens and the replay show the same.
 *
 * Most of it is small. Arms go up for a win and when a name is called, and then all the way (`raise`, `arms`); nothing hangs in between. `ceiling` is as high as a hand goes, tests/unit/stage.test.ts checks it.
 */
import { type Vec, mix, sat, smooth, v3, vset } from '../core/q';

/** Hands from the base of the neck in the man's own frame (left, up, forward; metres for a 1.80 m man), how far each is taken over from hanging arms, and what the trunk and head do. */
export interface Act { h: [Vec, Vec]; w: [number, number]; pole: [Vec, Vec]; curl: [number, number]; /** palm direction, and how much it matters */ palm: [Vec, Vec]; pw: [number, number]; pitch: number; nod: number; turn: number; dip: number; bounce: number; /** 0..1 he shouts */ roar: number }
export const newAct = (): Act => ({ h: [v3(), v3()], w: [0, 0], pole: [v3(), v3()], curl: [0.35, 0.35], palm: [v3(), v3()], pw: [0, 0], pitch: 0, nod: 0, turn: 0, dip: 0, bounce: 0, roar: 0 });
export const clear = (a: Act): Act => { for (let i = 0; i < 2; i++) { const e = i ? -1 : 1; vset(a.h[i], e * 0.24, -0.62, 0.08); vset(a.pole[i], e * 0.5, -0.3, -1); vset(a.palm[i], -e, 0, 0); a.w[i] = 0; a.curl[i] = 0.35; a.pw[i] = 0; } a.pitch = a.nod = a.turn = a.dip = a.bounce = a.roar = 0; return a; };
/** How high a hand may go, above the base of the neck. */ export const ceiling = 0.56;

type Move = (a: Act, t: number, e: number) => void;
/** in and out over `len` seconds */ const span = (t: number, len: number, soft = 0.45): number => smooth(0, soft, t) * (1 - smooth(len - soft, len, t));
const hand = (a: Act, i: number, w: number, x: number, y: number, z: number, curl: number, px = 0, py = 0, pz = 0): void => { const e = i ? -1 : 1; for (let k = 0; k < 3; k++) a.h[i][k] = mix(a.h[i][k], [e * x, y, z][k], w); a.w[i] = Math.max(a.w[i], w); a.curl[i] = mix(a.curl[i], curl, w); if (px || py || pz) { vset(a.palm[i], e * px, py, pz); a.pw[i] = w; } };
/** 0..1..0 each beat, quick out and slow back: a knock. */ const knock = (t: number, every: number): number => { const u = ((t % every) + every) % every / every; return u < 0.34 ? smooth(0, 0.34, u) : 1 - smooth(0.4, 0.95, u); };

const thump = (n: number, side: number): Move => (a, t) => { const len = 0.5 + n * 0.42, w = span(t, len, 0.3), k = knock(t - 0.12, 0.42) * (t < len - 0.3 ? 1 : 0); hand(a, side, w, mix(0.13, 0.02, k), -0.2, mix(0.32, 0.135, k), 1, -0.4, 0, -1); vset(a.pole[side], (side ? -1 : 1), -0.35, 0.1); a.pitch -= 0.05 * w; a.nod -= 0.08 * k * w; };
const heart: Move = (a, t) => { const w = span(t, 2.4, 0.6); hand(a, 1, w, -0.05, -0.17, 0.14, 0.12, 0.1, 0, -1); vset(a.pole[1], -1, -0.5, 0.1); a.pitch += 0.16 * w; a.nod += 0.3 * w; };
/** A fist goes up in front of him and past his face, elbow under it, not out to the side. */ const up = (a: Act, i: number, w: number, x: number, y: number, z: number): void => { const m = Math.sin(Math.PI * w); hand(a, i, w, x - 0.1 * m, y, z + 0.42 * m, 1, -0.5, 0, 0.5); vset(a.pole[i], (i ? -1 : 1) * mix(0.25, 1, w), mix(-1, -0.3, w), -0.2); };
/** One fist to the roof. */ const raise = (side: number, len = 2.2): Move => (a, t) => { const w = span(t, len, 0.6), k = 0.03 * Math.sin(t * 9); up(a, side, w, 0.2, 0.5 + k, 0.1); a.nod -= 0.16 * w; a.pitch -= 0.05 * w; a.roar = Math.max(a.roar, 0.75 * span(t - 0.3, len * 0.55, 0.25)); };
/** Both arms up, and he lets it out. */ const arms = (len = 3): Move => (a, t) => { const w = span(t, len, 0.6), k = knock(t, 0.55); for (const i of [0, 1]) up(a, i, w, 0.32, 0.5 - 0.05 * k, 0.08); a.nod -= 0.2 * w; a.pitch -= 0.09 * w; a.dip += 0.02 * k * w; a.roar = Math.max(a.roar, span(t - 0.25, len * 0.6, 0.25)); };
const palms: Move = (a, t) => { const w = span(t, 2.6, 0.6); for (const i of [0, 1]) { hand(a, i, w, 0.018, -0.12, 0.2, 0.06, -1, 0, 0); vset(a.pole[i], (i ? -1 : 1), -0.6, -0.1); } a.pitch += 0.42 * w * smooth(0.5, 1.2, t); a.nod += 0.35 * w; };
const point = (side: number): Move => (a, t) => { const w = span(t, 2, 0.5); hand(a, side, w, 0.02, -0.06, 0.62, 0.55, 0, -1, 0); vset(a.pole[side], (side ? -1 : 1) * 0.6, -1, 0); a.nod -= 0.05 * w; };
const box = (n: number): Move => (a, t) => { const len = 0.6 + n * 0.36, w = span(t, len, 0.3); for (const i of [0, 1]) { const k = Math.floor((t - 0.25) / 0.36) % 2 === i && t > 0.25 && t < len - 0.35 ? knock(t - 0.25, 0.36) : 0; hand(a, i, w, mix(0.1, 0.03, k), mix(-0.03, -0.04, k), mix(0.22, 0.6, k), 1, -0.6, -1 * k, -0.4 * (1 - k)); vset(a.pole[i], (i ? -1 : 1) * 0.35, -1, 0); a.turn += (i ? 1 : -1) * 0.4 * k * w; } a.pitch += 0.12 * w; a.bounce += 0.7 * w; };
const pump = (n: number, side: number, both = false): Move => (a, t) => { const len = 0.5 + n * 0.5, w = span(t, len, 0.3), k = knock(t - 0.1, 0.5); for (const i of both ? [0, 1] : [side]) { hand(a, i, w, 0.2, mix(0.03, -0.26, k), 0.3, 1, -0.7, 0, -0.6); vset(a.pole[i], (i ? -1 : 1) * 0.4, -1, -0.3); } a.dip += 0.035 * k * w; a.pitch += 0.1 * k * w; a.nod += 0.12 * k * w; };
const slap: Move = (a, t) => { const w = span(t, 1.7, 0.3), k = knock(t - 0.15, 0.45); for (const i of [0, 1]) { hand(a, i, w, 0.2, mix(-0.42, -0.6, k), mix(0.3, 0.19, k), 0.15, 0, -1, -0.4); vset(a.pole[i], (i ? -1 : 1), -0.1, -0.7); } a.pitch += 0.42 * w; a.dip += 0.1 * w; a.nod -= 0.25 * w; };
const clap: Move = (a, t) => { const w = span(t, 2, 0.35), k = knock(t, 0.4); for (const i of [0, 1]) { hand(a, i, w, mix(0.15, 0.02, k), -0.2, 0.33, 0.12, -1, 0, 0); vset(a.pole[i], (i ? -1 : 1), -0.7, -0.2); } };
const waist = (len: number): Move => (a, t) => { const w = span(t, len, 0.7); for (const i of [0, 1]) { hand(a, i, w, 0.19, -0.5, 0.02, 0.5, -0.6, 0.2, -0.6); vset(a.pole[i], (i ? -1 : 1), 0, -0.55); } a.nod += 0.1 * w * Math.sin(t * 2.1); };
const loose: Move = (a, t) => { const w = span(t, 2.2, 0.4), q = Math.sin(t * 24); for (const i of [0, 1]) { hand(a, i, w, 0.27 + 0.02 * q, -0.58, 0.1 + 0.025 * Math.cos(t * 24 + i), 0.12); } a.bounce += 0.8 * w; a.turn += 0.06 * w * Math.sin(t * 5); };
/** Hands shaken out at his sides. */ const shake: Move = (a, t) => { const w = span(t, 1.7, 0.4), q = Math.sin(t * 24); for (const i of [0, 1]) { hand(a, i, w * 0.9, 0.27 + 0.02 * q, -0.54, 0.12 + 0.025 * Math.cos(t * 24 + i), 0.12); } a.turn += 0.05 * w * Math.sin(t * 5); };
const open: Move = (a, t) => { const w = span(t, 2.4, 0.6); for (const i of [0, 1]) { hand(a, i, w, 0.44, -0.4, 0.24, 0.06, 0.1, 0.8, 0.6); vset(a.pole[i], (i ? -1 : 1) * 0.3, -1, -0.5); } a.pitch -= 0.07 * w; a.nod -= 0.12 * w; };
const wrist: Move = (a, t) => { const w = span(t, 2.6, 0.5), q = 0.02 * Math.sin(t * 7); hand(a, 0, w, 0.02, -0.3, 0.3, 0.75, -0.5, -0.8, 0); hand(a, 1, w, -0.03 + q, -0.24, 0.29, 0.6, 0, -1, 0); vset(a.pole[0], 1, -0.7, -0.2); vset(a.pole[1], -1, -0.7, -0.2); a.nod += 0.22 * w; };
const nod: Move = (a, t) => { a.nod += 0.2 * span(t, 1.1, 0.35); };
const roll: Move = (a, t) => { const w = span(t, 2.2, 0.5); a.turn += 0.09 * w * Math.sin(t * 3.4); a.nod += 0.12 * w * Math.sin(t * 2.6); a.bounce += 0.3 * w; };
/** Beaten: he looks at the floor and breathes. */ const down = (len: number): Move => (a, t) => { const w = smooth(0, 1, t); void len; a.nod += 0.42 * w; a.pitch += 0.13 * w; };

type Score = [at: number, m: Move][];
/** While the referee talks: hands on the hips; a roll of the neck and loose hands; a glove pulled straight. */ export const LISTENING: Score[] = [[[0.2, waist(3.3)]], [[0.3, shake], [1.9, roll]], [[0.5, wrist]], [[0.3, roll], [2.6, nod]]];
/** Out of the corner again: the arms loose, then the neck. */ export const LOOSEN: Score = [[0.25, shake], [2, roll]];
/** 0..1: hands on his face, by the clock of the break in ticks. The cutman works by it (gfx/corners.ts) and the man holds still for it. */
export const tended = (t: number): number => { const q = t / 60, on = (a: number, b: number): number => smooth(a - 0.5, a, q) * (1 - smooth(b, b + 0.5, q)); return Math.max(on(4.8, 9.4), on(14.2, 18.6)); };
/** How far a mouth is open that talks: syllables, words, and a breath between sentences. */
export const speaking = (t: number, who = 0): number => { const s = Math.sin(t * 0.83 + who * 2.1) + 0.6 * Math.sin(t * 1.9 + who); return s < -0.55 ? 0 : (0.12 + 0.34 * Math.max(0, Math.sin(t * 15.5 + 1.3 * Math.sin(t * 5.1))) * (0.55 + 0.45 * Math.sin(t * 6.7 + who))) * smooth(-0.55, -0.3, s); };
/** 0..1: the bottle is at his mouth. */
export const drinking = (t: number): number => { const q = t / 60, on = (a: number, b: number): number => smooth(a - 0.7, a, q) * (1 - smooth(b, b + 0.6, q)); return Math.max(on(10.7, 12.6), on(19.9, 20.9)); };
/** Seconds into the walk-on shot, by roster index. */
export const INTROS: Score[] = [
  [[0.4, roll], [1.7, box(6)]],                          // Achterberg: loosens up in time, a quick six, done
  [[0.5, thump(3, 1)], [2.6, point(0)]],                 // Quintanal: chest, then the man in front of him
  [[0.3, loose], [2.3, arms(2)]],                        // Varnhagen: shakes out, both arms to the roof
  [[0.4, heart], [2.6, raise(0, 1.9)]],                  // Valadão: hand on the heart, a fist to the roof
  [[0.9, wrist], [3.6, nod]],                            // Obiora-Lund: hardly moves; a glove, one nod
  [[0.8, palms]],                                        // Vaskelis: the bow he was taught
  [[0.5, nod], [1.6, pump(2, 1)], [3, thump(1, 1)]],     // Rawhiti-Cole
  [[0.4, waist(4)]],                                     // Kobakhia: hands on his hips, waiting for all this to end
];
/** While the other man is being introduced; just before the bell; while the cards are read. */ export const WAITING: Score = [[0.5, roll], [2.6, shake], [5.2, roll], [7.6, shake]], HEARING: Score[] = [[[0.9, nod], [2.4, roll], [4.4, nod]], [[1.5, roll], [3.6, nod], [4.9, roll]]];
/** Seconds after the stoppage. */
export const WINS: Score[] = [
  [[0.4, raise(1, 2.4)], [3, nod], [3.8, clap]], [[0.3, arms(3)], [3.4, thump(4, 1)]], [[0.3, arms(3.4)], [4, pump(3, 0, true)]], [[0.4, raise(0, 2)], [2.5, heart], [5.2, open]],
  [[0.6, raise(1, 1.8)], [2.8, nod], [3.8, waist(3)]], [[0.4, arms(2)], [2.7, palms]], [[0.3, arms(3)], [3.5, thump(2, 1)], [5.2, open]], [[0.7, raise(1, 2)], [3, waist(5)]],
];
/** The loser stands with it. */
export const LOSSES: Score[] = Array.from({ length: 8 }, (_, i) => (i % 3 === 0 ? [[0.8, down(9)], [1.4, waist(7)]] : i % 3 === 1 ? [[0.6, down(9)]] : [[0.7, down(9)], [2.5, clap]]) as Score);
export function play(s: Score, t: number, a: Act): Act { clear(a); for (const [at, m] of s) if (t > at) m(a, t - at, 1); for (let i = 0; i < 2; i++) { a.w[i] = sat(a.w[i]); if (a.h[i][1] > ceiling) a.h[i][1] = ceiling; } return a; }
