/**
 * THE LAST CENTIMETRES. Two bodies that lean on each other press flat where they touch. What the solver (flesh.ts) leaves is taken by the skin: every point that is
 * inside the other man moves in along its own normal, as flesh does under a forearm, until it is out of him. Of two parts that meet the softer one gives:
 * a belly to an arm, an arm to a skull. Hands and feet lie down flat on whatever they are on: only their skin has points enough to go round a finger. The graphics card does this for every point that is drawn (gfx/yield.ts); here are the rules, and the same thing in
 * plain numbers for the checks.
 */
import { type Quat, type Vec, q4, qrot, v3 } from '../core/q';
import { type Part, G, PARTS, depthAt } from './solid';

/** How hard each part is: the softer of two gives way. Two of a kind: the second man's gives. */
const HARD: [RegExp, number][] = [[/^head$/, 9], [/^(tips|near|thumb|hand)/, 0.4], [/^foot/, 0.6], [/^(shin|knee)/, 7], [/^(farm|elbow)/, 6], [/^neck$/, 5], [/^(uarm|shoulder)/, 3], [/^(thigh|hip)/, 2.5], [/^(upper|chest|pelvis)$/, 2], [/^(belly|waist)$/, 1]];
export const hardOf = (name: string): number => HARD.find((h) => h[0].test(name))![1];
/** How far a part's skin can be pressed in, metres. */
export const softOf = (name: string): number => (/^(belly|waist)$/.test(name) ? 0.075 : /^(thigh|hip|chest|pelvis|upper)/.test(name) ? 0.06 : /^(uarm|shoulder|neck)/.test(name) ? 0.045 : /^(shin|knee|farm|elbow|foot)/.test(name) ? 0.03 : /^head/.test(name) ? 0.012 : 0.05);
/** By bone of the rig, for points that know only their bones. */
export const byBone = (names: readonly string[], homes: (bone: string) => string): { hard: Float32Array; soft: Float32Array } => { const hard = new Float32Array(names.length), soft = new Float32Array(names.length); names.forEach((n, i) => { const p = homes(n); hard[i] = hardOf(p); soft[i] = softOf(p); }); return { hard, soft }; };
/** Skin ends up this far off the other man, metres: triangles are flat and he is round, and where the points lie far apart it takes more. */ export const clearOf = (name: string): number => (/^(tips|near|thumb|hand|foot|head)/.test(name) ? 0.002 : /^(farm|elbow|shin|knee)/.test(name) ? 0.005 : 0.009);
export const STEPS = 7;
export interface Posed { p: Part; hard: number; q: Quat; t: Vec }
const A = v3(), N = v3(), Q = q4();
/** How deep the point is in whatever is harder than it, metres (negative inside); `at` which. */
let AT = -1; function deepest(x: number, y: number, z: number, hard: number, first: boolean, other: readonly Posed[], grad: boolean): number {
  let best = 1; AT = -1; for (let i = 0; i < other.length; i++) { const o = other[i]; if (o.hard < hard - 0.01 || Math.abs(o.hard - hard) < 0.01 && first) continue; const p = o.p; A[0] = x - o.t[0]; A[1] = y - o.t[1]; A[2] = z - o.t[2]; Q[0] = -o.q[0]; Q[1] = -o.q[1]; Q[2] = -o.q[2]; Q[3] = o.q[3]; qrot(A, Q, A); if ((A[0] - p.mid[0]) ** 2 + (A[1] - p.mid[1]) ** 2 + (A[2] - p.mid[2]) ** 2 > (p.r + 0.02) ** 2) continue; const d = depthAt(p, A[0], A[1], A[2]); if (d < best) { best = d; AT = i; if (grad) { depthAt(p, A[0], A[1], A[2], true); qrot(N, o.q, G); } } } return best;
}
/** Moves the point `x` (world, changed in place), facing `n`, out of the other man: one way, and no further than `soft`. `first`: he is the first man. Returns how far it went. */
export function giveWay(x: Vec, n: Vec, hard: number, soft: number, first: boolean, other: readonly Posed[], clear = 0.003): number {
  const d0 = deepest(x[0], x[1], x[2], hard, first, other, true); if (d0 >= clear) return 0; const c = -(n[0] * N[0] + n[1] * N[1] + n[2] * N[2]), gx = N[0], gy = N[1], gz = N[2]; let s = 0, d = d0;
  // in along his own normal, as flesh gives, if that is not much further than the shortest way out; else the shortest
  if (c > -0.2) { const room = Math.min(soft, (clear - d0) * 2.2 + 0.01); for (let i = 0; i < STEPS && d < clear && s < room; i++) { s = Math.min(room, s + Math.max(0.003, clear - d)); d = deepest(x[0] - n[0] * s, x[1] - n[1] * s, x[2] - n[2] * s, hard, first, other, false); } if (d >= clear * 0.5) { for (let k = 0; k < 3; k++) x[k] -= n[k] * s; return s; } }
  s = 0; d = d0; let bs = 0, bd = d0; for (let i = 0; i < STEPS && d < clear && s < soft; i++) { s = Math.min(soft, s + Math.max(0.003, clear - d)); d = deepest(x[0] + gx * s, x[1] + gy * s, x[2] + gz * s, hard, first, other, false); if (d > bd) { bd = d; bs = s; } } x[0] += gx * bs; x[1] += gy * bs; x[2] += gz * bs; return bs; // never deeper than he was
}
export { PARTS };
