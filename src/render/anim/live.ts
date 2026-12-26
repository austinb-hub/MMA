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
import { type Quat, type Vec, cross, len, mix, norm, perp, q4, qarc, qbasis, qconj, qcopy, qexp, qlog, qmul, qrel, qrot, qslerp, smooth, v3, vadd, vcopy, vlerp, vmad, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import { HitResult, Region, Spot } from '../../shared/ids';
import type { BodySolver, CapsuleSet, Pose } from './solver';
import { Ground, newPush } from './ground';

const enum M { HL, HR, SP, UP, HD, SL, SR, EL, ER, WL, WR, N }
/** Kilograms, of a man of 77. The hips carry the legs' share as well. */
const MASS = [15, 15, 13, 11, 5.2, 3.6, 3.6, 2, 2, 1.7, 1.7];
/** Muscle: how fast a mass comes back (rad/s) and how much of the swing is damped away. */
const PULL = [5.6, 5.6, 6, 6.2, 8, 6.6, 6.6, 9, 9, 9.5, 9.5], DAMP = [0.9, 0.9, 0.8, 0.75, 0.6, 0.7, 0.7, 0.55, 0.55, 0.58, 0.58];
/** How much of every change of speed a part misses at first: heavy things on the end of soft ones. */
const LAG = [0, 0, 0.1, 0.14, 0.2, 0.14, 0.14, 0.24, 0.24, 0.26, 0.26];
const LINKS: [M, M, number][] = [[M.HL, M.HR, 1], [M.HL, M.SP, 1], [M.HR, M.SP, 1], [M.SP, M.UP, 1], [M.UP, M.SL, 1], [M.UP, M.SR, 1], [M.SL, M.SR, 1], [M.SP, M.SL, 0.9], [M.SP, M.SR, 0.9], [M.UP, M.HD, 1], [M.SL, M.EL, 1], [M.SR, M.ER, 1], [M.EL, M.WL, 1], [M.ER, M.WR, 1]];
/** A blow moves a part at once and the man brings it back in his own time: that difference is most of what looks heavy. */ const QUICK = [1.1, 1.1, 1.1, 1.05, 1.4, 1.1, 1.1, 1.3, 1.3, 1.3, 1.3], SLOW = 0.72;
/** How far each part goes ahead of late hips to land a punch. */ const AHEAD = [0, 0, 0.2, 0.85, 0.75, 1, 1, 0, 0, 0, 0];
const RAD = [0.12, 0.12, 0.125, 0.09, 0.095, 0.07, 0.07, 0.048, 0.048, 0.055, 0.055];
/** How far a blow or a shove turns hips and shoulders, as a share of their width: 30 and 40 degrees. */ const HIPS = 0.52, SHOULDERS = 0.68;
/** Bones and the share of the chest's turn (rest: the hips') each of them takes. */
const SPINE: [string, number][] = [['spine1', 0.3], ['spine2', 0.55], ['spine3', 0.8], ['chest', 1], ['upper', 1]];
const H = 1 / 120;
/** How much of what happens to a shoulder its elbow and hand go along with. */ const CARRIED = 0.9; const REL = v3(), RELV = v3();
const A = v3(), B = v3(), C = v3(), X = v3(), Y = v3(), Z = v3(), QA = q4(), QB = q4(), QP = q4(), QC = q4(), QH = q4(), QI = q4(), QI0 = q4(), QS = q4(), QN = q4();

/** A blow as the body feels it. */
export interface Blow { m: number; region: number; spot: number; result: number; n: Vec; /** 0..1 a body shot that folds him over (shock.ts) */ big: number }

export class Live {
  private readonly d = Array.from({ length: M.N }, () => v3()); private readonly v = Array.from({ length: M.N }, () => v3());
  /** What his legs can do about where he is wanted, and by how much he is late or past it (ground.ts). */ readonly ground = new Ground(); readonly push = newPush();
  private readonly T = Array.from({ length: M.N }, () => v3()); private readonly was = Array.from({ length: M.N }, () => v3()); private readonly wv = Array.from({ length: M.N }, () => v3()); readonly x = Array.from({ length: M.N }, () => v3());
  private readonly rest = new Float64Array(LINKS.length); private readonly bone: number[]; private readonly part: Float64Array; private seen = 0;
  /** 0..1: how much of his strength a blow has just knocked out of him. */ slack = 0; /** he is hurt: everything is softer */ limp = 0;
  /** What a blow is doing to the way head and chest are turned (shock.ts): rotation vectors in the world. Put on here, after every layer that smooths, because a head that is hit is not a seam to be hidden. */ readonly snap = v3(); readonly twist = v3();
  /** An arm that is landing a blow: its hand goes where the blow goes (0..1 per side). */ readonly busy = [0, 0]; /** 0..1 how far that hand already belongs to its target rather than to the body behind it */ reach = 1; /** 0..1: he is landing a punch and leans into it, shoulders ahead of hips that are still coming */ into = 0;
  /** Where his weight is going relative to his feet, metres: beyond a hand's breadth he has to step. */ readonly lean = v3();
  /** Hardest push from the other body this tick, m/s. */ bumped = 0;
  constructor(private readonly rig: Rig) {
    this.bone = ['thighL', 'thighR', 'spine3', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR'].map((n) => rig.id[n]);
    // 0..1 hips to chest, 2 neck and head, 3 legs, 4 arms and collarbones
    const up = new Set(['neck', 'head', 'jaw', 'eyeL', 'eyeR']), sp = new Map(SPINE); this.part = Float64Array.from(rig.names, (n, i) => { if (up.has(n)) return 2; const q = sp.get(n); if (q !== undefined) return q; for (let p = i; p > 0; p = rig.parent[p]) { if (rig.names[p] === 'upper' || rig.names[p] === 'chest') return 4; if (/^(thigh|glute)/.test(rig.names[p])) return 3; } return 0; });
  }
  clear(): void { for (let i = 0; i < M.N; i++) { this.d[i].fill(0); this.v[i].fill(0); } this.ground.clear(); this.tug.fill(0); this.snap.fill(0); this.twist.fill(0); this.push.hit.fill(0); this.seen = 0; this.slack = 0; this.lean.fill(0); this.busy[0] = this.busy[1] = 0; this.kick = 0; this.behind.fill(0); }
  private read(p: Pose, o: Vec[]): void { for (let i = 0; i < M.N; i++) vcopy(o[i], p.P[this.bone[i]]); vset(A, 0, 0.09 * this.rig.k, 0.03 * this.rig.k); p.point(o[M.HD], this.bone[M.HD], A); }

  /** Momentum at the place it landed. `n`: the way the blow was going. Speeds are what that part of him gains in the first instant. */
  strike(b: Blow, yaw: number): void {
    const m = b.m * (b.region === Region.Head ? 1.75 : 1.45), V = this.v, n = b.n, push = (i: M, s: number): void => { vmad(V[i], V[i], n, s * m); }; vset(A, n[0], 0, n[2]); const flat = len(A);
    // which way round it turns him: a hook to his left side turns him to his right
    const left = [Math.cos(yaw), -Math.sin(yaw)], fwd = [Math.sin(yaw), Math.cos(yaw)], side = n[0] * left[0] + n[2] * left[1], on = n[0] * fwd[0] + n[2] * fwd[1];
    const spin = (w: number): void => { for (const [i, e] of [[M.SL, 1], [M.SR, -1]] as const) { V[i][0] += fwd[0] * w * e * m; V[i][2] += fwd[1] * w * e * m; } };
    if (b.region === Region.Head) {
      push(M.HD, 4.4); push(M.UP, 1.95); push(M.SL, 1.6); push(M.SR, 1.6); push(M.SP, 0.5); push(M.HL, 0.22); push(M.HR, 0.22); /* it is spent in neck and upper back before it gets to the hips */ spin(-side * 2 + (b.spot === Spot.LeftCheek || b.spot === Spot.LeftEye || b.spot === Spot.LeftEar ? on * 0.5 : b.spot === Spot.RightCheek || b.spot === Spot.RightEye || b.spot === Spot.RightEar ? -on * 0.5 : 0));
      // the arms go with the shoulders they hang on, and what holds them up is gone for a moment: they are carried back and drop, they do not stay where the head was
      for (let i = 0; i < 2; i++) { const s = V[M.SL + i], drop = smooth(0.25, 0.9, m); for (const [q, part, down] of [[M.EL + i, 0.8, 0.7], [M.WL + i, 0.72, 1.7]] as const) { V[q][0] += s[0] * part; V[q][2] += s[2] * part; V[q][1] -= down * m * drop * (i === 0 ? 1 : 0.8); } }
      this.slack = Math.min(1, Math.max(this.slack, 0.72 * m));
    } else if (b.region === Region.Body) { // the middle goes, head, shoulders and hands are left where they were
      const g = b.big; push(M.SP, mix(2.9, 3.1, g)); push(M.HL, mix(1.15, 1.7, g)); push(M.HR, mix(1.15, 1.7, g)); push(M.UP, mix(2.2, 0.7, g)); push(M.HD, mix(0.7, -0.7, g)); push(M.WL, mix(0, -0.8, g)); push(M.WR, mix(0, -0.8, g)); /* one that does not fold him moves him as a whole */ if (flat > 0.2) spin(-side * 1.1); this.slack = Math.min(1, Math.max(this.slack, 0.5 * m));
    } else if (b.region === Region.LeftLeg || b.region === Region.RightLeg) { // the support goes from under him and the rest follows late
      const i = b.region === Region.LeftLeg ? M.HL : M.HR, s = b.result === HitResult.Checked ? 0.5 : 1; push(i, 1.9 * s); push(i === M.HL ? M.HR : M.HL, 1.1 * s); push(M.SP, 0.35 * s); push(M.HD, -0.5 * s); V[i][1] -= 0.55 * m * s; this.slack = Math.min(1, Math.max(this.slack, 0.3 * m));
    } else { // on the arms: they are driven into him and he goes with them
      const i = b.region === Region.LeftArm ? 0 : 1; push(M.WL + i, 5.5); push(M.EL + i, 4.2); push(M.WL + 1 - i, 2.6); push(M.EL + 1 - i, 1.8); push(M.UP, 1.6); push(M.SL, 1.7); push(M.SR, 1.7); push(M.HD, 2.1); push(M.SP, 1.05); push(M.HL, 0.5); push(M.HR, 0.5); spin(-side * 0.8); this.slack = Math.min(1, Math.max(this.slack, 0.25 * m));
    }
  }
  /** What hitting somebody does to the man who hits: the arm is stopped, the shoulder behind it is not. */
  recoil(s: number, n: Vec, m: number, /** it was a leg */ leg = false): void {
    const V = this.v, back = (i: M, w: number): void => { vmad(V[i], V[i], n, -w * m); }; if (leg) { back(M.HL + s, 0.95); back(M.HR - s, 0.45); back(M.SP, 0.3); back(M.UP, -0.25); return; } // the hip behind the shin is held up, what is above it goes on
    back(M.EL + s, 2.1); back(M.SL + s, 1.15); back(M.UP, 0.4); back(M.HD, 0.2); V[M.EL + s][1] += 0.5 * m; // the elbow gives, then the shoulder; the chest behind it hardly
  }

  /** Take in the pose the muscles want this tick, and give the masses what they miss of its changes of speed. */
  begin(p: Pose): void {
    const dt = 2 * H; for (let i = 0; i < M.N; i++) vcopy(this.was[i], this.T[i]); this.read(p, this.T); vset(C, 0, 0, 0); let sum = 0; for (let i = 0; i < M.N; i++) { vmad(C, C, this.T[i], MASS[i]); sum += MASS[i]; } vmul(C, C, 1 / sum); this.ground.step(C, dt, this.push); this.push.hit.fill(0); const G = this.ground.off; for (let i = 0; i < M.N; i++) vadd(this.T[i], this.T[i], G); this.bumped = 0; this.slack *= Math.exp(-dt * 3.4);
    for (let i = 0; i < M.N; i++) { vsub(A, this.T[i], this.was[i]); vmul(A, A, 1 / dt); if (this.seen > 1) { vsub(B, A, this.wv[i]); const l = len(B), arm = i >= M.EL ? 1 - this.busy[(i - M.EL) & 1] : 1; if (l > 0.9) vmul(B, B, 0.9 / l); /* more than that is not a movement but a cut */ vmad(this.v[i], this.v[i], B, -LAG[i] * arm); } vcopy(this.wv[i], A); }
    if (this.seen < 3) this.seen++; for (let l = 0; l < LINKS.length; l++) { vsub(A, this.T[LINKS[l][0]], this.T[LINKS[l][1]]); this.rest[l] = len(A); }
  }
  /** Half a tick. `foe`: the other man's body as it is now. */
  half(foe: Live | null, caps: CapsuleSet | null): void {
    const soft = 1 - 0.5 * this.slack - 0.28 * this.limp, arms = 1 - 0.58 * this.slack - 0.3 * this.limp;
    for (let i = 0; i < M.N; i++) {
      const v = this.v[i], sh = i >= M.EL ? M.SL + ((i - M.EL) & 1) : -1, by = sh < 0 ? 0 : CARRIED * (1 - this.busy[(i - M.EL) & 1]); vcopy(REL, this.d[i]); vcopy(RELV, v); if (by > 0) { vmad(REL, REL, this.d[sh], -by); vmad(RELV, RELV, this.v[sh], -by); } /* arms hang from shoulders: when those are knocked back the guard goes with them, or he would stand there with his hands stretched out */ const d = REL, tone = Math.max(0.2, i >= M.EL ? arms : i >= M.SP ? soft : 0.5 + 0.5 * soft), w = PULL[i] * tone * (d[0] * RELV[0] + d[1] * RELV[1] + d[2] * RELV[2] < 0 ? SLOW : QUICK[i]), c = 2 * DAMP[i] * w; for (let k = 0; k < 3; k++) v[k] += (-w * w * d[k] - c * RELV[k]) * H;
      if (i >= M.EL) v[1] -= 9.81 * (1 - tone) * 0.8 * H; // tired or stunned arms are held up by less
      const e = this.d[i]; vmad(e, e, v, H); vcopy(this.was[i], e); vadd(this.x[i], this.T[i], e);
    }
    const x = this.x, k = this.rig.k;
    for (let it = 0; it < 5; it++) {
      for (let l = 0; l < LINKS.length; l++) { const [a, b, s] = LINKS[l]; vsub(A, x[b], x[a]); const L = len(A) || 1e-6, e = ((L - this.rest[l]) / L) * s, wa = this.free(a), wb = this.free(b), w = wa + wb; if (w <= 0) continue; vmad(x[a], x[a], A, (e * wa) / w); vmad(x[b], x[b], A, (-e * wb) / w); }
      // his own gloves stop at his own face and ribs: a blow on the guard gets through to the head behind it
      for (let s = 0; s < 2; s++) { this.apart(M.WL + s, M.HD, 0.135 * k); this.apart(M.WL + s, M.UP, 0.15 * k); this.apart(M.EL + s, M.SP, 0.17 * k); } this.apart(M.HD, M.SP, 0.3 * k);
    }
    if (foe && caps) this.meet(foe, caps); this.square(M.HL, M.HR, HIPS); this.upright(); this.square(M.SP, M.UP, SHOULDERS); this.square(M.SL, M.SR, SHOULDERS);
    for (let i = 0; i < M.N; i++) { vsub(A, x[i], this.T[i]); const L = len(A), most = i >= M.EL ? 0.5 : i === M.HD ? 0.34 : i >= M.UP ? 0.26 : 0.2; if (L > most) vmul(A, A, most / L); vsub(B, A, this.was[i]); vmad(this.v[i], this.v[i], B, 1 / H); const s = len(this.v[i]), top = i >= M.EL ? 9 : i === M.HD ? 6.5 : 3.6; if (s > top) vmul(this.v[i], this.v[i], top / s); vcopy(this.d[i], A); }
  }
  /** Two hips, two shoulders, the chest over the waist are knocked round only so far. Pushed further they would change places, and nothing brings them back: he goes on with his pelvis the wrong way round. */
  private square(a: number, b: number, most: number): void { vsub(A, this.x[a], this.T[a]); vsub(B, this.x[b], this.T[b]); vsub(A, A, B); const L = len(A), m = most * len(vsub(B, this.T[a], this.T[b])); if (L <= m) return; const e = (0.5 * (L - m)) / L; vmad(this.x[a], this.x[a], A, -e); vmad(this.x[b], this.x[b], A, e); }
  /** The same for the waist over the hips: it is a hand's breadth above them, and a man folded over his own arms had it pushed underneath. */
  private upright(): void { const x = this.x, T = this.T; vlerp(A, x[M.HL], x[M.HR], 0.5); vsub(A, x[M.SP], A); vlerp(B, T[M.HL], T[M.HR], 0.5); vsub(B, T[M.SP], B); const m = HIPS * len(B); vsub(A, A, B); const L = len(A); if (L <= m) return; const e = (L - m) / L; vmad(x[M.SP], x[M.SP], A, -0.7 * e); vmad(x[M.HL], x[M.HL], A, 0.3 * e); vmad(x[M.HR], x[M.HR], A, 0.3 * e); }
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
    const P = S.pose, T = this.T, x = this.x, R = this.rig, W = P.W, id = R.id, hips = P.P[0], G = this.ground.off; vmad(this.lean, vlerp(A, this.d[M.HL], this.d[M.HR], 0.5), vlerp(B, this.v[M.HL], this.v[M.HR], 0.5), 0.12); vadd(this.lean, this.lean, G); if (!this.stirred && len(G) < 4e-4 && len(this.snap) + len(this.twist) < 1e-3) return;
    for (let i = 0; i < M.N; i++) { vadd(x[i], T[i], this.d[i]); vsub(T[i], T[i], G); if (this.into > 0.01) vmad(x[i], x[i], G, -AHEAD[i] * this.into); } // from here on: where he was wanted, and where he is
    // limbs as they were wanted, before the trunk under them moves
    for (let i = 0; i < 4; i++) { const l = i < 2 ? R.arm[i] : R.leg[i - 2]; vcopy(this.end[i], P.P[l.end]); S.kneeOf(this.mid[i], A, i); if (i < 2) { qrel(this.turn[i], S.fore[i], W[l.end]); vcopy(this.tips[i], P.P[l.mid]); } else qcopy(this.turn[i], W[l.end]); }
    vlerp(A, T[M.HL], T[M.HR], 0.5); vlerp(B, x[M.HL], x[M.HR], 0.5); this.delta(QP, this.frame(QA, T[M.HL], T[M.HR], A, T[M.SP]), this.frame(QB, x[M.HL], x[M.HR], B, x[M.SP])); this.delta(QC, this.frame(QA, T[M.SL], T[M.SR], T[M.SP], T[M.UP]), this.frame(QB, x[M.SL], x[M.SR], x[M.SP], x[M.UP]));
    vsub(A, T[M.HD], T[M.UP]); norm(A); vsub(B, x[M.HD], x[M.UP]); norm(B); qarc(QH, A, B); // the head keeps looking where it looked as well as it can
    if (this.slack > 0.01) { qslerp(QA, QI0, QP, 1 - 0.55 * Math.min(1, this.slack * 1.6)); qcopy(QP, QA); } // a blow to the head bends him from the top: neck, then upper back; the pelvis under it hardly tips
    qexp(QI, this.twist); qmul(QA, QI, QC); qcopy(QC, QA); qexp(QS, this.snap); vmul(A, this.snap, 0.5); qexp(QN, A);
    vlerp(A, this.d[M.HL], this.d[M.HR], 0.5); vadd(hips, hips, A); vadd(hips, hips, G); this.thrust(P); this.hold(P, planted);
    qcopy(this.head0, W[id.head]);
    for (let i = 0; i < R.n; i++) { const q = this.part[i]; if (q === 3) qcopy(QA, QP); else if (q === 4) qcopy(QA, QC); else if (q === 2) { qslerp(QB, QC, QH, i === id.neck ? 1 : 0.62); qmul(QA, i === id.neck ? QN : QS, QB); } else qslerp(QA, QP, QC, q); qcopy(QI, W[i]); qmul(W[i], QA, QI); if (i === id.neck || i === id.head) this.neck(W[i], W[id.upper], i === id.neck ? 0.6 : 1); else if (q === 2) { qrel(QB, this.head0, QI); qmul(W[i], W[id.head], QB); } if (i) P.fk(i); }
    for (let i = 0; i < 2; i++) { const b = this.busy[i]; vmad(this.end[i], this.end[i], this.d[M.WL + i], 1 - b); vmad(this.end[i], this.end[i], G, 1 - b * this.reach); if (this.into * b > 0.03) this.leanIn(P, i, this.into * b); this.bend(i, T[M.SL + i], T[M.EL + i], T[M.WL + i], x[M.SL + i], x[M.EL + i], x[M.WL + i]); { const f = this.folded; f[i] = Math.max(this.elbow === i ? b : 0, f[i] - 0.09); if (f[i] > 0) this.fold(P, i, smooth(0, 1, f[i])); } S.hangArm(i, this.end[i], this.turn[i], this.mid[i]); }
    for (let i = 0; i < 2; i++) S.hang(i, this.end[2 + i], this.turn[2 + i], this.mid[2 + i]);
    for (let i = 0; i < M.N; i++) vadd(T[i], T[i], G); S.caps.update();
  }
  /** The arm that hits with its elbow, or -1: then that is what has to arrive, and the hand comes along with it. */ elbow = -1; private readonly folded = [0, 0]; private readonly tips = [v3(), v3()];
  private fold(P: Pose, i: number, w: number): void {
    const l = this.rig.arm[i], sh = P.P[l.root], T = this.T; vsub(A, T[M.EL + i], T[M.SL + i]); norm(A); vsub(B, this.tips[i], sh); norm(B); qarc(QA, A, B); vsub(C, T[M.WL + i], T[M.EL + i]); qrot(C, QA, C); for (let k = 0; k < 3; k++) C[k] += sh[k] + B[k] * l.a;
    vlerp(this.end[i], this.end[i], C, w); norm(this.mid[i]); vsub(C, this.end[i], sh); norm(C); if (perp(B, C) > 0.05) { norm(B); vlerp(this.mid[i], this.mid[i], B, w); }
  }
  /** What he hits, when an arm is on its way to it; null when none is. */ aim: Vec | null = null; /** wrist to knuckles where that is known (punch.ts), else 0 */ fist = 0; private readonly gone = v3(); private get going(): boolean { return this.push.going; }
  /**
   * What is still missing when a punch is due, because everything above comes a little late: the arm stretches out for it and the trunk leans in behind, a hand's
   * breadth at most, growing with the punch and going with it.
   */
  private leanIn(P: Pose, i: number, w: number): void {
    const R = this.rig, k = R.k, l = R.arm[i], sh = P.P[l.root], hips = P.P[0], e = this.end[i], m = this.gone;
    if ((this.going || this.fist) && !this.aim) m.fill(0); if (this.aim) { vsub(m, this.aim, e); const short = len(m) - (this.fist || 0.085 * k); norm(m); vmul(m, m, Math.max(0, Math.min(0.15 * k, short)) * smooth(0.6, 0.42, short)); /* what is out of reach stays out of reach */ }
    vmad(e, e, m, w); vsub(B, e, sh); const over = len(B) - 0.985 * (l.a + l.b); if (over < 0.002) return; norm(B); vsub(A, sh, hips); vmul(B, B, Math.min(over, 0.09 * k)); B[1] = 0; vadd(B, A, B); norm(A); norm(B); qarc(QA, A, B);
    for (let n = 1; n < R.n; n++) { const q = this.part[n]; if (q === 3) continue; qslerp(QB, QI0, QA, q === 2 ? 0.5 : q === 4 ? 1 : 0.5 + 0.5 * q); qcopy(QI, P.W[n]); qmul(P.W[n], QB, QI); P.fk(n); }
  }
  /** A push kick that is landing (0..1) and with which leg: the hips go in behind it, or a straight leg on hips that are still late would stop a hand short of him. */ kick = 0; kicks = 0; private readonly behind = v3();
  private thrust(P: Pose): void {
    const o = this.behind; vset(B, 0, 0, 0); if (this.kick > 0.01) { const R = this.rig, l = R.leg[this.kicks], r = l.root * 3; vset(A, R.rest[r] - R.rest[0], R.rest[r + 1] - R.rest[1], R.rest[r + 2] - R.rest[2]); qmul(QA, QP, P.W[0]); qrot(A, QA, A); vadd(A, A, P.P[0]); vsub(B, this.end[2 + this.kicks], A); const over = len(B) - 0.985 * (l.a + l.b); norm(B); vmul(B, B, Math.max(0, Math.min(over, 0.16 * R.k)) * this.kick); B[1] = 0; }
    for (let i = 0; i < 3; i++) o[i] += Math.max(-0.02, Math.min(0.02, B[i] - o[i])); vadd(P.P[0], P.P[0], o);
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
    const hips = P.P[0], t = this.tug, o = this.ground.off; vcopy(C, hips); this.within(P, planted, 0.968);
    // a leg that is stretched holds him back and lets him down a little: a pull that grows and goes, not a jerk
    vsub(B, hips, C); for (let i = 0; i < 3; i++) { t[i] += (B[i] - t[i]) * 0.45; hips[i] = C[i] + t[i]; } o[0] += t[0] * 0.3; o[2] += t[2] * 0.3;
    vcopy(C, hips); this.within(P, planted, 0.997); vsub(B, hips, C); o[0] += B[0]; o[2] += B[2]; // but a foot that stands is never dragged along
  }
  /** 0..1 how long each foot has been standing. */ readonly firm = [1, 1];
  /** Hips brought within `most` of the length of every leg that stands. */
  private within(P: Pose, planted: readonly boolean[], most: number): void {
    const R = this.rig, hips = P.P[0]; for (let it = 0; it < 3; it++) for (let i = 0; i < 2; i++) {
      if (!planted[i]) continue; const l = R.leg[i], r = l.root * 3; vset(A, R.rest[r] - R.rest[0], R.rest[r + 1] - R.rest[1], R.rest[r + 2] - R.rest[2]); qmul(QA, QP, P.W[0]); qrot(A, QA, A); vadd(A, A, hips); vsub(B, A, this.end[2 + i]); const L = len(B), m = (l.a + l.b) * (most + 0.2 * (1 - this.firm[i])); if (L <= m) continue; // a foot that is only just coming down gives way instead: it stays where it can be reached
      const over = L - m, flat = Math.hypot(B[0], B[2]) || 1e-6, k = Math.min(flat, over * 0.7) / flat; hips[0] -= B[0] * k; hips[2] -= B[2] * k; hips[1] -= Math.min(0.06, (over * 0.5 * L) / Math.max(0.3, B[1]));
    }
  }
  private readonly tug = v3();
}


