/**
 * OWNER: grappling. A blow thrown while two men hold each other. The striking limb leaves its grip, is cocked, lands on the other
 * man's body AS IT IS DRAWN this frame, and goes back to its grip, on one continuous path that swings round the shoulder or hip
 * and never through it. Elbow and knee blows are the same path: a hand or foot goal that leaves the joint itself on the target.
 */
import { ActionKind, Limb, StrikeId as S, Zone } from '../../../shared/ids';
import { STRIKES } from '../../../sim/combat/strikes';
import { type Quat, type Vec, clampN, cross, dot, len, mix, norm, perp, q4, qarc, qaxis, qexp, qlog, qmul, qrel, qrot, qrotInv, qslerp, sat, smooth, v3, vadd, vcopy, vlerp, vmad, vmul, vset, vsub } from '../../core/q';
import type { FView, FighterAnim } from '../fighter';
import { CURL, FL, L_QW, THUMB, lo } from '../goals';
import { R2D, socket } from '../anatomy';
import { ahead, between, handFromPalm } from '../pair';
import type { BodySolver, WorldCapsule } from '../solver';

type Tip = 'fist' | 'hammer' | 'elbow' | 'knee' | 'heel';
interface Blow {
  tip: Tip;
  /** Elbow or knee, in the striker's chest (hip) frame: x out to the side of the limb, y up his spine, z forward. */ pole: [number, number, number];
  /** Cocked: hand or foot from the shoulder or hip, same frame, in limb lengths. */ chamber: [number, number, number];
  /** Elbow and knee blows: which way the outer half of the limb points on landing. */ fold?: [number, number, number]; /** ...and how far it is folded back along the limb, 0.3 loosely, 0.75 heel to backside. */ bend?: number;
  /** The side of the target it lands on, same frame, weighed against the side that faces the shoulder. */ on?: [number, number, number];
  /** Comes down on the foot the simulation says, not on the thigh. */ foot?: boolean;
  palm?: 'in' | 'down' | 'up';
  /** Shoulders turned into it, radians; then how far the trunk drops onto it. */ turn: number; drop: number;
}
const B: Partial<Record<S, Blow>> = {
  [S.ClinchHook]: { tip: 'fist', on: [1.2, 0, -0.2], pole: [1, -0.1, -0.1], chamber: [0.42, -0.2, 0.3], palm: 'in', turn: 0.34, drop: 0 },
  [S.ClinchUppercut]: { tip: 'fist', on: [0.1, -1.6, -0.3], pole: [0.5, -0.9, -0.2], chamber: [0.18, -0.5, 0.22], palm: 'up', turn: 0.28, drop: -0.05 },
  [S.ClinchElbow]: { tip: 'elbow', on: [1, 0.2, -0.2], pole: [1, 0.12, -0.5], chamber: [0.34, 0.02, 0.32], fold: [-0.9, 0.05, 0.25], palm: 'down', turn: 0.4, drop: 0.04 },
  [S.ClinchKneeBody]: { tip: 'knee', pole: [0.15, 0.2, 1], chamber: [0.12, -0.78, -0.42], fold: [0.05, -0.75, -0.65], turn: -0.12, drop: -0.14 },
  [S.ClinchKneeHead]: { tip: 'knee', on: [0, -1, 0], pole: [0.1, 0.3, 1], chamber: [0.12, -0.78, -0.45], fold: [0.02, -0.85, -0.5], turn: -0.12, drop: -0.18 },
  [S.ClinchKneeThigh]: { tip: 'knee', pole: [0.3, 0, 1], chamber: [0.16, -0.84, -0.3], fold: [0.12, -0.85, -0.5], turn: -0.08, drop: 0 },
  [S.ClinchFootStomp]: { tip: 'heel', foot: true, on: [0, 2, 0], pole: [0.25, 0.1, 1], chamber: [0.14, -0.48, 0.38], turn: 0, drop: 0 },
  [S.GnpStraight]: { tip: 'fist', pole: [0.75, -0.35, -0.5], chamber: [0.3, 0.06, 0.2], palm: 'down', turn: 0.36, drop: 0.24 },
  [S.GnpHook]: { tip: 'fist', on: [1.1, 0.2, -0.1], pole: [1, 0.05, -0.2], chamber: [0.58, 0.06, 0.1], palm: 'in', turn: 0.36, drop: 0.2 },
  [S.GnpHammerfist]: { tip: 'hammer', on: [0.4, 0.5, 0], pole: [0.7, 0, -0.5], chamber: [0.22, 0.44, 0.34], palm: 'in', turn: 0.22, drop: 0.2 },
  [S.GnpElbow]: { tip: 'elbow', on: [0.7, 0.5, 0], pole: [1, 0.1, 0.1], chamber: [0.12, 0.02, 0.42], fold: [-0.85, 0.35, 0.3], palm: 'down', turn: 0.38, drop: 0.34 },
  [S.GnpBody]: { tip: 'fist', on: [1.1, 0.1, 0], pole: [1, -0.1, -0.35], chamber: [0.42, -0.2, 0.16], palm: 'in', turn: 0.26, drop: 0.08 },
  [S.GnpKneeBody]: { tip: 'knee', pole: [0.35, 0.3, 1], chamber: [0.4, -0.86, -0.12], fold: [0.35, -0.12, -0.9], bend: 0.55, turn: -0.06, drop: 0.04 },
  [S.GuardPunch]: { tip: 'fist', on: [0.4, 0, 0], pole: [0.8, -0.5, -0.2], chamber: [0.24, -0.2, 0.28], palm: 'down', turn: 0.2, drop: 0.08 },
  [S.GuardElbow]: { tip: 'elbow', on: [1, 0, -0.2], pole: [1, 0, 0.2], chamber: [0.12, -0.02, 0.42], fold: [-0.85, 0.2, 0.35], palm: 'down', turn: 0.32, drop: 0.12 },
  [S.Upkick]: { tip: 'heel', pole: [0.25, 0.7, 0.7], chamber: [0.14, 0.1, 0.5], turn: 0, drop: 0 },
};
export const BLOWS: Readonly<Partial<Record<S, Blow>>> = B;
/** Going out: from rest at half of the time there is, evenly faster until it lands. */ const flung = (tau: number, /** an elbow or a knee brings the rest of the limb with it, and that has to get there too */ fold: boolean, /** when it leaves, as a share of the time there is */ go = 0.54): number => { const x = sat((tau + go) / go); return fold ? x * x * (2.1 - 1.1 * x) : x * x * (1.15 - 0.15 * x); };
/** How far the trunk winds up the other way first, as a share of how far it turns into the blow. */ const WIND = 0.7;
/** Over somebody he straightens up for it, by this share of how far he is bent over him: a blow from up there has all of him in it. */ const POSTURE = 0.62; /** The way an elbow comes round that goes down at somebody: out and over, not along the canvas. */ const OVER = [0.9, 0.4, 0.4];
const RADIUS: Record<Tip, number> = { fist: 0.035, hammer: 0.045, elbow: 0.035, knee: 0.055, heel: 0.03 };
const W0 = v3(), VIA = v3(), A = v3(), C = v3(), D = v3(), N = v3(), T = v3(), H = v3(), K = v3(), U = v3(), F = v3(), W = v3(), W1 = v3(), W2 = v3(), X = v3(), Y = v3(), Q: Quat = q4();

