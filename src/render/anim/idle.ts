/**
 * What a man does while nothing happens. Two layers, both a function of the fight's clock and his own seed, so both players see the
 * same and nothing loops: slow drifts (weight from foot to foot, shoulders, hands, how lively his bounce is just now), and small habits
 * (a feint, a paw at the distance, a roll of the shoulders) drawn one at a time with odds that are his alone. Tired men do less of it; a man who has the other hurt does more; a hurt man does none.
 */
import { ROSTER, likeOf } from '../../data/roster';
import { type Vec, clampN, mix, sat, smooth, v3, vset } from '../core/q';
import type { Identity } from './identity';

/** Seeded number 0..1 for a whole number. */
const pick = (n: number, seed: number): number => { let h = Math.imul(n ^ 0x2c1b3c6d, 0x297a2d39) ^ Math.imul(seed + 0x165667b1, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth wandering between -1 and 1 that never repeats: a new direction about every `t` = 1. */
export const drift = (t: number, seed: number): number => { const n = Math.floor(t), u = t - n, e = u * u * u * (10 - 15 * u + 6 * u * u), a = pick(n, seed) * 2 - 1, b = pick(n + 1, seed) * 2 - 1; return a + (b - a) * e; };

/**
 * Where on his patch he stands just now, metres: forward, wider, longer. He stays there for a while, then shifts, and the footwork does it in a step or two
 * when its beat comes. From the clock alone, so it is the same on both screens whatever they saw before.
 */
export const perch = (o: Vec, time: number, who: Pick<Identity, 'rest' | 'seed' | 'shuffle'>): void => { const every = 0.55 + 0.75 * who.rest, n = Math.floor(time / every + 0.35 * pick(Math.floor(time / every), who.seed)), a = who.shuffle; vset(o, a * (2 * pick(n, who.seed + 31) - 1), 0.4 * a * (2 * pick(n, who.seed + 32) - 1), 0.45 * a * (2 * pick(n, who.seed + 33) - 1)); };

export enum Habit { JabFeint, Paw, Shoulders, LevelFeint, HipFeint, Wipe, Circle, Loose, HandFight, Dip }
/** One man's way of standing about. */
interface Manner {
  /** bounce: cycles a second and height; 1 = both feet at once, 0 = from one foot to the other like a Thai boxer's march */ hz: number; lift: number; both: number;
  /** weight from foot to foot: seconds for one way, share of the stance */ sway: number; reach: number;
  /** how much shoulders and hands wander */ turn: number; hands: number;
  /** habits a minute, and the odds of each (order of Habit) */ rate: number; odds: readonly number[];
}
//                                                                                                                       jab paw shd lvl hip wip cir loo hnd dip
const MANNERS: readonly Manner[] = [
  /* Achterberg, the metronome: even, light, measures with the lead hand and the hip */ { hz: 1.9, lift: 1, both: 1, sway: 1.1, reach: 0.09, turn: 0.8, hands: 0.7, rate: 26, odds: [4, 3, 0.5, 0.5, 4, 0.3, 0.3, 0, 0, 0.5] },
  /* Quintanal, pressure boxer: shoulders never still, bobs, hands rolling */ { hz: 1.45, lift: 0.5, both: 0.7, sway: 0.55, reach: 0.17, turn: 1.7, hands: 1.2, rate: 40, odds: [3, 0.3, 4, 1.5, 0, 0.8, 4, 0, 0, 4] },
  /* Varnhagen, wrestler: low, level changes, hands out in front fighting for grips */ { hz: 1.7, lift: 0.45, both: 0.8, sway: 0.8, reach: 0.12, turn: 1, hands: 1.3, rate: 36, odds: [0.6, 1, 0.3, 5, 0, 0.3, 0, 0, 6, 1] },
  /* Valadao, jiu-jitsu: loose and slow, long lead hand feeling for the other one */ { hz: 1.1, lift: 0.25, both: 0.5, sway: 1.7, reach: 0.15, turn: 1.1, hands: 1.7, rate: 24, odds: [1, 5, 0.6, 1.5, 0.8, 0.4, 0.5, 1, 1.5, 0.3] },
  /* Obiora-Lund, counter striker: almost nothing for seconds, then a twitch */ { hz: 1.25, lift: 0.35, both: 1, sway: 2.3, reach: 0.11, turn: 0.7, hands: 1.1, rate: 17, odds: [5, 1.5, 0.8, 0.3, 1.5, 0.3, 0, 3, 0, 0.4] },
  /* Vaskelis, Thai boxer: the march, weight on the back foot, lead leg light, hands high and still */ { hz: 1.15, lift: 1.1, both: 0, sway: 0.87, reach: 0.1, turn: 0.6, hands: 0.5, rate: 20, odds: [1, 4, 0.3, 0, 5, 0.4, 0, 0, 0, 0] },
  /* Rawhiti-Cole, all of it */ { hz: 1.6, lift: 0.8, both: 0.9, sway: 1, reach: 0.12, turn: 1.1, hands: 1, rate: 30, odds: [3, 2, 1.2, 2.5, 2, 0.5, 1, 0.5, 0.6, 1.2] },
  /* Kobakhia, stone house: flat feet, creeping, heavy shoulders, hands feeling for a hold */ { hz: 0.8, lift: 0.06, both: 0.6, sway: 1.9, reach: 0.08, turn: 0.55, hands: 0.8, rate: 14, odds: [0.4, 3, 2.5, 1.5, 0, 0.5, 0, 0, 4, 0.2] },
];
const LENGTH: Record<Habit, number> = { [Habit.JabFeint]: 0.3, [Habit.Paw]: 1.1, [Habit.Shoulders]: 0.8, [Habit.LevelFeint]: 0.46, [Habit.HipFeint]: 0.42, [Habit.Wipe]: 0.62, [Habit.Circle]: 1.2, [Habit.Loose]: 1.4, [Habit.HandFight]: 1.1, [Habit.Dip]: 0.7 };
/** Quick there, slower back. */
const dart = (u: number): number => smooth(0, 0.34, u) * (1 - smooth(0.42, 1, u));
const swell = (u: number): number => smooth(0, 0.3, u) * (1 - smooth(0.68, 1, u));

export class Idle {
  /** up and down with the bounce -1..1, how much of it; which foot carries: + lead */ beat = 0; bounce = 0; step = 0; sway = 0;
  /** radians: shoulders, hips, lean forward, lean sideways */ turn = 0; hips = 0; pitch = 0; roll = 0; /** metres down */ sink = 0; /** forward (+) and back over his feet with the bounce, metres */ rock = 0;
  /** metres in the frame of the guard (outward, up, forward) for the lead and the rear hand */ readonly hand = [v3(), v3()]; /** how far a hand is open */ readonly open = [0, 0]; /** shoulder up */ readonly shrug = [0, 0]; /** rear heel */ heel = 0;
  private readonly m: Manner; private readonly s: number; private readonly sum: number;
  constructor(roster: number, private readonly who: Identity) {
    // the manner is somebody's, the man is himself: his own tempo, his own bounce, his own hands
    const like = likeOf(roster, 'manner'), m = MANNERS[like], st = ROSTER[roster].style, by = ROSTER[like].style; this.m = { ...m, hz: Math.min(2.3, m.hz * clampN(st.rhythm / by.rhythm, 0.6, 1.6) * who.hz * (1 + 0.35 * Math.max(0, st.bounce - 0.55))), lift: mix(m.lift, 0.06 + 1.35 * st.bounce, 0.6) * who.lift, both: sat(m.both + who.both), turn: m.turn * mix(0.5, 1, sat(who.weave)) * Math.max(1, 0.5 + 0.5 * who.weave), hands: m.hands * who.busy, sway: m.sway * mix(1.2, 0.85, sat(who.weave - 0.4)), reach: m.reach * mix(0.8, 1.25, sat(who.weave - 0.4)) };
    this.s = 101 * (roster + 1); this.sum = this.m.odds.reduce((a, b) => a + b, 0); }
  /** Tempo never depends on how he feels: the clock is large, and the smallest change of tempo would make everything jump. How much and how often may.
   * `time` seconds of fight, `tired` 0..1, `keen` 0..1: he has the other man hurt, `quiet` 0..1: free to do as he likes, `near` 0..1: close enough to measure. */
  at(time: number, k: number, tired: number, keen: number, quiet: number, near: number, moving: number, settled = quiet): void {
    const m = this.m, s = this.s, live = 0.55 + 0.45 * drift(time * 0.22, s + 1); for (const h of this.hand) vset(h, 0, 0, 0); this.open.fill(0); this.shrug.fill(0); this.heel = this.sink = this.hips = 0;
    const ph = 6.2832 * m.hz * time + 1.1 * drift(time * 0.6, s + 2); this.bounce = m.lift * (0.35 + 0.65 * live) * (1 - 0.75 * tired) * (1 - 0.6 * moving) * (0.35 + 0.65 * quiet); this.beat = m.both * Math.sin(ph) + (1 - m.both) * Math.abs(Math.sin(ph / 2)) * 1.4 - (1 - m.both) * 0.7; this.step = (1 - m.both) * Math.sin(ph / 2); this.rock = this.who.rock * Math.sin(ph / 2 + 0.6) * (0.4 + 0.6 * live) * (1 - 0.6 * tired) * (1 - moving) * settled;
    const w = time / m.sway; this.sway = m.reach * (0.65 * Math.sin(3.1416 * w + 0.9 * drift(w * 0.5, s + 3)) + 0.6 * drift(w * 0.45, s + 4)) * (1 - 0.6 * moving) * settled + m.reach * 0.7 * this.step * this.bounce;
    this.turn = 0.055 * m.turn * (0.7 * drift(time * 1.1, s + 5) + 0.5 * drift(time * 2.6, s + 6)); this.pitch = 0.025 * drift(time * 0.8, s + 7); this.roll = 0.035 * m.turn * drift(time * 0.9, s + 8);
    for (let i = 0; i < 2; i++) { const a = 0.026 * m.hands * k * (0.4 + 0.6 * quiet); vset(this.hand[i], a * drift(time * 1.5, s + 11 + i), a * 1.2 * drift(time * 1.9, s + 13 + i), a * 1.4 * (i ? 0.6 : 1) * drift(time * 1.3, s + 15 + i)); }
    // one habit at a time: his minute is cut into as many places as he has habits, and each is taken or left
    const every = 60 / (m.rate * 0.6), n = Math.floor(time / every); for (let q = n - 1; q <= n; q++) {
      if (pick(q, s + 21) > Math.min(1, 0.69 * (1 - 0.6 * tired) * (1 + 0.45 * keen))) continue; let r = pick(q, s + 22) * this.sum, h = 0; while (h < m.odds.length - 1 && (r -= m.odds[h]) > 0) h++;
      const long = LENGTH[h as Habit] * (1 + 0.35 * tired) * 1.25 * mix(0.9, 1.2, pick(q, s + 23)), t0 = (q + pick(q, s + 24) * Math.max(0, 1 - long / every)) * every, u = (time - t0) / long; if (u <= 0 || u >= 1) continue; this.do(h, u, quiet * (0.55 + 0.4 * pick(q, s + 25)), k, near, pick(q, s + 26));
    }
  }
  private do(h: Habit, u: number, w: number, k: number, near: number, x: number): void {
    const L = this.hand[0], R = this.hand[1], d = dart(u), e = swell(u), put = (o: Vec, a: number, b: number, c: number, g: number): void => { o[0] += a * g * k; o[1] += b * g * k; o[2] += c * g * k; };
    switch (h) {
      case Habit.JabFeint: put(L, -0.02, 0.01, 0.15, d * w); this.turn += (x < 0.35 ? -0.12 : -0.07) * d * w; this.sink += 0.016 * k * d * w; this.shrug[0] += 0.12 * d * w; if (x > 0.7) put(R, -0.01, 0, 0.07, dart(sat((u - 0.35) / 0.65)) * w); break;
      case Habit.Paw: { const f = near * w; put(L, -0.01 + 0.03 * Math.sin(u * 9 + x * 6), -0.01 + 0.025 * Math.sin(u * 13), 0.17, e * f); this.open[0] = 0.6 * e * f; this.turn -= 0.07 * e * f; break; }
      case Habit.Shoulders: for (let i = 0; i < 2; i++) this.shrug[i] += 0.22 * Math.sin(Math.PI * sat(u * 1.25 - 0.25 * i)) * w; this.turn += 0.1 * Math.sin(u * 6.283) * w; this.roll += 0.04 * Math.sin(u * 6.283 + 1) * w; break;
      case Habit.LevelFeint: this.sink += 0.062 * k * d * w; this.pitch += 0.1 * d * w; put(L, 0, -0.07, 0.1, d * w); put(R, 0, -0.04, 0.05, d * w); break;
      case Habit.HipFeint: this.hips += 0.2 * d * w; this.turn += 0.07 * d * w; this.heel += 0.4 * d * w; put(L, 0, 0.01, 0.05, d * w); break;
      case Habit.Wipe: put(R, -0.05, 0.05 + 0.03 * Math.sin(u * 14), -0.03, e * w); break;
      case Habit.Circle: { const a = u * 6.283 * 2 * (x < 0.5 ? 1 : -1); put(L, 0.035 * Math.cos(a), 0.045 * Math.sin(a), 0.03, e * w); put(R, 0.02 * Math.cos(a + 2), 0.03 * Math.sin(a + 2), 0.01, e * w); this.turn += 0.05 * Math.sin(a) * e * w; break; }
      case Habit.Loose: put(L, 0.03, -0.13 + 0.02 * Math.sin(u * 26), 0.02, e * w); put(R, 0.02, -0.05, 0.02, e * w); this.open[0] = 0.4 * e * w; this.shrug[0] -= 0.08 * e * w; this.roll += 0.05 * e * w * (x < 0.5 ? 1 : -1); break;
      case Habit.HandFight: { const a = u * 6.283 * 1.6; put(L, 0.03 * Math.sin(a), 0.05 * Math.cos(a), 0.09 * near + 0.03 * Math.sin(a), e * w); put(R, 0.03 * Math.sin(a + 3), 0.05 * Math.cos(a + 3), 0.09 * near + 0.03 * Math.sin(a + 3), e * w); this.open[0] = this.open[1] = 0.55 * e * w; break; }
      case Habit.Dip: this.roll += 0.1 * Math.sin(u * 6.283) * w; this.sink += 0.03 * k * e * w; this.turn += 0.07 * Math.sin(u * 6.283 + 0.6) * w; break;
    }
  }
}
