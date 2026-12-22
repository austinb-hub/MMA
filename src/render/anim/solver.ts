/**
 * Goals -> joint rotations for one body. Analytic: no iteration except where contact demands it.
 *   pelvis/chest/head goals  -> spine curve with the bend spread over five joints
 *   hands -> clavicle, then two-bone IK, elbow swung round until it is outside both bodies, forearm twist
 *            shared along the forearm the way radius and ulna do it, wrist limited
 *   feet  -> two-bone IK, ankle limited, sole kept on or above the canvas, toes bent when the heel is up
 */
import { type Quat, type Vec, clampN, cross, dot, len, norm, perp, q4, qarc, qaxis, qbasis, qconj, qcopy, qexp, qlog, qmul, qrel, qrot, qslerp, smooth, twistAngle, v3, vadd, vcopy, vmad, vmul, vset, vsub } from '../core/q';
import { type LimbDef, Rig } from '../body/rig';
import { CLAV, CURL, Goals, HUNCH, JAW, L_QW, THUMB, TOE, lo } from './goals';
import { closest, segSeg } from './collide';

const DEG = Math.PI / 180;
export const LIMITS = {
  shoulderRoll: 105 * DEG, spineSwing: 75 * DEG, spineTwist: 50 * DEG, neck: 72 * DEG,
  wristSwing: 62 * DEG, forearmTwistIn: 95 * DEG, forearmTwistOut: 85 * DEG,
  ankleDorsi: 32 * DEG, anklePlantar: 55 * DEG, ankleTwist: 38 * DEG, elbowMin: 0.3 /* folded reach as a fraction of arm length */, kneeMin: 0.36,
};
const T1 = v3(), T2 = v3(), T3 = v3(), T4 = v3(), X = v3(), Y = v3(), QA = q4(), QB = q4(), QC = q4(), QD = q4(), HIT = closest();

export class Pose {
  readonly W: Quat[] = []; readonly P: Vec[] = []; readonly w: Float64Array; readonly p: Float64Array;
  constructor(readonly rig: Rig) {
    this.w = new Float64Array(rig.n * 4); this.p = new Float64Array(rig.n * 3);
    for (let i = 0; i < rig.n; i++) { this.w[i * 4 + 3] = 1; this.W.push(this.w.subarray(i * 4, i * 4 + 4)); this.P.push(this.p.subarray(i * 3, i * 3 + 3)); }
    this.p.set(rig.rest);
  }
  copy(o: Pose): void { this.w.set(o.w); this.p.set(o.p); }
  /** World position of a point given relative to a bone's joint in bind axes. */
  point(o: Vec, bone: number, off: ArrayLike<number>): Vec { qrot(o, this.W[bone], off); return vadd(o, o, this.P[bone]); }
  anchor(o: Vec, name: string): Vec { const a = this.rig.anchors[name]; return this.point(o, a.bone, a.off); }
  /** Place a bone's joint from its parent. */
  fk(i: number): void {
    const p = this.rig.parent[i], r = this.rig.rest; if (p < 0) return;
    vset(X, r[i * 3] - r[p * 3], r[i * 3 + 1] - r[p * 3 + 1], r[i * 3 + 2] - r[p * 3 + 2]); qrot(X, this.W[p], X); vadd(this.P[i], this.P[p], X);
  }
}
export interface WorldCapsule { a: Vec; b: Vec; r: number; name: string }
export class CapsuleSet {
  readonly all: WorldCapsule[]; readonly by: Record<string, WorldCapsule> = {}; readonly torso: WorldCapsule[]; readonly legs: WorldCapsule[]; readonly arms: WorldCapsule[];
  constructor(readonly pose: Pose) {
    this.all = pose.rig.capsules.map((c) => ({ a: v3(), b: v3(), r: c.r, name: c.name })); for (const c of this.all) this.by[c.name] = c;
    this.torso = ['pelvis', 'belly', 'chest', 'shoulders', 'neck', 'head'].map((n) => this.by[n]);
    this.legs = ['thighL', 'shinL', 'thighR', 'shinR'].map((n) => this.by[n]); this.arms = ['uarmL', 'farmL', 'uarmR', 'farmR'].map((n) => this.by[n]);
  }
  update(): void { const cs = this.pose.rig.capsules; for (let i = 0; i < cs.length; i++) { this.pose.point(this.all[i].a, cs[i].bone, cs[i].a); this.pose.point(this.all[i].b, cs[i].bone, cs[i].b); } }
}

export class BodySolver {
  readonly pose: Pose; readonly caps: CapsuleSet;
  private readonly wrist = [v3(), v3()]; private readonly handQ = [q4(), q4()];
  /** Metres by which each limb goal could not be reached last solve (HL, HR, FL, FR). */
  readonly miss = new Float64Array(4);
  /** Feet standing on the canvas: if the ankle cannot turn as far as asked, the heel moves, never the ball. */
  readonly plant = [false, false];
  /** 0..1: how strongly elbows and knees avoid bodies. */
  avoid = 1;
  private readonly spine: number[]; private readonly ids: Record<string, number>;
  constructor(readonly rig: Rig) {
    this.pose = new Pose(rig); this.caps = new CapsuleSet(this.pose); this.ids = rig.id;
    this.spine = ['spine1', 'spine2', 'spine3', 'chest', 'upper'].map((n) => rig.id[n]);
  }
  /** Everything. `opp` = the other body's collision volumes, if limbs should stay out of them. */
  solve(g: Goals, opp?: CapsuleSet): void { this.trunk(g); this.limbs(g, opp); }

