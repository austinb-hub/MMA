/**
 * Falling bodies. Sixteen masses joined by bone lengths, Verlet-integrated, colliding with canvas, fence and the
 * other man, with muscle tone that ranges from "switched off" to "putting his hands down". The sim decides where
 * the hips finish; physics decides how he gets there. Output is goals, so the usual solver dresses it.
 */
import { CAGE_APOTHEM } from '../../shared/constants';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z } from '../../sim/cage';
import { type Vec, cross, len, norm, perp, q4, qbasis, qlook, v3, vadd, vcopy, vlerp, vmad, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { R2D, socket } from './anatomy';
import { CURL, type Goals, HUNCH, JAW, L_QW, LID, THUMB, lo } from './goals';
import type { Pose } from './solver';

const enum P { HL, HR, SP, UP, HD, SL, SR, EL, ER, WL, WR, KL, KR, AL, AR, TL, TR, N }
const MASS = [9, 9, 12, 10, 5, 3, 3, 2, 2, 1.4, 1.4, 6, 6, 3, 3, 0.8, 0.8], RAD = [0.115, 0.115, 0.12, 0.115, 0.1, 0.07, 0.07, 0.05, 0.05, 0.045, 0.045, 0.062, 0.062, 0.062, 0.062, 0.03, 0.03];
const LINKS: [P, P, number][] = [[P.HL, P.HR, 1], [P.HL, P.SP, 1], [P.HR, P.SP, 1], [P.SP, P.UP, 1], [P.UP, P.SL, 1], [P.UP, P.SR, 1], [P.SL, P.SR, 1], [P.SP, P.SL, 0.9], [P.SP, P.SR, 0.9], [P.HL, P.UP, 0.25], [P.HR, P.UP, 0.25], [P.UP, P.HD, 1], [P.SL, P.HD, 0.3], [P.SR, P.HD, 0.3], [P.SL, P.EL, 1], [P.SR, P.ER, 1], [P.EL, P.WL, 1], [P.ER, P.WR, 1], [P.HL, P.KL, 1], [P.HR, P.KR, 1], [P.KL, P.AL, 1], [P.KR, P.AR, 1], [P.AL, P.TL, 1], [P.AR, P.TR, 1], [P.KL, P.TL, 0.35], [P.KR, P.TR, 0.35]];
/** Ties across joints. They hold the shape he had when it happened, and let go as he does: limbs first, then the neck; the trunk always keeps some. */
const enum G { LEGS, ARMS, TRUNK, NECK } const HOLD: [P, P, number, number, G][] = [[P.HL, P.AL, 0.6, 0, G.LEGS], [P.HR, P.AR, 0.6, 0, G.LEGS], [P.SL, P.WL, 0.4, 0, G.ARMS], [P.SR, P.WR, 0.4, 0, G.ARMS], [P.HL, P.SL, 0.8, 0.3, G.TRUNK], [P.HR, P.SR, 0.8, 0.3, G.TRUNK], [P.HL, P.SR, 0.8, 0.3, G.TRUNK], [P.HR, P.SL, 0.8, 0.3, G.TRUNK], [P.SP, P.HD, 0.8, 0.1, G.NECK]];
/** Ties of a man who has locked up: across everything, so that he goes over as one piece. Last number: 0 legs and trunk, 1 arms. */
const LOCKED: [P, P, 0 | 1][] = [[P.HL, P.AL, 0], [P.HR, P.AR, 0], [P.HL, P.AR, 0], [P.HR, P.AL, 0], [P.SP, P.KL, 0], [P.SP, P.KR, 0], [P.SP, P.AL, 0], [P.SP, P.AR, 0], [P.UP, P.KL, 0], [P.UP, P.KR, 0], [P.KL, P.KR, 0], [P.AL, P.AR, 0], [P.KL, P.AR, 0], [P.KR, P.AL, 0], [P.SL, P.KR, 0], [P.SR, P.KL, 0], [P.SL, P.KL, 0], [P.SR, P.KR, 0], [P.HL, P.SL, 0], [P.HR, P.SR, 0], [P.HL, P.SR, 0], [P.HR, P.SL, 0], [P.HD, P.SP, 0], [P.HD, P.SL, 0], [P.HD, P.SR, 0], [P.HD, P.HL, 0], [P.HD, P.HR, 0],
  [P.SL, P.WL, 1], [P.SR, P.WR, 1], [P.EL, P.SP, 1], [P.ER, P.SP, 1], [P.EL, P.SR, 1], [P.ER, P.SL, 1], [P.EL, P.HD, 1], [P.ER, P.HD, 1], [P.WL, P.SR, 1], [P.WR, P.SL, 1], [P.WL, P.HD, 1], [P.WR, P.HD, 1], [P.WL, P.SP, 1], [P.WR, P.SP, 1]];
/** What is left in him in this step. */ export interface Will { /** 0..1 how much each part still holds the shape it had */ hold: [number, number, number, number]; /** muscles of a man who is still there, 0..1: they pull his trunk and his limbs into the shape of the aim, against each other, so they cannot lift him off the canvas */ trunk: number; arms: number; legs: number; /** steers his hips along the canvas to where the simulation has them, `to`, 1/s2 */ home: number; to: Vec; /** he is out: nothing is held, nothing is braced */ limp: boolean; /** knees that give way forward, m/s2 */ buckle: number; /** 0 falling .. 1 lies still */ calm: number; /** 0..1 locked in the shape of `lock`: legs and trunk, arms; `into` how far he has got from the shape he had into that one */ lock: [number, number]; into: number; /** a push at everything above his hips, m/s2 */ tip: Vec | null; /** arms that have gone dead hang on him, m/s2: thrown up by the fall they come back to his sides */ sag: number }
const A = v3(), B = v3(), C = v3(), D = v3(), X = v3(), Y = v3(), Z = v3(), E = v3();

/** One tick of the simulation is two steps of this. Never the length of a frame: a fall has to come out the same on every screen. */
export const STEP = 1 / 120; export const MASSES = P.N;
/** Something he can land on. */ export interface Solid { a: Vec; b: Vec; r: number }
export class Ragdoll {
  readonly x: Vec[] = Array.from({ length: P.N }, () => v3()); private readonly o: Vec[] = Array.from({ length: P.N }, () => v3()); private readonly rest: number[] = []; private readonly held: number[] = []; /** scratch: see muscles */ private readonly aim: Vec[] = Array.from({ length: P.N }, () => v3()); private readonly was = new Float64Array(P.N);
  /** Hardest contact with the canvas this frame, m/s, for the camera and mat. */ thud = 0;
  constructor(private readonly rig: Rig) {}
  private bones(): string[] { return ['thighL', 'thighR', 'spine3', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR']; }
  read(p: Pose, out: Vec[]): void { this.bones().forEach((n, i) => vcopy(out[i], p.P[p.rig.id[n]])); vset(A, 0, 0.09 * this.rig.k, 0.05 * this.rig.k); p.point(out[P.HD], p.rig.id.head, A); }
  private readonly from: number[] = []; private readonly to: number[] = [];
  /** The shape he locks up in. */
  shape(p: readonly Vec[]): void { this.to.length = 0; for (const [a, b] of LOCKED) { vsub(A, p[a], p[b]); this.to.push(len(A)); } }
  /** Start from a pose at rest; push = the blow, m/s at the head. */
  start(p: readonly Vec[], push: Vec, atHead: number, /** rad/s round the upright through his hips: a hook turns a man */ spin = 0, /** he goes over in one piece, round his feet */ stiff = false): void {
    this.lain = 0; const h = STEP; for (let i = 0; i < P.N; i++) { vcopy(this.x[i], p[i]); vcopy(this.o[i], p[i]); const w = stiff ? (1.9 * p[i][1]) / (1.6 * this.rig.k) : i === P.HD ? 1.6 : i === P.UP || i === P.SL || i === P.SR ? 0.8 : i === P.SP ? 0.5 : i <= P.HR ? 0.36 : i === P.KL || i === P.KR ? 0.12 : i >= P.AL ? 0 : 0.74; vmad(this.o[i], this.o[i], push, -h * (atHead ? w : i <= P.UP ? 0.7 : 0.4)); if (spin && i < P.AL) { const cx = (p[P.HL][0] + p[P.HR][0]) / 2, cz = (p[P.HL][2] + p[P.HR][2]) / 2, u = i === P.HD || i >= P.UP && i <= P.WR ? 1 : i >= P.KL ? 0.25 : 0.6; this.o[i][0] -= h * spin * u * (p[i][2] - cz); this.o[i][2] += h * spin * u * (p[i][0] - cx); } }
    this.rest.length = 0; for (const [a, b] of LINKS) { vsub(A, this.x[a], this.x[b]); this.rest.push(len(A)); } this.held.length = 0; for (const [a, b] of HOLD) { vsub(A, this.x[a], this.x[b]); this.held.push(len(A)); } this.from.length = 0; for (const [a, b] of LOCKED) { vsub(A, this.x[a], this.x[b]); this.from.push(len(A)); } for (let i = 0; i < 4; i++) { this.pole[i].fill(0); this.roll[i] = 0; this.bend(i, 9); }
  }
  step(aim: Vec[], others: readonly Solid[], will: Will): void {
    const { hold, limp: slide, tip } = will, still = 1 - will.calm; this.live = still;
    this.muscles(aim, will); this.thud = 0; this.spine(SP0, SA0); this.slack = slide && hold[G.LEGS] <= 0.5 && Math.max(this.x[P.UP][1], this.x[P.SP][1]) < 0.55 * this.rig.k; const h = STEP; this.lain = this.slack ? Math.min(1, this.lain + h / RAMP) : 0; { if (will.buckle > 0 && this.frame(false)) { const q = will.buckle * h * h; for (let i = P.KL; i <= P.KR; i++) { this.x[i][0] += Z[0] * q; this.x[i][2] += Z[2] * q; } }
      for (let i = 0; i < P.N; i++) {
        const x = this.x[i], o = this.o[i], t = this.aim[i]; vsub(A, x, o); vmul(A, A, 0.994); A[1] -= 9.81 * h * h; vmad(A, A, t, h * h); if (slide && x[1] < 0.3) vmul(A, A, 0.95); vmul(A, A, i >= P.EL ? 1 - will.calm * (1 - 0.94 * high(x[1])) : still); /* he lies still, but no limb stays up in the air */ // on the canvas a slack body soaks up its own bounce
        if (tip && (i <= P.HD || i === P.SL || i === P.SR)) vmad(A, A, tip, h * h * Math.min(1, x[1] / 0.45)); vcopy(o, x); vadd(x, x, A);
      }
      if (will.sag > 0) for (let i = 0; i < 2; i++) { vsub(A, this.x[P.HL + i], this.x[P.WL + i]); const d = norm(A), q = will.sag * h * h * Math.min(1, Math.max(0, (d - 0.15) / 0.3)); vmad(this.x[P.WL + i], this.x[P.WL + i], A, q); vmad(this.x[P.EL + i], this.x[P.EL + i], A, q * 0.8); }
      if (slide && still > 0.2) { this.topple(P.HL, P.HR, h * Math.sqrt(still)); this.topple(P.SL, P.SR, h * Math.sqrt(still)); if (this.slack) for (let s = 0; s < 2; s++) { this.drop(P.HL + s, P.KL + s, P.AL + s, h); this.kneel(s, h); } }
      for (let i = 0; i < P.N; i++) this.was[i] = this.o[i][1];
      for (let it = 0; it < 6; it++) {
        for (let l = 0; l < LINKS.length; l++) {
          const [a, b, s] = LINKS[l], p = this.x[a], q = this.x[b]; vsub(A, q, p); const d = len(A) || 1e-6, soft = s < 0.5 ? (Math.abs(d - this.rest[l]) < this.rest[l] * (slide && b === P.HD ? 0.5 : 0.14) /* the head of a man who is out hangs until it lies on something */ ? 0 : s) : s, e = ((d - this.rest[l]) / d) * soft, wa = 1 / MASS[a], wb = 1 / MASS[b], w = 1 / (wa + wb); vmad(p, p, A, e * wa * w); vmad(q, q, A, -e * wb * w);
        }
        for (let l = 0; l < 4; l++) this.joint(l, 0.15); this.ankle(0); this.ankle(1); this.apart(P.KL, P.KR, 0.13); this.apart(P.AL, P.AR, 0.11); this.apart(P.WL, P.SP, 0.16); this.apart(P.WR, P.SP, 0.16); this.apart(P.HD, P.SP, 0.34); this.apart(P.SL, P.WL, 0.24); this.apart(P.SR, P.WR, 0.24); this.apart(P.HL, P.AL, 0.3); this.apart(P.HR, P.AR, 0.3); if (slide) { this.apart(P.UP, P.KL, 0.56); this.apart(P.UP, P.KR, 0.56); } /* flesh between them: no limb folds flat */
        for (let l = 0; l < HOLD.length; l++) { const [a, b, s0, s1, g] = HOLD[l], s = (slide && g === G.NECK ? 0 : s1) + (s0 - s1) * hold[g]; if (s <= 0) continue; const p = this.x[a], q = this.x[b]; vsub(A, q, p); const d = len(A) || 1e-6, e = ((d - this.held[l]) / d) * s * 0.5, wa = 1 / MASS[a], wb = 1 / MASS[b], w = 1 / (wa + wb); vmad(p, p, A, e * wa * w); vmad(q, q, A, -e * wb * w); }
        if (will.lock[0] > 0 || will.lock[1] > 0) for (let l = 0; l < LOCKED.length; l++) { const [a, b, g] = LOCKED[l], s = will.lock[g]; if (s <= 0) continue; const p = this.x[a], q = this.x[b], L = this.from[l] + (this.to[l] - this.from[l]) * will.into; vsub(A, q, p); const d = len(A) || 1e-6, e = ((d - L) / d) * s * 0.5, wa = 1 / MASS[a], wb = 1 / MASS[b], w = 1 / (wa + wb); vmad(p, p, A, e * wa * w); vmad(q, q, A, -e * wb * w); }
        this.cone(P.SP, P.UP, P.HD, 0.66); vlerp(D, this.x[P.HL], this.x[P.HR], 0.5); this.cone(-1, P.SP, P.UP, 0.6); this.collide(others);
      }
      // Held at one end and drawn along at the other a stiff body would vault. Hips, back and chest of a falling man only ever sink, whatever his limbs do.
      this.sink(slide, h);
      for (let l = 0; l < 4; l++) { for (let i = 0; i < 4; i++) { this.joint(l, 0, l < 2 ? TURN : TURN * 4); if (l > 1) { this.ankle(l - 2, 0.02); this.above(l); } } this.bend(l, 0.11); }
      if (this.slack) this.lie(h);
      for (let i = 0; i < P.N; i++) { const x = this.x[i], up = RAD[i] * this.rig.k * 0.9 - x[1]; if (up > 0) { x[1] += up; this.o[i][1] += up; } } // whatever a joint asked for, the canvas is there
    }
  }
  /** What his own strength does to each mass, m/s2, into `aim`. Whatever pulls one way pushes the rest of him the other. */
  private muscles(aim: readonly Vec[], w: Will): void {
    const x = this.x, o = this.o, f = this.aim; vlerp(SP1, x[P.HL], x[P.HR], 0.5); if (w.limp) { vlerp(D, o[P.HL], o[P.HR], 0.5); vsub(D, SP1, D); const q = Math.sqrt(w.home) / STEP, u = vset(f[0], w.home * (w.to[0] - SP1[0]) - q * D[0], 0, w.home * (w.to[2] - SP1[2]) - q * D[2]); for (let i = 1; i < P.N; i++) vcopy(f[i], u); return; } vlerp(SA1, aim[P.HL], aim[P.HR], 0.5); vlerp(D, o[P.HL], o[P.HR], 0.5); vsub(D, SP1, D); let sum = 0; C.fill(0);
    for (let i = 0; i < P.N; i++) { const t = i <= P.SR ? w.trunk : i <= P.WR ? w.arms : w.legs, u = f[i]; for (let k = 0; k < 3; k++) u[k] = t * (150 * (aim[i][k] - SA1[k] - x[i][k] + SP1[k]) - (6 / STEP) * (x[i][k] - o[i][k] - D[k])); vmad(C, C, u, MASS[i]); sum += MASS[i]; }
    vmul(C, C, 1 / sum); C[0] -= w.home * (w.to[0] - SP1[0]); C[2] -= w.home * (w.to[2] - SP1[2]); for (let i = 0; i < P.N; i++) vsub(f[i], f[i], C);
  }
  /** `was`: heights at the start of the step. A joint that is put right turns the trunk against the limb, and that must not sit him up either. */
  private sink(limp: boolean, h: number): void {
    const { x, o, was } = this, k = this.rig.k, down = limp && x[P.UP][1] < 0.75 * k;
    for (let i = 0; i < P.N; i++) { if (i > P.UP && (i < P.EL ? !down : i < P.KL ? !down : !this.slack)) continue; const top = was[i] + (i < P.EL ? (limp ? 0.25 * (1 - 0.92 * this.lain) /* and the longer he has lain the less: a limb caught under him does not lift him */ : 0.4) : was[i] > 0.34 * k ? 0 : i < P.KL ? 1.1 : 0.7) * h; if (x[i][1] > top) { x[i][1] = top; o[i][1] = i < P.EL ? top : Math.max(o[i][1], top); } }
  }
  /** Middle of the hips, and the line of his back from there, flat on the canvas. */
  private spine(p: Vec, a: Vec): void { const x = this.x; vlerp(p, x[P.HL], x[P.HR], 0.5); vsub(a, x[P.UP], p); a[1] = 0; if (norm(a) < 1e-4) a.fill(0); }
  /** The weight of a whole man lies on the canvas: he may roll over on it, but he does not turn on it like a hand on a clock, nor slide along his own length, whatever his limbs do. */
  private lie(h: number): void {
    this.spine(SP1, SA1); const sn = SA0[2] * SA1[0] - SA0[0] * SA1[2], x = this.x, o = this.o, keep = Math.min(1, h * 60) , a = -sn * keep, along = ((SP1[0] - SP0[0]) * SA1[0] + (SP1[2] - SP0[2]) * SA1[2]) * -keep;
    for (let i = 0; i < P.N; i++) { const rx = x[i][0] - SP1[0], rz = x[i][2] - SP1[2], dx = rz * a + SA1[0] * along, dz = -rx * a + SA1[2] * along; x[i][0] += dx; x[i][2] += dz; void o; }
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
  /**
   * Shoulder with elbow, hip with knee: what the socket allows (anatomy.ts) and nothing else. The limb goes back the shortest way: a knee pushed the
   * wrong way comes straight, it is not wound round. What the canvas will not let the limb do the trunk does instead: it is turned the other way, so a
   * leg caught under a man rolls him over. Rounded, because the ranges are given in angles and sines differ from browser to browser.
   */
  private joint(l: number, share: number, most = TURN): void {
    const x = this.x, s = l & 1, arm = l < 2, e = s ? -1 : 1, a = (arm ? P.SL : P.HL) + s, m = (arm ? P.EL : P.KL) + s, z = (arm ? P.WL : P.AL) + s, A0 = x[a], k = this.rig.k; if (!this.frame(arm)) return; if (share > 0 && !arm && Math.min(x[m][1] - RAD[m] * k, x[z][1] - RAD[z] * k) < 0.02) share = this.slack ? 0.06 * this.live : 0.3; // it lies on something: he turns, not it
    vsub(A, x[m], A0); const L = norm(A); vsub(B, x[z], x[m]); const l2 = norm(B); if (L < 1e-5 || l2 < 1e-5) return; const loc = (o: Vec, v: Vec): Vec => vset(o, v[0] * X[0] + v[1] * X[1] + v[2] * X[2], v[0] * Y[0] + v[1] * Y[1] + v[2] * Y[2], v[0] * Z[0] + v[1] * Z[1] + v[2] * Z[2]); loc(J0, A); loc(J1, B);
    const cb = J0[0] * J1[0] + J0[1] * J1[1] + J0[2] * J1[2]; vcopy(JF, J1); let n = perp(JF, J0); if (n < 0.03) { cross(C, this.pole[l], A); loc(JF, C); if (perp(JF, J0) < 1e-3) return; n = 0; }
    vcopy(JD, J0); vcopy(JG, JF); if (!socket(arm, JD, JG, e, Math.atan2(n, cb) * R2D, 0.4)) return; perp(JF, JD); const c = Math.max(0, JF[0] * JG[0] + JF[1] * JG[1] + JF[2] * JG[2]), q = cb > 0 ? n * c : n; for (let i = 0; i < 3; i++) JU[i] = JD[i] * cb + JG[i] * q; if (norm(JU) < 1e-4) return;
    vsub(C, JD, J0); vsub(D, JU, J1); const far = Math.max(len(C), len(D)), t = Math.min(1, (this.slack ? most * (0.12 + 0.28 * this.live) : most) / Math.max(1e-9, far)); vmad(JD, J0, C, t); norm(JD); vmad(JU, J1, D, t); norm(JU); cross(C, J0, JD); cross(D, J1, JU); vmad(C, C, D, 0.5);
    const w = (o: Vec, v: Vec): Vec => vset(o, X[0] * v[0] + Y[0] * v[1] + Z[0] * v[2], X[1] * v[0] + Y[1] * v[1] + Z[1] * v[2], X[2] * v[0] + Y[2] * v[1] + Z[2] * v[2]); w(E, C); w(C, vsub(C, JD, J0)); w(D, vsub(D, JU, J1)); const mv = (i: number, by: Vec, k: number): void => { for (let j = 0; j < 3; j++) { const d = Math.round(by[j] * k * 1e7) / 1e7; x[i][j] += d; this.o[i][j] += d; } };
    if (share > 0 && this.slack) { let up = 0; for (const i of TRUNK) { if (i === a) continue; vsub(B, x[i], A0); up -= (E[2] * B[0] - E[0] * B[2]) * MASS[i]; } if (up > 0) share = 0; } /* a limb does not sit him up */
    mv(m, C, L * (1 - share)); vmul(A, C, L); vmad(A, A, D, l2); mv(z, A, 1 - share); if (!arm) mv(P.TL + s, A, 1 - share);
    if (share > 0 && this.slack) E[1] = 0; /* he rolls over it; it does not wheel him round on the canvas */
    if (share > 0) for (const i of TRUNK) { if (i === a) continue; vsub(B, x[i], A0); cross(D, E, B); mv(i, D, -share); }
  }
  /** A limb that lies is straight along the canvas, not broken over its middle: what lifts the end lifts the middle with it. */
  private above(l: number): void { const s = l & 1, m = P.KL + s, z = P.AL + s, t = P.TL + s, k = this.rig.k, d = Math.max(0.07 * k - this.x[z][1], RAD[t] * k - this.x[t][1]); if (d <= 0) return; const q = Math.min(d, 0.05); this.x[t][1] += q; this.o[t][1] += q; this.x[z][1] += q; this.o[z][1] += q; this.x[m][1] += q * 0.5; this.o[m][1] += q * 0.5; }
  /** Nor does a knee stay up over a foot: it falls to the side it leans to, and the foot slides away. */
  private drop(a: P, m: P, z: P, h: number): void { const x = this.x, high = Math.min(1, Math.max(0, (x[m][1] - Math.max(0.1, x[a][1] * 0.6) - 0.06) / 0.12)); if (high <= 0 || x[z][1] > 0.25) return; vsub(A, x[z], x[a]); A[1] = 0; if (norm(A) < 1e-4) return; vsub(B, x[m], x[a]); B[1] = 0; vcopy(C, A); perp(B, A); if (len(B) < 0.5) return; vmad(x[m], x[m], B, 9 * high * h * h); vmad(x[z], x[z], C, 7 * high * h * h); }
  /** And nobody who is out stays on his knees: they slide away from under his hips, along the line of his back, until he lies. */
  private kneel(s: number, h: number): void {
    const x = this.x, k = this.rig.k, high = Math.min(1, Math.max(0, (x[P.HL + s][1] / k - 0.15) / 0.1)); if (high <= 0 || x[P.KL + s][1] > x[P.HL + s][1] + 0.1) return;
    vlerp(A, x[P.HL], x[P.HR], 0.5); vsub(A, A, x[P.UP]); A[1] = 0; if (norm(A) < 1e-4) return; const q = KNEEL * this.lain * high * h * h; vmad(x[P.KL + s], x[P.KL + s], A, q); vmad(x[P.AL + s], x[P.AL + s], A, q); vmad(x[P.UP], x[P.UP], A, -q * 0.3);
  }
  /** Nobody who is out stays on his side: hip over hip, shoulder over shoulder, the upper one goes on over, to whichever side it leans. */
  private topple(l: P, r: P, h: number): void { const x = this.x, up = x[l][1] > x[r][1] ? l : r, lo = up === l ? r : l; vsub(A, x[up], x[lo]); const d = norm(A), high = Math.min(1, Math.max(0, (A[1] - 0.25) / 0.3)); if (high <= 0 || x[lo][1] > 0.35 || d < 1e-5) return; A[1] = 0; if (norm(A) < 1e-4) return; const q = 9 * high * h * h; vmad(x[up], x[up], A, q); vmad(x[lo], x[lo], A, -q); }
  /** X to his left, Y up the spine, Z out of the front: chest or pelvis. */
  private slack = false; /** 1 falling .. 0 at rest */ private live = 1; /** How long he has lain there, 0..1. */ private lain = 0;
  private frame(arm: boolean): boolean { const x = this.x; if (arm) { vsub(X, x[P.SL], x[P.SR]); vsub(Y, x[P.UP], x[P.SP]); } else { vsub(X, x[P.HL], x[P.HR]); vlerp(Y, x[P.HL], x[P.HR], 0.5); vsub(Y, x[P.SP], Y); } if (norm(X) < 1e-6 || perp(Y, X) < 1e-4) return false; cross(Z, X, Y); return true; }
  /** Where the toes point from the ankle, as far as the ankle lets them. */
  private toes(o: Vec, x: readonly Vec[], pole: readonly Vec[], s: number, lift = 0.3): boolean {
    const k = x[P.KL + s], a = x[P.AL + s]; vsub(Y, k, a); vsub(B, x[P.TL + s], a); if (norm(Y) < 1e-5 || norm(B) < 1e-5) return false; vcopy(X, pole[2 + s]); if (perp(X, Y) < 1e-3) return false; cross(Z, X, Y);
    let sx = B[0] * X[0] + B[1] * X[1] + B[2] * X[2], sy = B[0] * Y[0] + B[1] * Y[1] + B[2] * Y[2], sz = B[0] * Z[0] + B[1] * Z[1] + B[2] * Z[2]; vsub(D, x[P.HL + s], k); norm(D); const bent = Math.min(1, Math.max(0, 1 - (D[0] * Y[0] + D[1] * Y[1] + D[2] * Y[2])) / 0.36), up = lift + 0.2 * bent, dn = -0.82, wide = 0.12 + 0.2 * bent;
    sx = Math.max(-wide, Math.min(wide, sx)); if (sz < 0) sy = sy > 0 ? up : dn; sy = Math.max(dn, Math.min(up, sy)); sz = Math.sqrt(Math.max(0, 1 - sx * sx - sy * sy)); for (let i = 0; i < 3; i++) o[i] = X[i] * sx + Y[i] * sy + Z[i] * sz; return true;
  }
  /** The foot on its shin: toes up and down as far as an ankle goes, hardly at all sideways. The shin gives way to a foot that is flat on the canvas. */
  private ankle(s: number, most = 0.012): void {
    const x = this.x, k = x[P.KL + s], a = x[P.AL + s], t = x[P.TL + s]; vsub(B, t, a); const L = norm(B); if (L < 1e-5 || !this.toes(C, x, this.pole, s)) return; for (let i = 0; i < 3; i++) C[i] = (C[i] - B[i]) * L; const d = len(C); if (d < 1e-5) return; const q = Math.min(1, most / d);
    vmad(t, t, C, q * 0.7); vmad(this.o[P.TL + s], this.o[P.TL + s], C, q * 0.7); vmad(k, k, C, -q * 0.2); vmad(this.o[P.KL + s], this.o[P.KL + s], C, -q * 0.2);
  }
  private collide(others: readonly Solid[]): void {
    const k = this.rig.k;
    for (let i = 0; i < P.N; i++) {
      const x = this.x[i], o = this.o[i], r = RAD[i] * k;
      if (x[1] < r) { const vy = (o[1] - x[1]) * 120; if (vy > this.thud) this.thud = vy; x[1] = r; const f = this.slack && i >= P.EL ? 0.08 : 0.32; /* a limb nobody holds slides out from under him */ o[0] += (x[0] - o[0]) * f; o[2] += (x[2] - o[2]) * f; o[1] = x[1] - (o[1] - x[1]) * -0.12; }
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
      vsub(A, w, el); norm(A); vmad(g.pos[s], g.pos[s], A, 0.07 * r.k); vcopy(g.pos[2 + s], an); vsub(A, an, x[P.HL + s]); norm(A); cross(g.pole[2 + s], A, pole[2 + s]); norm(g.pole[2 + s]); if (!this.toes(A, x, pole, s, 0)) { vsub(A, to, an); norm(A); } vsub(B, kn, an); norm(B); qlook(TQ, A, B); g.q[2 + s].set(TQ); g.d[lo(2 + s) + L_QW] = 0.8; g.d[CURL + s] = 0.38; g.d[THUMB + s] = 0.25;
    }
    g.d[HUNCH] = 0.05; g.d[JAW] = 0.35 * limp; g.d[LID] = limp;
  }
}
const high = (y: number): number => { const t = Math.min(1, Math.max(0, (y - 0.2) / 0.12)); return t * t * (3 - 2 * t); };
const SP0 = v3(), SP1 = v3(), SA0 = v3(), SA1 = v3(), TQ = q4(), J0 = v3(), J1 = v3(), JF = v3(), JG = v3(), JD = v3(), JU = v3(), TRUNK = [P.HL, P.HR, P.SP, P.UP, P.HD, P.SL, P.SR];
/** How hard the knees of a man who is out slide from under him, m/s2, and how long after he is down that takes to come on, s. */ const KNEEL = 40, RAMP = 0.4;
/** Furthest a joint is turned back at a time (there are twelve a tick). */ const TURN = 0.025;