/** From a to b as seen from `root`: the direction turns, the length changes; the straight line would pass the joint. Between two directions that are nearly opposite it goes by `via`, or it would pick another way round every frame. */
export function swing(o: Vec, a: Vec, b: Vec, root: Vec, u: number, via: Vec): Vec {
  vsub(X, a, root); vsub(Y, b, root); const la = norm(X), lb = norm(Y), c = Math.max(-1, Math.min(1, dot(X, Y))), th = Math.acos(c), l = la + (lb - la) * u, far = smooth(-0.7, -0.97, c); between(W0, X, Y, via, u);
  if (far < 1) { if (perp(Y, X) < 1e-4) { vset(Y, 0, -1, 0); perp(Y, X); } const cs = Math.cos(th * u), sn = Math.sin(th * u); for (let i = 0; i < 3; i++) W0[i] = (X[i] * cs + Y[i] * sn) * (1 - far) + W0[i] * far; norm(W0); }
  for (let i = 0; i < 3; i++) o[i] = root[i] + W0[i] * l; return o;
}
function tipOf(o: Vec, b: Blow, S0: BodySolver, s: number): Vec {
  const P = S0.pose, R = S0.rig; switch (b.tip) {
    case 'elbow': return vcopy(o, P.P[R.arm[s].mid]); case 'knee': return vcopy(o, P.P[R.leg[s].mid]);
    case 'heel': return P.point(o, R.leg[s].end, vset(X, 0, -R.ankleH, 0.02)); case 'hammer': return P.point(o, R.arm[s].end, R.palmPoint[s]); default: return P.point(o, R.arm[s].end, R.knuckle[s]);
  }
}
/** A place on the other man: a volume and how far along it. */
interface Spot { cap: string; u: number }
const PLACES: Record<number, Spot[]> = { [Zone.Head]: [{ cap: 'head', u: 0.5 }], [Zone.Body]: ['belly', 'chest', 'pelvis', 'shoulders'].flatMap((cap) => [0.1, 0.35, 0.65, 0.9].map((u) => ({ cap, u }))), [Zone.Legs]: ['thighL', 'thighR'].flatMap((cap) => [0.3, 0.45, 0.6, 0.75].map((u) => ({ cap, u }))) };
/** Skin at a place, on the side that faces the striker (and `side`, if the technique comes from one). */
/** The part of him that is aimed at, where it will be when their bodies have pushed each other out of the way: as they were pushed a moment ago. */
const AIM = { a: v3(), b: v3(), r: 0 }, OFF = v3();
function part(opp: BodySolver, at: Spot): typeof AIM { const c = opp.caps.by[at.cap], p = (opp.bare ? opp.moved : opp.pushed)[at.cap === 'head' || at.cap === 'neck' ? 0 : at.cap === 'pelvis' || at.cap === 'belly' || /thigh|shin|foot/.test(at.cap) ? 2 : 1]; for (let k = 0; k < 3; k++) { const d = p[k] - OFF[k]; AIM.a[k] = c.a[k] + d; AIM.b[k] = c.b[k] + d; } AIM.r = c.r; return AIM; }
function skinAt(o: Vec, opp: BodySolver, at: Spot, from: Vec, r: number, side?: Vec): Vec {
  const pick = part(opp, at); vlerp(o, pick.a, pick.b, at.u); vsub(N, from, o); norm(N); if (side) vadd(N, N, side); vsub(C, pick.b, pick.a); if (at.cap !== 'head') { norm(C); perp(N, C); } norm(N); return vmad(o, o, N, pick.r + r - 0.01);
}
/** An elbow is one upper arm away from its shoulder, no more and no less: of all the places on a head it lands on the one that is that far, on the side it comes from. Only a head that has none has to be leaned to, or away from. */
function around(o: Vec, opp: BodySolver, at: Spot, from: Vec, r: number, arm: number, /** the way he faces */ fore: Vec, /** of the limb that goes there */ thick: number, side?: Vec): Vec {
  const c = part(opp, at), R = c.r + r - 0.01; vlerp(o, c.a, c.b, at.u); vsub(C, o, from); const h = norm(C); vmul(N, C, -0.3); if (side) vadd(N, N, side); vadd(N, N, fore); if (perp(N, C) < 0.05) return skinAt(o, opp, at, from, r, side);
  // no further than where it touches him in passing: beyond that the arm itself would be in him, and he makes room for it instead
  const grown = c.r + thick, pass = Math.sqrt(Math.max(0.01, h * h - grown * grown)), a = Math.min(arm, pass), k = Math.max(-1, Math.min(1, (h * h + a * a - R * R) / (2 * Math.max(0.05, h) * a))), q = h > a + R ? 1 : h < a - R ? Math.min(0.9, h / a) : k, n = Math.sqrt(1 - q * q), far = Math.max(h - R, Math.min(a, h + R)); for (let i = 0; i < 3; i++) o[i] = from[i] + (C[i] * q + N[i] * n) * far; return o;
}
/** Fists go for the ribs or the near thigh. An elbow or a knee lands exactly one upper arm or thigh from its joint, so it goes for the place that is that far away. */
function choose(opp: BodySolver, zone: number, from: Vec, r: number, joint: number, /** nearer than this no fist can be thrown */ near: number, side?: Vec): Spot {
  let best = PLACES[zone][0], low = 9; for (const q of PLACES[zone]) { const d = len(vsub(A, skinAt(A, opp, q, from, r, side), from)), k = (joint ? Math.abs(d - joint) : d < near ? 2 * near - d : d) + (q.cap === 'pelvis' ? 0.05 : q.cap === 'shoulders' ? 0.12 : 0); if (k < low) { low = k; best = q; } } return best;
}
const FEET: Spot[] = ['footL', 'footR'].map((cap) => ({ cap, u: 0.55 }));
/** Whichever foot is under the point the simulation aims at, if he does not have to step across himself for it. */
const stepped = (opp: BodySolver, v: FView, across: (c: WorldCapsule) => number): Spot => { const far = (q: Spot): number => { const c = opp.caps.by[q.cap]; return Math.hypot((c.a[0] + c.b[0]) / 2 - v.tx, (c.a[2] + c.b[2]) / 2 - v.tz) + 1.5 * across(c); }; return far(FEET[0]) <= far(FEET[1]) ? FEET[0] : FEET[1]; };
/** Where a limb that has been hitting is on its way back from, in his chest or hip frame. */
interface Trail { /** how the trunk is turned for the socket of this limb, rotation vector in the world, and how it should be */ give: Vec; want: Vec; w: number; p: Vec; from: Vec; strike: number; t: number; /** too far off for an elbow */ far: boolean; /** when it leaves (flung) */ go: number; /** which way his trunk went for it and how far, as it landed */ way: Vec; went: number; /** where it is landing, in the world */ hit: Vec; /** 1: the forearm of an elbow lies across, 0: it stands up */ up: number; /** how far his trunk has gone along with it, metres */ lean: number; /** and how far the other man's body lets it */ room: number; at: Spot; /** the solver's memory of it at the end of last frame */ mem: { at: Vec; palm: Quat; known: boolean } }
const trail = (): Trail => ({ give: v3(), want: v3(), w: 0, p: v3(), from: v3(), strike: 0, t: 0, far: false, go: 0.54, way: v3(), went: 0, hit: v3(), up: 1, lean: 0, room: 9, at: PLACES[Zone.Head][0], mem: { at: v3(), palm: q4(), known: false } });
/** Fastest the trunk turns for that, radians a tick, and leans, metres a tick. */ const TWIST = 0.06, LEAN = 0.028;
/** How much of the way down he keeps for the next one. */ const KEEP = 0.42;
/** Fastest that foot goes, metres a tick, and farthest. */ const STEP = 0.03, STEPS = 0.3;
/** From this far off, in leg lengths over the canvas, he treads on a foot without one. */ const TREAD = 0.3;
/** Most the speed of that changes in a tick, metres. */ const RISE = 0.0042;
/** Height of hips from which a knee comes forward, metres. */ const KNEEL = 0.46;
const NONE = q4(), QN = q4();
const LD = v3(), SD = v3(), SF = v3(), SG = v3(), SW = v3(), KN = v3(), KX = v3(), QS: Quat = q4();
/**
 * What the socket of the hitting limb cannot do, the trunk does: how far the limb would have to be brought back (joints.ts would do that at the end, and take the
 * blow off its target), as a turn of the trunk in the world. `up`: where an elbow or a knee is going to point; else the limb as it has just been solved.
 */
