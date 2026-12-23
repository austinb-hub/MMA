/**
 * Falling bodies. Sixteen masses joined by bone lengths, Verlet-integrated, colliding with canvas, fence and the
 * other man, with muscle tone that ranges from "switched off" to "putting his hands down". The sim decides where
 * the hips finish; physics decides how he gets there. Output is goals, so the usual solver dresses it.
 */
import { CAGE_APOTHEM } from '../../shared/constants';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z } from '../../sim/cage';
import { type Vec, cross, len, norm, perp, q4, qbasis, qlook, v3, vadd, vcopy, vlerp, vmad, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { CURL, type Goals, HUNCH, JAW, L_QW, LID, THUMB, lo } from './goals';
import type { Pose } from './solver';

const enum P { HL, HR, SP, UP, HD, SL, SR, EL, ER, WL, WR, KL, KR, AL, AR, TL, TR, N }
const MASS = [9, 9, 12, 10, 5, 3, 3, 2, 2, 1.4, 1.4, 6, 6, 3, 3, 0.8, 0.8], RAD = [0.115, 0.115, 0.12, 0.115, 0.1, 0.07, 0.07, 0.05, 0.05, 0.045, 0.045, 0.062, 0.062, 0.05, 0.05, 0.03, 0.03];
const LINKS: [P, P, number][] = [[P.HL, P.HR, 1], [P.HL, P.SP, 1], [P.HR, P.SP, 1], [P.SP, P.UP, 1], [P.UP, P.SL, 1], [P.UP, P.SR, 1], [P.SL, P.SR, 1], [P.SP, P.SL, 0.9], [P.SP, P.SR, 0.9], [P.HL, P.UP, 0.25], [P.HR, P.UP, 0.25], [P.UP, P.HD, 1], [P.SL, P.HD, 0.3], [P.SR, P.HD, 0.3], [P.SL, P.EL, 1], [P.SR, P.ER, 1], [P.EL, P.WL, 1], [P.ER, P.WR, 1], [P.HL, P.KL, 1], [P.HR, P.KR, 1], [P.KL, P.AL, 1], [P.KR, P.AR, 1], [P.AL, P.TL, 1], [P.AR, P.TR, 1], [P.KL, P.TL, 0.35], [P.KR, P.TR, 0.35]];
/** Ties across joints. They hold the shape he had when it happened, and let go as he does: limbs first, then the neck; the trunk always keeps some. */
const HOLD: [P, P, number, number][] = [[P.HL, P.AL, 0.5, 0], [P.HR, P.AR, 0.5, 0], [P.SL, P.WL, 0.35, 0], [P.SR, P.WR, 0.35, 0], [P.HL, P.SL, 0.8, 0.45], [P.HR, P.SR, 0.8, 0.45], [P.HL, P.SR, 0.8, 0.45], [P.HR, P.SL, 0.8, 0.45], [P.SP, P.HD, 0.8, 0.12]];
const A = v3(), B = v3(), C = v3(), D = v3(), X = v3(), Y = v3(), Z = v3(), E = v3();

/** One tick of the simulation is two steps of this. Never the length of a frame: a fall has to come out the same on every screen. */
export const STEP = 1 / 120; export const MASSES = P.N;
/** Something he can land on. */ export interface Solid { a: Vec; b: Vec; r: number }
export class Ragdoll {
  readonly x: Vec[] = Array.from({ length: P.N }, () => v3()); private readonly o: Vec[] = Array.from({ length: P.N }, () => v3()); private readonly rest: number[] = []; private readonly held: number[] = []; private readonly aim: Vec[] = Array.from({ length: P.N }, () => v3()); private readonly was = new Float64Array(P.UP + 1);
  /** Hardest contact with the canvas this frame, m/s, for the camera and mat. */ thud = 0;
  constructor(private readonly rig: Rig) {}
  private bones(): string[] { return ['thighL', 'thighR', 'spine3', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR']; }
  read(p: Pose, out: Vec[]): void { this.bones().forEach((n, i) => vcopy(out[i], p.P[p.rig.id[n]])); vset(A, 0, 0.09 * this.rig.k, 0.05 * this.rig.k); p.point(out[P.HD], p.rig.id.head, A); }
  /** Start from a pose at rest; push = the blow, m/s at the head. */
  start(p: readonly Vec[], push: Vec, atHead: number): void {
    const h = STEP; for (let i = 0; i < P.N; i++) { vcopy(this.x[i], p[i]); vcopy(this.o[i], p[i]); const w = i === P.HD ? 1 : i === P.UP || i === P.SL || i === P.SR ? 0.72 : i === P.SP ? 0.55 : i <= P.HR ? 0.42 : i === P.KL || i === P.KR ? 0.12 : i >= P.AL ? 0 : 0.5; vmad(this.o[i], this.o[i], push, -h * (atHead ? w : i <= P.UP ? 0.7 : 0.4)); }
    this.rest.length = 0; for (const [a, b] of LINKS) { vsub(A, this.x[a], this.x[b]); this.rest.push(len(A)); } this.held.length = 0; for (const [a, b] of HOLD) { vsub(A, this.x[a], this.x[b]); this.held.push(len(A)); } for (let i = 0; i < 4; i++) { this.pole[i].fill(0); this.roll[i] = 0; this.bend(i, 9); }
  }
  /** tone 0..1 pulls every mass toward the target pose; hips get their own, so he lands where the sim says he is. */
  step(aim: Vec[], tone: number, hipTone: number, others: readonly Solid[], hold = 0, slide = false, tip: Vec | null = null): void {
    for (let i = 0; i < P.N; i++) vcopy(this.aim[i], aim[i]); this.thud = 0; this.firm = slide ? Math.max(SLACK, hold) : 1; const h = STEP; { let sx = 0, sz = 0; if (slide) { const g = 150 * hipTone * h * h; sx = ((this.aim[P.HL][0] + this.aim[P.HR][0] - this.x[P.HL][0] - this.x[P.HR][0]) / 2) * g; sz = ((this.aim[P.HL][2] + this.aim[P.HR][2] - this.x[P.HL][2] - this.x[P.HR][2]) / 2) * g; } // drawn along the canvas in one piece, never turned over
      for (let i = 0; i < P.N; i++) {
        const x = this.x[i], o = this.o[i], t = slide ? 0 : i <= P.HR ? hipTone : i === P.SP || i === P.UP ? Math.max(tone, hipTone * 0.5) : tone; vsub(A, x, o); vmul(A, A, 0.994); A[1] -= 9.81 * h * h; vsub(B, this.aim[i], x); const pull = 150 * t * h * h; vmad(A, A, B, pull); if (t > 0) vmul(A, A, 1 - 0.05 * t); if (slide) { A[0] += sx; A[2] += sz; if (x[1] < 0.3) vmul(A, A, 0.95); } // on the canvas a slack body soaks up its own bounce
        if (tip && (i <= P.HD || i === P.SL || i === P.SR)) vmad(A, A, tip, h * h * Math.min(1, x[1] / 0.45)); vcopy(o, x); vadd(x, x, A);
      }
      for (let i = 0; i <= P.UP; i++) this.was[i] = this.o[i][1];
      for (let it = 0; it < 6; it++) {
        for (let l = 0; l < LINKS.length; l++) {
          const [a, b, s] = LINKS[l], p = this.x[a], q = this.x[b]; vsub(A, q, p); const d = len(A) || 1e-6, soft = s < 0.5 ? (Math.abs(d - this.rest[l]) < this.rest[l] * 0.14 ? 0 : s) : s, e = ((d - this.rest[l]) / d) * soft, wa = 1 / MASS[a], wb = 1 / MASS[b], w = 1 / (wa + wb); vmad(p, p, A, e * wa * w); vmad(q, q, A, -e * wb * w);
        }
        this.hinge(P.HL, P.KL, P.AL, 1); this.hinge(P.HR, P.KR, P.AR, 1); this.hinge(P.SL, P.EL, P.WL, -1); this.hinge(P.SR, P.ER, P.WR, -1); this.socket(P.HL, P.KL, P.AL, 1, false); this.socket(P.HR, P.KR, P.AR, -1, false); this.socket(P.SL, P.EL, P.WL, 1, true); this.socket(P.SR, P.ER, P.WR, -1, true); this.apart(P.KL, P.KR, 0.13); this.apart(P.AL, P.AR, 0.11); this.apart(P.WL, P.SP, 0.16); this.apart(P.WR, P.SP, 0.16); this.apart(P.HD, P.SP, 0.34); this.apart(P.SL, P.WL, 0.24); this.apart(P.SR, P.WR, 0.24); this.apart(P.HL, P.AL, 0.3); this.apart(P.HR, P.AR, 0.3); /* flesh between them: no limb folds flat */
        for (let l = 0; l < HOLD.length; l++) { const [a, b, s0, s1] = HOLD[l], s = s1 + (s0 - s1) * hold; if (s <= 0) continue; const p = this.x[a], q = this.x[b]; vsub(A, q, p); const d = len(A) || 1e-6, e = ((d - this.held[l]) / d) * s * 0.5, wa = 1 / MASS[a], wb = 1 / MASS[b], w = 1 / (wa + wb); vmad(p, p, A, e * wa * w); vmad(q, q, A, -e * wb * w); }
        this.cone(P.SP, P.UP, P.HD, 0.66); vlerp(D, this.x[P.HL], this.x[P.HR], 0.5); this.cone(-1, P.SP, P.UP, 0.6); this.collide(others);
      }
      // Held at one end and drawn along at the other a stiff body would vault. Hips, back and chest of a slack man only ever sink, whatever his limbs do.
      if (slide) for (let i = 0; i <= P.UP; i++) { const x = this.x[i], top = this.was[i] + 0.15 * h; if (x[1] > top) { x[1] = top; this.o[i][1] = top; } }
      for (let i = 0; i < 4; i++) this.bend(i, 0.11);
    }
  }
  /** The hinge of each elbow and knee (arms, then legs), across the limb. A bent limb shows it; a straight one keeps what it had. Moved on once a step, so that it too is the same on every screen. */ readonly pole = [v3(), v3(), v3(), v3()];
  /** How far each is rolled in its socket from neutral, radians. */ private readonly roll = [0, 0, 0, 0];
  private bend(i: number, most: number): void {
    const s = i & 1, x = this.x, h = this.pole[i], arm = i < 2, [a, m, e] = arm ? [P.SL + s, P.EL + s, P.WL + s] : [P.HL + s, P.KL + s, P.AL + s]; vsub(A, x[m], x[a]); norm(A); vsub(B, x[e], x[m]); norm(B); cross(C, A, B); const n = norm(C);
    // the socket's own frame, and where the hinge would be if the limb had only been swung there from hanging down
    if (arm) { vsub(X, x[P.SL], x[P.SR]); vsub(Y, x[P.UP], x[P.SP]); } else { vsub(X, x[P.HL], x[P.HR]); vlerp(Y, x[P.HL], x[P.HR], 0.5); vsub(Y, x[P.SP], Y); } norm(X); perp(Y, X); const c = -(Y[0] * A[0] + Y[1] * A[1] + Y[2] * A[2]); vmul(D, X, arm ? -1 : 1); vmul(Z, Y, -1); cross(Z, Z, A); const zd = Z[0] * D[0] + Z[1] * D[1] + Z[2] * D[2]; cross(E, Z, D); const q = zd / Math.max(0.08, 1 + c); for (let k = 0; k < 3; k++) D[k] = D[k] * c + E[k] + Z[k] * q; if (perp(D, A) < 1e-3) return;
    // a bent limb says how it is rolled; the socket has ends to its travel, and it goes there through the middle, never round the back
    cross(E, A, D); if (n > 1e-3) { const lim = arm ? 1.35 : 0.8, to = Math.max(-lim, Math.min(lim, Math.atan2(C[0] * E[0] + C[1] * E[1] + C[2] * E[2], C[0] * D[0] + C[1] * D[1] + C[2] * D[2]))), t = most * Math.min(1, n / 0.35); this.roll[i] += Math.max(-t, Math.min(t, to - this.roll[i])); }
    const cs = Math.cos(this.roll[i]), sn = Math.sin(this.roll[i]); for (let k = 0; k < 3; k++) D[k] = D[k] * cs + E[k] * sn;
    // straight overhead "swung there from hanging down" can mean anything: near it the hinge comes round, it does not appear
    if (most < 1 && perp(h, A) > 0.05) { const c1 = Math.max(-1, Math.min(1, D[0] * h[0] + D[1] * h[1] + D[2] * h[2])), a = Math.acos(c1), top = 0.16; if (a > top) { cross(E, A, h); const side = E[0] * D[0] + E[1] * D[1] + E[2] * D[2] < 0 ? -1 : 1; for (let k = 0; k < 3; k++) D[k] = h[k] * Math.cos(top) + E[k] * side * Math.sin(top); } } vcopy(h, D);
  }
  private apart(a: P, b: P, m: number): void { m *= this.rig.k; const p = this.x[a], q = this.x[b]; vsub(A, q, p); const d = len(A); if (d >= m || d < 1e-5) return; const e = (d - m) / d, wa = 1 / MASS[a], wb = 1 / MASS[b], w = 1 / (wa + wb); vmad(p, p, A, e * wa * w); vmad(q, q, A, -e * wb * w); }
  /** `m`-`e` may lean away from the line `a`-`m` only so far (cosine): necks and backs have ends to their travel. `a` -1: the middle of the hips, in D. */
  private cone(a: number, m: P, e: P, min: number): void {
    const M = this.x[m], E = this.x[e]; vsub(X, M, a < 0 ? D : this.x[a]); if (norm(X) < 1e-5) return; vsub(Y, E, M); const L = norm(Y); if (L < 1e-5) return; const c = X[0] * Y[0] + X[1] * Y[1] + X[2] * Y[2]; if (c >= min) return;
    vcopy(Z, Y); if (perp(Z, X) < 1e-4) return; const s = Math.sqrt(1 - min * min); for (let k = 0; k < 3; k++) { const to = M[k] + (X[k] * min + Z[k] * s) * L, d = (to - E[k]) * 0.6; E[k] += d; M[k] -= d * MASS[e] / (MASS[m] + MASS[e]) * 0.5; }
  }
  /** Knees fold back, elbows fold forward: push the middle joint across if it is on the wrong side of the body's front. */
  private hinge(a: P, m: P, e: P, s: number): void {
    vsub(X, this.x[P.SL], this.x[P.SR]); if (s > 0) vsub(X, this.x[P.HL], this.x[P.HR]); vsub(Y, this.x[P.UP], this.x[P.SP]); if (s > 0) { vlerp(Y, this.x[P.HL], this.x[P.HR], 0.5); vsub(Y, this.x[P.SP], Y); } cross(Z, X, Y); if (norm(Z) < 1e-6) return;
    vsub(B, this.x[e], this.x[a]); const L = norm(B); if (L < 1e-4) return; vcopy(C, Z); vmul(C, C, s); if (perp(C, B) < 0.15) return; vsub(D, this.x[m], this.x[a]); const f = C[0] * D[0] + C[1] * D[1] + C[2] * D[2]; if (f >= 0.004) return; const q = Math.min(0.0045, (0.004 - f) * 0.5); /* it comes round, it is not thrown: what is pushed gains no speed from it */ for (const [i, w] of [[m, q], [a, -q * 0.4], [e, -q * 0.4]]) { vmad(this.x[i], this.x[i], C, w); vmad(this.o[i], this.o[i], C, w); }
  }
  /** How hard the ends of a joint's travel push back: less once a slack man lies, or they would hold a leg up in the air. */ private firm = 1;
  /** Shoulders and hips have ends to their travel too (the ranges of anatomy.ts, in sines and cosines: nothing but sums, products and roots here, so that every browser gets the same masses). */
  private socket(a: P, m: P, z0: P, e: number, arm: boolean): void {
    if (arm) { vsub(X, this.x[P.SL], this.x[P.SR]); vsub(Y, this.x[P.UP], this.x[P.SP]); } else { vsub(X, this.x[P.HL], this.x[P.HR]); vlerp(Y, this.x[P.HL], this.x[P.HR], 0.5); vsub(Y, this.x[P.SP], Y); } if (norm(X) < 1e-6 || perp(Y, X) < 1e-4) return; cross(Z, X, Y);
    const A0 = this.x[a], M = this.x[m]; vsub(C, M, A0); const L = len(C); if (L < 1e-5) return; const x = ((C[0] * X[0] + C[1] * X[1] + C[2] * X[2]) / L) * e, y = (C[0] * Y[0] + C[1] * Y[1] + C[2] * Y[2]) / L, z = (C[0] * Z[0] + C[1] * Z[1] + C[2] * Z[2]) / L;
    const push = (n: Vec, by: number, sign: number): void => { if (by <= 0) return; const q = Math.min(0.03, by * L * 0.6) * this.firm * sign; vmad(M, M, n, q * 0.6); vmad(A0, A0, n, -q * 0.4); vmad(this.o[m], this.o[m], n, q * 0.5); vmad(this.o[a], this.o[a], n, -q * 0.34); };
    push(Z, -z - (arm ? 0.72 - 0.3 * Math.max(0, y) : 0.52), 1); push(X, -x - (arm ? (z > 0.2 ? 0.72 : 0.38) : z > 0.4 ? 0.7 : 0.5), e); if (!arm) { push(Y, y - (z > 0.4 ? 0.7 : 0.1), -1); push(X, x - 0.92, -e); }
    // and they roll only so far: which way the limb folds, against where it would fold unrolled (anatomy.ts, rollOf), in the frame of the trunk
    const W = this.x[z0]; vsub(C, M, A0); if (norm(C) < 1e-5) return; vsub(D, W, M); const l = norm(D); if (l < 1e-5) return; vset(A, C[0] * X[0] + C[1] * X[1] + C[2] * X[2], C[0] * Y[0] + C[1] * Y[1] + C[2] * Y[2], C[0] * Z[0] + C[1] * Z[1] + C[2] * Z[2]); vset(B, D[0] * X[0] + D[1] * X[1] + D[2] * X[2], D[0] * Y[0] + D[1] * Y[1] + D[2] * Y[2], D[0] * Z[0] + D[1] * Z[1] + D[2] * Z[2]); const t = A[0] * B[0] + A[1] * B[1] + A[2] * B[2]; vmad(B, B, A, -t); const n = len(B); if (n < 0.15) return;
    const c = arm ? A[2] : -A[1]; if (c < -0.9) return; vset(D, arm ? -e * 0.5736 : 0, arm ? 0.8192 : 0, arm ? 0 : -1); vset(E, 0, arm ? 0 : -1, arm ? 1 : 0); cross(E, E, A); cross(C, E, D); vadd(D, D, C); cross(C, E, C); vmad(D, D, C, 1 / (1 + c)); cross(E, A, D);
    const fc = B[0] * D[0] + B[1] * D[1] + B[2] * D[2], fs = (B[0] * E[0] + B[1] * E[1] + B[2] * E[2]) * e, inn = fs > 0, lc = arm ? (inn ? 0 : 0.5) : inn ? 0.7 : 0.45, ls = arm ? (inn ? 1 : 0.866) : inn ? 0.714 : 0.893, over = Math.abs(fs) * lc - fc * ls; if (over <= 0) return;
    cross(C, A, B); const q = ((Math.min(0.007, 0.25 * over * l) * this.firm) / n) * (inn ? -e : e), w: Vec = vset(A, X[0] * C[0] + Y[0] * C[1] + Z[0] * C[2], X[1] * C[0] + Y[1] * C[1] + Z[1] * C[2], X[2] * C[0] + Y[2] * C[1] + Z[2] * C[2]); for (const [i, u] of [[z0, q * 0.6], [m, -q * 0.25], [a, -q * 0.15]]) { vmad(this.x[i], this.x[i], w, u); vmad(this.o[i], this.o[i], w, u); } // turned, not thrown
  }
  private collide(others: readonly Solid[]): void {
    const k = this.rig.k;
    for (let i = 0; i < P.N; i++) {
      const x = this.x[i], o = this.o[i], r = RAD[i] * k;
      if (x[1] < r) { const vy = (o[1] - x[1]) * 120; if (vy > this.thud) this.thud = vy; x[1] = r; const f = 0.32; o[0] += (x[0] - o[0]) * f; o[2] += (x[2] - o[2]) * f; o[1] = x[1] - (o[1] - x[1]) * -0.12; }
      for (let s = 0; s < 8; s++) { const d = x[0] * CAGE_NORMALS_X[s] + x[2] * CAGE_NORMALS_Z[s] - (CAGE_APOTHEM - r); if (d > 0 && x[1] < 1.8) { x[0] -= CAGE_NORMALS_X[s] * d; x[2] -= CAGE_NORMALS_Z[s] * d; } }
      for (const c of others) { vsub(A, c.b, c.a); vsub(B, x, c.a); const t = Math.max(0, Math.min(1, (A[0] * B[0] + A[1] * B[1] + A[2] * B[2]) / Math.max(1e-6, A[0] * A[0] + A[1] * A[1] + A[2] * A[2]))); vmad(C, c.a, A, t); vsub(C, x, C); const d = len(C), m = c.r + r * 0.8; if (d >= m || d < 1e-4) continue;
        // Somebody's legs can stop a falling man or hold him up. They cannot throw him: the push brings no speed with it, and never takes any part of him higher than it was.
        const e = ((m - d) / d) * 0.5, up = Math.max(x[1], o[1]); vmad(x, x, C, e); vmad(o, o, C, e); if (x[1] > up) { o[1] -= x[1] - up; x[1] = up; } }
    }
  }
  /** Masses -> goals. */
  goals(g: Goals, limp: number, x: readonly Vec[] = this.x, pole: readonly Vec[] = this.pole): void {
    const r = this.rig; vlerp(g.pelvis, x[P.HL], x[P.HR], 0.5); vsub(X, x[P.HL], x[P.HR]); norm(X); vsub(Y, x[P.SP], g.pelvis); perp(Y, X); cross(Z, X, Y); qbasis(g.pelvisQ, X, Y, Z);
    vsub(X, x[P.SL], x[P.SR]); norm(X); vsub(Y, x[P.UP], x[P.SP]); perp(Y, X); cross(Z, X, Y); qbasis(g.chestQ, X, Y, Z);
    vsub(Y, x[P.HD], x[P.UP]); norm(Y); vcopy(A, Z); vmad(A, A, X, 0.45 * limp); perp(A, Y); qlook(g.headQ, A, Y);
    for (let s = 0; s < 2; s++) {
      const el = x[P.EL + s], w = x[P.WL + s], kn = x[P.KL + s], an = x[P.AL + s], to = x[P.TL + s]; vcopy(g.pos[s], w); vsub(A, w, x[P.SL + s]); norm(A); cross(g.pole[s], A, pole[s]); norm(g.pole[s]); g.d[lo(s) + L_QW] = 0;
      vsub(A, w, el); norm(A); vmad(g.pos[s], g.pos[s], A, 0.07 * r.k); vcopy(g.pos[2 + s], an); vsub(A, an, x[P.HL + s]); norm(A); cross(g.pole[2 + s], A, pole[2 + s]); norm(g.pole[2 + s]); vsub(A, to, an); norm(A); vsub(B, kn, an); norm(B); qlook(TQ, A, B); g.q[2 + s].set(TQ); g.d[lo(2 + s) + L_QW] = 0.8; g.d[CURL + s] = 0.38; g.d[THUMB + s] = 0.25;
    }
    g.d[HUNCH] = 0.05; g.d[JAW] = 0.35 * limp; g.d[LID] = limp;
  }
}
const TQ = q4(), SLACK = 0.2;
