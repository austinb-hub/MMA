/**
 * A HOLD IS ALIVE. Whoever has it squeezes in long pulls with his whole body, shoulders round, hips through, and settles for the next one; whoever is in it
 * bridges, turns, tucks his chin and fights, and the nearer the end the less of him is left to fight with. Then the free hand slaps, three times, where
 * everybody can see it; the grip is let go, or he goes to sleep in it.
 *
 * How deep a hold is comes from the state. Here that becomes something a body can do: it gets there with a speed of its own, and it breathes. Every pull is drawn
 * from the clock of the fight like the bursts in effort.ts: no memory, no dice, the same on both screens.
 */
import { Mode, Pos, Sub, SubStage } from '../../../shared/ids';
import { Btn } from '../../../shared/input';
import type { MatchState } from '../../../shared/state';
import { type Quat, type Vec, clampN, dot, norm, q4, qaxis, qcopy, qmul, qrot, qrotInv, qslerp, sat, smooth, v3, vadd, vcopy, vmad, vset, vsub } from '../../core/q';
import type { FView, FighterAnim } from '../fighter';
import { CLAV, Goals, HUNCH, JAW, LID } from '../goals';
import { handFromPalm, surfaceNormal } from '../pair';
import { swing } from './blows';

const A = v3(), B = v3(), C = v3(), N = v3(), T = v3(), X = v3(), R = v3(), U = v3(), F = v3(), Q: Quat = q4(), Q2: Quat = q4();
function dice(a: number, b: number, c: number): number { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b) ^ Math.imul(c + 13, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
function tilt(o: Quat, x: number, y: number, z: number): void { const l = Math.hypot(x, y, z); if (l < 1e-5) return; vset(X, x / l, y / l, z / l); qrot(X, o, X); qaxis(Q, X[0], X[1], X[2], l); qmul(Q2, Q, o); o.set(Q2); }
interface Pull { e: number; kind: number; a: number }
/** One pull about every `every` seconds: taken up in a fifth of it, held, let out slowly. */
function pull(o: Pull, t: number, lane: number, every: number): Pull { const x = t / every + dice(lane, 3, 71), n = Math.floor(x), y = (x - n - 0.12 * dice(n, lane, 1)) / 0.88; o.kind = dice(n, lane, 2); o.a = dice(n, lane, 3) * 2 - 1; o.e = y <= 0 ? 0 : smooth(0, 0.24, y) * (1 - smooth(0.6, 1, y)) * (0.7 + 0.3 * dice(n, lane, 4)); return o; }

const NECK = new Set<number>([Sub.RearNakedChoke, Sub.Guillotine, Sub.Triangle, Sub.Darce, Sub.Anaconda, Sub.ArmTriangle, Sub.NorthSouthChoke]), LEG = new Set<number>([Sub.Kneebar, Sub.HeelHook]);
/** The arm of his that is not in it, laid out for side 0: 0 left, 1 right. */
const freeArm = (sub: number, top: boolean): number => (sub === Sub.Americana || sub === Sub.Kimura && top || sub === Sub.Darce || sub === Sub.NorthSouthChoke ? 1 : 0);
/** Seconds after giving up: when the palm comes down, and how long it is up in between. */ const FIRST = 0.36, AGAIN = 0.23, SLAPS = 3, HIGH = 0.15;
/** When the other one feels it and lets go, seconds, and how long he takes. */ const FELT = 1.0, OPENS = 1.7;

export class Squeeze {
  /** 0 bare, 1 set up, 2 locked, 3 the end of it: where the bodies are. */ depth = 0; private speed = 0; /** ...and with the pulls in it */ live = 0;
  private readonly p: Pull = { e: 0, kind: 0, a: 0 }; private readonly h: Pull = { e: 0, kind: 0, a: 0 }; private lock = 0; private give = 0; private quiet = 0;
  private readonly was: [Goals, Goals] = [new Goals(), new Goals()];
  /** Where his palm comes down: on the canvas (-1) or on a bone of the other man, and which way out is. */ private aim = -2; private limb = 0; private readonly spot = v3(); private readonly out = v3(); private readonly from = v3(); private readonly fromQ: Quat = q4();
  forget(): void { this.depth = this.speed = this.live = this.lock = this.give = this.quiet = 0; this.aim = -2; }
  start(): void { this.depth = this.live = this.speed = 0; }

  /** A tick nearer to where the state has the hold; `on`: there is one. */
  step(s: MatchState, on: boolean, dt: number): number {
    const g = s.grapple, u = g.sub, d = on ? s.fighters[1 - u.attacker] : null, over = d !== null && (d.mode === Mode.Tapped || d.mode === Mode.Unconscious), t = d ? d.modeT / 60 : 0;
    let want = on ? Math.min(3, u.stage) - 1 + sat(u.progress * 1.15) * (1 - 0.3 * u.defense) : 0; if (over) want = 3 - 1.9 * smooth(FELT, FELT + OPENS, t);
    const far = on && !over ? smooth(0.42, 0.85, Math.hypot(g.wx, g.wz)) : 0; this.give += (Math.max(far, on && !over ? 0.8 * u.defense : 0) - this.give) * (1 - Math.exp(-dt / 0.18));
    // stages jump in the state (a lock starts half tight, an escape is over in a tick); bodies have mass
    const k = Math.min(dt, 1 / 30), w = on ? 7 : 6, top = on ? 2.1 : 1.9; this.speed += (w * w * (want - this.depth) - 2 * w * this.speed) * k; this.speed = clampN(this.speed, -top, top); this.depth = clampN(this.depth + this.speed * k, 0, 3); if (!on && this.depth < 0.02) this.depth = this.speed = 0;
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
    const h = this.h.e * on * tired * (1 - 0.45 * end), side = free ? -1 : 1, standing = g.pos === Pos.RearStanding || g.pos === Pos.FrontHeadlock || g.pos === Pos.FenceClinch || g.pos === Pos.SingleLegHold || g.pos === Pos.DoubleUnderhooks; qrot(R, V.pelvisQ, vset(R, 1, 0, 0)); qrot(U, V.pelvisQ, vset(U, 0, 1, 0));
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
  tap(s: MatchState, f: readonly [FighterAnim, FighterAnim], v: readonly [FView, FView]): void {
    const g = s.grapple, u = g.sub, d = 1 - u.attacker; if (!u.id || u.attacker < 0 || s.fighters[d].mode !== Mode.Tapped && s.fighters[d].mode !== Mode.Unconscious) { this.aim = -2; return; }
    const o = f[d], S = o.solver, P = S.pose, t = v[d].modeT / 60, k = o.rig.k, first = this.aim === -2;
    if (first) this.limb = freeArm(u.id, u.attacker === g.top) ^ g.side; const l = this.limb, arm = o.rig.arm[l], sh = P.P[arm.root]; if (s.fighters[d].mode === Mode.Unconscious) { this.sleep(o, t); return; }
    if (first) { this.choose(o, f[u.attacker], l); }
    if (this.aim >= 0) { const w = f[u.attacker].solver.pose; w.point(T, this.aim, this.spot); qrot(N, w.W[this.aim], this.out); } else { vcopy(T, this.spot); vset(N, 0, 1, 0); }
    // up, and down flat: each time a little lower, the last one stays
    const w = smooth(0, FIRST * 0.8, t) * (1 - 0.0 * t), x = (t - FIRST) / AGAIN, n = Math.floor(x), up = t < FIRST ? Math.sin(Math.PI * smooth(0, 1, t / FIRST)) * HIGH * 1.15 : n < SLAPS - 1 ? Math.pow(Math.sin(Math.PI * (x - n)), 0.8) * HIGH * (1 - 0.16 * n) : 0; vmad(T, T, N, (0.028 + up) * k);
    vsub(A, T, sh); norm(A); S.kneeOf(B, C, l); vcopy(X, P.P[arm.end]); vsub(C, X, sh); const palmNow = P.W[arm.end]; vset(A, -N[0], -N[1], -N[2]); vsub(C, T, P.P[arm.mid]); norm(C); handFromPalm(Q, o.rig, l, A, C); qslerp(Q, palmNow, Q, w);
    qrot(C, Q, o.rig.palmPoint[l]); vsub(T, T, C); qrot(C, P.W[S.rig.id.upper], vset(C, l ? -1 : 1, 0, 0)); swing(A, X, T, sh, w, C); C[1] = Math.max(0.15, C[1]); norm(C); for (let q = 0; q < 3; q++) B[q] += (C[q] * 0.8 - B[q]) * w * 0.7; norm(B); if (A[1] < 0.05) A[1] = 0.05; S.hangArm(l, A, S.able(l, Q), B); S.caps.update();
  }
  /** Flat on the canvas beside him if his shoulder is low enough and there is room; else on whatever of the other man his hand can reach. */
  private choose(o: FighterAnim, by: FighterAnim, l: number): void {
    const S = o.solver, P = S.pose, k = o.rig.k, arm = o.rig.arm[l], sh = P.P[arm.root], L = arm.a + arm.b; S.caps.update(); by.solver.caps.update(); let best = -1e9; this.aim = -1; qrot(C, P.W[S.rig.id.upper], vset(C, l ? -1 : 1, 0, 0)); C[1] = 0; if (norm(C) < 0.2) { vsub(C, P.P[arm.end], sh); C[1] = 0; norm(C); } const own = l ? /farmR|uarmR/ : /farmL|uarmL/;
    const room = (x: number, y: number, z: number): number => { let m = 1; for (const c of [...S.caps.all, ...by.solver.caps.all]) { if (S.caps.all.includes(c) && own.test(c.name)) continue; vsub(A, c.b, c.a); vset(B, x - c.a[0], y - c.a[1], z - c.a[2]); const n = sat(dot(A, B) / Math.max(1e-6, dot(A, A))); m = Math.min(m, Math.hypot(B[0] - A[0] * n, B[1] - A[1] * n, B[2] - A[2] * n) - c.r); } return m; };
    const low = 0.62 * L; if (sh[1] < L * 0.95) for (let q = -4; q <= 4; q++) for (const r of [0.45, 0.62, 0.8]) { const a = q * 0.36, x = sh[0] + (C[0] * Math.cos(a) + C[2] * Math.sin(a)) * r * L, z = sh[2] + (C[2] * Math.cos(a) - C[0] * Math.sin(a)) * r * L, far = Math.hypot(r * L, sh[1]); if (far > 0.96 * L) continue; const m = Math.min(room(x, 0.05, z), room(x, 0.05 + HIGH * k, z)), at = Math.hypot(x - P.P[arm.end][0], z - P.P[arm.end][2]), v = Math.min(m, 0.3) * 6 - 0.25 * Math.abs(q) * 0.36 - 0.5 * at - Math.abs(far - low) * 0.6; if (m > 0.05 && v > best) { best = v; vset(this.spot, x, 0, z); } }
    if (best > -1e8) return;
    for (const n of ['thighL', 'thighR', 'bicepL', 'bicepR', 'shoulderL', 'shoulderR', 'upperBack', 'lowerBack', 'shinL', 'shinR', 'hipL', 'hipR', 'elbowL', 'elbowR']) { const an = by.rig.anchors[n]; if (!an) continue; by.solver.pose.point(T, an.bone, an.off); surfaceNormal(N, by.solver, n); vsub(A, sh, T); const far = norm(A), face = dot(A, N), m = room(T[0] + N[0] * 0.09, T[1] + N[1] * 0.09, T[2] + N[2] * 0.09), v = -Math.abs(far - 0.7 * L) * 2 + 0.7 * face + 6 * Math.min(0.05, m) - (far > 0.97 * L ? 5 : 0) - 0.4 * Math.hypot(T[0] - P.P[arm.end][0], T[1] - P.P[arm.end][1], T[2] - P.P[arm.end][2]); if (v > best) { best = v; this.aim = an.bone; vcopy(this.spot, an.off); vadd(this.spot, this.spot, vset(B, 0, 0, 0)); qrotInv(this.out, by.solver.pose.W[an.bone], N); } }
  }
  /** It went dark before he could: the hands slide off and the head rolls. */
  private sleep(o: FighterAnim, t: number): void {
    const S = o.solver, P = S.pose, w = smooth(0.05, 0.9, t); for (let l = 0; l < 2; l++) { const arm = o.rig.arm[l], sh = P.P[arm.root], L = arm.a + arm.b; vcopy(X, P.P[arm.end]); qrot(C, P.W[S.rig.id.upper], vset(C, l ? -1 : 1, -0.5, 0.1)); C[1] = 0; norm(C); const drop = Math.max(0, sh[1] - 0.05), r = Math.sqrt(Math.max(0.05, (0.93 * L) ** 2 - Math.min(0.9 * L, drop) ** 2)); vset(T, sh[0] + C[0] * r * 0.9, Math.max(0.05, sh[1] - 0.9 * L), sh[2] + C[2] * r * 0.9); S.kneeOf(B, A, l); qcopy(Q, P.W[arm.end]); swing(A, X, T, sh, w, C); if (A[1] < 0.05) A[1] = 0.05; S.hangArm(l, A, S.able(l, Q), B); } S.caps.update();
  }
}