function carry(o: Quat, S0: BodySolver, limb: number, base: Quat, up?: Vec): boolean {
  const s = limb & 1, arm = limb < FL, l = arm ? S0.rig.arm[s] : S0.rig.leg[s], P = S0.pose; vsub(SD, P.P[l.mid], P.P[l.root]); norm(SD); vsub(SG, P.P[l.end], P.P[l.mid]); norm(SG); const bend = Math.acos(Math.max(-1, Math.min(1, dot(SD, SG)))) * R2D; if (up) vcopy(SD, up); vcopy(SF, SG); if (perp(SF, SD) < 0.02) return false;
  qrotInv(SG, base, SD); qrotInv(SF, base, SF); vcopy(SW, SG); if (!socket(arm, SG, SF, s ? -1 : 1, bend, 1)) return false; if (dot(SG, SW) > 0.99999) return false; qrot(SG, base, SG); qarc(QS, SG, SD); o.set(QS); return true;
}
/** One man's blows. Remembers only where each limb really is, so that a combination starts from there and not from the grip. */
export class Blows {
  private readonly tr = [trail(), trail(), trail(), trail()];
  /**
   * Who hits downwards stays down there between two blows: he lifts himself as far as the next one needs, not all the way back to where the hold has him, or his trunk would go up and
   * down three times a second. Which way his hips and chest had gone for the last one, and how much of it he still keeps.
   */
  /** How far his hips have come up for a knee, metres, and how fast. */ private risen = 0; private risenV = 0; private readonly lowP = v3(); private readonly lowQ: Quat = q4(); private low = 0; private readonly p0 = v3(); private readonly q0: Quat = q4();
  private stoop(f: FighterAnim, floor: boolean, dt: number, hits: boolean, clear: () => void): boolean {
    const g = f.g; vcopy(this.p0, g.pelvis); this.q0.set(g.chestQ); this.low *= Math.exp(-dt / (!floor ? 0.08 : hits ? 1.2 : 0.3)); if (this.low < 0.01) { this.low = 0; this.lowP.fill(0); this.lowQ.set(NONE); return false; }
    const w = smooth(0, 1, this.low); vmad(g.pelvis, g.pelvis, this.lowP, w); qslerp(Q, NONE, this.lowQ, w); qmul(g.chestQ, Q, g.chestQ); f.solver.trunk(g); clear(); return true;
  }
  /** Down at him now: this is what he keeps some of. */
  private stays(f: FighterAnim, c: number): void {
    const g = f.g; if (c < 0.4) return; const k = 0.22 * c; for (let i = 0; i < 3; i++) this.lowP[i] += (KEEP * (g.pelvis[i] - this.p0[i]) - this.lowP[i]) * k; QN.set(this.q0); for (let i = 0; i < 3; i++) QN[i] *= -1; qmul(QS, g.chestQ, QN); if (QS[3] < 0) for (let i = 0; i < 4; i++) QS[i] *= -1; qslerp(QN, NONE, QS, KEEP); qslerp(QS, this.lowQ, QN, k); this.lowQ.set(QS); this.low = Math.min(1, this.low + 0.12);
  }
  /** What a blow has done to hips and trunk is not undone at a stroke when the next one begins or none does: he comes back, or goes on from there, over a quarter of a second. */
  private readonly b1 = v3(); private readonly bh: Quat = q4(); private readonly bc: Quat = q4(); private readonly gone = v3(); private readonly goneH: Quat = q4(); private readonly goneC: Quat = q4(); private readonly from = v3(); private readonly fromH: Quat = q4(); private readonly fromC: Quat = q4(); private left = 9; private did = 0; private didT = 0;
  private carryOn(f: FighterAnim, id: number, t: number, dt: number, clear: () => void): boolean {
    const g = f.g; vcopy(this.b1, g.pelvis); this.bh.set(g.pelvisQ); this.bc.set(g.chestQ); if (this.did && (id !== this.did || t < this.didT - 0.5)) { vcopy(this.from, this.gone); this.fromH.set(this.goneH); this.fromC.set(this.goneC); this.left = 0; } this.did = id; this.didT = t; this.left += dt; const w = 1 - smooth(0, 0.3, this.left); if (w <= 0) return false;
    vmad(g.pelvis, g.pelvis, this.from, w); qslerp(Q, NONE, this.fromH, w); qmul(g.pelvisQ, Q, g.pelvisQ); qslerp(Q, NONE, this.fromC, w); qmul(g.chestQ, Q, g.chestQ); f.solver.trunk(g); clear(); return true;
  }
  private hasDone(f: FighterAnim): void { const g = f.g; vsub(this.gone, g.pelvis, this.b1); for (const [o, a, b] of [[this.goneH, g.pelvisQ, this.bh], [this.goneC, g.chestQ, this.bc]] as const) { QN.set(b); for (let i = 0; i < 3; i++) QN[i] *= -1; qmul(o, a, QN); if (o[3] < 0) for (let i = 0; i < 4; i++) o[i] *= -1; } }
  /** The small step of the standing foot that brings him near enough to tread on the other man's: which foot, and how far (metres on the canvas); the footwork takes it. His hips go with it. */ readonly stride = { foot: 0, x: 0, z: 0 }; private readonly hips1 = v3();
  private along(f: FighterAnim, clear: () => void): boolean {
    const h = this.hips1; vset(X, this.stride.x - h[0], 0, this.stride.z - h[2]); const l = len(X); if (l > STEP) vmul(X, X, STEP / l); vadd(h, h, X); if (Math.hypot(h[0], h[2]) < 1e-4) return false; const g = f.g; vadd(g.pelvis, g.pelvis, h); /* his chest is against the other man: hips go in under it */ vset(A, 0, 1, 0); qrot(A, g.chestQ, A); vcopy(D, h); const w = norm(D); cross(C, A, D); if (norm(C) > 0.2) { qaxis(Q, C[0], C[1], C[2], -w / 0.9); qmul(g.chestQ, Q, g.chestQ); } f.solver.trunk(g); clear(); return true;
  }
  forget(): void { this.hips1.fill(0); this.stride.x = this.stride.z = 0; this.left = 9; this.did = 0; this.low = 0; this.lowP.fill(0); this.lowQ.set(NONE); for (const t of this.tr) { t.w = 0; t.strike = 0; t.lean = 0; t.give.fill(0); t.mem.known = false; } }
  private keep(f: FighterAnim): void { for (let l = 0; l < 4; l++) if (this.tr[l].w > 0) f.solver.remember(l, this.tr[l].mem); }
  /** Limbs that are not (or no longer) hitting go home by the same road, over a fifth of a second. Before the pair is solved. */
  private home(f: FighterAnim, dt: number, except: number): boolean {
    let any = false; const P = f.solver.pose, R = f.rig; for (let l = 0; l < 4; l++) { const t = this.tr[l]; if (l === except || t.w <= 0) continue; t.strike = 0; t.lean = 0; t.w = Math.max(0, t.w - dt * 5); if (t.w <= 0) { t.mem.known = false; t.give.fill(0); t.want.fill(0); continue; } any = true; f.solver.recall(l, t.mem); const root = P.P[l < 2 ? R.arm[l].root : R.leg[l - 2].root], g = f.g; vadd(X, qrot(X, l < 2 ? g.chestQ : g.pelvisQ, t.p), root); vcopy(C, X); swing(g.pos[l], vcopy(H, g.pos[l]), C, root, smooth(0, 1, t.w), ahead(VIA, l, l < 2 ? g.chestQ : g.pelvisQ)); if (l > 1 && g.pos[l][1] < 0.07) g.pos[l][1] = 0.07; }
    return any;
  }
  /** The limb that hits, and those on their way home, find their own way. On the canvas the others stay where the movement has them (mat.ts), however the trunk turns. */
  private limbs(f: FighterAnim, opp: BodySolver, limb: number): void {
    const S = f.solver, g = f.g; if (!f.laid) { S.limbs(g, opp.caps); return; } S.caps.update();
    for (let l = 0; l < 4; l++) { if (l === limb || this.tr[l].w > 0) { if (l < 2) S.arm(g, l, opp.caps); else S.leg(g, l - 2, opp.caps); } else if (l > 1) S.hang(l - 2, g.pos[l], g.q[l], g.pole[l]); else { qrot(X, g.q[l], S.rig.palmPoint[l]); vsub(X, g.pos[l], X); vcopy(Y, X); S.hangArm(l, Y, NONE, g.pole[l]); qrel(QS, S.fore[l], g.q[l]); QN.set(QS); S.hangArm(l, Y, QN, g.pole[l]); } } S.caps.update();
  }
/** Puts the blow on top of the pair pose that is already in f.g and on f.solver. Returns false when nothing is being thrown. */
play(f: FighterAnim, v: FView, opp: BodySolver, floor: boolean, dt: number, /** takes his trunk back out of the other man */ clear: () => void, /** 0..1: what a leg has left for a blow while both go down or get up: he needs it to stand on */ legs = 1): boolean {
  const a = v.s.action; let b = a.kind === ActionKind.Strike ? B[a.strike as S] : undefined; let stepping = false; const stooped = this.stoop(f, floor, dt, !!b, clear), bowed = this.carryOn(f, b ? a.strike : 0, v.t, dt, clear) || stooped; if (!b || STRIKES[a.strike].limb < Limb.LeadLeg) this.risen = this.risenV = 0; if (!b || !b.foot) { this.stride.x = this.stride.z = 0; stepping = this.along(f, clear); } if (!b) { if (this.home(f, dt, -1) || bowed || stepping) { this.limbs(f, opp, -1); this.keep(f); } return false; }
  const d = STRIKES[a.strike], leg = d.limb >= Limb.LeadLeg, lead = v.s.stance === 0 ? 0 : 1, s = d.limb === Limb.RearHand || d.limb === Limb.RearLeg ? 1 - lead : lead, e = s ? -1 : 1, limb = leg ? FL + s : s, g = f.g, S0 = f.solver, P = S0.pose, R = f.rig, l = leg ? R.leg[s] : R.arm[s], L = l.a + l.b;
  const onTop = a.strike !== S.GuardElbow;
  const onBack = b.tip === 'heel' && !b.foot; // he kicks up from under him: knee to the chest, out, and folded to the chest again before the foot goes anywhere
  const tau = v.t < a.startup ? -1 + v.t / a.startup : v.t < a.startup + a.active ? 0 : sat((v.t - a.startup - a.active) / Math.max(1, a.recovery));
  const able = leg ? legs : 1, since = sat((v.t - a.startup - 0.5) / Math.max(1, a.active + a.recovery)) /* contact .. free */, cock = able * (b.foot ? smooth(-0.75, -0.25, tau) : smooth(-1, -0.42, tau)) * (1 - (onBack ? smooth(0.14, 0.62, since) : smooth(0.3, 1, tau))), back = 1 - smooth(-0.03, onBack ? 0.34 : leg ? 0.62 : 0.46, since) * (since > 0 ? 1 : 0), /* it is still getting faster when it lands, and it is brought back at once */ c = able * (tau < 0 ? flung(tau, !!b.fold, this.tr[limb].strike === a.strike && v.t >= this.tr[limb].t - 0.5 ? this.tr[limb].go : 0.54) : 1) * back, /* the trunk is on its way before the arm has left, and has nearly done its part when that lands */ b0 = able * smooth(-0.72, 0.06, tau) * back, up = g.chestQ, base = leg ? g.pelvisQ : g.chestQ;
  vcopy(OFF, S0.pushed[leg ? 2 : 1]);
  // trunk: wound the other way first, then turned and dropped onto the blow
  const root = P.P[l.root], from = v3(), place = (o: Vec, q: readonly number[]): Vec => { vset(o, e * q[0], q[1], q[2]); return qrot(o, base, o); }; if (b.on) place(from, b.on); const side = b.on ? from : undefined, tr = this.tr[limb], fresh = tr.strike !== a.strike || v.t < tr.t - 0.5;
  if (fresh || leg && floor && !b.foot && tau < -0.5 /* his hips are still on their way up: from there something else is a thigh away */) tr.at = b.foot ? stepped(opp, v, (c) => { for (let i = 0; i < 3; i++) X[i] = (c.a[i] + c.b[i]) / 2 - P.P[0][i]; qrotInv(X, g.pelvisQ, X); return Math.max(0, 0.02 - e * X[0]) + 0.5 * Math.max(0, X[2] - 0.6 * L) /* nor reach for the far one */; }) : choose(opp, d.zone, root, RADIUS[b.tip], b.fold ? l.a : 0, leg ? 0 : L * 0.6, side); // picked as it starts and kept, or the blow would wander over him
  if (fresh) tr.far = b.tip === 'elbow' && !!b.fold && len(vsub(X, skinAt(X, opp, tr.at, root, 0.035, side), root)) > l.a + (!floor || root[1] > T[1] + 0.15 ? 0.27 : 0.2) * R.k; if (tr.far) b = B[!floor ? S.ClinchHook : onTop ? S.GnpHammerfist : S.GuardPunch]!; // a head an arm's length off (over a man on hands and knees) is not to be had with the elbow: he would have to lie down for it. The bottom of the fist gets there, and from under him the knuckles do
  if (fresh) tr.go = 0.54; if (fresh && !leg) { place(X, b.chamber); norm(X); skinAt(Y, opp, tr.at, root, 0.035, side); vsub(Y, Y, root); norm(Y); tr.go = 0.54 * (1 + 0.8 * smooth(1.9, 2.6, Math.acos(clampN(dot(X, Y), -1, 1)))); } /* what has a long way round leaves sooner, it does not go twice as fast */
  const thick = S0.caps.by[`${leg ? 'thigh' : 'uarm'}${s ? 'R' : 'L'}`].r; const ahead0 = v3(); place(ahead0, [0, 0.1, 0.8]); const elbow = b.tip === 'elbow' && tr.at.cap === 'head', landed = v.t > a.startup + 0.5 && !fresh, spot = (): Vec => (landed ? vcopy(T, tr.hit) /* it comes back from where it has hit: it does not go on after a head that is on its way, nor fold up under one that comes down */ : vcopy(tr.hit, place1())), place1 = (): Vec => {
    if (elbow) return around(T, opp, tr.at, root, RADIUS[b.tip], l.a, ahead0, thick, side); skinAt(T, opp, tr.at, root, RADIUS[b.tip], side); if (leg || tr.at.cap !== 'head') return T;
    const far = len(vsub(C, T, root)), least = L * 0.58, r = far - least, arm = least + (r + Math.sqrt(r * r + 0.0036)) / 2; return r > 0.12 ? T : around(T, opp, tr.at, root, RADIUS[b.tip], arm, ahead0, 0, side); // a head at his own shoulder is hit round the side: a fist cannot be thrown at what is nearer than a bent arm
  }; spot();
  if (b.foot) { // the foot he treads on is a step away: he takes that with the other one first, and hips and chest come along
    vsub(D, T, root); D[1] = 0; const l = norm(D), w = this.stride; if (tau < -0.25) { if (!f.feet.f[s].down) f.feet.quick(s, 0.03, dt); /* that one down first, if it was on its way somewhere */ const more = Math.min(STEPS, Math.max(0, l - TREAD * L)); if (Math.hypot(w.x, w.z) < 0.03 && more > 0.04 && f.feet.step(1 - s, D[0] * more, D[2] * more, 0.1)) { w.foot = 1 - s; w.x = D[0] * more; w.z = D[2] * more; } } if (tau > 0.12) w.x = w.z = 0; this.along(f, clear); spot();
  }
  vsub(D, T, root); norm(D);
  if (leg && floor && b.fold && (cock > 0 || this.risen > 0)) { // flat on his belly no knee comes forward: his hips go up behind him first, his chest stays where it leans
    vset(A, 0, 1, 0); qrot(A, g.pelvisQ, A); vset(C, 0, 0, 1); qrot(C, g.pelvisQ, C); const want = Math.max(0, KNEEL * R.k - g.pelvis[1]) * smooth(0.2, 0.7, dot(D, A)) * smooth(0, -0.4, C[1]) * smooth(0, 0.8, cock), rise = (this.risen += (this.risenV += Math.max(-RISE, Math.min(RISE, Math.max(-6 * RISE, Math.min(6 * RISE, (want - this.risen) * 0.25)) - this.risenV)))); /* hips are heavy: they come up over a quarter of a second */
    if (rise > 0.004) { g.pelvis[1] += rise; vset(C, 0, 1, 0); cross(C, C, A); if (norm(C) > 0.2) { qaxis(Q, C[0], C[1], C[2], Math.atan2(rise, 0.5 * R.k)); qmul(g.chestQ, Q, g.chestQ); qaxis(Q, C[0], C[1], C[2], 0.6 * Math.atan2(rise, 0.5 * R.k)); qmul(g.pelvisQ, Q, g.pelvisQ); } S0.trunk(g); spot(); vsub(D, T, root); norm(D); } }
  vset(A, 0, 1, 0); qrot(A, up, A); qaxis(Q, A[0], A[1], A[2], -e * (b.turn * b0 - WIND * b.turn * cock * (1 - b0))); qmul(g.chestQ, Q, g.chestQ);
  cross(A, vset(C, 0, 1, 0), D); if (!floor || Math.abs(D[1]) > 0.97) { vset(A, 1, 0, 0); qrot(A, g.chestQ, A); } if (norm(A) > 0.1) { qaxis(Q, A[0], A[1], A[2], b.drop * b0 * (1 - 0.6 * this.low) - 0.1 * cock * (1 - b0) * (b.drop > 0 ? 1 : 0)); qmul(g.chestQ, Q, g.chestQ); }
  if (floor && !leg && b.drop > 0.1 && D[1] < -0.35) { const up1 = cock * (1 - b0) * (1 - 0.35 * this.low), k = R.k; g.pelvis[1] += (0.07 * up1 - 0.02 * b0) * k; vset(A, 0, 1, 0); qrot(A, g.chestQ, A); vset(C, 0, 1, 0); cross(C, A, C); const low = Math.asin(Math.min(1, norm(C))); if (low > 0.05) { qaxis(Q, C[0], C[1], C[2], Math.min(0.62, POSTURE * low) * up1); qmul(g.chestQ, Q, g.chestQ); } } // up off him to load it, then all of that down again behind the fist
  if (!floor) { // on their feet it comes from the floor all the same: he sinks and turns away, then hips and legs go in behind it
    const w = cock * (1 - b0), k = R.k, y = -e * (leg ? -0.12 : 0.55 * b.turn) * (b0 - 0.8 * w), rise = b.palm === 'up' || leg ? 1 : 0.4; qaxis(Q, 0, 1, 0, y); qmul(g.pelvisQ, Q, g.pelvisQ); vset(A, D[0], 0, D[2]); norm(A); vmad(g.pelvis, g.pelvis, A, ((leg ? 0.075 : 0.045) * b0 - (leg ? 0.05 : 0.02) * w) * k); g.pelvis[1] += (0.028 * rise * b0 - (b.foot ? 0 : 0.02 + 0.035 * rise) * w) * k; }
  const onto = floor && !leg && D[1] < -0.2; // he is over him: the whole of him goes down behind it
  S0.trunk(g); clear(); this.home(f, dt, limb); const local = (o: Vec, p: Vec): void => { vsub(o, p, root); qrotInv(o, base, vcopy(X, o)); };
  if (fresh) { if (tr.w > 0) vcopy(tr.from, tr.p); else local(tr.from, g.pos[limb]); } tr.strike = a.strike; tr.t = v.t;
  if (tau < 0) { qrot(H, base, tr.from); vadd(H, H, root); } else vcopy(H, g.pos[limb]); vcopy(K, g.pole[limb]); const keep = 1 - cock;
  g.d[lo(limb) + L_QW] *= keep; if (!leg) { g.d[CURL + s] = mix(g.d[CURL + s], 1, cock); g.d[THUMB + s] = mix(g.d[THUMB + s], 1, cock); }
  if (!fresh || tr.w > 0) S0.recall(limb, tr.mem); else if (f.laid) { S0.kneeOf(KN, KX, limb); vcopy(tr.mem.at, KN); if (!leg) tr.mem.palm.set(P.W[l.end]); tr.mem.known = true; S0.recall(limb, tr.mem); } /* he starts from where the movement had the limb */ if (fresh) tr.room = 9; let lean = 0, tilt = 0, room = tr.room + 0.004; const end = P.P[l.end], hand = v3(), eased = v3(); let ease = false; { // the trunk is heavy: it goes round behind the blow by a few degrees a tick
    const m = tr.give, w = tr.want; if (fresh) w.fill(0); let l = 0; for (let i = 0; i < 3; i++) { X[i] = w[i] - m[i]; l += X[i] * X[i]; } l = Math.sqrt(l); const k = l > TWIST ? TWIST / l : 1; for (let i = 0; i < 3; i++) m[i] += X[i] * k; if (len(m) > 1e-3) { qexp(Q, m); if (leg) qmul(g.pelvisQ, Q, g.pelvisQ); qmul(g.chestQ, Q, g.chestQ); S0.trunk(g); clear(); } }
  const high0 = g.pelvis[1]; let now = tr.up; for (let it = 0, last = c > 0.02 ? 5 : 1; it <= last; it++) {
    spot(); vsub(D, T, root); const far = norm(D); if (landed) vcopy(LD, tr.way); else vcopy(LD, D);
    // what cannot be reached with the limb is reached with the body
    const span = b.tip === 'elbow' || b.tip === 'knee' ? l.a : L * 0.97 + (leg ? 0 : 0.08 * R.k), least = b.fold ? span : L * 0.52, near = Math.max(-0.24 - lean, Math.min((b.fold ? (leg || onto ? 0.62 : 0.4) : onto ? 0.64 : onBack ? 0.52 : leg ? 0.4 : 0.28) - lean, far > span ? far - span : far < least ? far - least : 0)); // too close to hit is made room for
    { const most = leg ? (floor ? 0.07 : 0.045) : onto ? 1.5 * LEAN : LEAN, m = Math.max(tr.lean - most - lean, Math.min(tr.lean + most - lean, room - lean, landed ? tr.went * back - lean /* he comes back the way he went, wherever that head is now */ : near * b0 * (leg && !floor ? 1 : 0.8))); if (Math.abs(m) > 0.003) { lean += m; { const y = g.pelvis[1]; vmad(g.pelvis, g.pelvis, LD, m * (leg ? 1 : 0.5)); if (b.foot) g.pelvis[1] = Math.max(Math.min(y, Math.max(high0 - 0.12, Math.min(high0 - 0.02, 0.7 * R.k))), y + (g.pelvis[1] - y) * 0.7); /* he treads, he does not kneel */ if (floor && !leg && LD[1] > 0) g.pelvis[1] = y + (g.pelvis[1] - y) * 0.1; } /* who lies under the other sits up to hit him: his backside stays on the canvas */ if (floor && g.pelvis[1] < 0.12) g.pelvis[1] = 0.12; if (!leg) { vset(A, 0, 1, 0); qrot(A, g.chestQ, A); cross(C, A, LD); const off = norm(C); if (off > 0.15) { const most = floor && LD[1] > 0.3 ? 0.7 : onto ? 0.8 : 0.42, w = smooth(0.15, 0.5, off) /* leaning already the way it goes there is no more to lean, and no edge to it either */ * Math.max(-0.12 - tilt, Math.min(most - tilt, m * (most > 0.5 ? 2.4 : 1.6))); tilt += w; qaxis(Q, C[0], C[1], C[2], w); qmul(g.chestQ, Q, g.chestQ); } } else if (!floor) { /* a knee in a hold is hips that go in under a chest that stays: his heads and shoulders are against the other man's already */ vset(A, 0, 1, 0); qrot(A, g.chestQ, A); cross(C, A, LD); if (norm(C) > 0.2) { const w = Math.max((b.foot ? -0.35 : -0.6) - tilt, Math.min(0.12 - tilt, -m / (0.5 * R.k))); tilt += w; qaxis(Q, C[0], C[1], C[2], w); qmul(g.chestQ, Q, g.chestQ); } } else if (!floor) { /* a knee in a hold is hips that go in under a chest that stays: his heads and shoulders are against the other man's already */ vset(A, 0, 1, 0); qrot(A, g.chestQ, A); cross(C, A, LD); if (norm(C) > 0.2) { const w = Math.max((b.foot ? -0.35 : -0.6) - tilt, Math.min(0.12 - tilt, -m / (0.5 * R.k))); tilt += w; qaxis(Q, C[0], C[1], C[2], w); qmul(g.chestQ, Q, g.chestQ); } } S0.trunk(g); vcopy(X, g.pelvis); clear(); /* where the other man's body stops him he has got no further: leaning on in the books, he would be in him and out again every other tick */ const back = ((g.pelvis[0] - X[0]) * LD[0] + (g.pelvis[1] - X[1]) * LD[1] + (g.pelvis[2] - X[2]) * LD[2]) * (leg ? 1 : 2); if (lean > 0 && back < -0.001) room = lean = Math.max(0, lean + back); else if (lean < 0 && back > 0) lean = Math.min(0, lean + back); vsub(D, T, root); norm(D); } }
    // where hand or foot must be so that the striking surface is there
    if (b.fold) { place(F, b.fold); if (!leg) { qrotInv(Y, base, D); vset(X, -e * (Y[2] + 0.6), b.fold[1] * 0.4, e * Y[0] + 0.6) /* and for an arm that points straight up there is an answer too, or it would change sides as it lands */; qrot(F, base, X); if (elbow) { const h = opp.caps.by.head; for (let i = 0; i < 3; i++) N[i] = T[i] - h.a[i] + (h.a[i] - h.b[i]) * 0.5; norm(N); const w0 = smooth(0.25, 0.7, -dot(N, D)), w = landed ? tr.up : fresh ? w0 : clampN(w0, tr.up - 0.07, tr.up + 0.07); now = w; norm(F); /* it stands up or it lies across: it does not flip from the one to the other as it lands */ vset(X, 0, 0.8, 0); qrot(X, base, X); for (let i = 0; i < 3; i++) F[i] = F[i] * w + (X[i] + 0.6 * N[i]) * (1 - w); } } /* a forearm folds in front of him: across his chest when the elbow points ahead, ahead when it points out to the side; past a head that it hits from the side it stands up, or it would lie in it */ if (leg && !floor) { place(X, [e, 0, 0]); cross(Y, X, D); place(F, [b.fold[0], 0, 0]); vadd(F, F, Y); } /* a shin folds under its thigh, whichever way that points */ if (leg && floor) { const high = smooth(0.2, 0.42, root[1]); place(F, [1 - 0.75 * high, 0, 0]); F[1] = -high; } /* on the canvas the shin hangs to the mat from high hips and lies out flat from low ones */ norm(F); perp(F, D); norm(F); vmad(A, root, D, l.a); const bend = b.bend ?? (leg ? 0.3 : 0.55);
      if (leg && floor) { // a shin that has no room under the knee lies out to the side: hung into the canvas it would lift the knee off its target
        const q = l.b * Math.sqrt(1 - bend * bend), least = (0.075 - A[1] + l.b * bend * D[1]) / q; vset(N, 0, -1, 0); if (F[1] < least && perp(N, D) > 0.1) { norm(N); const cs = clampN(least / N[1], -1, 1); cross(X, N, D); norm(X); place(Y, [1, 0, -0.3]); const sn = Math.sqrt(1 - cs * cs) * (dot(X, F) * 2 + dot(X, Y) >= 0 ? 1 : -1); for (let i = 0; i < 3; i++) F[i] = N[i] * cs + X[i] * sn; } }
      vmad(A, A, D, -l.b * bend); vmad(A, A, F, l.b * Math.sqrt(1 - bend * bend)); vcopy(U, D); if (leg) vset(hand, 0, 0, 0); else { P.point(hand, l.end, R.palmPoint[s]); vsub(hand, hand, end); } vadd(A, A, hand); }
    else { tipOf(C, b, S0, s); if (leg) vsub(hand, end, C); else { P.point(hand, l.end, R.palmPoint[s]); vsub(hand, hand, C); } vcopy(A, T); vadd(A, A, hand); place(U, b.pole); norm(U); }
    if (leg && b.fold && A[1] < 0.07) A[1] = 0.07;
    place(C, b.chamber); vmul(C, C, L); vadd(C, C, root); if (leg && C[1] < 0.08) C[1] = 0.08;
    // from the grip to the chamber by way of the space in front of him, wherever the grip was
    place(W, leg ? [0.25, -0.8, 0.3] : [0.3, -0.3, 0.5]); vmul(W, W, L); vadd(W, W, root); ahead(VIA, limb, base); swing(W1, H, W, root, cock, VIA); swing(W2, W, C, root, cock, VIA); swing(C, W1, W2, root, cock, VIA); swing(g.pos[limb], C, A, root, c, VIA);
    place(F, b.pole); norm(F); vlerp(g.pole[limb], K, F, cock); norm(g.pole[limb]); if (ease) vcopy(U, eased); place(Y, leg ? [0.3, 0.1, 1] : b.fold && onto ? OVER : [0.45, -0.6, 0.66]); vcopy(X, g.pole[limb]); norm(U); between(g.pole[limb], X, U, Y, c); // never through nothing: from out behind him to across his chest an elbow goes round by the front
    if (!leg && b.palm) { place(F, b.palm === 'in' ? [-1, 0, 0] : b.palm === 'up' ? [0, 0.6, -0.8] : [0, -1, -0.2]); vsub(Y, P.P[l.end], P.P[l.mid]); norm(Y); vcopy(X, Y); handFromPalm(Q, R, s, F, X); if (cock > 0.5) { g.q[s].set(Q); g.d[lo(s) + L_QW] = smooth(0.5, 0.9, cock); } }
    S0.loose[limb] = true; S0.through = tau < 0.35 && cock > 0.25 ? limb : -1; if (leg) S0.plant[s] = false; this.limbs(f, opp, limb); let bent = false;
    if (c > 0.02) { // a socket that has run out: first the elbow or knee swings round the line to the target, then the trunk turns with the limb
      vcopy(KX, end); if (!b.fold && S0.relieve(l, limb, KX, leg ? 0.36 : 0.3)) { S0.kneeOf(KN, KX, limb); vcopy(eased, KN); ease = bent = true; }
      if (bent && it === last) this.limbs(f, opp, limb);
    }
    tipOf(A, b, S0, s); vsub(C, T, A); f.weaponError = len(C); if (it && !bent && f.weaponError < 0.004) break;
  }
  { const w = tr.want; vcopy(X, tr.give); w.fill(0); vsub(D, T, root); norm(D); const ready = tau < 0 ? Math.max(c, 0.75 * cock) : c; /* he knows where he is going before the arm leaves */ if (ready > 0.02 && carry(Q, S0, limb, P.W[leg ? R.id.hips : R.id.upper], b.fold ? D : undefined)) { qlog(w, Q); vadd(w, w, X); const l = len(w), most = 0.6; if (l > most) vmul(w, w, most / l); } else vcopy(w, X); vmul(w, w, smooth(0, 0.6, ready)); } // for the next tick: what is still missing on top of what he has turned already
  tr.up = now; if (onto) this.stays(f, c); tr.lean = lean; if (!landed) { vcopy(tr.way, D); tr.went = lean; } tr.room = room; tr.w = cock > 0.02 || tau < 0 ? 1 : 0; local(tr.p, g.pos[limb]); this.keep(f); this.hasDone(f); return true;
}
}
