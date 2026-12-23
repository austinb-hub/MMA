/**
 * The time side of a blow. A strike is one movement that runs from the floor to the fist: foot, hip, trunk, shoulder, hand, each a
 * little later than the one before, and it is still speeding up when it lands. Nothing here slows down to arrive.
 *
 * Clock: `n` ticks since the button, `S` ticks to contact, `R` ticks from contact until he is free again. All curves are smooth
 * through contact, so impact looks like a body being stopped by another one and not like an animation reaching its last key.
 */
import { sat, smooth } from '../core/q';
export interface Beat { /** 0 at the button, 1 at contact */ u: number; /** ticks after contact, negative before */ past: number; /** 0 at contact, 1 when free */ q: number; S: number; R: number }
export const beat = (n: number, S: number, active: number, recovery: number): Beat => { const R = Math.max(1, active + recovery), s = Math.max(1, S); return { u: sat(n / s), past: n - s, q: sat((n - s) / R), S: s, R }; };

/** Runs from 0 to 1 at contact, starting at `from` (share of the way in), arriving at speed `end` (1 = steady pace, 2 = still accelerating evenly). */
export const wind = (u: number, from: number, end = 1.7): number => { const x = sat((u - from) / (1 - from)); return x <= 0 ? 0 : x * x * (3 - end + (end - 2) * x); };
/** wind(), carried on past contact by its own momentum for about `carry` ticks. Goes a little beyond 1 and stays there. */
export const through = (b: Beat, from: number, end = 1.7, carry = 2): number => (b.past <= 0 ? wind(b.u, from, end) : 1 + (end / ((1 - from) * b.S)) * carry * (1 - Math.exp(-b.past / carry)));
/** Letting go after contact: 1 at contact, 0 at `to` (shares of the time until he is free). */
export const ease = (b: Beat, from: number, to: number): number => (b.past <= 0 ? 1 : 1 - smooth(from, to, b.q));
/** The moment in the capture that belongs to this moment. `whip`: how much of it is kept for the end: shadow boxers go through the air at one pace, a man who wants to hurt somebody is fastest where he hits. Real fists land at 7 to 11 m/s, shins at 10 to 15. Contact is `at`: shadow boxers are filmed at full stretch, blows land just before it. */
export const filmed = (b: Beat, at: number, whip = 0.45): number => (b.past <= 0 ? -1 + b.u * (1 - whip + whip * b.u * b.u) * (1 + at) : at + (1 - at) * b.q);
/** Coming home after contact: 0 at contact, 1 at `to` ticks. A hand that has hit something is on its way back at once; it does not stay out there to be looked at. */
export const homeward = (past: number, to: number, late: number): number => { const s = smooth(-0.28, 1, (past - late) / Math.max(1, to - late)), s0 = smooth(-0.28, 1, 0); return past <= late ? 0 : Math.min(1, (s - s0) / (1 - s0)); };

/** Quadratic arc from `a` to `t` with corner `c`, one coordinate; and the direction it arrives in is t - c. */
export const arc = (a: number, c: number, t: number, p: number): number => { const r = 1 - p; return r * r * a + 2 * r * p * c + p * p * t; };
