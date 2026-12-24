/**
 * How a man carries himself, worked out from what the game knows about him anyway (`FighterDef`): how he stands, where his hands live, how
 * he bounces, sways and steps. Twelve ways of standing (`WAYS`) are described once, each for the style numbers that belong to it; everybody
 * is a blend of the ones nearest to his own numbers, so somebody out of the creator is somebody too, and pulling at a slider changes him
 * smoothly. Then come his own numbers where they differ from the way he takes after, his size and weight, what he is good at, and a little
 * that is his alone, drawn from his name and not from his number (which differs between two screens for a man somebody made).
 */
import type { FighterDef, StyleDef } from '../../shared/fighter';
import { type Vec, clampN, sat, smooth, v3 } from '../core/q';

export interface Identity {
  /** Hips behind the place the simulation has him at, metres for a man of 1.8 m: weight between the feet, trunk hinged forward over it. */ back: number; /** hips lower (+) than his crouch says */ low: number;
  /** how much further apart his feet are, forward and sideways, metres */ long: number; wide: number; /** radians: front and back foot turned out more */ toeLead: number; toeRear: number;
  /** heels off the canvas standing still, 0..1 of the way onto the toes */ heelLead: number; heelRear: number;
  /** radians added: hips and chest turned to face the other man, trunk forward, upper back round, chin down */ hips: number; chest: number; lean: number; round: number; chin: number;
  /** shoulders up: front, back */ readonly shrug: [number, number];
  /** Hands: outward, up, forward from the middle of the head, metres for a man of 1.8 m; 1: they go where the head goes, 0: with the chest; how open; elbow out. Front hand, back hand. */
  readonly hand: [Vec, Vec]; readonly held: [number, number]; readonly open: [number, number]; readonly elbow: [number, number];
  /** Against the manner he takes after: tempo, height of the bounce, both feet at once (+) or one after the other; hips rocking forward and back with it, metres */ hz: number; lift: number; both: number; rock: number;
  /** head and trunk moving off the line while he waits, hands alive, 1 ordinary */ weave: number; busy: number;
  /** small steps: how far his feet wander from the place he stands on, metres, and how long he stays, seconds */ shuffle: number; rest: number;
  /** 0 light feet .. 1 every step is put down and stood on */ flat: number; /** how high a foot is lifted in a step, 1 ordinary */ pick: number;
  /** a number of his own */ seed: number;
}
type Num = Omit<{ [K in keyof Identity as Identity[K] extends number ? K : never]: number }, 'hz' | 'seed'>;
interface Way extends Num { /** the style numbers it belongs to: width, crouch, bounce, hands, reach of the front hand, side on, kicks, takedowns */ at: readonly number[]; shrug: readonly [number, number]; lead: readonly [number, number, number]; rear: readonly [number, number, number]; held: readonly [number, number]; open: readonly [number, number]; elbow: readonly [number, number] }
const WAYS: readonly Way[] = [
  /* Technical kickboxer: tall, light on the balls of his feet, classic guard, front hand measuring */
  { at: [0.4, 0.15, 0.6, 0.9, 0.35, 0.4, 0.6, 0.03], back: 0.05, low: 0, long: 0, wide: 0, toeLead: 0, toeRear: 0, heelLead: 0.07, heelRear: 0.17, hips: 0, chest: 0, lean: 0.05, round: 0.04, chin: 0.05, shrug: [0.16, 0.04], lead: [0.06, -0.075, 0.33], rear: [0.082, -0.085, 0.125], held: [1, 1], open: [0.12, 0.05], elbow: [0.18, 0.2], lift: 1.1, both: 0.1, rock: 0.022, weave: 0.8, busy: 1, shuffle: 0.045, rest: 0.8, flat: 0, pick: 1.05 },
  /* Pressure boxer: square, gloves glued to the cheekbones, chin on his chest, flat heavy steps */
  { at: [0.35, 0.6, 0.3, 0.85, 0.05, 0.3, 0.08, 0.06], back: 0.075, low: 0, long: -0.03, wide: 0.02, toeLead: 0.05, toeRear: 0.05, heelLead: 0.02, heelRear: 0.1, hips: 0.08, chest: 0.12, lean: 0.05, round: 0.18, chin: 0.2, shrug: [0.2, 0.2], lead: [0.068, -0.045, 0.165], rear: [0.076, -0.05, 0.13], held: [1, 1], open: [0, 0], elbow: [0.02, 0.02], lift: 0.8, both: -0.2, rock: 0.012, weave: 1.9, busy: 0.8, shuffle: 0.035, rest: 0.6, flat: 0.75, pick: 0.75 },
  /* Dominant wrestler: level low, back round, both hands out in front, open, for the entry */
  { at: [0.7, 0.85, 0.35, 0.45, 0.45, 0.2, 0.08, 0.55], back: 0.1, low: 0.03, long: 0.0, wide: 0.055, toeLead: 0.02, toeRear: -0.1, heelLead: 0.06, heelRear: 0.17, hips: 0.12, chest: 0.16, lean: 0.1, round: 0.14, chin: -0.06, shrug: [0.05, 0.08], lead: [0.1, -0.27, 0.44], rear: [0.1, -0.27, 0.33], held: [0, 0], open: [0.6, 0.6], elbow: [0.12, 0.12], lift: 0.8, both: 0, rock: 0.02, weave: 0.7, busy: 1.35, shuffle: 0.055, rest: 0.6, flat: 0.2, pick: 0.7 },
  /* Jiu-jitsu specialist: loose, long, front hand feeling for the other man */
  { at: [0.45, 0.3, 0.2, 0.7, 0.6, 0.45, 0.35, 0.6], back: 0.06, low: 0, long: 0.03, wide: 0.0, toeLead: 0, toeRear: 0.05, heelLead: 0.02, heelRear: 0.1, hips: 0, chest: 0, lean: 0.02, round: 0.14, chin: -0.02, shrug: [0.04, -0.02], lead: [0.03, -0.12, 0.45], rear: [0.1, -0.11, 0.16], held: [0.7, 0.8], open: [0.65, 0.4], elbow: [0.25, 0.4], lift: 0.8, both: 0, rock: 0.01, weave: 0.8, busy: 1.2, shuffle: 0.04, rest: 1.3, flat: 0.3, pick: 0.9 },
  /* Explosive counter striker: side on behind his front shoulder, that arm across the belly, the other hand at the jaw, weight on the back leg */
  { at: [0.6, 0.25, 0.25, 0.3, 0.7, 0.85, 0.3, 0.02], back: 0.115, low: 0.0, long: 0.03, wide: -0.02, toeLead: 0.08, toeRear: 0.05, heelLead: 0.05, heelRear: 0.05, hips: -0.06, chest: -0.22, lean: -0.06, round: 0.16, chin: 0.13, shrug: [0.5, 0.0], lead: [0.0, -0.4, 0.2], rear: [0.066, -0.075, 0.12], held: [0, 1], open: [0.1, 0.3], elbow: [0.35, 0.1], lift: 0.8, both: 0, rock: 0.012, weave: 1.1, busy: 0.7, shuffle: 0.03, rest: 1.7, flat: 0.25, pick: 0.8 },
  /* Muay Thai specialist: bolt upright and square, long guard, elbows out, front foot weightless */
  { at: [0.25, 0.05, 0.15, 1, 0.5, 0.15, 0.6, 0.05], back: 0.085, low: -0.015, long: -0.07, wide: 0.01, toeLead: 0.12, toeRear: 0.05, heelLead: 0.2, heelRear: 0.05, hips: 0.12, chest: 0.16, lean: -0.05, round: 0, chin: 0.02, shrug: [0.14, 0.12], lead: [0.055, -0.025, 0.41], rear: [0.115, -0.03, 0.16], held: [1, 1], open: [0.55, 0.3], elbow: [0.62, 0.7], lift: 1, both: 0, rock: 0, weave: 0.35, busy: 0.8, shuffle: 0.025, rest: 1.1, flat: 0.45, pick: 1.45 },
  /* Complete mixed martial artist: the textbook */
  { at: [0.5, 0.4, 0.45, 0.7, 0.3, 0.45, 0.35, 0.22], back: 0.07, low: 0, long: 0, wide: 0.01, toeLead: 0, toeRear: 0, heelLead: 0.03, heelRear: 0.13, hips: 0, chest: 0.02, lean: 0.08, round: 0.1, chin: 0.08, shrug: [0.2, 0.06], lead: [0.08, -0.105, 0.29], rear: [0.085, -0.095, 0.13], held: [1, 1], open: [0.2, 0.15], elbow: [0.18, 0.18], lift: 1, both: 0, rock: 0.018, weave: 1, busy: 1, shuffle: 0.045, rest: 0.9, flat: 0.2, pick: 1 },
  /* Defensive grappler: a stone house, flat on both feet, hands feeling ahead of the chest */
  { at: [0.75, 0.5, 0.05, 0.55, 0.55, 0.2, 0.05, 0.27], back: 0.09, low: -0.005, long: -0.05, wide: 0.075, toeLead: 0.1, toeRear: 0.1, heelLead: 0, heelRear: 0.02, hips: 0.12, chest: 0.16, lean: 0.03, round: 0.16, chin: 0.03, shrug: [0.1, 0.14], lead: [0.12, -0.19, 0.4], rear: [0.12, -0.17, 0.27], held: [0.2, 0.3], open: [0.5, 0.45], elbow: [0.35, 0.35], lift: 1, both: 0, rock: 0.004, weave: 0.35, busy: 0.6, shuffle: 0.02, rest: 1.9, flat: 1, pick: 0.45 },
  /* Brawler: square, chin out, fists wide and low, ready to swing */
  { at: [0.45, 0.35, 0.15, 0.4, 0.1, 0.15, 0.15, 0.08], back: 0.045, low: 0.005, long: -0.05, wide: 0.05, toeLead: 0.12, toeRear: -0.05, heelLead: 0.02, heelRear: 0.12, hips: 0.12, chest: 0.2, lean: 0.12, round: 0.12, chin: -0.12, shrug: [0.02, 0.06], lead: [0.15, -0.17, 0.27], rear: [0.17, -0.14, 0.17], held: [0.1, 0.2], open: [0, 0], elbow: [0.6, 0.75], lift: 0.8, both: -0.3, rock: 0.02, weave: 1.4, busy: 1.5, shuffle: 0.06, rest: 0.55, flat: 0.55, pick: 0.85 },
  /* Karate stylist: side on and long, both hands low in front, in and out on his toes without a rest */
  { at: [0.9, 0.45, 0.9, 0.25, 0.8, 1, 0.7, 0.03], back: 0.075, low: 0.0, long: -0.02, wide: -0.045, toeLead: 0.1, toeRear: 0.15, heelLead: 0.14, heelRear: 0.22, hips: -0.08, chest: -0.12, lean: -0.05, round: 0.02, chin: 0.02, shrug: [0.1, -0.04], lead: [0.05, -0.27, 0.46], rear: [0.03, -0.33, 0.24], held: [0, 0], open: [0.25, 0.1], elbow: [0.2, 0.15], lift: 1.25, both: 0.2, rock: 0.05, weave: 0.6, busy: 0.8, shuffle: 0.07, rest: 0.5, flat: 0, pick: 0.8 },
  /* Ground and pound: a wrestler who came to hit: lower hands than a boxer, closed fists, leaning in */
  { at: [0.6, 0.6, 0.3, 0.6, 0.3, 0.25, 0.15, 0.55], back: 0.09, low: 0.005, long: 0.0, wide: 0.035, toeLead: 0.02, toeRear: -0.05, heelLead: 0.03, heelRear: 0.14, hips: 0.08, chest: 0.12, lean: 0.08, round: 0.13, chin: 0.04, shrug: [0.14, 0.12], lead: [0.105, -0.155, 0.32], rear: [0.1, -0.11, 0.17], held: [0.3, 0.7], open: [0.15, 0.1], elbow: [0.25, 0.25], lift: 1, both: -0.2, rock: 0.02, weave: 1.1, busy: 1.2, shuffle: 0.05, rest: 0.6, flat: 0.5, pick: 0.8 },
  /* Leg kicker: upright and square enough to kick from either side, front leg always half off the floor */
  { at: [0.35, 0.2, 0.4, 0.8, 0.45, 0.35, 1, 0.05], back: 0.075, low: -0.005, long: -0.03, wide: 0.0, toeLead: 0.08, toeRear: 0.05, heelLead: 0.13, heelRear: 0.09, hips: 0.06, chest: 0.05, lean: 0.0, round: 0.05, chin: 0.05, shrug: [0.1, 0.05], lead: [0.075, -0.11, 0.36], rear: [0.095, -0.075, 0.14], held: [1, 1], open: [0.35, 0.15], elbow: [0.35, 0.35], lift: 1, both: -0.35, rock: 0.012, weave: 0.6, busy: 0.9, shuffle: 0.05, rest: 0.8, flat: 0.15, pick: 1.25 },
];
const NUMS = ['back', 'low', 'long', 'wide', 'toeLead', 'toeRear', 'heelLead', 'heelRear', 'hips', 'chest', 'lean', 'round', 'chin', 'lift', 'both', 'rock', 'weave', 'busy', 'shuffle', 'rest', 'flat', 'pick'] as const;
const numbers = (s: StyleDef): number[] => [s.stanceWidth, s.crouch, s.bounce, s.handHeight, s.leadHandExtend, s.bladed, s.kickBias, s.takedownBias];
/** A whole number from a name, the same on every machine. */
const nameOf = (id: string): number => { let h = 0x811c9dc5; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0; return h; };
/** -1..1, his alone. */ const own = (seed: number, n: number): number => { let h = Math.imul(seed ^ (n * 0x9e3779b1), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1; };

export function identityOf(d: FighterDef): Identity {
  const s = d.style, x = numbers(s), a = d.attr, p = d.physique, seed = nameOf(d.id) % 100000, w = WAYS.map((q) => Math.exp(-q.at.reduce((n, v, i) => n + (v - x[i]) ** 2, 0) / 0.045)), sum = w.reduce((m, v) => m + v, 1e-9);
  // somebody far from every way of standing takes after the nearest, not after nobody
  if (sum < 1e-3) { let b = 0; for (let i = 1; i < w.length; i++) if (w[i] > w[b]) b = i; w[b] += 1e-3; } const total = w.reduce((m, v) => m + v, 0), of = (f: (q: Way) => number): number => WAYS.reduce((m, q, i) => m + (w[i] / total) * f(q), 0), n = {} as Record<(typeof NUMS)[number], number>; for (const k of NUMS) n[k] = of((q) => q[k]);
  const pair = (f: (q: Way) => readonly [number, number]): [number, number] => [of((q) => f(q)[0]), of((q) => f(q)[1])], off = x.map((v, i) => v - of((q) => q.at[i]));
  const heavy = smooth(82, 122, p.massKg), quick = sat((a.footwork - 60) / 35), slip = sat((a.headMovement - 60) / 28), tall = clampN((p.heightM - 1.83) / 0.14, -1, 1), long = clampN((p.reachM / p.heightM - 1.03) / 0.03, -1, 1), O = (i: number): number => own(seed, i);
  const hand = (f: (q: Way) => readonly [number, number, number], i: number): Vec => v3(of((q) => f(q)[0]) + 0.012 * O(20 + i), of((q) => f(q)[1]) + (i ? 0.2 : 0.26) * off[3] + 0.015 * O(22 + i), Math.max(i ? 0.11 : 0.15, of((q) => f(q)[2]) + (i ? 0 : 0.24) * off[4] + (i ? 0.004 : 0.03 * long + 0.022 * O(24))));
  const id: Identity = {
    ...n, seed, back: n.back + 0.008 * O(1), long: n.long + 0.02 * O(2), wide: n.wide + 0.045 * (1 - 0.8 * sat((s.bladed - 0.5) * 2)) * (1 - 0.6 * sat((s.stanceWidth - 0.4) * 2.5)) + 0.012 * heavy + 0.01 * O(3), toeLead: n.toeLead + 0.08 * O(4), toeRear: n.toeRear + 0.1 * O(5),
    heelLead: Math.max(0, n.heelLead * (1 - 0.5 * heavy) + 0.05 * off[2]), heelRear: Math.max(0.01, 1.35 * n.heelRear * (0.75 + 0.4 * quick) * (1 - 0.45 * heavy) + 0.1 * off[2] + 0.02 * O(6)),
    hips: n.hips + 0.05 * O(7), chest: n.chest + 0.05 * O(8), lean: n.lean + 0.03 * O(9) - 0.02 * tall + 0.03 * clampN(s.aggression - 0.6, -0.4, 0.4), round: n.round + 0.05 * O(10) + 0.04 * heavy, chin: n.chin + 0.04 * O(11) - 0.06 * clampN(s.swagger - 0.3, 0, 0.5),
    shrug: pair((q) => q.shrug), hand: [hand((q) => q.lead, 0), hand((q) => q.rear, 1)], held: pair((q) => q.held), open: pair((q) => q.open), elbow: pair((q) => q.elbow),
    hz: (1 - 0.2 * heavy) * (1 + 0.06 * O(12)), lift: n.lift * (1 - 0.3 * heavy) * (1 + 0.12 * O(13)), both: n.both, rock: n.rock * (0.6 + 0.6 * quick), weave: n.weave * (0.55 + 0.75 * slip) * (1 - 0.25 * heavy), busy: n.busy * (1 + 0.15 * O(14) + 0.3 * clampN(s.swagger - 0.3, -0.2, 0.4)),
    shuffle: n.shuffle * (0.6 + 0.6 * quick) * (1 - 0.35 * heavy), rest: n.rest * (1 + 0.5 * heavy) * (1 + 0.15 * O(15)), flat: sat(n.flat + 0.35 * heavy - 0.2 * quick), pick: n.pick * (1 - 0.2 * heavy),
  };
  // the back hand of a man who slips everything hangs lower, and he leaves his front hand down to be hit at: evasive, not covered
  if (s.bladed > 0.5 && slip > 0.78) { const e = smooth(0.5, 0.8, s.bladed) * smooth(0.78, 0.92, slip) * smooth(0.5, 0.85, quick) * (1 - smooth(0.02, 0.045, id.rock)); id.hand[0][0] += 0.23 * e; id.hand[0][1] -= 0.15 * e; id.hand[0][2] += 0.1 * e; id.hand[1][1] -= 0.045 * e; id.hand[1][2] += 0.03 * e; id.shrug[0] -= 0.3 * e; id.heelLead += 0.1 * e; id.heelRear += 0.1 * e; id.lift *= 1 + 0.7 * e; id.rock += 0.02 * e; id.weave *= 1 + 0.5 * e; id.back -= 0.02 * e; id.shuffle += 0.02 * e; id.rest *= 1 - 0.4 * e; id.elbow[0] -= 0.25 * e; id.open[0] += 0.3 * e; }
  return id;
}
