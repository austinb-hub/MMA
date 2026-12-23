/**
 * A standing man as a physical thing. Eleven masses (both hips, waist, neck, head, shoulders, elbows, hands) joined by his bones and
 * carried by muscle. What the technique and footwork layers ask for is where his muscles pull him, not where he is: a blow goes in as
 * momentum at the place it landed and has to be passed on through neck, shoulders and back to the hips and feet before it is gone, the
 * other man's body is something he bumps against, and arms, head and trunk lag behind when he throws himself about.
 *
 * It works on the difference between the wanted pose and where the masses are. Left alone the difference dies away, so an undisturbed
 * technique is exactly the one that was authored, and two screens that once saw different things show the same men again a moment later.
 * One tick of the simulation is two steps of this, never the length of a frame.
 */
import { type Quat, type Vec, cross, len, norm, perp, q4, qarc, qbasis, qconj, qcopy, qexp, qlog, qmul, qrel, qrot, qslerp, v3, vadd, vcopy, vlerp, vmad, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { HitResult, Region, Spot } from '../../shared/ids';
import type { BodySolver, CapsuleSet, Pose } from './solver';

const enum M { HL, HR, SP, UP, HD, SL, SR, EL, ER, WL, WR, N }
/** Kilograms, of a man of 77. The hips carry the legs' share as well. */
const MASS = [15, 15, 13, 11, 5.2, 3.6, 3.6, 2, 2, 1.7, 1.7];
/** Muscle: how fast a mass comes back (rad/s) and how much of the swing is damped away. */
const PULL = [5.6, 5.6, 6, 6.2, 8, 6.6, 6.6, 9, 9, 9.5, 9.5], DAMP = [0.9, 0.9, 0.8, 0.75, 0.6, 0.7, 0.7, 0.55, 0.55, 0.58, 0.58];
/** How much of every change of speed a part misses at first: heavy things on the end of soft ones. */
const LAG = [0, 0, 0.1, 0.14, 0.2, 0.14, 0.14, 0.24, 0.24, 0.26, 0.26];
const LINKS: [M, M, number][] = [[M.HL, M.HR, 1], [M.HL, M.SP, 1], [M.HR, M.SP, 1], [M.SP, M.UP, 1], [M.UP, M.SL, 1], [M.UP, M.SR, 1], [M.SL, M.SR, 1], [M.SP, M.SL, 0.9], [M.SP, M.SR, 0.9], [M.UP, M.HD, 1], [M.SL, M.EL, 1], [M.SR, M.ER, 1], [M.EL, M.WL, 1], [M.ER, M.WR, 1]];
const RAD = [0.12, 0.12, 0.125, 0.09, 0.095, 0.07, 0.07, 0.048, 0.048, 0.055, 0.055];
/** Bones and the share of the chest's turn (rest: the hips') each of them takes. */
const SPINE: [string, number][] = [['spine1', 0.3], ['spine2', 0.55], ['spine3', 0.8], ['chest', 1], ['upper', 1]];
const H = 1 / 120;
const A = v3(), B = v3(), C = v3(), X = v3(), Y = v3(), Z = v3(), QA = q4(), QB = q4(), QP = q4(), QC = q4(), QH = q4(), QI = q4(), QI0 = q4();

/** A blow as the body feels it. */
export interface Blow { m: number; region: number; spot: number; result: number; n: Vec }

export class Live {
  private readonly d = Array.from({ length: M.N }, () => v3()); private readonly v = Array.from({ length: M.N }, () => v3());
  private readonly T = Array.from({ length: M.N }, () => v3()); private readonly was = Array.from({ length: M.N }, () => v3()); private readonly wv = Array.from({ length: M.N }, () => v3()); readonly x = Array.from({ length: M.N }, () => v3());
  private readonly rest = new Float64Array(LINKS.length); private readonly bone: number[]; private readonly part: Float64Array; private seen = 0;
  /** 0..1: how much of his strength a blow has just knocked out of him. */ slack = 0; /** he is hurt: everything is softer */ limp = 0;
  /** An arm that is landing a blow: its hand goes where the blow goes (0..1 per side). */ readonly busy = [0, 0]; /** the very ticks in which it lands: nothing may hold it back */ readonly exact = [0, 0];
  /** Where his weight is going relative to his feet, metres: beyond a hand's breadth he has to step. */ readonly lean = v3();
  /** Hardest push from the other body this tick, m/s. */ bumped = 0;
  constructor(private readonly rig: Rig) {
    this.bone = ['thighL', 'thighR', 'spine3', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR'].map((n) => rig.id[n]);
    // 0..1 hips to chest, 2 neck and head, 3 legs, 4 arms and collarbones
    const up = new Set(['neck', 'head', 'jaw', 'eyeL', 'eyeR']), sp = new Map(SPINE); this.part = Float64Array.from(rig.names, (n, i) => { if (up.has(n)) return 2; const q = sp.get(n); if (q !== undefined) return q; for (let p = i; p > 0; p = rig.parent[p]) { if (rig.names[p] === 'upper' || rig.names[p] === 'chest') return 4; if (/^(thigh|glute)/.test(rig.names[p])) return 3; } return 0; });
  }
  clear(): void { for (let i = 0; i < M.N; i++) { this.d[i].fill(0); this.v[i].fill(0); } this.seen = 0; this.known = 0; this.slack = 0; this.lean.fill(0); this.busy[0] = this.busy[1] = 0; }
  private read(p: Pose, o: Vec[]): void { for (let i = 0; i < M.N; i++) vcopy(o[i], p.P[this.bone[i]]); vset(A, 0, 0.09 * this.rig.k, 0.03 * this.rig.k); p.point(o[M.HD], this.bone[M.HD], A); }

  /** Momentum at the place it landed. `n`: the way the blow was going. Speeds are what that part of him gains in the first instant. */
  strike(b: Blow, yaw: number): void {
    const m = b.m, V = this.v, n = b.n, push = (i: M, s: number): void => { vmad(V[i], V[i], n, s * m); }; vset(A, n[0], 0, n[2]); const flat = len(A);
    // which way round it turns him: a hook to his left side turns him to his right
    const left = [Math.cos(yaw), -Math.sin(yaw)], fwd = [Math.sin(yaw), Math.cos(yaw)], side = n[0] * left[0] + n[2] * left[1], on = n[0] * fwd[0] + n[2] * fwd[1];
    const spin = (w: number): void => { for (const [i, e] of [[M.SL, 1], [M.SR, -1]] as const) { V[i][0] += fwd[0] * w * e * m; V[i][2] += fwd[1] * w * e * m; } };
    if (b.region === Region.Head) {
      push(M.HD, 4.2); push(M.UP, 1.4); push(M.SL, 1.25); push(M.SR, 1.25); push(M.SP, 0.85); push(M.HL, 0.55); push(M.HR, 0.55); spin(-side * 1.5 + (b.spot === Spot.LeftCheek || b.spot === Spot.LeftEye || b.spot === Spot.LeftEar ? on * 0.5 : b.spot === Spot.RightCheek || b.spot === Spot.RightEye || b.spot === Spot.RightEar ? -on * 0.5 : 0));
      this.slack = Math.min(1, Math.max(this.slack, 0.72 * m));
    } else if (b.region === Region.Body) { // the middle goes, head, shoulders and hands are left where they were
      push(M.SP, 3.1); push(M.HL, 1.7); push(M.HR, 1.7); push(M.UP, 0.7); push(M.HD, -0.7); push(M.WL, -0.8); push(M.WR, -0.8); if (flat > 0.2) spin(-side * 0.7); this.slack = Math.min(1, Math.max(this.slack, 0.5 * m));
    } else if (b.region === Region.LeftLeg || b.region === Region.RightLeg) { // the support goes from under him and the rest follows late
      const i = b.region === Region.LeftLeg ? M.HL : M.HR, s = b.result === HitResult.Checked ? 0.5 : 1; push(i, 1.9 * s); push(i === M.HL ? M.HR : M.HL, 1.1 * s); push(M.SP, 0.35 * s); push(M.HD, -0.5 * s); V[i][1] -= 0.55 * m * s; this.slack = Math.min(1, Math.max(this.slack, 0.3 * m));
    } else { // on the arms: they are driven into him and he goes with them
      const i = b.region === Region.LeftArm ? 0 : 1; push(M.WL + i, 5.5); push(M.EL + i, 4.2); push(M.WL + 1 - i, 2.6); push(M.EL + 1 - i, 1.8); push(M.UP, 1.1); push(M.SL, 1.2); push(M.SR, 1.2); push(M.HD, 1.2); push(M.SP, 0.8); push(M.HL, 0.5); push(M.HR, 0.5); spin(-side * 0.8); this.slack = Math.min(1, Math.max(this.slack, 0.25 * m));
    }
  }
  /** What hitting somebody does to the man who hits: the arm is stopped, the shoulder behind it is not. */
  recoil(s: number, n: Vec, m: number): void { vmad(this.v[M.EL + s], this.v[M.EL + s], n, -1.5 * m); vmad(this.v[M.SL + s], this.v[M.SL + s], n, -0.7 * m); vmad(this.v[M.UP], this.v[M.UP], n, -0.3 * m); }

  /** Take in the pose the muscles want this tick, and give the masses what they miss of its changes of speed. */
  begin(p: Pose): void {
    const dt = 2 * H; for (let i = 0; i < M.N; i++) vcopy(this.was[i], this.T[i]); this.read(p, this.T); this.bumped = 0; this.slack *= Math.exp(-dt * 3.4);
    for (let i = 0; i < M.N; i++) { vsub(A, this.T[i], this.was[i]); vmul(A, A, 1 / dt); if (this.seen > 1) { vsub(B, A, this.wv[i]); const l = len(B), arm = i >= M.EL ? 1 - this.busy[(i - M.EL) & 1] : 1; if (l > 0.9) vmul(B, B, 0.9 / l); /* more than that is not a movement but a cut */ vmad(this.v[i], this.v[i], B, -LAG[i] * arm); } vcopy(this.wv[i], A); }
    if (this.seen < 3) this.seen++; for (let l = 0; l < LINKS.length; l++) { vsub(A, this.T[LINKS[l][0]], this.T[LINKS[l][1]]); this.rest[l] = len(A); }
  }
  /** Half a tick. `foe`: the other man's body as it is now. */
  half(foe: Live | null, caps: CapsuleSet | null): void {
    const soft = 1 - 0.5 * this.slack - 0.28 * this.limp, arms = 1 - 0.72 * this.slack - 0.3 * this.limp;
    for (let i = 0; i < M.N; i++) {
      const d = this.d[i], v = this.v[i], tone = Math.max(0.2, i >= M.EL ? arms : i >= M.SP ? soft : 0.5 + 0.5 * soft), w = PULL[i] * tone, c = 2 * DAMP[i] * w; for (let k = 0; k < 3; k++) v[k] += (-w * w * d[k] - c * v[k]) * H;
      if (i >= M.EL) v[1] -= 9.81 * (1 - tone) * 0.8 * H; // tired or stunned arms are held up by less
      vmad(d, d, v, H); vcopy(this.was[i], d); vadd(this.x[i], this.T[i], d);
    }
    const x = this.x, k = this.rig.k;
    for (let it = 0; it < 5; it++) {
      for (let l = 0; l < LINKS.length; l++) { const [a, b, s] = LINKS[l]; vsub(A, x[b], x[a]); const L = len(A) || 1e-6, e = ((L - this.rest[l]) / L) * s, wa = this.free(a), wb = this.free(b), w = wa + wb; if (w <= 0) continue; vmad(x[a], x[a], A, (e * wa) / w); vmad(x[b], x[b], A, (-e * wb) / w); }
      // his own gloves stop at his own face and ribs: a blow on the guard gets through to the head behind it
      for (let s = 0; s < 2; s++) { this.apart(M.WL + s, M.HD, 0.135 * k); this.apart(M.WL + s, M.UP, 0.15 * k); this.apart(M.EL + s, M.SP, 0.17 * k); } this.apart(M.HD, M.SP, 0.3 * k);
    }
    if (foe && caps) this.meet(foe, caps);
    for (let i = 0; i < M.N; i++) { vsub(A, x[i], this.T[i]); const L = len(A), most = i >= M.EL ? 0.5 : i === M.HD ? 0.34 : i >= M.UP ? 0.26 : 0.2; if (L > most) vmul(A, A, most / L); vsub(B, A, this.was[i]); vmad(this.v[i], this.v[i], B, 1 / H); const s = len(this.v[i]); if (s > 9) vmul(this.v[i], this.v[i], 9 / s); vcopy(this.d[i], A); }
  }
  private free(i: number): number { return (1 - (i >= M.WL ? this.busy[i - M.WL] : 0)) / MASS[i]; }
  private apart(a: number, b: number, m: number): void { const r = Math.min(m, len(vsub(A, this.T[b], this.T[a])) * 0.97), x = this.x; vsub(A, x[b], x[a]); const L = len(A); if (L >= r || L < 1e-5) return; const wa = this.free(a), wb = this.free(b), w = wa + wb; if (w <= 0) return; const e = (L - r) / L; vmad(x[a], x[a], A, (e * wa) / w); vmad(x[b], x[b], A, (-e * wb) / w); }
  /** Two bodies cannot be in one place. Each gives way by the other's mass, and what he gives he goes on moving with. */
  private meet(foe: Live, caps: CapsuleSet): void {
    const k = this.rig.k; for (const c of caps.torso) for (let i = 0; i < M.N; i++) {
      if (i === M.SL || i === M.SR) continue; if (i >= M.EL && this.busy[(i - M.EL) & 1] > 0.05) continue; const x = this.x[i]; vsub(A, c.b, c.a); vsub(B, x, c.a); const u = Math.max(0, Math.min(1, (A[0] * B[0] + A[1] * B[1] + A[2] * B[2]) / Math.max(1e-6, A[0] * A[0] + A[1] * A[1] + A[2] * A[2]))); vmad(C, c.a, A, u); vsub(C, x, C); const L = len(C), r = c.r + RAD[i] * k * 0.9; if (L >= r || L < 1e-4) continue;
      const into = c.name === 'head' ? M.HD : c.name === 'neck' || c.name === 'shoulders' || c.name === 'chest' ? M.UP : c.name === 'belly' ? M.SP : M.HL, ma = MASS[i], mb = MASS[into] * (into === M.HL ? 2 : 1), e = Math.min(0.03, r - L), wa = mb / (ma + mb); vmul(C, C, 1 / L);
      vmad(x, x, C, e * wa * 0.5); const q = (e * (1 - wa) * 0.5) / H; vmad(foe.v[into], foe.v[into], C, -Math.min(0.8, q)); if (into === M.HL) vmad(foe.v[M.HR], foe.v[M.HR], C, -Math.min(0.8, q)); this.bumped = Math.max(this.bumped, q);
    }
  }
  /** How far he is from the wanted pose: nothing to do when it is nothing. */
  get stirred(): boolean { for (let i = 0; i < M.N; i++) { const d = this.d[i]; if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) > 4e-4) return true; } return false; }

  private frame(o: Quat, a: Vec, b: Vec, lo: Vec, hi: Vec): Quat { vsub(X, a, b); norm(X); vsub(Y, hi, lo); perp(Y, X); cross(Z, X, Y); return qbasis(o, X, Y, Z); }
  /** Puts the masses' way of standing on the solved body. Feet stay where the footwork has them, a landing fist where the blow has it. */
  dress(S: BodySolver, planted: readonly boolean[]): void {
    const P = S.pose, T = this.T, x = this.x, R = this.rig, W = P.W, id = R.id, hips = P.P[0]; vmad(this.lean, vlerp(A, this.d[M.HL], this.d[M.HR], 0.5), vlerp(B, this.v[M.HL], this.v[M.HR], 0.5), 0.12); if (!this.stirred) return;
    for (let i = 0; i < M.N; i++) vadd(x[i], T[i], this.d[i]);
    // limbs as they were wanted, before the trunk under them moves
    for (let i = 0; i < 4; i++) { const l = i < 2 ? R.arm[i] : R.leg[i - 2]; vcopy(this.end[i], P.P[l.end]); S.kneeOf(this.mid[i], A, i); if (i < 2) qrel(this.turn[i], S.fore[i], W[l.end]); else qcopy(this.turn[i], W[l.end]); }
    vlerp(A, T[M.HL], T[M.HR], 0.5); vlerp(B, x[M.HL], x[M.HR], 0.5); this.delta(QP, this.frame(QA, T[M.HL], T[M.HR], A, T[M.SP]), this.frame(QB, x[M.HL], x[M.HR], B, x[M.SP])); this.delta(QC, this.frame(QA, T[M.SL], T[M.SR], T[M.SP], T[M.UP]), this.frame(QB, x[M.SL], x[M.SR], x[M.SP], x[M.UP]));
    vsub(A, T[M.HD], T[M.UP]); norm(A); vsub(B, x[M.HD], x[M.UP]); norm(B); qarc(QH, A, B); // the head keeps looking where it looked as well as it can
    vlerp(A, this.d[M.HL], this.d[M.HR], 0.5); vadd(hips, hips, A); this.hold(P, planted);
    qcopy(this.head0, W[id.head]);
    for (let i = 0; i < R.n; i++) { const q = this.part[i]; if (q === 3) qcopy(QA, QP); else if (q === 4) qcopy(QA, QC); else if (q === 2) { qslerp(QA, QC, QH, i === id.neck ? 1 : 0.62); } else qslerp(QA, QP, QC, q); qcopy(QI, W[i]); qmul(W[i], QA, QI); if (i === id.neck || i === id.head) this.neck(W[i], W[id.upper], i === id.neck ? 0.6 : 1); else if (q === 2) { qrel(QB, this.head0, QI); qmul(W[i], W[id.head], QB); } if (i) P.fk(i); }
    for (let i = 0; i < 2; i++) { const b = this.busy[i]; vmad(this.end[i], this.end[i], this.d[M.WL + i], 1 - b); this.bend(i, T[M.SL + i], T[M.EL + i], T[M.WL + i], x[M.SL + i], x[M.EL + i], x[M.WL + i]); S.hangArm(i, this.end[i], this.turn[i], this.mid[i]); }
    for (let i = 0; i < 2; i++) S.hang(i, this.end[2 + i], this.turn[2 + i], this.mid[2 + i]);
    S.caps.update();
  }
  private readonly hand = [v3(), v3()]; private readonly go = [v3(), v3()]; private readonly goal = [v3(), v3()]; private readonly out = [v3(), v3()]; private readonly palm = [q4(), q4()]; private known = 0;
  /**
   * An arm has mass too: a hand gains no more speed in a tick than muscles can give it (some 200 m/s2), and an elbow does not change
   * sides between two pictures. Where a solve finds two answers and takes them in turn, a jammed uppercut in close, he keeps to one.
   */
  steady(S: BodySolver): void {
    const P = S.pose, R = this.rig, W = P.W; for (let i = 0; i < 2; i++) {
      const l = R.arm[i], root = P.P[l.root], end = P.P[l.end], to = this.end[i], o = this.mid[i], b = this.exact[i]; S.kneeOf(o, X, i); vsub(to, end, root); let fix = false; qcopy(QH, W[l.end]);
      if (this.known < 2) vcopy(this.goal[i], to);
      if (this.known > 1) {
        // where he wants the hand moves, and he moves with it; what separates him from it he closes no faster than he can still brake.
        // Without the braking a hand that is late flies past its guard, turns round and flies past again: a windmill.
        const most = 0.055 * R.k; vsub(X, to, this.goal[i]); vcopy(this.goal[i], to); vadd(Y, this.hand[i], X); vsub(A, to, Y); const e = len(A), close = Math.min(e, Math.sqrt(1.1 * most * e)); if (e > 1e-6) vmul(A, A, close / e); vadd(A, A, X); vsub(B, A, this.go[i]); const a = len(B);
        if ((a > most || close < e) && b < 1) { fix = true; if (a > most) vmad(A, A, B, most / a - 1); vadd(A, A, this.hand[i]); vlerp(to, A, to, b); const L = len(to), far = (l.a + l.b) * 0.998, near = Math.abs(l.a - l.b) + 0.09; if (L > far) vmul(to, to, far / L); else if (L < near && L > 1e-4) vmul(to, to, near / L); } S.kneeOf(o, X, i); vcopy(X, to); norm(X); perp(o, X);
        vcopy(C, this.out[i]); if (perp(C, X) > 0.2 && perp(o, X) > 0.2) { const c = Math.max(-1, Math.min(1, C[0] * o[0] + C[1] * o[1] + C[2] * o[2])), turn = Math.acos(c); if (turn > 0.45) { fix = true; if (turn > 3) vlerp(o, C, o, 0.02); else { cross(Y, C, o); norm(Y); vmul(Y, Y, 0.45); qexp(QA, Y); qrot(o, QA, C); } } }
      }
      if (this.known > 1 && b < 1) { qrel(QA, this.palm[i], QH); const a = 2 * Math.acos(Math.min(1, Math.abs(QA[3]))); if (a > 0.7) { fix = true; qslerp(QH, this.palm[i], QH, 0.7 / a + (1 - 0.7 / a) * b); } }
      if (fix) { qrel(this.turn[i], S.fore[i], QH); vadd(A, to, root); vcopy(Z, o); S.hangArm(i, A, this.turn[i], Z); }
      vsub(this.go[i], to, this.hand[i]); if (this.known < 1) this.go[i].fill(0); vcopy(this.hand[i], to); vcopy(this.out[i], o); qcopy(this.palm[i], QH);
    }
    if (this.known < 2) this.known++;
  }
  /** What is drawn in the end is where he goes on from: hand, elbow and palm as the joints' limits have left them. */
  mark(S: BodySolver): void {
    const P = S.pose, R = this.rig; for (let i = 0; i < 2; i++) { const l = R.arm[i]; vsub(X, P.P[l.end], P.P[l.root]); if (this.known > 1) { vsub(Y, X, this.hand[i]); vadd(this.go[i], this.go[i], Y); } vcopy(this.hand[i], X); S.kneeOf(this.out[i], Y, i); qcopy(this.palm[i], P.W[l.end]); }
  }
  private readonly head0 = q4();
  /** Necks have an end to their travel, and come up against it softly. */
  private neck(w: Quat, chest: Quat, share: number): void { qrel(QB, chest, w); if (QB[3] < 0) for (let k = 0; k < 4; k++) QB[k] *= -1; qlog(C, QB); const a = len(C), top = 0.62 * share, end = 0.98 * share; if (a <= top) return; vmul(C, C, (top + (end - top) * Math.tanh((a - top) / (end - top))) / a); qexp(QB, C); qmul(w, chest, QB); }
  private readonly end = [v3(), v3(), v3(), v3()]; private readonly mid = [v3(), v3(), v3(), v3()]; private readonly turn = [q4(), q4(), q4(), q4()];
  private delta(o: Quat, from: Quat, to: Quat): void { qconj(QI, from); qmul(o, to, QI); }
  /** The elbow turns as far as its mass went round the arm: by the change, not to a place, because a straight arm has no side to it. */
  private bend(i: number, s0: Vec, e0: Vec, w0: Vec, s1: Vec, e1: Vec, w1: Vec): void {
    vsub(A, w0, s0); norm(A); vsub(B, e0, s0); const p = perp(B, A); vsub(X, w1, s1); norm(X); vsub(C, e1, s1); const q = perp(C, X), sure = Math.min(1, Math.max(0, (Math.min(p, q) - 0.03) / 0.07)); qarc(QA, A, X); qrot(this.mid[i], QA, this.mid[i]); if (sure <= 0) return;
    qrot(B, QA, B); if (B[0] * C[0] + B[1] * C[1] + B[2] * C[2] < -0.2) return; qarc(QB, B, C); qslerp(QB, QI0, QB, sure); qrot(this.mid[i], QB, this.mid[i]);
  }
  /** Hips no further from a standing foot than the leg is long: he sinks onto it. */
  private hold(P: Pose, planted: readonly boolean[]): void {
    const R = this.rig, hips = P.P[0]; for (let it = 0; it < 2; it++) for (let i = 0; i < 2; i++) { if (!planted[i]) continue; const l = R.leg[i], r = l.root * 3; vset(A, R.rest[r] - R.rest[0], R.rest[r + 1] - R.rest[1], R.rest[r + 2] - R.rest[2]); qmul(QA, QP, P.W[0]); qrot(A, QA, A); vadd(A, A, hips); vsub(B, A, this.end[2 + i]); const L = len(B), m = (l.a + l.b) * 0.99; if (L > m) { hips[1] -= Math.min(0.08, ((L - m) * L) / Math.max(0.3, B[1])); } }
  }
}