  trunk(g: Goals): void {
    this.lastG = g;
    const P = this.pose, W = P.W, id = this.ids, hips = id.hips;
    vcopy(P.P[hips], g.pelvis); qcopy(W[hips], g.pelvisQ);
    // rotation the spine has to make up, split into bend and twist so each can be limited like a spine
    const up = vset(T1, 0, 1, 0); qrel(QA, g.pelvisQ, g.chestQ); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1;
    let tw = twistAngle(QA, up); qaxis(QB, 0, 1, 0, -tw); qmul(QC, QA, QB); qlog(T2, QC); const sw = len(T2);
    if (sw > LIMITS.spineSwing) vmul(T2, T2, LIMITS.spineSwing / sw); tw = clampN(tw, -LIMITS.spineTwist, LIMITS.spineTwist);
    // lumbar bends more than it twists, thoracic twists more than it bends
    const B = [0.3, 0.52, 0.74, 0.92, 1], TW = [0.1, 0.22, 0.42, 0.85, 1];
    for (let i = 0; i < 5; i++) {
      vmul(T3, T2, B[i]); if (i === 4) T3[0] += g.d[HUNCH]; else if (i === 3) T3[0] += g.d[HUNCH] * 0.4;
      qexp(QB, T3); qaxis(QC, 0, 1, 0, tw * TW[i]); qmul(QB, QB, QC); qmul(W[this.spine[i]], g.pelvisQ, QB); P.fk(this.spine[i]);
    }
    const upper = id.upper; qrel(QA, W[upper], g.headQ); qlog(T2, QA); const na = len(T2); if (na > LIMITS.neck) vmul(T2, T2, LIMITS.neck / na);
    vmul(T3, T2, 0.46); qexp(QB, T3); qmul(W[id.neck], W[upper], QB); P.fk(id.neck); qexp(QB, T2); qmul(W[id.head], W[upper], QB); P.fk(id.head);
    qaxis(QB, 1, 0, 0, g.d[JAW] * 0.42); qmul(W[id.jaw], W[id.head], QB); P.fk(id.jaw);
    for (const e of ['eyeL', 'eyeR']) { qcopy(W[id[e]], W[id.head]); P.fk(id[e]); }
    for (let s = 0; s < 2; s++) this.clavicle(g, s);
  }

  /** The shoulder girdle goes with the hand: forward when reaching or punching, up when the arm is raised. */
  private clavicle(g: Goals, s: number): void {
    const P = this.pose, id = this.ids, n = s ? 'R' : 'L', e = s ? -1 : 1, c = id['clav' + n], u = id['uarm' + n], up = id.upper;
    qcopy(P.W[c], P.W[up]); P.fk(c); P.fk(u);
    vsub(T1, g.pos[s], P.P[u]); const r = len(T1) / this.rig.armLen; norm(T1); qrel(QA, P.W[up], P.W[up]); const w = P.W[up];
    qconj(QA, w); qrot(T1, QA, T1);
    const reach = smooth(0.55, 1.02, r);
    const prot = g.d[CLAV + s * 2] + reach * (T1[2] * 0.42 + Math.max(0, -T1[0] * e) * 0.16) - Math.max(0, -T1[2]) * 0.12;
    const elev = g.d[CLAV + s * 2 + 1] + Math.max(0, T1[1]) * (0.22 + 0.34 * reach) - Math.max(0, -T1[1]) * 0.04;
    qaxis(QA, 0, 1, 0, -e * clampN(prot, -0.35, 0.6)); qaxis(QB, 0, 0, 1, e * clampN(elev, -0.2, 0.7)); qmul(QA, QA, QB); qmul(P.W[c], w, QA); P.fk(u);
  }

  /** `except`: a limb already placed by joint(). */
  limbs(g: Goals, opp?: CapsuleSet, except = -1): void {
    this.caps.update();
    for (let s = 0; s < 2; s++) if (except !== 2 + s) this.leg(g, s, opp);
    for (let s = 0; s < 2; s++) if (except !== s) this.arm(g, s, opp);
    this.caps.update();
  }

