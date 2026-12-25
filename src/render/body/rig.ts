/**
 * Runtime rig. Every bone's rest orientation is the identity in body axes (+Y up, +Z front, +X left), so a
 * bone's world quaternion maps bind-pose directions straight to world directions and FK is
 * p(child) = p(parent) + W(parent) * (rest(child) - rest(parent)).
 */
import { type Quat, type Vec, cross, dist, norm, perp, q4, qbasis, v3, vcopy, vsub } from '../core/q';

export interface RawBody {
  lo: number[]; hi: number[]; joints: number[][]; eye: Record<'L' | 'R', { c: number[]; r: number }>;
  anchors: Record<string, number[]>; capsules: [string, number, ...number[]][]; tip: Record<'L' | 'R', number[]>; spots: { p: number[]; n: number[]; uv: number[]; dn: number[]; sd: number[] }[]; toeTip: Record<'L' | 'R', number[]>;
}
export interface RawBodies {
  bones: { name: string; parent: number }[]; verts: number; tris: number; positions: number;
}
export interface Capsule { name: string; bone: number; a: Vec; b: Vec; r: number }
export interface LimbDef {
  root: number; mid: number; end: number; a: number; b: number; // lengths upper, lower
  dUp: Vec; dLo: Vec;       // bind directions
  fUp: Quat; fLo: Quat;     // bind frames: X = flexion hinge, Z = along the segment
}
export const SIDES = ['L', 'R'] as const;
import { makeSolid, type SkinIn, type Solid } from '../anim/solid';
export class Rig {
  /** His skin as it was measured, for whoever loads him to hand over; and himself as a solid thing, made of it when it is first asked for. */ skin: (() => SkinIn) | null = null; private body3: Solid | null = null; get solid(): Solid | null { return this.body3 ??= this.skin ? makeSolid(this, this.skin()) : null; } /** It is there already. */ get made(): boolean { return this.body3 !== null; } /** Somebody else has made it (anim/solids.ts). */ give(s: Solid): void { this.body3 ??= s; }
  readonly n: number; readonly names: string[]; readonly parent: Int16Array; readonly rest: Float64Array;
  readonly id: Record<string, number> = {};
  /** k = size relative to the 1.80 m body that poses are authored for. */
  readonly height: number; readonly k: number;
  /** Indexed 0 = left, 1 = right, like everything per-side in the renderer. */
  readonly arm: LimbDef[] = []; readonly leg: LimbDef[] = [];
  /** Bind hand frame: X = toward the thumb (left hand; mirrored on the right), Y = back of the hand, Z = fingers. */
  readonly handFrame: Quat[] = []; readonly palm: Vec[] = []; readonly fingerDir: Vec[] = []; readonly palmPoint: Vec[] = []; readonly knuckle: Vec[] = [];
  readonly armLen: number; readonly legLen: number; readonly ankleH: number;
  readonly anchors: Record<string, { bone: number; off: Vec }> = {};
  readonly capsules: Capsule[] = [];
  /** Positive rotation about these curls the fingers / thumb into the palm. */
  readonly fingerAxis: Vec[] = []; readonly thumbAxis: Vec[] = [];
  constructor(raw: RawBodies, readonly body: RawBody) {
    this.n = raw.bones.length; this.names = raw.bones.map((b) => b.name); this.parent = Int16Array.from(raw.bones.map((b) => b.parent));
    this.names.forEach((n, i) => { this.id[n] = i; });
    this.rest = Float64Array.from(body.joints.flat());
    this.height = body.hi[1] - body.lo[1]; this.k = this.height / 1.8;
    const J = (n: string): Vec => { const p = body.joints[this.id[n]]; return v3(p[0], p[1], p[2]); };
    for (const s of SIDES) {
      const h = v3(), arm = this.limb('uarm' + s, 'farm' + s, 'hand' + s), leg = this.limb('thigh' + s, 'shin' + s, 'foot' + s);
      cross(h, arm.dUp, arm.dLo); norm(h); this.frames(arm, h); this.arm.push(arm);
      this.frames(leg, v3(1, 0, 0)); this.leg.push(leg);
      const wr = J('hand' + s), kd = v3(), fd = v3(), pn = v3(), f3 = J('f31' + s), f4 = J('f41' + s);
      for (let i = 0; i < 3; i++) kd[i] = (f3[i] + f4[i]) / 2 - wr[i];
      vcopy(fd, kd); norm(fd);
      // knuckle line, thumb side positive on the left hand; right hand is its mirror image so the cross product flips
      const across = v3(); vsub(across, J('f21' + s), J('f51' + s)); perp(across, fd);
      if (s === 'L') cross(pn, fd, across); else cross(pn, across, fd);
      const back = v3(-pn[0], -pn[1], -pn[2]), x = v3(); cross(x, back, fd);
      this.palm.push(pn); this.fingerDir.push(fd); this.knuckle.push(kd); this.handFrame.push(qbasis(q4(), x, back, fd));
      const pp = v3(); vcopy(pp, body.anchors['hand' + s].slice(1)); this.palmPoint.push(pp);
      const fa = v3(); cross(fa, fd, pn); norm(fa); this.fingerAxis.push(fa);
      const td = v3(), ta = v3(); vsub(td, J('f12' + s), J('f11' + s)); norm(td); const toPalm = v3(); for (let i = 0; i < 3; i++) toPalm[i] = pn[i] * 0.45 + (f4[i] - J('f11' + s)[i]) * 6; cross(ta, td, toPalm); norm(ta); this.thumbAxis.push(ta);
    }
    this.armLen = this.arm[0].a + this.arm[0].b; this.legLen = this.leg[0].a + this.leg[0].b; this.ankleH = J('footL')[1];
    for (const n in body.anchors) { const a = body.anchors[n]; this.anchors[n] = { bone: a[0], off: v3(a[1], a[2], a[3]) }; }
    for (const c of body.capsules) this.capsules.push({ name: c[0], bone: c[1], a: v3(c[2], c[3], c[4]), b: v3(c[5], c[6], c[7]), r: c[8] });
  }
  private limb(a: string, b: string, c: string): LimbDef {
    const R = this.rest, i = this.id[a], j = this.id[b], k = this.id[c], P = (x: number): Vec => v3(R[x * 3], R[x * 3 + 1], R[x * 3 + 2]);
    const A = P(i), B = P(j), C = P(k), dUp = v3(), dLo = v3(); vsub(dUp, B, A); norm(dUp); vsub(dLo, C, B); norm(dLo);
    return { root: i, mid: j, end: k, a: dist(A, B), b: dist(B, C), dUp, dLo, fUp: q4(), fLo: q4() };
  }
  private frames(l: LimbDef, h: Vec): void {
    const mk = (d: Vec, o: Quat): void => { const x = v3(), y = v3(); vcopy(x, h); perp(x, d); cross(y, d, x); qbasis(o, x, y, d); };
    mk(l.dUp, l.fUp); mk(l.dLo, l.fLo);
  }
}
