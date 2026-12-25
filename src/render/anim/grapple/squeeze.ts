/**
 * A HOLD IS ALIVE. Whoever has it squeezes in long pulls with his whole body, shoulders round, hips through, and settles for the next one; whoever is in it
 * bridges, turns, tucks his chin and fights, and the nearer the end the less of him is left to fight with. Then the free hand slaps, three times, where
 * everybody can see it; the grip is let go, or he goes to sleep in it.
 *
 * How deep a hold is comes from the state. Here that becomes something a body can do: it gets there with a speed of its own, and it breathes. Every pull is drawn
 * from the clock of the fight like the bursts in effort.ts: no memory, no dice, the same on both screens.
 */
import { Mode, Sub, SubStage } from '../../../shared/ids';
import { Btn } from '../../../shared/input';
import type { MatchState } from '../../../shared/state';
import { POSITIONS } from '../../../sim/grapple';
import { type Quat, type Vec, clampN, cross, dot, norm, perp, q4, qaxis, qcopy, qmul, qrel, qrot, qrotInv, qslerp, sat, smooth, v3, vadd, vcopy, vmad, vset, vsub } from '../../core/q';
import type { FView, FighterAnim } from '../fighter';
import { CLAV, Goals, HUNCH, JAW, LID } from '../goals';
import { handFromPalm, surfaceNormal } from '../pair';
import type { BodySolver } from '../solver';
import { R2D, socket } from '../anatomy';
import { swing } from './blows';

