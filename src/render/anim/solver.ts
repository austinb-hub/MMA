/**
 * Goals -> joint rotations for one body. Analytic: no iteration except where contact demands it.
 *   pelvis/chest/head goals  -> spine curve with the bend spread over five joints
 *   hands -> clavicle, then two-bone IK, elbow swung round until it is outside both bodies, forearm twist
 *            shared along the forearm the way radius and ulna do it, wrist limited
 *   feet  -> two-bone IK, ankle limited, sole kept on or above the canvas, toes bent when the heel is up
 */
import { type Quat, type Vec, clampN, cross, dist, dot, len, norm, perp, q4, qarc, qaxis, qbasis, qconj, qcopy, qexp, qlog, qmul, qrel, qrot, qrotInv, qslerp, smooth, twistAngle, v3, vadd, vcopy, vmad, vmul, vset, vsub } from '../core/q';
import { type LimbDef, Rig } from '../body/rig';
import { CLAV, CURL, Goals, HUNCH, JAW, L_QW, THUMB, TOE, lo } from './goals';
import { closest, segSeg } from './collide';
import { Anatomy, R2D, RANGE, armCost, armZero, legCost, rollAbove, rollOf, rolled, socket, soften, spineLimit } from './anatomy';

const DEG = Math.PI / 180;
/** Ranges of the joints are in anatomy.ts. Here only how far a limb folds, and how far a head may be carried from the chest between two pair poses. */
export const LIMITS = {
  neck: 72 * DEG, elbowMin: 0.3 /* folded reach as a fraction of arm length */, kneeMin: 0.36,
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
  /** Between two poses a tick apart. */
  between(a: Pose, b: Pose, t: number): void { if (t >= 1) { this.copy(b); return; } for (let i = 0; i < this.p.length; i++) this.p[i] = a.p[i] + (b.p[i] - a.p[i]) * t; for (let i = 0; i < this.rig.n; i++) qslerp(this.W[i], a.W[i], b.W[i], t); }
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
  readonly pose: Pose; readonly caps: CapsuleSet; /** nobody has hold of him: he plans his limbs without looking at the other man's */ alone = false;
  private readonly wrist = [v3(), v3()]; private readonly handQ = [q4(), q4()];
  /** Metres by which each limb goal could not be reached last solve (HL, HR, FL, FR). */
  readonly miss = new Float64Array(4);
  /** Feet standing on the canvas: if the ankle cannot turn as far as asked, the heel moves, never the ball. */
  readonly plant = [false, false];
  /** 0..1: how strongly elbows and knees avoid bodies. */
  avoid = 1;
  private readonly spine: number[]; private readonly ids: Record<string, number>;
  /** What his joints can do. */ readonly an: Anatomy;
  /** 1 when somebody or something else is bending him (a hold, the canvas): ranges are what can be forced, not what he does himself. */ get forced(): number { return this.close || !this.winds ? 1 : 0; }
  constructor(readonly rig: Rig) {
    this.an = new Anatomy(rig); this.pose = new Pose(rig); this.caps = new CapsuleSet(this.pose); this.ids = rig.id;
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
    let tw = twistAngle(QA, up); qaxis(QB, 0, 1, 0, -tw); qmul(QC, QA, QB); qlog(T2, QC); const more = RANGE.back.more * this.forced; BACK.flex = RANGE.back.flex - g.d[HUNCH] * R2D; tw = spineLimit(T2, tw, BACK, more);
    // lumbar bends more than it twists, thoracic twists more than it bends
    const B = [0.3, 0.52, 0.74, 0.92, 1], TW = [0.1, 0.22, 0.42, 0.85, 1];
    for (let i = 0; i < 5; i++) {
      vmul(T3, T2, B[i]); if (i === 4) T3[0] += g.d[HUNCH]; else if (i === 3) T3[0] += g.d[HUNCH] * 0.4;
      qexp(QB, T3); qaxis(QC, 0, 1, 0, tw * TW[i]); qmul(QB, QB, QC); qmul(W[this.spine[i]], g.pelvisQ, QB); P.fk(this.spine[i]);
    }
    const upper = id.upper; qrel(QA, W[upper], g.headQ); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; let ht = twistAngle(QA, up); qaxis(QB, 0, 1, 0, -ht); qmul(QC, QA, QB); qlog(T2, QC); ht = spineLimit(T2, ht, RANGE.neck, RANGE.neck.more * this.forced);
    vmul(T3, T2, 0.46); qexp(QB, T3); qaxis(QC, 0, 1, 0, ht * 0.46); qmul(QB, QB, QC); qmul(W[id.neck], W[upper], QB); P.fk(id.neck); qexp(QB, T2); qaxis(QC, 0, 1, 0, ht); qmul(QB, QB, QC); qmul(W[id.head], W[upper], QB); P.fk(id.head);
    qaxis(QB, 1, 0, 0, g.d[JAW] * 0.42); qmul(W[id.jaw], W[id.head], QB); P.fk(id.jaw);
    for (const e of ['eyeL', 'eyeR']) { qcopy(W[id[e]], W[id.head]); P.fk(id[e]); }
    for (let s = 0; s < 2; s++) this.clavicle(g, s);
  }

  /**
   * The shoulder girdle goes with the UPPER ARM, the way collarbone and shoulder blade do: still for the first 25 degrees of
   * raising, then a third of every further degree; back when the elbow goes behind the body or the arms open wide overhead; forward
   * with a reach or a punch. The elbow is not solved yet, so its direction is worked out here from the same goal and pole.
   */
  private clavicle(g: Goals, s: number): void {
    const P = this.pose, id = this.ids, n = s ? 'R' : 'L', e = s ? -1 : 1, c = id['clav' + n], u = id['uarm' + n], up = id.upper, l = this.rig.arm[s], w = P.W[up];
    qcopy(P.W[c], w); P.fk(c); P.fk(u);
    vsub(T1, g.pos[s], P.P[u]); const far = norm(T1), r = far / this.rig.armLen, d = clampN(far, this.rig.armLen * 0.3, this.rig.armLen * 0.9985), x = (d * d + l.a * l.a - l.b * l.b) / (2 * d), h = Math.sqrt(Math.max(0, l.a * l.a - x * x));
    vcopy(T2, g.pole[s]); const sure = smooth(0.02, 0.2, perp(T2, T1)); for (let i = 0; i < 3; i++) T3[i] = T1[i] * x + T2[i] * h * sure; norm(T3);
    qconj(QA, w); qrot(T1, QA, T1); qrot(T3, QA, T3); const reach = smooth(0.55, 1.02, r), fwd = T1[2], out = T3[0] * e, high = Math.acos(clampN(-T3[1], -1, 1));
    const lift = 0.52 * ramp((high - 0.44) / 2.1) + 0.07 * reach * Math.max(0, T1[1]) - 0.03 * smooth(0.6, 0.1, high);
    const prot = g.d[CLAV + s * 2] + reach * (fwd * 0.5 + Math.max(0, -T1[0] * e) * 0.18) - 0.3 * Math.max(0, -T3[2]) - 0.24 * smooth(1.5, 2.5, high) * smooth(-0.1, 0.5, out) * (1 - Math.max(0, fwd));
    qaxis(QA, 0, 1, 0, -e * clampN(prot, -0.4, 0.66)); qaxis(QB, 0, 0, 1, e * clampN(g.d[CLAV + s * 2 + 1] + lift, -0.2, 0.68)); qmul(QA, QA, QB); qmul(P.W[c], w, QA); P.fk(u);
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
  /** A wrist at its own shoulder joint has no direction, and an arm asked for that spins. Keep it a forearm's fold away, out in front. */
  private offJoint(t: Vec, s: number): void {
    const S = this.pose.P[this.rig.arm[s].root], m = this.rig.armLen * 0.34; vsub(V1, t, S); const d = len(V1); if (d >= m) return; vset(V2, s ? -0.25 : 0.25, -0.35, 1); qrot(V2, this.pose.W[this.ids.upper], V2); norm(V2); vmad(V1, V1, V2, (m - d) * 1.2); const l = norm(V1); vmad(t, S, V1, Math.max(m, l));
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
  /** How far the other man's body has pushed him from where the movement had him, a moment ago (flesh.ts): head, trunk, hips. He will be pushed there again: that is where he can be hit, and where he hits from. */ readonly pushed = [v3(), v3(), v3()]; /** The same with what his own blow made of him, for whoever aims at him before that has been put on him in this tick. */ readonly moved = [v3(), v3(), v3()]; bare = false;
  /** Limbs that are hitting this frame: allowed to turn faster, and never mistaken for a seam. */ readonly loose = [false, false, false, false];
  /** Twists of arm and forearm remember which way round they came. Only for men on their feet: somebody tumbling would wind himself up. */ winds = true; private readonly rolled = [0, 0]; private readonly rolledNow = [0, 0]; private readonly wound = [0, 0]; private readonly windNow = [0, 0];
  begin(dt: number): void { this.rolled[0] = this.rolledNow[0]; this.rolled[1] = this.rolledNow[1]; this.wound[0] = this.windNow[0]; this.wound[1] = this.windNow[1]; this.loose.fill(false); this.through = -1; if (this.turn > 0) { for (let i = 0; i < 4; i++) vcopy(this.ref[i], this.now[i]); this.known = true; } else this.known = false; this.turn = dt; }
  forget(): void { this.windNow.fill(0); this.known = false; this.turn = 0; this.swings.fill(false); }
  /** Shared two-bone solve. Writes mid joint, end joint and both segment rotations; returns the reach error. */
  private two(l: LimbDef, target: Vec, pole: Vec, min: number, limb: number): number {
    const P = this.pose, S = P.P[l.root], D = T1; vsub(D, target, S); const want = norm(D), max = (l.a + l.b) * 0.9985;
    const c = clampN(want, (l.a + l.b) * min, max), p = T2; vcopy(p, pole);
    if (perp(p, D) < 1e-5) { vset(p, 0, 0, 1); if (perp(p, D) < 1e-3) { vset(p, 1, 0, 0); perp(p, D); } }
    const x = (c * c + l.a * l.a - l.b * l.b) / (2 * c), h = Math.sqrt(Math.max(0, l.a * l.a - x * x));
    const leg = limb > 1;
    if (this.known && this.turn > 0) { // speed limit: a striking joint whips round faster than a guarding one, but it still goes round, it never jumps
      vcopy(T3, this.ref[limb]); if (perp(T3, D) > 0.2) { const c0 = clampN(dot(T3, p), -1, 1), a = Math.acos(c0), mx = (leg ? 20 : 30) * (this.loose[limb] ? 1.6 : 1) * this.turn; if (a > mx) { cross(T4, T3, p); let sg = dot(T4, D) >= 0 ? 1 : -1; cross(T4, D, T3); if (!leg && a > 2) { vset(V6, limb ? -1 : 1, -0.7, -0.2); qrot(V6, P.W[this.ids.upper], V6); const o = dot(V6, T4); if (Math.abs(o) > 0.15) sg = o > 0 ? 1 : -1; } /* an elbow with half a turn to go goes round the outside, not across the chest */ for (let i = 0; i < 3; i++) p[i] = T3[i] * Math.cos(mx) + T4[i] * sg * Math.sin(mx); } }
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
  joint(g: Goals, limb: number, up: Vec, low: Vec, w: number, wLow = w): void {
    const s = limb & 1, l = limb < 2 ? this.rig.arm[s] : this.rig.leg[s], P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end]; if (limb < 2) this.arm(g, s); else this.leg(g, s);
    // The elbow is a hinge: which way it is turned and how far it is folded are blended, not the forearm's direction, which would pass through "folded flat" and come out on the other side.
    const hinge = (o: Vec, a: Vec, b: Vec): number => { cross(o, a, b); const n = norm(o), f = Math.atan2(n, dot(a, b)); if (n < 0.06) { vset(o, 1, 0, 0); qrot(o, l.fLo, o); qrot(o, P.W[l.mid], o); perp(o, a); } return f; };
    vsub(V4, M, S); norm(V4); vsub(V5, E, M); norm(V5); const f0 = hinge(V1, V4, V5), f1 = hinge(V2, up, low); for (let i = 0; i < 3; i++) V4[i] += (up[i] - V4[i]) * w; norm(V4); perp(V1, V4); perp(V2, V4); cross(V3, V1, V2);
    let turn = Math.atan2(dot(V3, V4), dot(V1, V2)); const f = f0 + (f1 - f0) * wLow; if (limb < 2 && Math.abs(turn) > 1.9) { // nearly half a turn either way: the forearm goes round in front of him, not behind his back
      vset(V6, 0, 0.6, 1); qrot(V6, P.W[this.ids.upper], V6); cross(V3, V4, V1); const front = (a: number): number => { for (let i = 0; i < 3; i++) V5[i] = V1[i] * Math.cos(a) + V3[i] * Math.sin(a); cross(V5, V5, V4); return dot(V5, V6); }, other = turn - Math.sign(turn) * 2 * Math.PI; if (front(other / 2) > front(turn / 2) + 0.1) turn = other; }
    cross(V3, V4, V1); const ca = Math.cos(turn * wLow), sa = Math.sin(turn * wLow); for (let i = 0; i < 3; i++) V1[i] = V1[i] * ca + V3[i] * sa; cross(V3, V1, V4); for (let i = 0; i < 3; i++) V5[i] = V4[i] * Math.cos(f) + V3[i] * Math.sin(f);
    vmad(M, S, V4, l.a); vmad(E, M, V5, l.b); this.orient(l, V1); vcopy(this.now[limb], V4);
    if (limb < 2) { qcopy(this.handQ[s], P.W[l.mid]); this.dressArm(g, s); } else { qaxis(QD, 1, 0, 0, 0.5); qmul(P.W[l.end], P.W[l.mid], QD); this.dressLeg(g, s); }
  }

  /**
   * An elbow resting against the ribs is pushed off by one pass and brought back by the next, and would dither for ever. So the
   * answer is approached, half of the way each tick, along the circle the joint can move on. The hand or foot does not notice.
   */
  private settle(l: LimbDef, limb: number, T: Vec, min: number): void {
    if (!this.known || this.turn <= 0 || this.loose[limb]) return; const P = this.pose, S = P.P[l.root]; vsub(V1, P.P[l.end], S); if (norm(V1) < 1e-4) return; vcopy(V2, this.ref[limb]); vcopy(V3, this.now[limb]); if (perp(V2, V1) < 0.2 || perp(V3, V1) < 0.2) return; cross(V4, V2, V3);
    const a = Math.atan2(dot(V4, V1), dot(V2, V3)), left = a * Math.exp(-this.turn * 42); if (Math.abs(left) < 0.002) return; cross(V4, V1, V3); for (let i = 0; i < 3; i++) VQ[i] = V3[i] * Math.cos(left) - V4[i] * Math.sin(left); const t = this.turn; this.turn = 0; this.two(l, T, VQ, min, limb); this.turn = t;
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
    vmad(push, push, V2, -dot(push, V2)); const m = len(push); const cap = Math.min(0.2, h * 0.9 * smooth(0.01, 0.1, h)); if (m > cap) vmul(push, push, cap / m); // a nearly straight limb must not flip over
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
  /** Limbs whose elbow or knee the contact solver (grapple/press.ts) has already placed, both bodies considered: the goal's pole is where it is, and only the shoulder's own range may argue. */ readonly led = [false, false, false, false];
  private readonly near: WorldCapsule[] = [];
  /** Volumes a limb between S and E could touch at all, so the search below tests a handful and not thirty. */
  private gather(l: LimbDef, S: Vec, E: Vec, r: number, sets: (WorldCapsule[] | undefined)[], skip: string): void {
    const N = this.near; N.length = 0; const R = Math.max(l.a, l.b) * 0.96 + r; for (const set of sets) if (set) for (const c of set) { if (c.name === skip) continue; segSeg(HIT, S, E, c.a, c.b); if (HIT.d < R + c.r) N.push(c); }
  }
  private hug(l: LimbDef, limb: number, T: Vec, want: Vec, min: number, rUp: number, rLo: number, sets: (WorldCapsule[] | undefined)[], skip: string): number {
    const P = this.pose, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end], D = C1, u = C2, v = C3, arm = limb < 2, floor = arm ? 0.05 : 0.06;
    vsub(D, T, S); const reach = norm(D), max = (l.a + l.b) * 0.9985, near = reach / ((l.a + l.b) * min); if (near < 1 && this.swings[limb]) { /* nearer than a folded limb can come there is no telling which way to point: the less, the more it stays where it was */ vadd(C5, this.lay[limb][0], this.lay[limb][1]); if (norm(C5) > 0.05) { const q = near * near; for (let i = 0; i < 3; i++) D[i] = C5[i] + (D[i] - C5[i]) * q; norm(D); } } const c = clampN(reach, (l.a + l.b) * min, max), x = (c * c + l.a * l.a - l.b * l.b) / (2 * c), h = Math.sqrt(Math.max(0, l.a * l.a - x * x)); vmad(E, S, D, c);
    vcopy(u, want); if (perp(u, D) < 0.05) { vset(u, 0, 0, 1); if (perp(u, D) < 0.05) { vset(u, 1, 0, 0); perp(u, D); } } cross(v, D, u);
    const led = this.led[limb]; if (led) this.near.length = 0; else this.gather(l, S, E, Math.max(rUp, rLo), sets, skip);
    const base = P.W[arm ? this.ids.upper : this.ids.hips], sd = limb & 1 ? -1 : 1, bend = Math.acos(clampN((c * c - l.a * l.a - l.b * l.b) / (2 * l.a * l.b), -1, 1)) * R2D, N = this.near, set = (a: number): void => { const cs = Math.cos(a), sn = Math.sin(a); for (let i = 0; i < 3; i++) { C4[i] = u[i] * cs + v[i] * sn; M[i] = S[i] + D[i] * x + C4[i] * h; } };
    const cost = (a: number): number => {
      set(a); let k = (arm ? 5 : 9) * (1 - Math.cos(a)); // centimetres of overlap, squared, against leaving the authored direction
      for (const q of N) { segSeg(HIT, S, M, q.a, q.b); let d = (rUp + q.r - 0.012 - HIT.d) * 100; if (d > 0 && HIT.s > 0.3) k += d * d * smooth(0.3, 0.5, HIT.s); segSeg(HIT, M, E, q.a, q.b); d = (rLo + q.r - 0.012 - HIT.d) * 100; if (d > 0 && HIT.s < 0.85) k += d * d * (1 - smooth(0.7, 0.85, HIT.s)); }
      const y = (floor - M[1]) * 100; if (y > 0) k += 2 * y * y;
      for (let i = 0; i < 3; i++) { R4[i] = (D[i] * x + C4[i] * h) / l.a; R5[i] = -C4[i]; } qrotInv(R4, base, R4); qrotInv(R5, base, R5); perp(R5, R4); k += JOINT * (arm ? armCost(R4, R5, sd, 1) : legCost(R4, R5, sd, bend, 1));
      return k;
    };
    let a0 = 0, best: number; const first = !this.swings[limb];
    if (!first) { vcopy(C5, this.at[limb]); if (perp(C5, D) > 0.12) a0 = Math.atan2(dot(C5, v), dot(C5, u)); }
    const sent = this.through === limb; if (led && !sent) a0 = 0; let a = sent ? 0 : a0; best = sent ? 0 : cost(a0); if (!sent) { // a blow does not look for room: it goes where the technique puts it, as fast as a joint can
    // somewhere much better on the far side of an obstacle is worth going round for, but only much better, or it would dither
    let far = a0, fc = best; for (let i = 0; i < (led ? 0 : 12); i++) { const q = -Math.PI + (i * Math.PI) / 6, k = cost(q); if (k < fc) { fc = k; far = q; } }
    if (!led && first || fc < best * 0.35 - 12) { a = far; best = fc; } for (const st of STEPS) for (const sg of [-1, 1]) for (let n = 0; n < 3; n++) { const k = cost(a + st * sg); if (k >= best - 1e-6) break; best = k; a += st * sg; } }
    if (led && !first) { vcopy(C5, this.at[limb]); a0 = perp(C5, D) > 0.12 ? Math.atan2(dot(C5, v), dot(C5, u)) : a; }
    if (!first && this.turn > 0) { let d = a - a0; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); const mx = (led ? (arm ? 26 : 20) : arm ? 13 : 9) * (this.loose[limb] ? 2 : 1) * this.turn * this.share; a = a0 + clampN(d * (sent || led ? 1 : 0.6), -mx, mx); }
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
  /** On his feet he plans his limbs as if he were alone. Finding a way round somebody else has several answers, and a plan that changes between them from tick to tick is a limb that flickers; where two bodies meet they are parted afterwards (flesh.ts). */
  arm(g: Goals, s: number, opp?: CapsuleSet): void {
    if (this.close) { this.armClose(g, s, opp); return; } if (this.alone) opp = undefined;
    const P = this.pose, rig = this.rig, n = s ? 'R' : 'L', l = rig.arm[s], qw = g.d[lo(s) + L_QW], Wh = this.handQ[s], T = this.wrist[s], pole = VP;
    vcopy(pole, g.pole[s]); const R = this.caps.by;
    for (let it = 0; it < 4; it++) {
      if (it === 0) { if (qw > 0) qcopy(Wh, g.q[s]); else { vcopy(T, g.pos[s]); this.two(l, T, pole, LIMITS.elbowMin, s); qcopy(Wh, P.W[l.mid]); } }
      // the goal is the palm, the chain ends at the wrist
      qrot(V4, Wh, rig.palmPoint[s]); vsub(T, g.pos[s], V4);
      if (T[1] < 0.045) T[1] = 0.045; this.inFront(T, s);
      this.clear(T, 0.03); this.offJoint(T, s);
      this.miss[s] = this.two(l, T, pole, LIMITS.elbowMin, s); this.wristLimit(g, s, qw, Wh);
      if (it < 3) this.swivel(l, pole, R['uarm' + n].r, R['farm' + n].r, [this.caps.torso, opp?.torso, opp?.arms, opp?.legs], 'neck', 0.05);
    }
    this.relieve(l, s, T, LIMITS.elbowMin); this.settle(l, s, T, LIMITS.elbowMin); if (qw > 0) this.wristLimit(g, s, qw, Wh); else qcopy(Wh, P.W[l.mid]);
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
  /** A man who lies rests on his shoulders as much as on his back: neither goes deeper into the canvas than flesh gives. The whole of him is raised by what is missing. */
  onShoulders(): void { let up = 0; const P = this.pose.P; for (let s = 0; s < 2; s++) { const y = this.caps.by[s ? 'uarmR' : 'uarmL'].r - 0.03 - P[this.rig.arm[s].root][1]; if (y > up) up = y; } if (up > 0) for (const p of P) p[1] += up; }
  /** Last resort after a seam: lift the body off the canvas and re-hang any limb that is still under it. */
  /** A limb of a man on the canvas that is a little inside it is lifted out whole, at hip or shoulder: elbow and knee keep their bend and the side they are on. */
  private rise(limb: number): void {
    const s = limb & 1, leg = limb > 1, l = leg ? this.rig.leg[s] : this.rig.arm[s], P = this.pose, R = P.P[l.root], M = P.P[l.mid], E = P.P[l.end]; let most = 0;
    for (let it = 0; it < 2; it++) {
      vcopy(V5, E); const r = leg ? 0.055 : 0.04; if (V5[1] < r) V5[1] = r; /* the foot is turned up afterwards (footUp) */ let turn = 0; const need = (X: Vec, y: number): void => { const dy = X[1] - R[1], d = Math.hypot(X[0] - R[0], dy, X[2] - R[2]); if (y - X[1] > 1e-4 && d > 0.05) { const t = Math.asin(clampN((y - R[1]) / d, -1, 0.95)) - Math.asin(clampN(dy / d, -1, 1)); if (t > turn) { turn = t; vcopy(V4, X); } } };
      need(M, r); need(E, V5[1]); turn = Math.min(turn, 0.8 - most); if (turn < 1e-3) return; most += turn; vset(V1, V4[0] - R[0], 0, V4[2] - R[2]); if (norm(V1) < 0.03) return; qaxis(QD, -V1[2], 0, V1[0], turn); vcopy(V4, R);
      const from = leg ? l.root : this.ids[s ? 'deltR' : 'deltL'] ?? l.root; for (let i = 0; i < this.rig.n; i++) { let j = i; while (j >= 0 && j !== l.root && j !== from) j = this.rig.parent[j]; if (j < 0) continue; vsub(V2, P.P[i], V4); qrot(V2, QD, V2); vadd(P.P[i], V4, V2); qmul(QB, QD, P.W[i]); qcopy(P.W[i], QB); }
      if (!leg) { qmul(QB, QD, this.fore[s]); qcopy(this.fore[s], QB); qmul(QB, QD, this.handQ[s]); qcopy(this.handQ[s], QB); }
    }
  }
  aboveCanvas(/** limbs come from masses that rest on it already */ laid = false, /** limbs are lifted whole */ whole = false): void {
    this.caps.update(); let up = 0; for (const c of this.caps.torso) { const y = c.r * 0.9 - 0.012 - Math.min(c.a[1], c.b[1]); if (y > up) up = y; } if (up > 0) for (const p of this.pose.P) p[1] += up;
    if (laid) return; if (whole) { for (let limb = 0; limb < 4; limb++) this.rise(limb); this.footUp(0); this.footUp(1); return; } if (this.close) { for (let limb = 0; limb < 4; limb++) this.lift(limb); return; }
    for (let limb = 0; limb < 4; limb++) {
      const s = limb & 1, leg = limb > 1, l = leg ? this.rig.leg[s] : this.rig.arm[s], P = this.pose, M = P.P[l.mid], E = P.P[l.end], r = leg ? 0.055 : 0.04; vcopy(V5, E); if (V5[1] < r) V5[1] = r; if (leg) this.sole(s, P.W[l.end], V5); if (M[1] >= r && V5[1] - E[1] < 0.003) continue;
      vcopy(VP, M); if (VP[1] < r) VP[1] = r; vsub(VP, VP, P.P[l.root]); vsub(V1, V5, P.P[l.root]); norm(V1); if (perp(VP, V1) < 0.035) { vset(V2, 1, 0, 0); qrot(V2, l.fLo, V2); qrot(V2, P.W[l.mid], V2); cross(VP, V1, V2); } if (leg) { this.two(l, V5, VP, LIMITS.kneeMin, limb); this.dressLeg(DUMMY, s); } else { qrel(QD, P.W[l.mid], P.W[l.end]); this.two(l, V5, VP, LIMITS.elbowMin, limb); qmul(this.handQ[s], P.W[l.mid], QD); this.dressArm(this.lastG, s); }
    }
    this.footUp(0); this.footUp(1);
  }
  /** A hip that is already on the floor cannot lift a pointed foot any further: the canvas turns the foot up instead. */
  footUp(s: number, share = 1): void {
    const P = this.pose, l = this.rig.leg[s], A = P.P[l.end], toe = P.P[this.ids[s ? 'toeR' : 'toeL']], r = 0.03; if (toe[1] >= r || this.plant[s]) return;
    vsub(V1, toe, A); const L = len(V1), h = Math.hypot(V1[0], V1[2]), y = clampN(r - A[1], -L, L), flat = Math.sqrt(Math.max(0, L * L - y * y)); vset(V3, 0, 1, 0); qrot(V3, P.W[l.end], V3); const w = 1 - h / L, x = V1[0] + V3[0] * L * w, z = V1[2] + V3[2] * L * w, m = Math.hypot(x, z); if (m < 1e-3) return; // a foot pointing straight down is turned toward its instep
    vset(V2, (x / m) * flat, y, (z / m) * flat); norm(V1); norm(V2); qarc(QD, V1, V2); if (share < 1) qslerp(QD, NONE, QD, share); qmul(P.W[l.end], QD, P.W[l.end]); this.dressLeg(DUMMY, s);
  }
  private lastG: Goals = DUMMY;
  /**
   * Hand and shoulder (foot and hip) stay where they are; the elbow or knee swings round the line between them until the socket can bear it.
   * It goes downhill from where it is to the first place that is good enough, so what moves a little at the root moves a little here.
   */
  relieve(l: LimbDef, limb: number, T: Vec, min: number, foot: Quat | null = null): boolean {
    const P = this.pose, arm = limb < 2, S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end], base = P.W[arm ? this.ids.upper : this.ids.hips], e = limb & 1 ? -1 : 1, D = R1, u = R2, v = R3, d = R4, f = R5; vsub(D, E, S); const c = norm(D); if (c < 1e-3) return false; vsub(u, M, S); const x = dot(u, D), h = perp(u, D); if (h < 1e-4) return false;
    const bend = Math.acos(clampN((c * c - l.a * l.a - l.b * l.b) / (2 * l.a * l.b), -1, 1)) * R2D; qrotInv(D, base, D); qrotInv(u, base, u); cross(v, D, u); if (foot) { vset(R6, 0, 0, 1); qrot(R6, foot, R6); qrotInv(R6, base, R6); }
    const more = this.forced, R = RANGE.ankle, turnMost = foot ? R.turn + (R.turnBent - R.turn) * smooth(5, 50, bend) + R.more * more : 0, cost = (a: number): number => {
      const cs = Math.cos(a), sn = Math.sin(a); for (let i = 0; i < 3; i++) { const m = u[i] * cs + v[i] * sn; d[i] = (D[i] * x + m * h) / l.a; f[i] = -m; } perp(f, d); let k = arm ? armCost(d, f, e, more) : legCost(d, f, e, bend, more);
      if (foot) { for (let i = 0; i < 3; i++) R7[i] = (D[i] * c - d[i] * l.a) / l.b; vcopy(R8, R6); if (perp(R8, R7) > 0.3) { for (let i = 0; i < 3; i++) f[i] = u[i] * cs + v[i] * sn; perp(f, R7); cross(R9, f, R8); const t = Math.abs(Math.atan2(dot(R9, R7), dot(f, R8))) * R2D - turnMost + 5; if (t > 0) k += t * t; } }
      return k + 0.15 * a * a * R2D * R2D;
    };
    const c0 = cost(0); if (c0 < 0.05) return false; const st = 0.14; let sg = cost(0.02) <= cost(-0.02) ? 1 : -1, a = 0, k = c0, next = cost(st * sg); if (next >= k) { next = cost(-st * sg); if (next < k) sg = -sg; }
    let n = 0; while (next < k && n++ < 21) { a += st * sg; k = next; next = cost(a + st * sg); } let lo1 = a - st, hi1 = a + st; for (let i = 0; i < 9; i++) { const p = lo1 + (hi1 - lo1) * 0.382, q = lo1 + (hi1 - lo1) * 0.618; if (cost(p) < cost(q)) hi1 = q; else lo1 = p; } a = (lo1 + hi1) / 2; if (Math.abs(a) < 1e-3) return false;
    for (let i = 0; i < 3; i++) VQ[i] = u[i] * Math.cos(a) + v[i] * Math.sin(a); qrot(VQ, base, VQ); const t = this.turn; this.turn = 0; this.two(l, T, VQ, min, limb); this.turn = t; return true;
  }
  /** Lay a limb: upper bone along `up`, elbow or knee bent by `bend` (radians) towards `fold`, hand or foot turned as `end` says. World directions. */
  place(limb: number, up: Vec, fold: Vec, bend: number, end: Quat): void {
    const s = limb & 1, l = limb < 2 ? this.rig.arm[s] : this.rig.leg[s], P = this.pose; P.fk(l.root); vmad(P.P[l.mid], P.P[l.root], up, l.a); const c = Math.cos(bend) * l.b, n = Math.sin(bend) * l.b, M = P.P[l.mid], E = P.P[l.end]; for (let i = 0; i < 3; i++) E[i] = M[i] + up[i] * c + fold[i] * n;
    cross(X, up, fold); this.orient(l, X); if (limb < 2) { qcopy(this.handQ[s], end); this.dressArm(this.lastG, s); } else { qcopy(P.W[l.end], end); this.dressLeg(this.lastG, s); }
  }
  /** Hand against the forearm, foot in the world: the rest of the limb stays as it is. */
  setHand(s: number, rel: Quat): void { const P = this.pose; qcopy(P.W[this.rig.arm[s].mid], this.fore[s]); qmul(this.handQ[s], this.fore[s], rel); qcopy(P.W[this.rig.arm[s].root], P.W[this.ids[s ? 'uarmTR' : 'uarmTL']]); this.dressArm(this.lastG, s); }
  setFoot(s: number, q: Quat): void { qcopy(this.pose.W[this.rig.leg[s].end], q); this.dressLeg(this.lastG, s); }
  /** Roll of the upper arm in its socket, radians, as a turn about the bone. */
  private rolledArm(s: number): number { const l = this.rig.arm[s], e = s ? -1 : 1, up = this.pose.W[this.ids.upper], q = this.pose.W[l.root]; qrot(T3, q, l.dUp); qrotInv(T3, up, T3); qrot(T4, q, this.an.fold[s]); qrotInv(T4, up, T4); perp(T4, T3); armZero(X, T3, e); cross(Y, X, T4); return Math.atan2(dot(Y, T3), dot(X, T4)); }
  /** Everything downstream of the two arm segments: twist, deltoid, hand, fingers. */
  private dressArm(g: Goals, s: number): void {
    const P = this.pose, W = P.W, id = this.ids, n = s ? 'R' : 'L', l = this.rig.arm[s], hand = l.end, Wh = this.handQ[s];
    qcopy(W[hand], Wh); qcopy(this.fore[s], W[l.mid]);
    // share the forearm's twist
    qrel(QA, W[l.mid], Wh); const tw = twistAngle(QA, l.dLo); vcopy(T1, l.dLo);
    qaxis(QB, T1[0], T1[1], T1[2], tw * 0.72); qmul(W[id['farmT' + n]], W[l.mid], QB); qaxis(QB, T1[0], T1[1], T1[2], tw * 0.22); qmul(QC, W[l.mid], QB);
    // upper arm: deltoid follows half the swing, biceps half the twist
    // How far that is, is read from the same zero as the range of the shoulder (anatomy.ts): it never passes half a turn, and says something for an arm overhead too.
    const clav = W[id['clav' + n]]; vcopy(T2, l.dUp); let ut = this.rolledArm(s) - this.an.roll[s];
    if (this.known && this.turn > 0 && !this.close) { const top = 13 * this.turn; ut = this.rolled[s] + clampN(ut - this.rolled[s], -top, top); } this.rolledNow[s] = ut; // only the skin's share of the twist: it may lag, it may not whip
   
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
    let raw = twistAngle(QA, a);
    if (this.known && this.winds && !this.close) { const w = this.wound[s], near = raw - 2 * Math.PI * Math.round((raw - w) / (2 * Math.PI)); if (Math.abs(near) < 3.9) raw = near; this.windNow[s] = raw; } // plus and minus half a turn are the same hand: stay on the side it came from, or the forearm would unwind in a frame
    else qw *= 1 - smooth(2.1, 2.9, Math.abs(raw)); // half a turn away there is no right answer: let the wrist go neutral
    qaxis(QB, a[0], a[1], a[2], -raw); qmul(QC, QB, QA); qlog(T1, QC); const tw = this.handRange(T1, raw, s, g.d[CURL + s]); // the forearm winds first and takes the wrist's own axes along
    vmul(T1, T1, qw); qexp(QC, T1); qaxis(QB, a[0], a[1], a[2], tw * qw); qmul(QC, QB, QC); qmul(out, F, QC);
  }
  /**
   * A bend of the wrist (rotation vector in the hand's frame) and a turn of the forearm, kept in range. An open hand bends a long way
   * back when it props him up; a clenched one hardly at all: the tendons that close it hold it straight, and nobody hits with a bent wrist.
   */
  private handRange(b: Vec, turn: number, s: number, curl: number): number {
    const e = s ? -1 : 1, an = this.an, R = RANGE.wrist, x = an.hx[s], y = an.hy[s], m = this.forced * R.more, fist = smooth(0.5, 0.9, curl), to = (v: number, w: number): number => (v + (w - v) * fist + m) / R2D, f0 = an.wrist[s], d0 = an.wristSide[s];
    const f = soften(f0 - e * dot(b, x), -to(R.ext, 30), to(R.flex, 34)), d = soften(d0 - e * dot(b, y), -to(R.ulnar, 16), to(R.radial, 11)); for (let i = 0; i < 3; i++) b[i] = -e * (x[i] * (f - f0) + y[i] * (d - d0));
    const F = RANGE.forearm, n = F.more * this.forced; return (an.thumb[s] - soften(an.thumb[s] - turn * e, -(F.out + n) / R2D, (F.in + n) / R2D)) * e;
  }
  /** Turn a wanted hand rotation `q` toward `to` by `w`, the way a hand turns: the forearm winds, within its range, and the wrist bends. Between two rotations half a turn apart a plain blend goes round either side. */
  turnHand(q: Quat, to: Quat, s: number, w: number): void {
    const F = this.fore[s], a = this.rig.arm[s].dLo, part = (x: Quat, o: Vec): number => { qrel(QA, F, x); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; const t = twistAngle(QA, a); qaxis(QB, a[0], a[1], a[2], -t); qmul(QC, QB, QA); qlog(o, QC); return this.handRange(o, t, s, 1); };
    const t0 = part(q, V5), t1 = part(to, V6), t = t0 + (t1 - t0) * w; for (let i = 0; i < 3; i++) V5[i] += (V6[i] - V5[i]) * w; qexp(QC, V5); qaxis(QB, a[0], a[1], a[2], t); qmul(QC, QB, QC); qmul(q, F, QC);
  }
  /** How far the fingers and the thumb of a hand are closed, 0..1. */ closed(s: number, thumb: boolean): number { return this.lastG.d[(thumb ? THUMB : CURL) + s]; }
  /** Close or open them; whatever dresses the arm again this tick keeps it. */ close_(s: number, fingers: number, thumb: number): void { this.lastG.d[CURL + s] = fingers; this.lastG.d[THUMB + s] = thumb; this.fingers(this.lastG, s, s ? 'R' : 'L'); }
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
    if (this.loose[limb] || this.alone) opp = undefined; // a kick is meant to touch him: his body does not push the knee aside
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
    this.relieve(l, limb, T, LIMITS.kneeMin, qw > 0 && this.plant[s] ? g.q[limb] : null); this.settle(l, limb, T, LIMITS.kneeMin); this.ankleLimit(g, s, qw, Wf); // the foot goes with the shin as it stands now
    vcopy(V6, T); if (this.plant[s] && qw > 0) this.ballStays(g, s, Wf, T); else this.sole(s, Wf, T); { if (dist(V6, T) > 1e-4) { const t = this.turn; this.turn = 0; vcopy(VQ, this.now[limb]); this.two(l, T, VQ, LIMITS.kneeMin, limb); this.turn = t; } }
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
  /** Direction of a solved elbow or knee: unit, across the line from root to end (written to `axis`). */
  kneeOf(o: Vec, axis: Vec, limb: number): Vec { const P = this.pose, l = limb < 2 ? this.rig.arm[limb] : this.rig.leg[limb & 1]; vsub(axis, P.P[l.end], P.P[l.root]); norm(axis); vsub(o, P.P[l.mid], P.P[l.root]); if (perp(o, axis) < 0.004) { vset(o, 1, 0, 0); qrot(o, l.fLo, o); qrot(o, P.W[l.mid], o); cross(V1, axis, o); vcopy(o, V1); norm(o); } return o; }
  /** A limb whose joints are known already (a falling body's): laid along them, turned the way the elbow or knee points. No solving, so nothing to choose between. */
  private readonly dirU = [v3(), v3(), v3(), v3()]; private readonly rollU = [0, 0, 0, 0];
  lay3(limb: number, root: Vec, mid: Vec, end: Vec, hinge: Vec, g: Goals): void {
    const s = limb & 1, arm = limb < 2, l = arm ? this.rig.arm[s] : this.rig.leg[s], P = this.pose; if (!arm) P.fk(l.root); const S = P.P[l.root], M = P.P[l.mid], E = P.P[l.end]; const low = arm ? 0.045 : 0.06, down = (from: Vec, to: Vec, o: Vec, n: number): void => { vsub(o, to, from); norm(o); const y = clampN((low - from[1]) / n, -1, 1); if (o[1] < y) { const h = Math.hypot(o[0], o[2]) || 1e-6, f = Math.sqrt(1 - y * y) / h; o[0] *= f; o[2] *= f; o[1] = y; } }; // its own shoulder is a little off the mass that stands for it: aim at the joints, and lie on the canvas
    down(S, mid, V4, l.a); vmad(M, S, V4, l.a); down(M, end, V5, l.b); vmad(E, M, V5, l.b); vsub(this.lay[limb][0], M, S); vsub(this.lay[limb][1], E, M); // the hinge is carried from the mass's own segment to the drawn one, and on from the upper to the lower; taken over as it is, it can lie along a segment and say nothing
    const e = s ? -1 : 1, base = P.W[arm ? this.ids.upper : this.ids.hips], cb = clampN(dot(V4, V5), -1, 1), bend = Math.min(Math.acos(cb), ((arm ? RANGE.elbow.flex : RANGE.knee.flex) + 4) / R2D); vsub(V1, mid, root); norm(V1); qarc(QD, V1, V4); qrot(V6, QD, hinge); cross(V2, V6, V4); perp(V2, V4); vcopy(R5, V5); const sn = perp(R5, V4), w = smooth(0.08, 0.35, sn); for (let i = 0; i < 3; i++) V2[i] += (R5[i] - V2[i]) * w; if (perp(V2, V4) < 0.1) vcopy(V2, R5); // where the elbow folds to: a bent limb shows it, a straight one takes it from the hinge
    qrotInv(R4, base, V4); qrotInv(R5, base, V2); const lies = rollOf(arm, R4, R5, e); socket(arm, R4, R5, e, bend * R2D, 1);
    if (this.known && this.turn > 0) { const was = this.dirU[limb], a = Math.acos(clampN(dot(was, R4), -1, 1)), top = (arm ? 30 : 22) * this.turn; if (a > top && len(was) > 0.5) { vcopy(R6, R4); if (perp(R6, was) > 1e-3) { for (let i = 0; i < 3; i++) R7[i] = was[i] * Math.cos(top) + R6[i] * Math.sin(top); qarc(QD, R4, R7); qrot(R5, QD, R5); vcopy(R4, R7); socket(arm, R4, R5, e, bend * R2D, 1); } } } { qrot(V4, base, R4); down(S, vadd(V6, S, V4), V4, l.a); qrotInv(R4, base, V4); perp(R5, R4); } vcopy(this.dirU[limb], R4); // upper and lower arm are one hinge, and how it is rolled in its socket never whips
    { vset(R6, 0, 1, 0); qrotInv(R6, base, R6); const to = rollAbove(arm, R4, lies, rollOf(arm, R4, R5, e), e, bend, R6, (low - S[1] - dot(R4, R6) * l.a) / l.b), was = this.rollU[limb], now = this.known && this.turn > 0 ? was + clampN(to - was, -20 * this.turn, 20 * this.turn) : to; this.rollU[limb] = now; if (now !== to) rolled(R5, arm, R4, now, e); }
    qrot(V4, base, R4); qrot(V2, base, R5); vmad(M, S, V4, l.a); for (let i = 0; i < 3; i++) V5[i] = V4[i] * Math.cos(bend) + V2[i] * Math.sin(bend); down(M, vadd(V6, M, V5), V5, l.b); vmad(E, M, V5, l.b); vcopy(V2, V5); if (perp(V2, V4) < 0.02) qrot(V2, base, R5); cross(V6, V4, V2); this.orient(l, V6);
    vsub(V6, E, S); norm(V6); vsub(this.now[limb], M, S); perp(this.now[limb], V6);
    if (arm) { qcopy(this.handQ[s], P.W[l.mid]); this.dressArm(g, s); } else { qcopy(P.W[l.end], g.q[limb]); this.ankleLimit(g, s, 0.8, P.W[l.end]); this.dressLeg(g, s); this.footUp(s); }
  }
  /** Rotation of the forearm as the bones have it, before the skin's share of the twist (dressArm) is mixed in. */ readonly fore = [q4(), q4()];
  /** Hang a leg between the hip where it is now and a given ankle and foot. Nothing is chosen here: the knee points where it is told. */
  hang(s: number, ankle: Vec, foot: Quat, knee: Vec): void { const P = this.pose, l = this.rig.leg[s], t = this.turn; P.fk(l.root); this.turn = 0; vcopy(VQ, this.now[2 + s]); this.two(l, ankle, knee, LIMITS.kneeMin, 2 + s); vcopy(this.now[2 + s], VQ); this.turn = t; /* the solver's memory of its own answer is left alone, or the two would chase each other */ qcopy(P.W[l.end], foot); this.dressLeg(this.lastG, s); }
  /** Same for an arm: wrist, elbow direction, and the hand as it is turned against the forearm. */
  hangArm(s: number, wrist: Vec, hand: Quat, elbow: Vec): void { const P = this.pose, l = this.rig.arm[s], t = this.turn; P.fk(l.root); vcopy(V5, wrist); this.turn = 0; vcopy(VQ, this.now[s]); this.two(l, V5, elbow, 0.1, s); vcopy(this.now[s], VQ); this.turn = t; qmul(this.handQ[s], P.W[l.mid], hand); this.dressArm(this.lastG, s); }
  private readonly other: WorldCapsule[][] = [[], []];
  private otherLeg(s: number): WorldCapsule[] { if (!this.other[s].length) { const n = s ? 'L' : 'R'; this.other[s].push(this.caps.by['thigh' + n], this.caps.by['shin' + n]); } return this.other[s]; }
  /** Lift the ankle until heel, ball and toes are on or above the canvas. */
  sole(s: number, q: Quat, T: Vec): void {
    const r = this.rig.rest, a = this.rig.leg[s].end, t = this.ids[s ? 'toeR' : 'toeL'], h = r[a * 3 + 1]; let low = 1e9;
    vset(T1, 0, -h, -0.045 * this.rig.k); qrot(T1, q, T1); low = Math.min(low, T1[1]);
    vset(T1, r[t * 3] - r[a * 3], -h, r[t * 3 + 2] - r[a * 3 + 2]); qrot(T1, q, T1); low = Math.min(low, T1[1]);
    // when the heel is up the toes bend, so the tip only counts while the foot is not pointing down hard onto them
    vset(T1, 0, -h * 0.2, 0.2 * this.rig.k); qrot(T1, q, T1); low = Math.min(low, T1[1] + 0.05);
    if (T[1] + low < 0) T[1] = -low;
  }
  /** `q`, how a hand or a foot is wanted, made into how it can stand on the arm or leg as that hangs now. */
  able(limb: number, q: Quat): Quat { const s = limb & 1, g = ABLE; qcopy(g.q[limb], q); g.d[lo(limb) + L_QW] = 1; if (limb > 1) { this.ankleLimit(g, s, 1, q); return q; } g.d[CURL + s] = 0; const l = this.rig.arm[s], keep = q4(); qcopy(keep, this.pose.W[l.mid]); qcopy(this.pose.W[l.mid], this.fore[s]); this.wristLimit(g, s, 1, q); qcopy(this.pose.W[l.mid], keep); return q; }
  private ankleLimit(g: Goals, s: number, qw: number, out: Quat): void {
    const F = this.pose.W[this.rig.leg[s].mid];
    // relaxed foot: slightly pointed
    qaxis(QD, 1, 0, 0, 0.35); qmul(QD, F, QD);
    if (qw <= 0) { qcopy(out, QD); return; }
    qrel(QA, F, g.q[2 + s]); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; qlog(T1, QA); qw *= 1 - smooth(1.7, 2.6, len(T1)); vset(T2, 0, 1, 0); const yaw = twistAngle(QA, T2); qaxis(QB, 0, 1, 0, -yaw); qmul(QC, QB, QA); qlog(T1, QC); T1[1] = yaw; this.footRange(T1, s); qaxis(QB, 0, 1, 0, T1[1]); T1[1] = 0; qexp(QA, T1); qmul(QA, QB, QA); qmul(QA, F, QA); if (qw < 1) qslerp(out, QD, QA, qw); else qcopy(out, QA);
  }
  /** How the foot may stand on the shin: toes come up further when the knee is bent, the sole turns in more than out, and only a bent knee lets the shin turn. */
  footRange(b: Vec, s: number): void {
    const P = this.pose, l = this.rig.leg[s], e = s ? -1 : 1, R = RANGE.ankle, m = this.forced * R.more; vsub(T3, P.P[l.mid], P.P[l.root]); vsub(T4, P.P[l.end], P.P[l.mid]); norm(T3); norm(T4); const knee = Math.acos(clampN(dot(T3, T4), -1, 1)) * R2D, soft = smooth(5, 50, knee), t = (R.turn + (R.turnBent - R.turn) * soft + m) / R2D;
    b[0] = soften(b[0], -(R.up + (R.upBent - R.up) * soft + m) / R2D, (R.down + m) / R2D); b[1] = soften(b[1], -t, t); b[2] = -e * soften(-e * b[2], -(R.ev + m) / R2D, (R.inv + m) / R2D);
  }
}
const ABLE = new Goals(); const NONE = q4(), DUMMY = new Goals(), BACK = { flex: 0, ext: RANGE.back.ext, side: RANGE.back.side, turn: RANGE.back.turn };
/** 0 to 1 with a soft start and end, straight in between. */ const ramp = (t: number): number => { const x = t < 0 ? 0 : t > 1 ? 1 : t; return 0.45 * x + 0.55 * x * x * (3 - 2 * x); };
const C1 = v3(), C2 = v3(), C3 = v3(), C4 = v3(), C5 = v3(), STEPS = [0.24, 0.08, 0.025], /** centimetres squared of overlap that one degree squared past a joint's range is worth */ JOINT = 0.25;
const R1 = v3(), R2 = v3(), R3 = v3(), R4 = v3(), R5 = v3(), R6 = v3(), R7 = v3(), R8 = v3(), R9 = v3();
const V1 = v3(), V2 = v3(), V3 = v3(), V4 = v3(), V5 = v3(), V6 = v3(), VP = v3(), VQ = v3();