  /** A hand above the shoulder cannot be behind the back: nobody's elbow folds that way in a fight. */
  private inFront(t: Vec, s: number): void {
    const u = this.ids.upper, W = this.pose.W[u]; vsub(V1, t, this.pose.P[this.rig.arm[s].root]); qconj(QA, W); qrot(V1, QA, V1); const up = smooth(-0.06, 0.1, V1[1]), z = -0.06; if (up > 0 && V1[2] < z) { V1[2] += (z - V1[2]) * up; qrot(V1, W, V1); vadd(t, this.pose.P[this.rig.arm[s].root], V1); }
  }
  /** Hands go round the body's own trunk, never through it. */
  private clear(t: Vec, r: number): void {
    for (const c of this.caps.torso) {
      if (c.name === 'neck' || c.name === 'shoulders') continue; vsub(V1, c.b, c.a); vsub(V2, t, c.a); const l = dot(V1, V1), u = l > 1e-9 ? clampN(dot(V2, V1) / l, 0, 1) : 0; vmad(V3, c.a, V1, u); vsub(V3, t, V3); const d = len(V3), m = c.r + r; if (d < m && d > 1e-4) vmad(t, t, V3, ((m - d) / d) * this.avoid);
    }
  }
  /**
   * Per-frame memory of where each elbow and knee pointed (HL, HR, FL, FR), so that when two poses disagree by half a turn
   * the joint swings round at a human speed instead of flipping. begin() once per frame; without it there is no limit.
   */
  private readonly ref = [v3(), v3(), v3(), v3()]; private readonly now = [v3(), v3(), v3(), v3()]; private known = false; private turn = 0;
  /** Limbs that are hitting this frame: allowed to turn faster, and never mistaken for a seam. */ readonly loose = [false, false, false, false];
  begin(dt: number): void { this.loose.fill(false); this.through = -1; if (this.turn > 0) { for (let i = 0; i < 4; i++) vcopy(this.ref[i], this.now[i]); this.known = true; } else this.known = false; this.turn = dt; }
  forget(): void { this.known = false; this.turn = 0; this.swings.fill(false); }
  /** Shared two-bone solve. Writes mid joint, end joint and both segment rotations; returns the reach error. */
  private two(l: LimbDef, target: Vec, pole: Vec, min: number, limb: number): number {
    const P = this.pose, S = P.P[l.root], D = T1; vsub(D, target, S); const want = norm(D), max = (l.a + l.b) * 0.9985;
    const c = clampN(want, (l.a + l.b) * min, max), p = T2; vcopy(p, pole);
    if (perp(p, D) < 1e-5) { vset(p, 0, 0, 1); if (perp(p, D) < 1e-3) { vset(p, 1, 0, 0); perp(p, D); } }
    const x = (c * c + l.a * l.a - l.b * l.b) / (2 * c), h = Math.sqrt(Math.max(0, l.a * l.a - x * x));
    const leg = limb > 1;
    if (this.known && this.turn > 0) { // speed limit: a striking joint whips round faster than a guarding one, but it still goes round, it never jumps
      vcopy(T3, this.ref[limb]); if (perp(T3, D) > 0.2) { const c0 = clampN(dot(T3, p), -1, 1), a = Math.acos(c0), mx = (leg ? 20 : 30) * (this.loose[limb] ? 1.6 : 1) * this.turn; if (a > mx) { cross(T4, T3, p); const sg = dot(T4, D) >= 0 ? 1 : -1; cross(T4, D, T3); for (let i = 0; i < 3; i++) p[i] = T3[i] * Math.cos(mx) + T4[i] * sg * Math.sin(mx); } }
    }
    { // the joint stays above the canvas: turn the pole up just far enough
      const low = (leg ? 0.058 : 0.045) - S[1] - D[1] * x; if (h > 0.01 && p[1] * h < low) { vset(T3, 0, 1, 0); const uy = perp(T3, D); if (uy > 0.05) { const q = Math.min(1, low / (h * uy)), sn = Math.sqrt(1 - q * q); cross(T4, D, T3); const sg = dot(T4, p) >= 0 ? 1 : -1; for (let i = 0; i < 3; i++) p[i] = T3[i] * q + T4[i] * sg * sn; } }
    }
    vcopy(this.now[limb], p);
    const M = P.P[l.mid], E = P.P[l.end]; vmad(M, S, D, x); vmad(M, M, p, h); vmad(E, S, D, c); cross(X, p, D); this.orient(l, X); return Math.max(0, want - max);
  }
  /** Segment rotations from joint positions and a hinge axis. */
  private orient(l: LimbDef, X: Vec): void {
    const P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end];
    vsub(T3, M, S); norm(T3); vcopy(T4, X); perp(T4, T3); cross(Y, T3, T4); qbasis(QA, T4, Y, T3); qconj(QB, l.fUp); qmul(P.W[l.root], QA, QB);
    vsub(T3, E, M); norm(T3); vcopy(T4, X); perp(T4, T3); cross(Y, T3, T4); qbasis(QA, T4, Y, T3); qconj(QB, l.fLo); qmul(P.W[l.mid], QA, QB);
  }
  /** Put elbow or knee exactly along `up` and hang the outer segment along `lo`, blended by w over whatever the limb was doing. For blows landed with the joint itself. */
  joint(g: Goals, limb: number, up: Vec, low: Vec, w: number): void {
    const s = limb & 1, l = limb < 2 ? this.rig.arm[s] : this.rig.leg[s], P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end]; if (limb < 2) this.arm(g, s); else this.leg(g, s);
    vsub(V4, M, S); norm(V4); vsub(V5, E, M); norm(V5); for (let i = 0; i < 3; i++) { V4[i] += (up[i] - V4[i]) * w; V5[i] += (low[i] - V5[i]) * w; } norm(V4); norm(V5); vmad(M, S, V4, l.a); vmad(E, M, V5, l.b); cross(V1, V4, V5); if (norm(V1) < 0.05) { vset(V1, 1, 0, 0); qrot(V1, P.W[l.root], V1); } this.orient(l, V1); vcopy(this.now[limb], V4);
    if (limb < 2) { qcopy(this.handQ[s], P.W[l.mid]); this.dressArm(g, s); } else { qaxis(QD, 1, 0, 0, 0.5); qmul(P.W[l.end], P.W[l.mid], QD); this.dressLeg(g, s); }
  }

  /** Swing the elbow/knee about the root-end line so the limb leaves any body it cuts through. Continuous in its inputs. */
  private swivel(l: LimbDef, pole: Vec, rUp: number, rLo: number, vols: (WorldCapsule[] | undefined)[], skip: string, floor: number): void {
    const P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end], push = V1; vset(push, 0, 0, 0); let n = 0;
    for (const set of vols) if (set) for (const c of set) {
      if (skip && (c.name === skip)) continue;
      segSeg(HIT, S, M, c.a, c.b); let d = rUp + c.r - 0.012 - HIT.d;
      if (d > 0 && HIT.s > 0.3) { vmad(push, push, HIT.n, d / Math.max(0.45, HIT.s)); n++; }
      segSeg(HIT, M, E, c.a, c.b); d = rLo + c.r - 0.012 - HIT.d;
      if (d > 0 && HIT.s < 0.85) { vmad(push, push, HIT.n, d / Math.max(0.35, 1 - HIT.s)); n++; }
    }
    if (floor > 0 && M[1] < floor) { push[1] += floor - M[1]; n++; }
    if (!n) return;
    vsub(V2, E, S); norm(V2); vsub(V3, M, S); const along = dot(V3, V2); vmad(V3, V3, V2, -along); const h = len(V3); if (h < 1e-3) return;
    vmad(push, push, V2, -dot(push, V2)); const m = len(push); const cap = Math.min(0.2, h * 0.9); if (m > cap) vmul(push, push, cap / m); // a nearly straight limb must not flip over
    vmad(V3, V3, push, this.avoid); if (norm(V3) > 1e-4) vcopy(pole, V3);
  }

  /**
   * CLOSE QUARTERS. Two men wound round each other push each other's elbows and knees about, and every push moves the thing that
   * pushed, so placing each limb outright makes the pair hop between two answers for ever. With `close` set, the angle an elbow or
   * knee stands at round the line from shoulder to hand (hip to foot) is a quantity with a memory: it runs downhill, at a human
   * speed, on one cost that knows about overlap, the shoulder's range, the canvas and the direction the pose asks for.
   */
  /** The limb landing a blow this frame, or -1: it is meant to touch the other man, so his body does not push it away. */ through = -1;
  close = false; private readonly swings = [false, false, false, false]; private readonly at = [v3(), v3(), v3(), v3()]; private readonly palmQ = [q4(), q4()];
  /** Upper and lower segment of each limb as last solved. */ private readonly lay = [0, 1, 2, 3].map(() => [v3(), v3()]);
  private readonly near: WorldCapsule[] = [];
  /** Volumes a limb between S and E could touch at all, so the search below tests a handful and not thirty. */
  private gather(l: LimbDef, S: Vec, E: Vec, r: number, sets: (WorldCapsule[] | undefined)[], skip: string): void {
    const N = this.near; N.length = 0; const R = Math.max(l.a, l.b) * 0.96 + r; for (const set of sets) if (set) for (const c of set) { if (c.name === skip) continue; segSeg(HIT, S, E, c.a, c.b); if (HIT.d < R + c.r) N.push(c); }
  }
  private hug(l: LimbDef, limb: number, T: Vec, want: Vec, min: number, rUp: number, rLo: number, sets: (WorldCapsule[] | undefined)[], skip: string): number {
    const P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end], D = C1, u = C2, v = C3, arm = limb < 2, floor = arm ? 0.05 : 0.06;
    vsub(D, T, S); const reach = norm(D), max = (l.a + l.b) * 0.9985, c = clampN(reach, (l.a + l.b) * min, max), x = (c * c + l.a * l.a - l.b * l.b) / (2 * c), h = Math.sqrt(Math.max(0, l.a * l.a - x * x)); vmad(E, S, D, c);
    vcopy(u, want); if (perp(u, D) < 0.05) { vset(u, 0, 0, 1); if (perp(u, D) < 0.05) { vset(u, 1, 0, 0); perp(u, D); } } cross(v, D, u);
    this.gather(l, S, E, Math.max(rUp, rLo), sets, skip);
    const N = this.near, set = (a: number): void => { const cs = Math.cos(a), sn = Math.sin(a); for (let i = 0; i < 3; i++) { C4[i] = u[i] * cs + v[i] * sn; M[i] = S[i] + D[i] * x + C4[i] * h; } };
    const cost = (a: number): number => {
      set(a); let k = (arm ? 5 : 9) * (1 - Math.cos(a)); // centimetres of overlap, squared, against leaving the authored direction
      for (const q of N) { segSeg(HIT, S, M, q.a, q.b); let d = (rUp + q.r - 0.012 - HIT.d) * 100; if (d > 0 && HIT.s > 0.3) k += d * d * smooth(0.3, 0.5, HIT.s); segSeg(HIT, M, E, q.a, q.b); d = (rLo + q.r - 0.012 - HIT.d) * 100; if (d > 0 && HIT.s < 0.85) k += d * d * (1 - smooth(0.7, 0.85, HIT.s)); }
      const y = (floor - M[1]) * 100; if (y > 0) k += 2 * y * y;
      if (arm) { cross(C5, C4, D); this.orient(l, C5); const o = (Math.abs(this.roll(limb)) - LIMITS.shoulderRoll) * DEG10; if (o > 0) k += o * o; }
      return k;
    };
    let a0 = 0, best: number; const first = !this.swings[limb];
    if (!first) { vcopy(C5, this.at[limb]); if (perp(C5, D) > 0.12) a0 = Math.atan2(dot(C5, v), dot(C5, u)); }
    const sent = this.through === limb; let a = sent ? 0 : a0; best = sent ? 0 : cost(a0); if (!sent) { // a blow does not look for room: it goes where the technique puts it, as fast as a joint can
    // somewhere much better on the far side of an obstacle is worth going round for, but only much better, or it would dither
    let far = a0, fc = best; for (let i = 0; i < 12; i++) { const q = -Math.PI + (i * Math.PI) / 6, k = cost(q); if (k < fc) { fc = k; far = q; } }
    if (first || fc < best * 0.35 - 12) { a = far; best = fc; } for (const st of STEPS) for (const sg of [-1, 1]) for (let n = 0; n < 3; n++) { const k = cost(a + st * sg); if (k >= best - 1e-6) break; best = k; a += st * sg; } }
    if (!first && this.turn > 0) { let d = a - a0; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); const mx = (arm ? 13 : 9) * (this.loose[limb] ? 2 : 1) * this.turn * this.share; a = a0 + clampN(d * (sent ? 1 : 0.6), -mx, mx); }
    set(a); vsub(this.lay[limb][0], M, S); vsub(this.lay[limb][1], E, M); vcopy(this.at[limb], C4); vcopy(this.now[limb], C4); this.swings[limb] = true; cross(C5, C4, D); this.orient(l, C5); return Math.max(0, reach - max);
  }
  /** On the way to its next grip a hand or foot goes round the other man's trunk. Fades out near the middle of him, where "out" has no direction. */
  private round(t: Vec, r: number, opp?: CapsuleSet): void {
    if (opp) for (const c of opp.torso) { if (c.name === 'neck') continue; vsub(V1, c.b, c.a); vsub(V2, t, c.a); const l = dot(V1, V1), u = l > 1e-9 ? clampN(dot(V2, V1) / l, 0, 1) : 0; vmad(V3, c.a, V1, u); vsub(V3, t, V3); const d = len(V3), m = c.r + r; if (d < m && d > 1e-4) vmad(t, t, V3, ((m - d) / d) * smooth(0.12, 0.5, d / m)); }
  }
  /** How many times a frame each limb is placed: the speed limit is shared between them. */ share = 1 / 3;
  /** Take and give back a limb's memory: a limb that is hitting is solved in its resting grip first every frame, and must not start from there. */
  remember(limb: number, m: { at: Vec; palm: Quat; known: boolean }): void { m.known = this.swings[limb]; vcopy(m.at, this.at[limb]); if (limb < 2) qcopy(m.palm, this.palmQ[limb]); }
  recall(limb: number, m: { at: Vec; palm: Quat; known: boolean }): void { if (!m.known) return; this.swings[limb] = true; vcopy(this.at[limb], m.at); if (limb < 2) qcopy(this.palmQ[limb], m.palm); }
  /** They have just taken hold of each other: every limb carries on from where the standing man had it, not from the last clinch. */
  closeUp(): void { if (this.close) return; this.close = true; if (this.turn > 0) for (let l = 0; l < 4; l++) { this.swings[l] = true; vcopy(this.at[l], this.now[l]); if (l < 2) qcopy(this.palmQ[l], this.pose.W[this.rig.arm[l].end]); } }
  /** Has this limb been placed at close quarters since the last cut? Then where it is now is worth remembering. */
  placed(limb: number): boolean { return this.close && this.swings[limb]; }
  private armClose(g: Goals, s: number, opp?: CapsuleSet): void {
    if (this.through === s) opp = undefined;
    const rig = this.rig, n = s ? 'R' : 'L', l = rig.arm[s], qw = g.d[lo(s) + L_QW], Wh = this.handQ[s], T = this.wrist[s], R = this.caps.by, first = !this.swings[s];
    if (first) { vcopy(T, g.pos[s]); this.hug(l, s, T, g.pole[s], LIMITS.elbowMin, R['uarm' + n].r, R['farm' + n].r, [this.caps.torso, opp?.torso, opp?.arms, opp?.legs], 'neck'); this.wristLimit(g, s, qw, Wh); this.swings[s] = false; } else qcopy(Wh, this.palmQ[s]);
    qrot(V4, Wh, rig.palmPoint[s]); vsub(T, g.pos[s], V4); if (T[1] < 0.045) T[1] = 0.045; this.round(T, 0.025, opp); this.inFront(T, s); this.clear(T, 0.03);
    this.miss[s] = this.hug(l, s, T, g.pole[s], LIMITS.elbowMin, R['uarm' + n].r, R['farm' + n].r, [this.caps.torso, opp?.torso, opp?.arms, opp?.legs], 'neck');
    this.wristLimit(g, s, qw, Wh); if (!first) qslerp(Wh, this.palmQ[s], Wh, 0.4); qcopy(this.palmQ[s], Wh); this.dressArm(g, s);
  }
  arm(g: Goals, s: number, opp?: CapsuleSet): void {
    if (this.close) { this.armClose(g, s, opp); return; }
    const P = this.pose, rig = this.rig, n = s ? 'R' : 'L', l = rig.arm[s], qw = g.d[lo(s) + L_QW], Wh = this.handQ[s], T = this.wrist[s], pole = VP;
    vcopy(pole, g.pole[s]); const R = this.caps.by;
    for (let it = 0; it < 4; it++) {
      if (it === 0) { if (qw > 0) qcopy(Wh, g.q[s]); else { vcopy(T, g.pos[s]); this.two(l, T, pole, LIMITS.elbowMin, s); qcopy(Wh, P.W[l.mid]); } }
      // the goal is the palm, the chain ends at the wrist
      qrot(V4, Wh, rig.palmPoint[s]); vsub(T, g.pos[s], V4);
      if (T[1] < 0.045) T[1] = 0.045; this.inFront(T, s);
      this.clear(T, 0.03);
      this.miss[s] = this.two(l, T, pole, LIMITS.elbowMin, s); this.wristLimit(g, s, qw, Wh);
      if (it < 3) this.swivel(l, pole, R['uarm' + n].r, R['farm' + n].r, [this.caps.torso, opp?.torso, opp?.arms, opp?.legs], 'neck', 0.05);
    }
    this.shoulder(l, T, s); if (qw > 0) this.wristLimit(g, s, qw, Wh); else qcopy(Wh, P.W[l.mid]);
    this.dressArm(g, s);
  }
  /**
   * Close quarters: raise only what is under the canvas, by the least turn that does it. The solve has already kept to the mat, so
   * this is centimetres of smoothing offset; solving the limb afresh for them can choose the other side of the hip and jump there.
   */
  private lift(limb: number): void {
    const s = limb & 1, leg = limb > 1, l = leg ? this.rig.leg[s] : this.rig.arm[s], P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end], r = leg ? 0.055 : 0.04; vcopy(V5, E); if (V5[1] < r) V5[1] = r; if (leg) this.sole(s, P.W[l.end], V5);
    const low = V5[1]; if (M[1] >= r && low - E[1] < 0.003) return; vset(C5, 1, 0, 0); qrot(C5, l.fLo, C5); qrot(C5, P.W[l.mid], C5); qrel(QD, P.W[l.mid], P.W[l.end]);
    const raise = (a: Vec, b: Vec, len0: number, y: number): void => { if (b[1] >= y) return; vsub(V1, b, a); const dy = clampN(y - a[1], -len0, len0), flat = Math.sqrt(Math.max(0, len0 * len0 - dy * dy)), w = 1 - smooth(0.3, 0.9, Math.hypot(V1[0], V1[2]) / Math.max(1e-4, flat)); // pointing straight down there is no telling which way to lay it: the way it was solved
      if (w > 0) { V1[0] += (this.lay[limb][b === M ? 0 : 1][0] - V1[0]) * w; V1[2] += (this.lay[limb][b === M ? 0 : 1][2] - V1[2]) * w; } const f = flat / (Math.hypot(V1[0], V1[2]) || 1e-6); vset(b, a[0] + V1[0] * f, a[1] + dy, a[2] + V1[2] * f); };
    vsub(V2, E, M); raise(S, M, l.a, r); vadd(E, M, V2); raise(M, E, l.b, low); this.orient(l, C5); if (leg) this.dressLeg(DUMMY, s); else { qmul(this.handQ[s], P.W[l.mid], QD); this.dressArm(this.lastG, s); }
  }
  /** Last resort after a seam: lift the body off the canvas and re-hang any limb that is still under it. */
  aboveCanvas(): void {
    this.caps.update(); let up = 0; for (const c of this.caps.torso) { const y = c.r * 0.9 - 0.012 - Math.min(c.a[1], c.b[1]); if (y > up) up = y; } if (up > 0) for (const p of this.pose.P) p[1] += up;
    if (this.close) { for (let limb = 0; limb < 4; limb++) this.lift(limb); return; }
    for (let limb = 0; limb < 4; limb++) {
      const s = limb & 1, leg = limb > 1, l = leg ? this.rig.leg[s] : this.rig.arm[s], P = this.pose, M = P.P[l.mid], E = P.P[l.end], r = leg ? 0.055 : 0.04; vcopy(V5, E); if (V5[1] < r) V5[1] = r; if (leg) this.sole(s, P.W[l.end], V5); if (M[1] >= r && V5[1] - E[1] < 0.003) continue;
      vcopy(VP, M); if (VP[1] < r) VP[1] = r; vsub(VP, VP, P.P[l.root]); vsub(V1, V5, P.P[l.root]); norm(V1); if (perp(VP, V1) < 0.035) { vset(V2, 1, 0, 0); qrot(V2, l.fLo, V2); qrot(V2, P.W[l.mid], V2); cross(VP, V1, V2); } if (leg) { this.two(l, V5, VP, LIMITS.kneeMin, limb); this.dressLeg(DUMMY, s); } else { qrel(QD, P.W[l.mid], P.W[l.end]); this.two(l, V5, VP, LIMITS.elbowMin, limb); qmul(this.handQ[s], P.W[l.mid], QD); this.dressArm(this.lastG, s); }
    }
    // a hip that is already on the floor cannot lift a pointed foot any further: the canvas turns the foot up instead
    for (let s = 0; s < 2; s++) {
      const P = this.pose, l = this.rig.leg[s], A = P.P[l.end], toe = P.P[this.ids[s ? 'toeR' : 'toeL']], r = 0.03; if (toe[1] >= r) continue;
      vsub(V1, toe, A); const L = len(V1), h = Math.hypot(V1[0], V1[2]), y = clampN(r - A[1], -L, L), flat = Math.sqrt(Math.max(0, L * L - y * y)); if (h < 1e-3) continue;
      vset(V2, (V1[0] / h) * flat, y, (V1[2] / h) * flat); norm(V1); norm(V2); qarc(QD, V1, V2); qmul(P.W[l.end], QD, P.W[l.end]); this.dressLeg(DUMMY, s);
    }
  }
  private lastG: Goals = DUMMY;
  /** Degrees of arm raise past which roll about its own axis stops meaning anything (the rest pose hangs down). */
  private raised(s: number): number { const l = this.rig.arm[s]; vsub(V3, this.pose.P[l.mid], this.pose.P[l.root]); norm(V3); qconj(QA, this.pose.W[this.ids[s ? 'clavR' : 'clavL']]); qrot(V3, QA, V3); return Math.acos(clampN(dot(V3, l.dUp), -1, 1)); }
  /** How far the upper arm is rolled about its own axis from rest, relative to the shoulder blade. */
  roll(s: number): number { const w = 1 - smooth(1.45, 1.9, this.raised(s)); if (w <= 0) return 0; const l = this.rig.arm[s]; qrel(QA, this.pose.W[this.ids[s ? 'clavR' : 'clavL']], this.pose.W[l.root]); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; return w * twistAngle(QA, l.dUp); }
  /** A shoulder rolls about a right angle each way and no further; past that the elbow has to come round. */
  private shoulder(l: LimbDef, T: Vec, s: number): void {
    const P = this.pose;
    for (let k = 0; k < 2; k++) {
      const r = this.roll(s), over = Math.abs(r) - LIMITS.shoulderRoll; if (over < 0.01) return; vsub(V1, P.P[l.end], P.P[l.root]); norm(V1); vsub(V2, P.P[l.mid], P.P[l.root]); if (perp(V2, V1) < 0.02) return; cross(V3, V1, V2); const a = Math.min(over, 1.2);
      for (const sg of [1, -1]) { for (let i = 0; i < 3; i++) VQ[i] = V2[i] * Math.cos(a) + V3[i] * sg * Math.sin(a); this.two(l, T, VQ, LIMITS.elbowMin, s); if (Math.abs(this.roll(s)) < Math.abs(r)) break; }
    }
  }
  /** Everything downstream of the two arm segments: twist, deltoid, hand, fingers. */
  private dressArm(g: Goals, s: number): void {
    const P = this.pose, W = P.W, id = this.ids, n = s ? 'R' : 'L', l = this.rig.arm[s], hand = l.end, Wh = this.handQ[s];
    qcopy(W[hand], Wh);
    // share the forearm's twist
    qrel(QA, W[l.mid], Wh); const tw = twistAngle(QA, l.dLo); vcopy(T1, l.dLo);
    qaxis(QB, T1[0], T1[1], T1[2], tw * 0.72); qmul(W[id['farmT' + n]], W[l.mid], QB); qaxis(QB, T1[0], T1[1], T1[2], tw * 0.22); qmul(QC, W[l.mid], QB);
    // upper arm: deltoid follows half the swing, biceps half the twist
    const clav = W[id['clav' + n]]; qrel(QA, clav, W[l.root]); let ut = twistAngle(QA, l.dUp); ut *= 1 - smooth(2.2, 3.1, Math.abs(ut)); /* at half a turn plus and minus are the same place: without this the drawn arm jumps there */ vcopy(T2, l.dUp);
    qcopy(QD, W[l.root]); qcopy(W[id['uarmT' + n]], QD);
    qaxis(QB, T2[0], T2[1], T2[2], -ut * 0.55); qmul(W[l.root], QD, QB);
    qaxis(QB, T2[0], T2[1], T2[2], -ut * 0.9); qmul(QA, QD, QB); qslerp(W[id['delt' + n]], clav, QA, 0.5);
    vcopy(P.P[id['delt' + n]], P.P[l.root]);
    // helper joints sit on the true segment line
    this.along(id['uarmT' + n], l.root, QD); this.along(id['farmT' + n], l.mid, W[l.mid]); qcopy(W[l.mid], QC);
    this.fingers(g, s, n);
  }
  private along(bone: number, from: number, q: Quat): void {
    const r = this.rig.rest; vset(T3, r[bone * 3] - r[from * 3], r[bone * 3 + 1] - r[from * 3 + 1], r[bone * 3 + 2] - r[from * 3 + 2]); qrot(T3, q, T3); vadd(this.pose.P[bone], this.pose.P[from], T3);
  }
  /** Hand orientation relative to the forearm, kept inside what a wrist can do. */
  private wristLimit(g: Goals, s: number, qw: number, out: Quat): void {
    const l = this.rig.arm[s], F = this.pose.W[l.mid], a = l.dLo;
    if (qw <= 0) { qcopy(out, F); return; }
    qrel(QA, F, g.q[s]); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1;
    const raw = twistAngle(QA, a), e = s ? -1 : 1; qw *= 1 - smooth(2.1, 2.9, Math.abs(raw)); // half a turn away there is no right answer: let the wrist go neutral
    qaxis(QB, a[0], a[1], a[2], -raw); qmul(QC, QA, QB); qlog(T1, QC); const sw = len(T1); if (sw > LIMITS.wristSwing) vmul(T1, T1, LIMITS.wristSwing / sw);
    const tw = (raw * e > 0 ? Math.min(raw * e, LIMITS.forearmTwistIn) : Math.max(raw * e, -LIMITS.forearmTwistOut)) * e;
    vmul(T1, T1, qw); qexp(QC, T1); qaxis(QB, a[0], a[1], a[2], tw * qw); qmul(QC, QC, QB); qmul(out, F, QC);
  }
  private fingers(g: Goals, s: number, n: string): void {
    const P = this.pose, id = this.ids, c = g.d[CURL + s], th = g.d[THUMB + s], a = this.rig.fingerAxis[s], Wh = P.W[id['hand' + n]], t = this.rig.thumbAxis[s];
    for (let f = 2; f <= 5; f++) {
      const k = c * (0.94 + f * 0.02) + (1 - c) * 0.02 * f; let ang = 0;
      for (let j = 1; j <= 3; j++) { ang += k * (j === 1 ? 1.3 : j === 2 ? 1.75 : 0.95); const b = id[`f${f}${j}${n}`]; qaxis(QB, a[0], a[1], a[2], ang); qmul(P.W[b], Wh, QB); P.fk(b); }
    }
    let ang = 0; for (let j = 1; j <= 3; j++) { ang += th * (j === 1 ? 0.55 : j === 2 ? 0.6 : 0.8); const b = id[`f1${j}${n}`]; qaxis(QB, t[0], t[1], t[2], ang); qmul(P.W[b], Wh, QB); P.fk(b); }
  }

  leg(g: Goals, s: number, opp?: CapsuleSet): void {
    const P = this.pose, W = P.W, rig = this.rig, id = this.ids, n = s ? 'R' : 'L', limb = 2 + s, l = rig.leg[s], foot = l.end, toe = id['toe' + n], qw = g.d[lo(limb) + L_QW], T = V5, pole = VP;
    P.fk(l.root); vcopy(pole, g.pole[limb]); vcopy(T, g.pos[limb]); const Wf = W[foot], R = this.caps.by;
    if (qw > 0) { qcopy(Wf, g.q[limb]); this.sole(s, Wf, T); }
    if (this.close) {
      if (this.through === limb) opp = undefined; const place = (): number => this.hug(l, limb, T, g.pole[limb], LIMITS.kneeMin, R['thigh' + n].r, R['shin' + n].r, [opp?.torso, opp?.legs, opp?.arms, this.otherLeg(s)], '');
      if (!this.plant[s]) this.round(T, 0.045, opp); this.miss[limb] = place(); this.ankleLimit(g, s, qw, Wf); const y = T[1];
      if (this.plant[s] && qw > 0) this.ballStays(g, s, Wf, T); else this.sole(s, Wf, T);
      if (this.plant[s] && qw > 0 || T[1] !== y) { this.miss[limb] = this.two(l, T, this.at[limb], LIMITS.kneeMin, limb); vcopy(this.at[limb], this.now[limb]); } this.dressLeg(g, s); return;
    }
    for (let it = 0; it < 4; it++) {
      this.miss[limb] = this.two(l, T, pole, LIMITS.kneeMin, limb); this.ankleLimit(g, s, qw, Wf); if (!this.plant[s] || qw <= 0) this.sole(s, Wf, T); else this.ballStays(g, s, Wf, T);
      if (it < 2) this.swivel(l, pole, R['thigh' + n].r, R['shin' + n].r, [opp?.torso, opp?.legs, opp?.arms, this.otherLeg(s)], '', 0.06);
    }
    this.miss[limb] = this.two(l, T, pole, LIMITS.kneeMin, limb); // the last word on the ankle: the ball of a planted foot stays, a free one clears the canvas
    this.dressLeg(g, s);
  }
  /** The ankle ran out of range: the heel moves, the ball of the foot does not. */
  private ballStays(g: Goals, s: number, Wf: Quat, T: Vec): void { const r = this.rig.rest, a = this.rig.leg[s].end * 3, b = this.ids[s ? 'toeR' : 'toeL'] * 3; vset(T4, r[b] - r[a], r[b + 1] - r[a + 1], r[b + 2] - r[a + 2]); qrot(T3, g.q[2 + s], T4); vadd(T, g.pos[2 + s], T3); qrot(T3, Wf, T4); vsub(T, T, T3); }
  private dressLeg(g: Goals, s: number): void {
    const P = this.pose, W = P.W, id = this.ids, n = s ? 'R' : 'L', l = this.rig.leg[s], toe = id['toe' + n], Wf = W[l.end]; P.fk(l.mid); P.fk(l.end);
    // glutes and hip crease follow half way
    qslerp(W[id['glute' + n]], W[id.hips], W[l.root], 0.5); vcopy(P.P[id['glute' + n]], P.P[l.root]);
    P.fk(toe); const toeW = W[toe]; qcopy(toeW, Wf);
    // toes stay flat on the canvas while the heel rises
    qrot(T1, Wf, vset(T2, 0, 0, 1)); const pitch = Math.asin(clampN(-T1[1], -1, 1)), near = 1 - smooth(0.05, 0.1, P.P[toe][1]);
    const bend = clampN(pitch, 0, 1.05) * near + g.d[TOE + s]; if (Math.abs(bend) > 1e-4) { qaxis(QB, 1, 0, 0, -bend); qmul(toeW, Wf, QB); }
  }
  private readonly other: WorldCapsule[][] = [[], []];
  private otherLeg(s: number): WorldCapsule[] { if (!this.other[s].length) { const n = s ? 'L' : 'R'; this.other[s].push(this.caps.by['thigh' + n], this.caps.by['shin' + n]); } return this.other[s]; }
  /** Lift the ankle until heel, ball and toes are on or above the canvas. */
  private sole(s: number, q: Quat, T: Vec): void {
    const r = this.rig.rest, a = this.rig.leg[s].end, t = this.ids[s ? 'toeR' : 'toeL'], h = r[a * 3 + 1]; let low = 1e9;
    vset(T1, 0, -h, -0.045 * this.rig.k); qrot(T1, q, T1); low = Math.min(low, T1[1]);
    vset(T1, r[t * 3] - r[a * 3], -h, r[t * 3 + 2] - r[a * 3 + 2]); qrot(T1, q, T1); low = Math.min(low, T1[1]);
    // when the heel is up the toes bend, so the tip only counts while the foot is not pointing down hard onto them
    vset(T1, 0, -h * 0.2, 0.2 * this.rig.k); qrot(T1, q, T1); low = Math.min(low, T1[1] + 0.05);
    if (T[1] + low < 0) T[1] = -low;
  }
  private ankleLimit(g: Goals, s: number, qw: number, out: Quat): void {
    const F = this.pose.W[this.rig.leg[s].mid];
    // relaxed foot: slightly pointed
    qaxis(QD, 1, 0, 0, 0.35); qmul(QD, F, QD);
    if (qw <= 0) { qcopy(out, QD); return; }
    qrel(QA, F, g.q[2 + s]); qlog(T1, QA); qw *= 1 - smooth(1.7, 2.6, len(T1)); T1[0] = clampN(T1[0], -LIMITS.ankleDorsi, LIMITS.anklePlantar); T1[1] = clampN(T1[1], -LIMITS.ankleTwist, LIMITS.ankleTwist); T1[2] = clampN(T1[2], -LIMITS.ankleTwist, LIMITS.ankleTwist);
    qexp(QA, T1); qmul(QA, F, QA); if (qw < 1) qslerp(out, QD, QA, qw); else qcopy(out, QA);
  }
}
const DUMMY = new Goals();
const C1 = v3(), C2 = v3(), C3 = v3(), C4 = v3(), C5 = v3(), STEPS = [0.24, 0.08, 0.025], DEG10 = 18 / Math.PI;
const V1 = v3(), V2 = v3(), V3 = v3(), V4 = v3(), V5 = v3(), VP = v3(), VQ = v3();
