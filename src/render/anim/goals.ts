/**
 * GOALS: the one pose language of the renderer. Standing technique, grappling pair poses, ragdoll recovery
 * and mocap all end up as "pelvis here, ribcage facing there, this hand at that point with its elbow that
 * way". Because it is in terms of places rather than joint angles, blending two goals keeps feet on the
 * floor and gloves on targets, and it transfers between a 1.70 m and a 1.97 m body.
 *
 * Flat array so it can be copied, blended and stored cheaply. Hands: position of the palm centre.
 * Feet: position of the ankle joint. World space when solved.
 */
import { type Quat, type RO, type Vec, qmir, qslerp } from '../core/q';
export const PP = 0, PQ = 3, CQ = 7, HQ = 11, LIMB = 15, LIMB_N = 11, HL = 0, HR = 1, FL = 2, FR = 3;
/** Offsets within a limb: position, pole, end orientation, how strongly that orientation is wanted. */
export const L_POS = 0, L_POLE = 3, L_Q = 6, L_QW = 10;
export const lo = (limb: number): number => LIMB + limb * LIMB_N;
export const CLAV = 59;      // protract L, elevate L, protract R, elevate R (radians, added to the automatic part)
export const TOE = 63;       // toe bend L, R
export const CURL = 65;      // finger curl L, R 0..1
export const THUMB = 67;     // thumb over fingers L, R 0..1
export const JAW = 69;       // jaw open 0..1
export const LID = 70;       // eyelids closed 0..1
export const HUNCH = 71;     // extra upper-back rounding, radians
export const GOALS_N = 72;
const QUATS = [PQ, CQ, HQ, lo(0) + L_Q, lo(1) + L_Q, lo(2) + L_Q, lo(3) + L_Q];
const isQ = new Uint8Array(GOALS_N); for (const q of QUATS) for (let i = 0; i < 4; i++) isQ[q + i] = 1;

export class Goals {
  readonly d = new Float64Array(GOALS_N);
  readonly pelvis: Vec; readonly pelvisQ: Quat; readonly chestQ: Quat; readonly headQ: Quat;
  readonly pos: Vec[] = []; readonly pole: Vec[] = []; readonly q: Quat[] = [];
  constructor() {
    const d = this.d, s = (o: number, n: number): Float64Array => d.subarray(o, o + n);
    this.pelvis = s(PP, 3); this.pelvisQ = s(PQ, 4); this.chestQ = s(CQ, 4); this.headQ = s(HQ, 4);
    for (let i = 0; i < 4; i++) { this.pos.push(s(lo(i), 3)); this.pole.push(s(lo(i) + L_POLE, 3)); this.q.push(s(lo(i) + L_Q, 4)); }
    for (const q of QUATS) d[q + 3] = 1;
  }
  copy(o: Goals): this { this.d.set(o.d); return this; }
  /** this = a..b at t. Quaternions take the short way. */
  blend(a: Goals, b: Goals, t: number): this {
    if (t <= 0) return this.copy(a); if (t >= 1) return this.copy(b);
    const d = this.d, x = a.d, y = b.d;
    for (const o of QUATS) qslerp(TMPQ, x.subarray(o, o + 4) as RO as Quat, y.subarray(o, o + 4), t), TMPS.set(TMPQ, QI.get(o)! * 4);
    for (let i = 0; i < GOALS_N; i++) if (!isQ[i]) d[i] = x[i] + (y[i] - x[i]) * t;
    for (const o of QUATS) { const k = QI.get(o)! * 4; for (let i = 0; i < 4; i++) d[o + i] = TMPS[k + i]; }
    return this;
  }
  /** Mirror across the body midline (local space only): swaps left and right. */
  mirror(a: Goals): this {
    const s = TMPG; s.set(a.d); const d = this.d;
    const flipV = (o: number, f: number): void => { d[o] = -s[f]; d[o + 1] = s[f + 1]; d[o + 2] = s[f + 2]; };
    const flipQ = (o: number, f: number): void => { qmir(d.subarray(o, o + 4), s.subarray(f, f + 4)); };
    flipV(PP, PP); flipQ(PQ, PQ); flipQ(CQ, CQ); flipQ(HQ, HQ);
    for (let i = 0; i < 4; i++) { const o = lo(i), f = lo(i ^ 1); flipV(o, f); flipV(o + 3, f + 3); flipQ(o + 6, f + 6); d[o + 10] = s[f + 10]; }
    d[CLAV] = s[CLAV + 2]; d[CLAV + 1] = s[CLAV + 3]; d[CLAV + 2] = s[CLAV]; d[CLAV + 3] = s[CLAV + 1];
    for (const o of [TOE, CURL, THUMB]) { d[o] = s[o + 1]; d[o + 1] = s[o]; }
    d[JAW] = s[JAW]; d[LID] = s[LID]; d[HUNCH] = s[HUNCH]; return this;
  }
}
const TMPQ = new Float64Array(4), TMPS = new Float64Array(QUATS.length * 4), TMPG = new Float64Array(GOALS_N);
const QI = new Map(QUATS.map((q, i) => [q, i]));
