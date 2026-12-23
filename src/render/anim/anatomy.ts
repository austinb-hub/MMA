/**
 * What a human joint can do. One table of ranges (sources in docs/ANIMATION.md, "Joints") and one way of reading a drawn body in the
 * terms the table is written in: flexion, abduction, rotation, not quaternions. Used by the limiter (joints.ts), the probe and the tests.
 *
 * Zero is a man standing straight, arms hanging, thumbs forward, soles flat. Left and right read alike: + is flexion, away from the
 * middle, inward rotation, palm down, toes up, sole turned in.
 */
import { type Quat, type Vec, clampN, cross, dot, norm, perp, q4, qarc, qmul, qaxis, qrel, qrot, qrotInv, smooth, twistAngle, v3, vcopy, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import type { BodySolver } from './solver';

export const R2D = 180 / Math.PI;
/** Channels per body. Those with a side come twice, left first. */
export const enum J { NeckFlex, NeckSide, NeckTurn, BackFlex, BackSide, BackTurn, Sided }
export const enum A { ArmUp, ArmBack, ArmAcross, ArmRoll, Blade, BladeFwd, Elbow, ElbowSide, ElbowTwist, Pron, Wrist, WristSide, HipUp, HipBack, HipOut, HipRoll, Knee, KneeSide, KneeTwist, Ankle, AnkleSide, AnkleTurn, N }
export const CHANNELS = J.Sided + 2 * A.N;
export const NAMES = ['neck bend', 'neck side', 'neck turn', 'back bend', 'back side', 'back turn'], SIDED = ['shoulder raise', 'shoulder behind', 'shoulder across', 'shoulder roll', 'blade up', 'blade forward', 'elbow', 'elbow sideways', 'elbow twist', 'forearm turn', 'wrist bend', 'wrist sideways', 'hip raise', 'hip behind', 'hip out', 'hip roll', 'knee', 'knee sideways', 'knee twist', 'ankle', 'ankle sideways', 'ankle turn'];
export const nameOf = (c: number): string => (c < J.Sided ? NAMES[c] : `${SIDED[(c - J.Sided) % A.N]} ${c - J.Sided < A.N ? 'L' : 'R'}`);
export const at = (a: A, s: number): number => J.Sided + s * A.N + a;

/**
 * Degrees. `own`: what a trained man reaches by himself. `more`: what another man, the canvas or his own weight can force on top before
 * something tears. Where a range depends on another joint the dependence is in `bounds`.
 */
export const RANGE = {
  neck: { flex: 60, ext: 60, side: 45, turn: 80, more: 8 },
  back: { flex: 85, ext: 32, side: 38, turn: 48, more: 8 },
  blade: { up: 42, down: 12, fwd: 38, back: 26, more: 3 },
  elbow: { flex: 148, ext: 4, more: 5 }, forearm: { in: 85, out: 90, more: 8 }, wrist: { flex: 75, ext: 68, radial: 22, ulnar: 34, more: 6 },
  hip: { flex: 132, straight: 115, ext: 28, out: 55, outBent: 78, across: 28, acrossBent: 42, in: 42, turnOut: 52, turnOutBent: 72, more: 8 },
  knee: { flex: 145, ext: 3, more: 7 }, ankle: { up: 20, upBent: 34, down: 55, inv: 32, ev: 18, turn: 12, turnBent: 32, more: 6 },
} as const;

/** A rig in anatomical terms: how far its bind pose is from "standing straight, arms hanging". */
export class Anatomy {
  /** Forearm: twist of the hand at which the thumb points the way the elbow bends. */ readonly thumb = [0, 0];
  /** Roll of the upper arm in the bind pose, radians. */ readonly roll = [0, 0];
  /** Where the wrist stands in the bind pose, radians: bent, sideways. */ readonly wrist = [0, 0]; readonly wristSide = [0, 0];
  /** The hand's own axes in the frame of the bones: thumb side, back, fingers (along the middle metacarpal). */ readonly hx = [v3(), v3()]; readonly hy = [v3(), v3()]; readonly hz = [v3(), v3()];
  /** Which way the elbow bends the forearm, and the knee the shin, at rest. */ readonly fold = [v3(), v3()]; readonly shank = [v3(), v3()]; readonly hipFold = [v3(), v3()]; /** thigh and shin hang a little outwards and the sole is level all the same */ readonly sole = [q4(), q4()];
  constructor(readonly rig: Rig) {
    for (let s = 0; s < 2; s++) {
      const a = rig.arm[s], l = rig.leg[s], e = s ? -1 : 1, x = v3(1, 0, 0), y = v3(0, 1, 0), z = v3(0, 0, 1), q = rig.handFrame[s];
      qrot(this.hx[s], q, x); if (!s) for (let i = 0; i < 3; i++) this.hx[s][i] *= -1; qrot(this.hy[s], q, y); qrot(this.hz[s], q, z);
      vcopy(this.fold[s], a.dLo); perp(this.fold[s], a.dUp);
      const z0 = v3(), c0 = v3(); armZero(z0, a.dUp, e); cross(c0, z0, this.fold[s]); this.roll[s] = Math.atan2(dot(c0, a.dUp), dot(z0, this.fold[s]));
      // the forearm bent on from where it is: across dLo, away from the upper arm
      const f = v3(); for (let i = 0; i < 3; i++) f[i] = -a.dUp[i]; perp(f, a.dLo); const t = v3(); vcopy(t, this.hx[s]); perp(t, a.dLo); const c = v3(); cross(c, t, f); this.thumb[s] = Math.atan2(dot(c, a.dLo), dot(t, f)) * e;
      this.wrist[s] = Math.atan2(dot(this.hy[s], a.dLo), dot(this.hz[s], a.dLo)); this.wristSide[s] = -Math.asin(dot(this.hx[s], a.dLo));
      vset(this.shank[s], 0, 0, -1); perp(this.shank[s], l.dUp); vcopy(this.hipFold[s], this.shank[s]);
    }
  }
}
const D = v3(), F = v3(), G = v3(), H = v3(), T = v3(), Q = q4(), QB = q4(), QC = q4();

/**
 * How the arm is rolled in its socket. Measured from a direction of its own for every way the arm can point, carried there from
 * straight ahead: the one place where that says nothing is straight back, where no arm goes. (From "hanging", as textbooks do it,
 * it would say nothing for an arm held up.) Straight ahead zero is the forearm up and a third of the way across.
 */
const C35 = Math.cos(35 / R2D), S35 = Math.sin(35 / R2D);
export function armZero(o: Vec, d: Vec, e: number): Vec { vset(o, -e * S35, C35, 0); vset(T, 0, 0, 1); qarc(QC, T, d); return qrot(o, QC, o); }
/** How far each way, degrees, for an arm pointing along d (chest axes, x away from the middle): inward and outward. */
export function rollRange(x: number, y: number, z: number, o: { in: number; out: number }): void {
  const xo = x > 0 ? x * x : 0, xi = x < 0 ? x * x : 0, yu = y > 0 ? y * y : 0, yd = y < 0 ? y * y : 0, zf = z > 0 ? z * z : 0, zb = z < 0 ? z * z : 0;
  o.in = 82 * zf + 122 * xo + 66 * yd + 100 * yu + 62 * xi + 95 * zb; o.out = 82 * zf + 48 * xo + 100 * yd + 48 * yu + 95 * xi + 70 * zb;
}
/** Furthest an arm goes behind the plane of the chest (sine), by how high it points (y of its direction). */
export const behind = (y: number): number => (y < -0.45 ? 0.87 : y < 0 ? 0.87 - ((y + 0.45) / 0.45) * 0.17 : 0.7 - y * 0.5);
/** Furthest it goes across the chest, or behind the back, past the middle (sine). */
export const across = (z: number): number => 0.3 + 0.44 * smooth(-0.1, 0.45, z);

/** How far the thigh goes, degrees, when it points along (x, y, z) in the frame of the pelvis (x away from the middle) with the knee bent by `knee`. */
export interface HipRoom { up: number; back: number; out: number; across: number; in: number; turnOut: number }
export function hipRange(x: number, y: number, z: number, knee: number, o: HipRoom): HipRoom {
  const h = RANGE.hip, bent = smooth(15, 70, Math.atan2(z, Math.max(0.05, -y)) * R2D), kn = smooth(10, 80, knee), side = smooth(0.35, 0.95, Math.abs(x) / Math.max(1e-3, Math.hypot(x, z))), most = h.straight + (h.flex - h.straight) * kn;
  o.up = most + (86 - most) * side; o.back = h.ext; o.out = h.out + (h.outBent - h.out) * bent; o.across = h.across + (h.acrossBent - h.across) * bent; o.in = h.in; o.turnOut = h.turnOut + (h.turnOutBent - h.turnOut) * bent; return o;
}
/** Degrees squared a joint is past its soft stop, which begins SOFT degrees before the hard one. */
const SOFT = 7, past = (v: number, most: number): number => { const q = v - most + SOFT; return q > 0 ? q * q : 0; };
const asin = (v: number): number => Math.asin(clampN(v, -1, 1)) * R2D;
/** What it would cost a shoulder to have the upper arm along d with the forearm bending towards f, both in the frame of the chest. 0 inside the soft stops. */
export function armCost(d: Vec, f: Vec, e: number, more = 0): number {
  const x = d[0] * e, y = d[1], z = d[2]; rollRange(x, y, z, RR); armZero(G, d, e); cross(H, G, f); const roll = Math.atan2(dot(H, d), dot(G, f)) * R2D * e;
  return past(asin(-z), asin(behind(y)) + 6 * more) + past(asin(-x), asin(across(z)) + 6 * more) + (roll > 0 ? past(roll, RR.in + 10 * more) : past(-roll, RR.out + 10 * more));
}
const HR: HipRoom = { up: 0, back: 0, out: 0, across: 0, in: 0, turnOut: 0 };
/** The same for a hip: thigh along d, shin folding towards f, in the frame of the pelvis. */
export function legCost(d: Vec, f: Vec, e: number, knee: number, more = 0): number {
  const x = d[0] * e, m = RANGE.hip.more * more; hipRange(x, d[1], d[2], knee, HR); vset(T, 0, -1, 0); qarc(QC, T, d); vset(G, 0, 0, -1); qrot(G, QC, G); cross(H, G, f); const roll = Math.atan2(dot(H, d), dot(G, f)) * R2D * e, out = asin(x);
  return past(Math.acos(clampN(-d[1], -1, 1)) * R2D, HR.up + m) + past(asin(-d[2]), HR.back + m) + (out > 0 ? past(out, HR.out + m) : past(-out, HR.across + m)) + (roll > 0 ? past(roll, HR.in + m) : past(-roll, HR.turnOut + m));
}
/** The last word: free up to SOFT degrees before a stop, then ever slower towards it, never past it. Degrees. */
export const stop = (v: number, lo: number, hi: number): number => (v > hi - SOFT ? hi - SOFT + SOFT * Math.tanh((v - hi + SOFT) / SOFT) : v < lo + SOFT ? lo + SOFT - SOFT * Math.tanh((lo + SOFT - v) / SOFT) : v);
/** Roll of a limb in its socket, radians, inward positive, and the direction its elbow or knee folds to at a given roll. A number that never passes half a turn: turning by it goes the way a joint can go. */
const zeroOf = (arm: boolean, d: Vec, e: number): void => { if (arm) { armZero(G, d, e); return; } vset(T, 0, -1, 0); qarc(QC, T, d); vset(G, 0, 0, -1); qrot(G, QC, G); };
export function rollOf(arm: boolean, d: Vec, f: Vec, e: number): number { zeroOf(arm, d, e); cross(H, G, f); return Math.atan2(dot(H, d), dot(G, f)) * e; }
export function rolled(o: Vec, arm: boolean, d: Vec, roll: number, e: number): Vec { zeroOf(arm, d, e); cross(H, d, G); const c = Math.cos(roll), s = Math.sin(roll) * e; for (let q = 0; q < 3; q++) o[q] = G[q] * c + H[q] * s; return o; }
/**
 * A limb in its socket, brought inside what the socket allows: `d` where upper arm or thigh points, `f` where elbow or knee folds to, both in
 * the frame of chest or pelvis. True when something had to be changed. The bone goes the shortest way back, then it is unrolled.
 */
export function socket(arm: boolean, d: Vec, f: Vec, e: number, bend: number, more: number): boolean {
  let moved = false; const m = arm ? 6 * more : RANGE.hip.more * more, axis = (i: number, sign: number, most: number): void => { const a = asin(d[i] * sign), b = stop(a, -999, most); if (a - b < 0.01) return; moved = true; const was = Math.sqrt(Math.max(1e-9, 1 - d[i] * d[i])), s = Math.sin(b / R2D), k = Math.cos(b / R2D) / was; for (let q = 0; q < 3; q++) d[q] *= k; d[i] = s * sign; };
  for (let it = 0; it < 2; it++) {
    if (arm) { axis(2, -1, asin(behind(d[1])) + m); axis(0, -e, asin(across(d[2])) + m); }
    else { hipRange(d[0] * e, d[1], d[2], bend, HR); axis(1, 1, HR.up - 90 + m); axis(2, -1, HR.back + m); if (d[0] * e > 0) axis(0, e, HR.out + m); else axis(0, -e, HR.across + m); }
  }
  perp(f, d); if (arm) { rollRange(d[0] * e, d[1], d[2], RR); armZero(G, d, e); } else { hipRange(d[0] * e, d[1], d[2], bend, HR); RR.in = HR.in; RR.out = HR.turnOut; vset(T, 0, -1, 0); qarc(QC, T, d); vset(G, 0, 0, -1); qrot(G, QC, G); }
  cross(H, G, f); const n = arm ? 10 * more : m, r = Math.atan2(dot(H, d), dot(G, f)) * R2D * e, w = stop(r, -RR.out - n, RR.in + n); if (Math.abs(r - w) > 0.01) { moved = true; cross(H, d, G); const a = (w / R2D) * e; for (let q = 0; q < 3; q++) f[q] = G[q] * Math.cos(a) + H[q] * Math.sin(a); } return moved;
}
/**
 * The canvas comes before the roll of a socket. `from`: the roll that lies on it, `to`: the one the socket would like. As far from the one to the other
 * as the end of the limb stays above the canvas: it is `need` over the joint, in lengths of the lower bone, and `up` is the vertical in the frame of d.
 */
export function rollAbove(arm: boolean, d: Vec, from: number, to: number, e: number, bend: number, up: Vec, need: number): number {
  const c = Math.cos(bend) * dot(d, up), s = Math.sin(bend), high = (r: number): number => c + s * dot(rolled(H2, arm, d, r, e), up); if (high(to) >= need) return to; let best = to, top = high(to); for (let i = 1; i <= 12; i++) { const r = to + ((from - to) * i) / 12, h = high(r); if (h >= need) { const w = (need - top) / Math.max(1e-6, h - top); return best + (r - best) * clampN(w, 0, 1); } if (h > top) { top = h; best = r; } } return best;
}
const H2 = v3();
/** Into a range with stops that give a little first: untouched up to four fifths of the way, then slower and slower, never beyond. */
export const soften = (v: number, lo: number, hi: number): number => { const m = v < 0 ? -lo : hi, a = Math.abs(v), k = m * 0.8; return a <= k || m <= 0 ? (m <= 0 ? clampN(v, lo, hi) : v) : Math.sign(v) * (k + (m - k) * Math.tanh((a - k) / (m - k))); };
/** A ball joint of the spine or neck, as a bow vector (x forward, z towards his left; radians) and a turn. Bends fill an ellipse, and what is bent cannot turn as far. */
export function spineLimit(b: Vec, turn: number, R: { flex: number; ext: number; side: number; turn: number }, more: number): number {
  const f = (b[0] > 0 ? R.flex : R.ext) + more, w = (R.side + more), r = Math.hypot((b[0] * R2D) / f, (b[2] * R2D) / w); if (r > 0.8) { const q = (0.8 + 0.2 * Math.tanh((r - 0.8) / 0.2)) / r; b[0] *= q; b[2] *= q; }
  const t = (R.turn + more) * (1 - 0.2 * Math.min(1, r)) / R2D; return soften(turn, -t, t);
}

const RR = { in: 0, out: 0 };
/** Angles of every joint, degrees, into `o`. Shoulder raise, behind and across are given as angles too; what they may be depends on each other (bounds). */
export function read(S: BodySolver, an: Anatomy, o: Float64Array): Float64Array {
  const P = S.pose, W = P.W, R = S.rig, id = R.id, up = id.upper, hips = id.hips;
  const ball = (from: Quat, to: Quat, b: number): void => { qrel(Q, from, to); vset(D, 0, 1, 0); const tw = twistAngle(Q, D); qrot(G, Q, D); /* where "up" went: forward is a bow, sideways a bend */ const l = Math.hypot(G[0], G[2]), a = Math.atan2(l, G[1]), k = l > 1e-6 ? (a / l) * R2D : 0; o[b] = G[2] * k; o[b + 1] = G[0] * k; o[b + 2] = tw * R2D; };
  ball(W[up], W[id.head], J.NeckFlex); ball(W[hips], W[up], J.BackFlex);
  for (let s = 0; s < 2; s++) {
    const n = s ? 'R' : 'L', e = s ? -1 : 1, b = at(0, s), arm = R.arm[s], leg = R.leg[s], c = id['clav' + n], ua = W[id['uarmT' + n]], fo = S.fore[s], ha = W[arm.end];
    qrot(D, ua, arm.dUp); qrotInv(D, W[up], D); const x = D[0] * e; o[b + A.ArmUp] = Math.acos(clampN(-D[1], -1, 1)) * R2D; o[b + A.ArmBack] = Math.asin(clampN(-D[2], -1, 1)) * R2D; o[b + A.ArmAcross] = Math.asin(clampN(-x, -1, 1)) * R2D;
    qrot(F, ua, an.fold[s]); qrotInv(F, W[up], F); perp(F, D); armZero(G, D, e); cross(H, G, F); o[b + A.ArmRoll] = Math.atan2(dot(H, D), dot(G, F)) * R2D * e;
    // collarbone and shoulder blade in one: where the shoulder joint has gone, seen from the breastbone
    const r = R.rest, k = arm.root * 3, j = c * 3; vset(D, r[k] - r[j], r[k + 1] - r[j + 1], r[k + 2] - r[j + 2]); const y0 = Math.asin(D[1] / Math.hypot(D[0], D[1], D[2])), z0 = Math.atan2(D[2], D[0] * e); qrel(Q, W[up], W[c]); qrot(D, Q, D); norm(D); o[b + A.Blade] = (Math.asin(clampN(D[1], -1, 1)) - y0) * R2D; o[b + A.BladeFwd] = (Math.atan2(D[2], D[0] * e) - z0) * R2D;
    // elbow and knee: how the lower bone stands in the frame of the upper one, split into the hinge and what a hinge does not do
    hinge(o, b + A.Elbow, ua, fo, arm.fUp, arm.fLo, e);
    // hand on forearm: first how far the forearm is turned, then how the wrist is bent
    qrel(Q, fo, ha); let tw = twistAngle(Q, arm.dLo); tw = tw * e - an.thumb[s]; tw -= 2 * Math.PI * Math.round(tw / (2 * Math.PI)); o[b + A.Pron] = -tw * R2D;
    qrot(D, Q, an.hx[s]); const sx = dot(D, arm.dLo); qrot(D, Q, an.hy[s]); const sy = dot(D, arm.dLo); qrot(D, Q, an.hz[s]); const sz = dot(D, arm.dLo); o[b + A.Wrist] = Math.atan2(sy, sz) * R2D; o[b + A.WristSide] = -Math.asin(clampN(sx, -1, 1)) * R2D;
    // hip
    const th = W[leg.root], sh = W[leg.mid], ft = W[leg.end]; qrot(D, th, leg.dUp); qrotInv(D, W[hips], D); o[b + A.HipOut] = Math.asin(clampN(D[0] * e, -1, 1)) * R2D; o[b + A.HipUp] = Math.acos(clampN(-D[1], -1, 1)) * R2D; o[b + A.HipBack] = Math.asin(clampN(-D[2], -1, 1)) * R2D;
    qrot(F, th, an.hipFold[s]); qrotInv(F, W[hips], F); perp(F, D); vset(T, 0, -1, 0); qarc(QC, T, D); vset(G, 0, 0, -1); qrot(G, QC, G); cross(H, G, F); o[b + A.HipRoll] = Math.atan2(dot(H, D), dot(G, F)) * R2D * e;
    hinge(o, b + A.Knee, th, sh, leg.fUp, leg.fLo, e);
    // foot on shin: rest is standing. Toes up, sole in, toes in
    qrel(Q, sh, ft); vset(D, 0, 1, 0); const yaw = twistAngle(Q, D); qrot(G, Q, D); qaxis(QB, 0, 1, 0, -yaw); qrot(G, QB, G); /* the shin turns, and the ankle bends in the foot's own frame */ o[b + A.Ankle] = -Math.atan2(G[2], G[1]) * R2D; o[b + A.AnkleSide] = Math.asin(clampN(G[0], -1, 1)) * e * R2D; o[b + A.AnkleTurn] = -yaw * e * R2D;
  }
  return o;
}
/** Bend, sideways, twist of a hinge joint. */
function hinge(o: Float64Array, b: number, up: Quat, lo: Quat, fUp: Quat, fLo: Quat, e: number): void {
  qmul(QB, up, fUp); qmul(QC, lo, fLo); qrel(Q, QB, QC); // both frames: x along the hinge, z along the bone
  vset(D, 0, 0, 1); qrot(D, Q, D); o[b] = Math.atan2(-D[1], D[2]) * R2D; o[b + 1] = Math.asin(clampN(D[0], -1, 1)) * R2D * e; vset(F, 1, 0, 0); qrot(F, Q, F); o[b + 2] = Math.asin(clampN(F[1] * D[2] - F[2] * D[1], -1, 1)) * R2D * e;
}
/** Lowest and highest every channel may be right now, given the rest of the body. `forced`: 0 by himself, 1 somebody or something is bending him. */
export function bounds(v: Float64Array, forced: number, lo: Float64Array, hi: Float64Array): void {
  const N = RANGE.neck, B = RANGE.back, set = (c: number, a: number, b: number, more: number): void => { lo[c] = a - more * forced; hi[c] = b + more * forced; };
  set(J.NeckFlex, -N.ext, N.flex, N.more); set(J.NeckSide, -N.side, N.side, N.more); set(J.NeckTurn, -N.turn, N.turn, N.more); set(J.BackFlex, -B.ext, B.flex, B.more); set(J.BackSide, -B.side, B.side, B.more); set(J.BackTurn, -B.turn, B.turn, B.more);
  for (let s = 0; s < 2; s++) {
    const b = at(0, s), c = RANGE, up = v[b + A.ArmUp] / R2D, z = -Math.sin(v[b + A.ArmBack] / R2D), x = -Math.sin(v[b + A.ArmAcross] / R2D), y = -Math.cos(up); rollRange(x, y, z, RR);
    set(b + A.ArmUp, 0, 180, 0); set(b + A.ArmBack, -90, Math.asin(behind(y)) * R2D, 6); set(b + A.ArmAcross, -90, Math.asin(across(z)) * R2D, 6); set(b + A.ArmRoll, -RR.out, RR.in, 10);
    set(b + A.Blade, -c.blade.down, c.blade.up, c.blade.more); set(b + A.BladeFwd, -c.blade.back, c.blade.fwd, c.blade.more); set(b + A.Elbow, -c.elbow.ext, c.elbow.flex, c.elbow.more); set(b + A.ElbowSide, -4, 4, 2); set(b + A.ElbowTwist, -4, 4, 3); set(b + A.Pron, -c.forearm.out, c.forearm.in, c.forearm.more); set(b + A.Wrist, -c.wrist.ext, c.wrist.flex, c.wrist.more); set(b + A.WristSide, -c.wrist.ulnar, c.wrist.radial, c.wrist.more);
    const h = c.hip, knee = v[b + A.Knee], H0 = hipRange(Math.sin(v[b + A.HipOut] / R2D), -Math.cos(v[b + A.HipUp] / R2D), -Math.sin(v[b + A.HipBack] / R2D), knee, HR);
    set(b + A.HipUp, 0, H0.up, h.more); set(b + A.HipBack, -90, H0.back, h.more); set(b + A.HipOut, -H0.across, H0.out, h.more); set(b + A.HipRoll, -H0.turnOut, H0.in, h.more);
    set(b + A.Knee, -c.knee.ext, c.knee.flex, c.knee.more); set(b + A.KneeSide, -4, 4, 2); set(b + A.KneeTwist, -4, 4, 3); const a = c.ankle, soft = smooth(5, 50, knee); set(b + A.Ankle, -a.down, a.up + (a.upBent - a.up) * soft, a.more); set(b + A.AnkleSide, -a.ev, a.inv, a.more); const t = a.turn + (a.turnBent - a.turn) * soft; set(b + A.AnkleTurn, -t, t, a.more);
  }
}