const SU = v3(), SV = v3(), SA = v3(), SD = v3(), SE = v3(), SF = v3(), SM = v3(), best = v3(), hand = v3();
const A = v3(), B = v3(), C = v3(), N = v3(), T = v3(), X = v3(), R = v3(), U = v3(), F = v3(), Q: Quat = q4(), Q2: Quat = q4();
function dice(a: number, b: number, c: number): number { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b) ^ Math.imul(c + 13, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
function tilt(o: Quat, x: number, y: number, z: number): void { const l = Math.hypot(x, y, z); if (l < 1e-5) return; vset(X, x / l, y / l, z / l); qrot(X, o, X); qaxis(Q, X[0], X[1], X[2], l); qmul(Q2, Q, o); o.set(Q2); }
interface Pull { e: number; kind: number; a: number }
/** One pull about every `every` seconds: taken up in a fifth of it, held, let out slowly. */
function pull(o: Pull, t: number, lane: number, every: number): Pull { const x = t / every + dice(lane, 3, 71), n = Math.floor(x), y = (x - n - 0.12 * dice(n, lane, 1)) / 0.88; o.kind = dice(n, lane, 2); o.a = dice(n, lane, 3) * 2 - 1; o.e = y <= 0 ? 0 : smooth(0, 0.24, y) * (1 - smooth(0.6, 1, y)) * (0.7 + 0.3 * dice(n, lane, 4)); return o; }

const NECK = new Set<number>([Sub.RearNakedChoke, Sub.Guillotine, Sub.Triangle, Sub.Darce, Sub.Anaconda, Sub.ArmTriangle, Sub.NorthSouthChoke]), LEG = new Set<number>([Sub.Kneebar, Sub.HeelHook]), DOWN = new Set<number>([Sub.Darce, Sub.Anaconda, Sub.Kneebar]);
/** The arm of his that is not in it, laid out for side 0: 0 left, 1 right. */
const freeArm = (sub: number, top: boolean): number => (sub === Sub.Americana || sub === Sub.Kimura && top || sub === Sub.Darce || sub === Sub.NorthSouthChoke ? 1 : 0);
/** Seconds after giving up: when the palm comes down, and how long it is up in between. */ const FIRST = 0.36, AGAIN = 0.23, SLAPS = 3, HIGH = 0.15;
/** When the other one feels it and lets go, seconds, and how long he takes. */ const FELT = 1.0, OPENS = 1.7;

const NONE = q4(), REL = q4();
/** An arm with its wrist at `to`, its elbow that way and its hand turned as `q` says in the world, as far as the wrist goes. */
export function lay(S: BodySolver, l: number, to: Vec, q: Quat, elbow: Vec): void { S.hangArm(l, to, NONE, elbow); for (let i = 0; i < 2; i++) { S.able(l, q); qrel(REL, S.fore[l], q); S.hangArm(l, to, REL, elbow); } }

export class Squeeze {
  /** 0 bare, 1 set up, 2 locked, 3 the end of it: where the bodies are. */ depth = 0; private speed = 0; /** ...and with the pulls in it */ live = 0;
  private readonly p: Pull = { e: 0, kind: 0, a: 0 }; private readonly h: Pull = { e: 0, kind: 0, a: 0 }; private lock = 0; /** 0..1: how firmly they are wound round each other. A closed hold is squeezed flesh: nobody is to be pushed out of it because it touches. */ get tight(): number { return Math.max(this.lock, smooth(0.6, 1.2, this.depth)); } private give = 0; private quiet = 0;
  private readonly was: [Goals, Goals] = [new Goals(), new Goals()];
  /** Where his palm comes down: on the canvas (-1) or on a bone of the other man, and which way out is. */ private aim = -2; private limb = 0; private readonly spot = v3(); private readonly out = v3(); private readonly from = v3(); private readonly fromQ: Quat = q4();
  forget(): void { this.depth = this.speed = this.live = this.lock = this.give = this.quiet = 0; this.aim = -2; }
  /** Nobody holds anybody like that any more. */ drop(): void { this.depth = this.speed = this.live = this.lock = this.give = 0; }
  /** Another hold. Out of one into the next he does not go back to the beginning: he is halfway there already. */ start(): void { this.depth = this.live = this.depth > 1 ? 0.5 : 0; this.speed = 0; }

  /** A tick nearer to where the state has the hold; `on`: there is one. */
  step(s: MatchState, on: boolean, dt: number, /** seconds it takes to get into it at the least */ takes = 0.5): number {
    const g = s.grapple, u = g.sub, d = on ? s.fighters[1 - u.attacker] : null, over = d !== null && (d.mode === Mode.Tapped || d.mode === Mode.Unconscious), t = d ? d.modeT / 60 : 0;
    let want = on ? Math.min(3, u.stage) - 1 + sat(u.progress * 1.15) * (1 - 0.3 * u.defense) : 0; if (over) want = 3 - (DOWN.has(u.id) && POSITIONS[g.pos].standing ? 0.4 /* he has pulled him down with it: there they stay */ : 1.9) * smooth(FELT, FELT + OPENS, t);
    const far = on && !over ? smooth(0.42, 0.85, Math.hypot(g.wx, g.wz)) : 0; this.give += (Math.max(far, on && !over ? 0.8 * u.defense : 0) - this.give) * (1 - Math.exp(-dt / 0.18));
    // stages jump in the state (a lock starts half tight, an escape is over in a tick); bodies have mass
    const k = Math.min(dt, 1 / 30), w = on ? 7 : 6, top = this.depth < 1 ? 1 / takes : 2; this.speed += (w * w * (want - this.depth) - 2 * w * this.speed) * k; this.speed = clampN(this.speed, -top, top); this.depth = clampN(this.depth + this.speed * k, 0, 3); if (!on && this.depth < 0.02) this.depth = this.speed = 0;
    this.lock += ((on ? smooth(1.5, 2, this.depth) : 0) - this.lock) * (1 - Math.exp(-dt / 0.1)); this.quiet += ((over ? 1 : 0) - this.quiet) * (1 - Math.exp(-dt / 0.35));
    const t0 = s.tick / 60; if (on) pull(this.p, t0, u.attacker, 1.5); else this.p.e = 0; const hard = on && s.fighters[u.attacker].prevButtons & (Btn.Sub | Btn.Grapple) ? 1 : 0.3; this.p.e *= hard * (1 - this.quiet) * this.lock * (1 - 0.6 * this.give); pull(this.h, t0 - 0.35, on ? 11 - u.attacker : 9, 1.15); this.h.e *= this.lock * (1 - this.quiet);
    return (this.live = clampN(this.depth + this.lock * (0.2 * (this.p.e - 0.4 * hard) * (1 - this.quiet) - 0.3 * this.give), 0, 3));
  }
  /** Before the ordinary work of two men goes on top. */ before(f: readonly [FighterAnim, FighterAnim]): void { if (this.quiet > 0.01) for (let i = 0; i < 2; i++) this.was[i].copy(f[i].g); }

  /** What both do about it, on top of the position and of effort.ts. `N`: how far each hand and foot is off its place. */
  apply(s: MatchState, f: readonly [FighterAnim, FighterAnim], N: readonly (readonly Vec[])[]): void {
    const g = s.grapple, u = g.sub; if (this.quiet > 0.01) for (let i = 0; i < 2; i++) { const G = f[i].g; G.blend(G, this.was[i], this.quiet * 0.85); for (const n of N[i]) for (let k = 0; k < 3; k++) n[k] *= 1 - this.quiet; }
    if (!u.id || u.attacker < 0 || this.lock < 0.01) return; const a = u.attacker, d = 1 - a, G = f[a].g, V = f[d].g, k = f[a].rig.k, kd = f[d].rig.k, neck = NECK.has(u.id), e = this.p.e, on = this.lock, free = freeArm(u.id, a === g.top) ^ g.side, end = u.stage === SubStage.Finishing ? smooth(0.35, 0.95, u.danger) : 0, tired = s.fighters[d].stamina < 0.3 ? 0.7 : 1;
    // a closed grip is not let go to look for a better one, and an arm that is caught goes nowhere by itself
    for (let l = 0; l < 4; l++) for (let q = 0; q < 3; q++) N[a][l][q] *= 1 - 0.85 * on; for (let q = 0; q < 3; q++) N[d][1 - free][q] *= 1 - 0.7 * on;
    // the pull: from the shoulders for a neck, from the hips for a joint
    qrot(F, G.pelvisQ, vset(F, 0, 0, 1)); G.d[HUNCH] += (neck ? 0.17 : 0.06) * e; for (let q = 0; q < 2; q++) { G.d[CLAV + q * 2] += (neck ? 0.2 : -0.1) * e; G.d[CLAV + q * 2 + 1] += 0.07 * e; }
    vmad(G.pelvis, G.pelvis, F, (neck ? 0.018 : 0.04) * e * k); tilt(G.chestQ, (neck ? 0.05 : -0.09) * e, 0.04 * this.p.a * e, 0); tilt(G.headQ, (neck ? 0.1 : -0.14) * e, 0.1 * this.p.a * e, 0); G.d[JAW] = Math.max(G.d[JAW], 0.12 * e); G.d[LID] = Math.max(G.d[LID], 0.35 * e);
    if (this.quiet > 0.5) return;
    // his answer: a bridge, a turn toward the free side, a leg that looks for something to push on; when it is nearly over only his neck and hand still say so
    const h = this.h.e * on * tired * (1 - 0.45 * end), side = free ? -1 : 1, standing = POSITIONS[g.pos].standing; qrot(R, V.pelvisQ, vset(R, 1, 0, 0)); qrot(U, V.pelvisQ, vset(U, 0, 1, 0));
    if (standing) { V.pelvis[1] -= 0.03 * h * kd; vmad(V.pelvis, V.pelvis, R, 0.03 * this.h.a * h * kd); tilt(V.chestQ, 0, 0.12 * this.h.a * h, 0); }
    else if (this.h.kind < 0.45) { V.pelvis[1] += 0.045 * h * kd; tilt(V.pelvisQ, 0, 0.06 * side * h, 0); }
    else { vmad(V.pelvis, V.pelvis, R, 0.045 * side * h * kd); tilt(V.pelvisQ, 0, 0.13 * side * h, 0); tilt(V.chestQ, 0, 0.09 * side * h, 0); }
    if (!standing) { const q = this.h.a < 0 ? 2 : 3; if (!(LEG.has(u.id) && q === 3)) { vmad(N[d][q], N[d][q], U, 0.07 * h * kd); N[d][q][1] += 0.05 * h * kd; } }
    // strain: chin down while there is a neck to save, then the head goes back and shakes; the free hand comes up, opens and closes, and does not know where to go
    const t = s.tick / 60, sh = Math.sin(t * 53) * 0.6 + Math.sin(t * 67 + 1) * 0.4, bite = Math.max(end, 0.5 * on * u.tightness); tilt(V.headQ, neck ? 0.16 * on * (1 - end) - 0.1 * end * e : -0.2 * end * (0.6 + 0.4 * e), 0.07 * side * bite * Math.sin(t * 2.3) + 0.014 * sh * bite, 0.05 * bite * Math.sin(t * 1.7 + 1));
    V.d[HUNCH] += 0.06 * bite; for (let q = 0; q < 2; q++) V.d[CLAV + q * 2 + 1] += 0.12 * bite; V.d[JAW] = Math.max(V.d[JAW], 0.1 * bite + 0.3 * end * (0.6 + 0.4 * e)); V.d[LID] = Math.max(V.d[LID], 0.6 * end * (0.5 + 0.5 * e));
    if (end > 0) { const w = smooth(0, 1, 0.5 + 0.5 * Math.sin(t * 3.1)) * end; N[d][free][1] += 0.1 * w * kd; N[d][free][0] += 0.006 * sh * end; }
  }

  /** The hand that says it is enough. After everything else has been put where it is. */
  tap(s: MatchState, f: readonly [FighterAnim, FighterAnim], v: readonly [FView, FView], dt: number): void {
    const g = s.grapple, u = g.sub, d = 1 - u.attacker; if (!u.id || u.attacker < 0 || s.fighters[d].mode !== Mode.Tapped && s.fighters[d].mode !== Mode.Unconscious) { this.aim = -2; return; }
    const o = f[d], S = o.solver, P = S.pose, t = v[d].modeT / 60, k = o.rig.k, first = this.aim === -2;
    if (first) this.limb = freeArm(u.id, u.attacker === g.top) ^ g.side; const l = this.limb, arm = o.rig.arm[l], sh = P.P[arm.root]; if (s.fighters[d].mode === Mode.Unconscious) { this.sleep(o, t); return; }
    if (first) { this.choose(o, f[u.attacker], l); }
    if (this.aim >= 0) { const w = f[u.attacker].solver.pose; w.point(T, this.aim, this.spot); qrot(N, w.W[this.aim], this.out); } else { vcopy(T, this.spot); vset(N, 0, 1, 0); }
    // up, and down flat: each time a little lower, the last one stays
    const w = smooth(0, FIRST * 0.85, t), x = (t - FIRST) / AGAIN, n = Math.floor(x), up = t < FIRST ? Math.sin(Math.PI * smooth(0, 1, t / FIRST)) * HIGH * 1.15 : n < SLAPS - 1 ? Math.pow(Math.sin(Math.PI * (x - n)), 0.8) * HIGH * (1 - 0.16 * n) : 0; vmad(T, T, N, (0.028 + up) * k);
    if (first) { S.kneeOf(this.elbow, C, l); qrotInv(this.elbow, P.W[S.rig.id.upper], vcopy(C, this.elbow)); vsub(this.from, P.P[arm.end], sh); qrotInv(this.from, P.W[S.rig.id.upper], vcopy(C, this.from)); qrel(this.fromQ, P.W[S.rig.id.upper], P.W[arm.end]); }
    // from where the arm was when he gave up, whatever the hold does with it since
    const up_ = P.W[S.rig.id.upper]; qrot(X, up_, this.from); vadd(X, X, sh); qmul(Q2, up_, this.fromQ); vset(A, -N[0], -N[1], -N[2]); vsub(C, T, P.P[arm.mid]); norm(C); handFromPalm(Q, o.rig, l, A, C); qslerp(Q, Q2, Q, w);
    qrot(C, Q, o.rig.palmPoint[l]); vsub(T, T, C); qrot(C, up_, vset(C, l ? -1 : 1, 0, 0.6)); swing(A, X, T, sh, w, C); if (A[1] < 0.05) A[1] = 0.05;
    // no faster than an arm goes, and no further round than a shoulder lets it: what the socket cannot do the joints would undo again
    qrot(C, up_, this.at); if (first) vcopy(C, X), vsub(C, C, sh); vsub(A, A, sh); vsub(X, A, C); const far = Math.hypot(X[0], X[1], X[2]), most = 4.8 * dt; if (far > most) for (let q = 0; q < 3; q++) A[q] = C[q] + (X[q] / far) * most; vadd(A, A, sh); this.bend(o, f[u.attacker], l, A, qrot(B, up_, this.elbow), first ? 3 : 0.4);
    vsub(X, hand, C); { const m = Math.hypot(X[0], X[1], X[2]); if (m > most) for (let q = 0; q < 3; q++) hand[q] = C[q] + (X[q] / m) * most; } qrotInv(this.elbow, up_, best); qrotInv(this.at, up_, hand); vadd(A, sh, hand); if (A[1] < 0.045) A[1] = 0.045; lay(S, l, A, Q, best); S.caps.update();
  }
  /** Which way his elbow was and where his wrist, in the frame of his shoulders. */ private readonly elbow = v3(); private readonly at = v3();
  /** The elbow for a wrist at `to`: round the line from the shoulder until the socket can do it, as near to where it was as may be. Which way it points into `best`, where the wrist then really is from the shoulder into `hand`; returns by how much the hand would miss, metres. */
  private bend(o: FighterAnim, by: FighterAnim, l: number, to: Vec, was: Vec, /** how far round it may be by now */ round = 3): number {
    const S = o.solver, P = S.pose, arm = o.rig.arm[l], sh = P.P[arm.root], W = P.W[S.rig.id.upper], a = arm.a, b = arm.b; vsub(SA, to, sh); const c = Math.min(norm(SA), (a + b) * 0.998), m = Math.max(-a, Math.min(a, (c * c + a * a - b * b) / (2 * Math.max(0.05, c)))), r = Math.sqrt(Math.max(0, a * a - m * m)); vcopy(SU, was); if (perp(SU, SA) < 0.02) { vset(SU, 0, 1, 0); perp(SU, SA); } cross(SV, SA, SU); let low = 9, miss = 9;
    for (let n = -9; n <= 9; n++) {
      const g = (n / 9) * round, cs = Math.cos(g), sn = Math.sin(g); for (let q = 0; q < 3; q++) { SM[q] = SA[q] * m + (SU[q] * cs + SV[q] * sn) * r; SD[q] = SM[q] / a; SE[q] = SA[q] * c - SM[q]; } norm(SE); const turn = Math.min(2.58, Math.acos(clampN(dot(SD, SE), -1, 1))); vcopy(SF, SE); if (perp(SF, SD) < 0.01) continue; const y = sh[1] + SM[1];
      qrotInv(SD, W, vcopy(R, SD)); qrotInv(SF, W, vcopy(R, SF)); for (let i = 0; i < 4 && socket(true, SD, SF, l ? -1 : 1, turn * R2D, 0.9); i++); qrot(SD, W, vcopy(R, SD)); qrot(SF, W, vcopy(R, SF)); let e = 0; for (let q = 0; q < 3; q++) { R[q] = SD[q] * a + (SD[q] * Math.cos(turn) + SF[q] * Math.sin(turn)) * b; const z = R[q] - SA[q] * c; e += z * z; } vcopy(SE, R); e = Math.sqrt(e);
      let hits = 0; for (const k of by.solver.caps.torso) { vsub(R, k.b, k.a); let h = 0, d2 = 0; for (let q = 0; q < 3; q++) { h += (sh[q] + SM[q] - k.a[q]) * R[q]; d2 += R[q] * R[q]; } h = sat(h / Math.max(1e-6, d2)); hits = Math.max(hits, k.r + 0.04 - Math.hypot(sh[0] + SM[0] - k.a[0] - R[0] * h, sh[1] + SM[1] - k.a[1] - R[1] * h, sh[2] + SM[2] - k.a[2] - R[2] * h)); }
      const v = e + 0.05 * Math.abs(g) + Math.max(0, 0.06 - Math.min(y, sh[1] + SD[1] * a)) * 6 + hits; if (v < low) { low = v; miss = e; for (let q = 0; q < 3; q++) { best[q] = SD[q]; hand[q] = SE[q]; } }
    } return miss;
  }
  /** Flat on the canvas beside him if his shoulder is low enough and there is room; else on whatever of the other man his hand can reach. */
  private choose(o: FighterAnim, by: FighterAnim, l: number): void {
    const S = o.solver, P = S.pose, k = o.rig.k, arm = o.rig.arm[l], sh = P.P[arm.root], L = arm.a + arm.b; S.caps.update(); by.solver.caps.update(); let top = -1e9; this.aim = -1; qrot(C, P.W[S.rig.id.upper], vset(C, l ? -1 : 1, 0, 0)); C[1] = 0; if (norm(C) < 0.2) { vsub(C, P.P[arm.end], sh); C[1] = 0; norm(C); } const own = l ? /farmR|uarmR/ : /farmL|uarmL/;
    const room = (x: number, y: number, z: number): number => { let m = 1; for (const c of [...S.caps.all, ...by.solver.caps.all]) { if (S.caps.all.includes(c) && own.test(c.name)) continue; vsub(A, c.b, c.a); vset(B, x - c.a[0], y - c.a[1], z - c.a[2]); const n = sat(dot(A, B) / Math.max(1e-6, dot(A, A))); m = Math.min(m, Math.hypot(B[0] - A[0] * n, B[1] - A[1] * n, B[2] - A[2] * n) - c.r); } return m; };
    const low = 0.62 * L; if (sh[1] < L * 0.95) for (let q = -4; q <= 4; q++) for (const r of [0.45, 0.62, 0.8]) { const a = q * 0.36, x = sh[0] + (C[0] * Math.cos(a) + C[2] * Math.sin(a)) * r * L, z = sh[2] + (C[2] * Math.cos(a) - C[0] * Math.sin(a)) * r * L, far = Math.hypot(r * L, sh[1]); if (far > 0.96 * L) continue; const m = Math.min(room(x, 0.05, z), room(x, 0.05 + HIGH * k, z)), at = Math.hypot(x - P.P[arm.end][0], z - P.P[arm.end][2]), v = Math.min(m, 0.3) * 6 - 0.25 * Math.abs(q) * 0.36 - 0.5 * at - Math.abs(far - low) * 0.6; if (m > 0.05 && v > top) { S.kneeOf(U, F, l); if (Math.max(this.bend(o, by, l, vset(F, x, 0.07, z), U), this.bend(o, by, l, vset(F, x, 0.07 + HIGH * k, z), U)) > 0.05) continue; top = v; vset(this.spot, x, 0, z); } }
    if (top > -1e8) return;
    for (const n of ['thighL', 'thighR', 'bicepL', 'bicepR', 'shoulderL', 'shoulderR', 'upperBack', 'lowerBack', 'shinL', 'shinR', 'hipL', 'hipR', 'elbowL', 'elbowR']) { const an = by.rig.anchors[n]; if (!an) continue; by.solver.pose.point(T, an.bone, an.off); surfaceNormal(N, by.solver, n); vsub(A, sh, T); const far = norm(A), face = dot(A, N), m = room(T[0] + N[0] * 0.09, T[1] + N[1] * 0.09, T[2] + N[2] * 0.09), v = -Math.abs(far - 0.7 * L) * 2 + 0.7 * face + 6 * Math.min(0.05, m) - (far > 0.97 * L ? 5 : 0) - 0.4 * Math.hypot(T[0] - P.P[arm.end][0], T[1] - P.P[arm.end][1], T[2] - P.P[arm.end][2]); if (v > top) { S.kneeOf(U, F, l); vmad(F, T, N, 0.08); if (this.bend(o, by, l, F, U) > 0.09) continue; top = v; this.aim = an.bone; vcopy(this.spot, an.off); qrotInv(this.out, by.solver.pose.W[an.bone], N); } }
  }
  /** It went dark before he could: the hands slide off and the head rolls. */
  private sleep(o: FighterAnim, t: number): void {
    const S = o.solver, P = S.pose, w = smooth(0.05, 0.9, t); for (let l = 0; l < 2; l++) { const arm = o.rig.arm[l], sh = P.P[arm.root], L = arm.a + arm.b; vcopy(X, P.P[arm.end]); qrot(C, P.W[S.rig.id.upper], vset(C, l ? -1 : 1, -0.5, 0.1)); C[1] = 0; norm(C); const drop = Math.max(0, sh[1] - 0.05), r = Math.sqrt(Math.max(0.05, (0.93 * L) ** 2 - Math.min(0.9 * L, drop) ** 2)); vset(T, sh[0] + C[0] * r * 0.9, Math.max(0.05, sh[1] - 0.9 * L), sh[2] + C[2] * r * 0.9); S.kneeOf(B, A, l); qcopy(Q, P.W[arm.end]); swing(A, X, T, sh, w, C); if (A[1] < 0.05) A[1] = 0.05; lay(S, l, A, Q, B); } S.caps.update();
  }
}
