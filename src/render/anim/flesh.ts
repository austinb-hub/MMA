/**
 * Two bodies are never in one place, and neither is one body twice. When both men are posed and every joint is where muscles have brought it,
 * whatever limb is inside the other man, or inside its own, is turned out of him: at the shoulder or the hip, at the elbow or the knee. A foot
 * that stands stays where it stands; there the knee swings round the line from hip to ankle.
 *
 * How far each limb has been turned is remembered from tick to tick and only corrected. The answer therefore moves as the bodies move:
 * nothing is looked for afresh, so nothing jumps from one way round to another. A blow that is landing has the right of way: arms it meets
 * are pushed aside, the skin it lands on gives a little.
 */
import { type Quat, type Vec, clampN, cross, dist, dot, len, norm, perp, q4, qbasis, qconj, qcopy, qexp, qlog, qmul, qrel, qrot, qrotInv, smooth, v3, vadd, vcopy, vlerp, vmad, vset, vsub } from '../core/q';
import { RANGE, R2D, legCost, socket } from './anatomy';
import { closest, segSeg } from './collide';
import { type Carried, Skins } from './skins';
import type { Part as SkinPart } from './solid';
import type { BodySolver, WorldCapsule } from './solver';

/** Skin and muscle give this much before one body is visibly inside the other, metres. */ const GIVE = 0.012, LANDS = 0.03;
/** Most a limb is turned out of the way, and most of that in one tick, radians. */ const MOST = 1.1, RATE = 0.14, FADE = 0.86, ROUNDS = 6;
/** How far a hand or foot of a man who holds or is held on the canvas is moved out of the way. */ const LEASH = 0.13, TURN = v3();
const PATIENCE = 8; const NEAR = 0.3; const REACH = 0.1; const HIT = closest(), A = v3(), B = v3(), C = v3(), W3 = v3(), X = v3(), Q = q4(), QA = q4(), QB = q4(), D = v3(), F = v3(), J = v3();
/** Bodies have weight: they start to give way, they do not switch. */ const SOFT = 0.5;
function ease(o: Vec, was: Vec, v: Vec, most: number): void { vsub(X, o, was); const m = len(X), k = m > most ? most / m : 1; for (let i = 0; i < 3; i++) { v[i] += (X[i] * k - v[i]) * SOFT; o[i] = was[i] + v[i]; } }
class Part { readonly a = v3(); readonly b = v3(); readonly a0 = v3(); readonly b0 = v3(); constructor(readonly cap: WorldCapsule, /** 0 upper bone, 1 beyond the hinge */ readonly low: number, readonly r = cap.r) {} }
class Limb {
  readonly parts: Part[]; /** turn at the root in the frame of the trunk, and at the hinge */ readonly w = v3(); bend = 0; readonly root = v3(); readonly mid = v3(); readonly end = v3(); readonly hinge = v3(); readonly line = v3(); stands = false; lands = 0; readonly was = v3(); wasBend = 0; bend0 = 0; /** the two turns as they stand: about the root, about the hinge */ readonly qr = q4(); readonly qb = q4(); /** how fast it is being turned, per tick */ readonly v = v3(); vb = 0; readonly base = q4(); room = 0; private readonly up0 = v3(); private readonly fold0 = v3(); private strain = 0;
  /** a blow lands with 0 the hand or foot, 1 the elbow or knee, 2 anywhere along the shin */ corner = 0
  constructor(readonly S: BodySolver, readonly i: number) { const n = i & 1 ? 'R' : 'L', c = S.caps.by; this.parts = (i < 2 ? ['uarm', 'farm', 'hand'] : ['thigh', 'shin', 'foot']).map((p, k) => new Part(c[p + n], k ? 1 : 0)); }
  clear(): void { this.w.fill(0); this.v.fill(0); this.vb = 0; this.bend = 0; }
  /** Where the limb is before anything is turned. */
  begin(stands: boolean, lands: number, corner: number): void {
    const S = this.S, P = S.pose, id = S.rig.id, l = this.i < 2 ? S.rig.arm[this.i] : S.rig.leg[this.i - 2]; qcopy(this.base, P.W[this.i < 2 ? id.upper : id.hips]); vcopy(this.root, P.P[l.root]); vcopy(this.mid, P.P[l.mid]); vcopy(this.end, P.P[l.end]); this.stands = stands; this.lands = lands; this.corner = corner; 
    vsub(this.line, this.end, this.root); norm(this.line); vsub(A, this.mid, this.root); norm(A); vsub(B, this.end, this.mid); norm(B); this.bend0 = Math.acos(clampN(dot(A, B), -1, 1));
    // where it folds to: a bent limb shows it, a straight one takes it from its bones
    vcopy(this.up0, A); qrot(F, P.W[this.i < 2 ? id[this.i ? 'uarmTR' : 'uarmTL'] : l.root], (this.i < 2 ? S.an.fold : S.an.hipFold)[this.i & 1]); perp(F, A); vcopy(C, B); const bent = smooth(0.12, 0.35, perp(C, A) < 1e-4 ? 0 : Math.sin(this.bend0)); vlerp(this.fold0, F, C, bent); if (perp(this.fold0, A) < 1e-3) vcopy(this.fold0, F); cross(this.hinge, A, this.fold0); norm(this.hinge);
    if (stands) { qrotInv(D, this.base, this.up0); qrotInv(F, this.base, this.fold0); this.strain = legCost(D, F, this.i & 1 ? -1 : 1, this.bend0 * R2D, 1); }
    const top = (this.i < 2 ? RANGE.elbow.flex : RANGE.knee.flex) / R2D; this.room = Math.max(0, top - this.bend0); vcopy(this.was, this.w); this.wasBend = this.bend; const f = FADE * (1 - 0.4 * lands); /* whatever pushed the hand aside on the way, it goes to where it hits */ for (let k = 0; k < 3; k++) this.w[k] *= f; this.bend = clampN(this.bend * f, -this.bend0, this.room); for (const p of this.parts) { vcopy(p.a0, p.cap.a); vcopy(p.b0, p.cap.b); } this.lay();
  }
  /** The parts as they are with the turns so far, as far as the socket lets them be made: what it refuses is taken back out of the turn. */
  lay(): void {
    const w = this.w, e = this.i & 1 ? -1 : 1, arm = this.i < 2, base = this.base; qrot(W3, base, w);
    if (this.stands) { this.bend = 0; let t = dot(W3, this.line); if (t !== 0) for (let n = 0; n < 4; n++) { for (let k = 0; k < 3; k++) W3[k] = this.line[k] * t; qexp(Q, W3); qrot(D, Q, this.up0); qrot(F, Q, this.fold0); qrotInv(D, base, D); qrotInv(F, base, F); if (legCost(D, F, e, this.bend0 * R2D, 1) <= this.strain + 4) break; t = n === 2 ? 0 : t * 0.5; } for (let k = 0; k < 3; k++) W3[k] = this.line[k] * t; qexp(Q, W3); qrotInv(w, base, W3); }
    else { qexp(Q, W3); qrot(D, Q, this.up0); qrot(F, Q, this.fold0); qrotInv(D, base, D); qrotInv(F, base, F); if (socket(arm, D, F, e, (this.bend0 + this.bend) * R2D, this.S.forced)) { qrot(D, base, D); qrot(F, base, F); cross(C, D, F); qbasis(QB, D, F, C); cross(C, this.up0, this.fold0); qbasis(QA, this.up0, this.fold0, C); qconj(QA, QA); qmul(Q, QB, QA); if (Q[3] < 0) for (let k = 0; k < 4; k++) Q[k] *= -1; qlog(W3, Q); qrotInv(w, base, W3); } }
    vset(X, this.hinge[0] * this.bend, this.hinge[1] * this.bend, this.hinge[2] * this.bend); qexp(QA, X);
    qcopy(this.qr, Q); qcopy(this.qb, QA);
    for (const p of this.parts) for (const [o, s] of [[p.a, p.a0], [p.b, p.b0]] as const) { if (p.low) { vsub(X, s, this.mid); qrot(X, QA, X); vadd(X, X, this.mid); } else vcopy(X, s); vsub(X, X, this.root); qrot(X, Q, X); vadd(o, X, this.root); }
  }
  /** The skin of this limb goes where the turns take it. */ carry(c: Carried): void { c.turn(this.i, this.qb, this.mid, this.qr, this.root, null); }
  /** What a push of one metre along n at the point `at` does for each of its turns: three at the root in the frame of the trunk, one at the hinge. */
  reach(part: Part, at: Vec, n: Vec, o: Float64Array, hard: boolean): void {
    vsub(A, at, this.root); cross(J, A, n); if (this.stands) { const t = dot(J, this.line); qrotInv(X, this.base, this.line); for (let k = 0; k < 3; k++) o[k] = X[k] * t; o[3] = 0; return; }
    qrotInv(X, this.base, J); vcopy(o, X); o[3] = 0; if (!part.low) { if (!hard) this.keep(at, o); return; } qrot(W3, this.base, this.w); qexp(Q, W3); qrot(C, Q, this.hinge); vsub(B, this.mid, this.root); qrot(B, Q, B); vadd(B, B, this.root); vsub(B, at, B); cross(X, C, B); o[3] = dot(X, n); if (!hard) this.keep(at, o);
  }
  /** A blow that is landing lands: what is pushed at behind it swings round the line to where it hits, and only what is pushed there itself takes it away. */
  keeps = true; private keep(at: Vec, o: Float64Array): void {
    if (this.lands < 0.02 || this.corner > 1 || !this.keeps) return; const near = this.corner === 1 ? this.mid : this.end; qrot(W3, this.base, this.w); qexp(Q, W3); vsub(A, near, this.root); qrot(A, Q, A); vsub(B, at, this.root); const k = this.lands * smooth(0.1, 0.18, dist(A, B)); if (k <= 0) return; norm(A); qrotInv(A, this.base, A); const t = o[0] * A[0] + o[1] * A[1] + o[2] * A[2]; for (let i = 0; i < 3; i++) o[i] += (A[i] * t - o[i]) * k; if (!this.corner) o[3] *= 1 - k;
  }
  /** The canvas is one more body, and one that does not give way: out of it, upwards. */
  rise(): boolean {
    let any = false; for (const p of this.parts) for (const q of [p.a, p.b]) { const d = p.r * (p.low ? 0.8 : 0.9) - 0.015 - q[1]; if (d <= 0) continue; any = true; vcopy(LOW, q); this.push(p, LOW, UP, d, true); this.lay(); } return any;
  }
  /** Still in the canvas, and deeper than before anybody pushed: then he is not turned so far, whatever is in the way. True when hardly anything is left of the turn: it was the wrong way round. */
  dry(): boolean {
    const w = this.w, x = w[0], y = w[1], z = w[2], b = this.bend; for (let f = 0.75; f > -0.1; f -= 0.25) { let deep = 0; for (const p of this.parts) for (const [q, o] of [[p.a, p.a0], [p.b, p.b0]] as const) deep = Math.max(deep, Math.min(o[1], p.r * (p.low ? 0.8 : 0.9) - 0.015) - q[1]); if (deep < 0.02) return f < 0.3; w[0] = x * f; w[1] = y * f; w[2] = z * f; this.bend = b * f; this.lay(); } return true;
  }
  /** Out along n by up to `d` metres. */
  push(part: Part, at: Vec, n: Vec, d: number, /** the canvas: a blow that is landing gives way to it like anything else */ hard = false): void { const o = ROW; this.reach(part, at, n, o, hard); if (o[3] > 0 && this.bend >= this.room || o[3] < 0 && this.bend <= -this.bend0 + 0.03) o[3] = 0; const g = Math.min(d, 0.06) / (o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3] + 0.006); for (let k = 0; k < 3; k++) this.w[k] += o[k] * g; const m = len(this.w); if (m > MOST) for (let k = 0; k < 3; k++) this.w[k] *= MOST / m; this.bend = clampN(this.bend + o[3] * g, -this.bend0, this.room); }
  /** No faster than flesh is moved. */
  settle(): void { ease(this.w, this.was, this.v, RATE); this.vb += (clampN(this.bend - this.wasBend, -RATE, RATE) - this.vb) * SOFT; this.bend = this.wasBend + this.vb; this.lay(); vcopy(this.w1, this.w); this.b1 = this.bend; }
  private readonly w1 = v3(); private b1 = 0;
  /** What still has to be found after that is found at once, as far as `most` radians: two solid things do not wait for each other. */
  hold(most: number): void { vsub(X, this.w, this.w1); const m = len(X); if (m > most) { for (let k = 0; k < 3; k++) this.w[k] = this.w1[k] + (X[k] * most) / m; } this.bend = this.b1 + clampN(this.bend - this.b1, -most, most); if (m > most || Math.abs(this.bend - this.b1) >= most) this.lay(); for (let k = 0; k < 3; k++) this.v[k] = this.w[k] - this.was[k]; this.vb = this.bend - this.wasBend; }
  /** Two men who hold each other on the canvas: a hand or a foot gives way as far as `most` metres and no further. What holds him goes on holding him; the skin gives the rest. */
  leash(most: number): void {
    if (this.lands > 0.05) return; const e = this.parts[2], off = (): number => Math.max(dist(e.b, e.b0), 1.3 * dist(e.a, e.a0)); if (off() <= most) return; vcopy(TURN, this.w); const b = this.bend; let lo = 0, hi = 1;
    for (let n = 0; n < 9; n++) { const m = n < 8 ? (lo + hi) / 2 : lo; for (let k = 0; k < 3; k++) this.w[k] = TURN[k] * m; this.bend = b * m; this.lay(); if (off() > most) hi = m; else lo = m; }
    for (let k = 0; k < 3; k++) this.v[k] = clampN(this.w[k] - this.was[k], -0.05, 0.05); this.vb = clampN(this.bend - this.wasBend, -0.05, 0.05);
  }
  /** Put on the body what has been found. */
  finish(): void {
    if (len(this.w) + Math.abs(this.bend) + len(this.v) < 1e-3) { this.clear(); return; }
    const S = this.S, P = S.pose, W = P.W, s = this.i & 1, arm = this.i < 2, l = arm ? S.rig.arm[s] : S.rig.leg[s]; this.bend = clampN(this.bend, -this.bend0, this.room);
    qrot(W3, this.base, this.w); if (this.stands) { const t = dot(W3, this.line); for (let k = 0; k < 3; k++) W3[k] = this.line[k] * t; qexp(Q, W3); for (let k = 0; k < 3; k++) A[k] = -this.fold0[k]; qrot(A, Q, A); perp(A, this.line); /* a knee points the other way than it folds, and that a straight leg knows too */ qcopy(HELD, W[l.end]); vcopy(B, this.end); S.hang(s, B, HELD, A); return; }
    qexp(Q, W3); qrot(D, Q, this.up0); qrot(F, Q, this.fold0); const bend = this.bend0 + this.bend; if (arm) qrel(REL, S.fore[s], W[l.end]); else qrel(REL, W[l.mid], W[l.end]); S.place(this.i, D, F, bend, W[l.end]); if (arm) S.setHand(s, REL); else { qmul(HELD, W[l.mid], REL); S.setFoot(s, HELD); }
  }
}
const HELD: Quat = q4(), REL = q4(), LOW = v3(), UP = v3(0, 1, 0);
/** A man's trunk as one piece, that can be moved a little, and his head, that turns aside on its neck. */
class Trunk {
  /** where he has been moved to, metres, world */ readonly go = v3(); /** how his head is turned aside, in the frame of his chest */ readonly w = v3(); private readonly was = v3(); /** where he had been moved to a tick ago */ get was0(): Vec { return this.was; } private readonly wasW = v3(); private readonly v = v3(); private readonly vw = v3(); readonly head: WorldCapsule; readonly a0 = v3(); readonly b0 = v3(); readonly root = v3(); readonly base = q4(); readonly caps: WorldCapsule[]; private readonly at0: Vec[];
  constructor(readonly S: BodySolver) { this.head = S.caps.by.head; this.caps = S.caps.torso; this.at0 = this.caps.flatMap(() => [v3(), v3()]); }
  clear(): void { this.go.fill(0); this.w.fill(0); this.v.fill(0); this.vw.fill(0); }
  begin(): void { const P = this.S.pose, id = this.S.rig.id; vcopy(this.was, this.go); vcopy(this.wasW, this.w); for (let k = 0; k < 3; k++) { this.go[k] *= 0.95; this.w[k] *= 0.9; } qcopy(this.base, P.W[id.upper]); vcopy(this.root, P.P[id.neck]); this.caps.forEach((c, i) => { vcopy(this.at0[2 * i], c.a); vcopy(this.at0[2 * i + 1], c.b); }); this.lay(); }
  lay(): void { qrot(W3, this.base, this.w); qexp(Q, W3); this.caps.forEach((c, i) => { for (const [o, s] of [[c.a, this.at0[2 * i]], [c.b, this.at0[2 * i + 1]]] as const) { if (c === this.head) { vsub(X, s, this.root); qrot(X, Q, X); vadd(o, X, this.root); vadd(o, o, this.go); } else vadd(o, s, this.go); } }); }
  /** The same for his skin. */ carry(c: Carried): void { c.turn(4, null, this.root, null, this.root, this.go); qrot(W3, this.base, this.w); qexp(Q, W3); c.turn(5, null, this.root, Q, this.root, this.go); }
  /** How far he may be moved. */ reach = REACH; /** and how fast, a tick */ pace = 0.012; /** he is on his feet, or lies under the other */ tall = false; /** how far he is in the air with nothing under him, metres */ sink = 0;
  /** Push at a point of the trunk or, `head`, of the head. */
  push(head: boolean, at: Vec, n: Vec, d: number, by: number): void {
    if (head) { vsub(A, at, this.root); vsub(A, A, this.go); cross(J, A, n); const q = dot(J, J) + 0.01, g = (d * 0.7) / q; qrotInv(X, this.base, J); vmad(this.w, this.w, X, g); const m = len(this.w); if (m > 0.55) for (let k = 0; k < 3; k++) this.w[k] *= 0.55 / m; d *= 0.3; }
    vmad(this.go, this.go, n, d * by); if (this.tall) this.go[1] = clampN(this.go[1], -0.03 - this.sink, 0.012 - this.sink); /* nobody is lifted by being leaned on */ const m = len(this.go); if (m > this.reach) for (let k = 0; k < 3; k++) this.go[k] *= this.reach / m;
  }
  /** He is moved, his feet with him unless they stand. */
  finish(stands: readonly boolean[]): void {
    ease(this.go, this.was, this.v, this.pace); ease(this.w, this.wasW, this.vw, 0.09); const S = this.S, P = S.pose, id = S.rig.id;
    if (len(this.w) > 1e-3) { qrot(W3, this.base, this.w); vmad(X, X.fill(0) as Vec, W3, 0.5); qexp(QA, X); qmul(Q, QA, P.W[id.neck]); qcopy(P.W[id.neck], Q); P.fk(id.neck); qexp(QA, W3); for (const n of ['head', 'jaw', 'eyeL', 'eyeR']) { qmul(Q, QA, P.W[id[n]]); qcopy(P.W[id[n]], Q); P.fk(id[n]); } }
    if (len(this.go) < 5e-4) return; const L = S.rig.leg; for (let i = 0; i < 2; i++) LIES[i] = !stands[i] && this.go[1] > 0.003 && P.P[L[i].end][1] < 0.16 * S.rig.k; /* lifted off the other man, his feet still lie on the canvas */ for (let i = 0; i < 2; i++) if (stands[i] || LIES[i]) { vcopy(FOOT[i], P.P[L[i].end]); qcopy(FQ[i], P.W[L[i].end]); S.kneeOf(KN[i], A, 2 + i); } if (!stands[0] && !stands[1] && this.go[1] < -this.sink) this.go[1] = -this.sink; for (const p of P.P) vadd(p, p, this.go); for (let i = 0; i < 2; i++) if (LIES[i]) { FOOT[i][0] += this.go[0]; FOOT[i][2] += this.go[2]; } for (let i = 0; i < 2; i++) if (stands[i] || LIES[i]) S.hang(i, FOOT[i], FQ[i], KN[i]);
  }
}
const LIES = [false, false], FOOT = [v3(), v3()], KN = [v3(), v3()], FQ = [q4(), q4()];
/** Parts of one man that lie against each other anyway. */
const joined = (limb: number, part: number, c: string): boolean => (limb < 2 ? part === 0 : c === 'pelvis' || c === 'belly' && part === 0 || part === 0);
/** Too far from each other whatever the nearest points are: middles further apart than both can reach. */
const apart = (a: Vec, b: Vec, c: Vec, d: Vec, r: number): boolean => { const x = a[0] + b[0] - c[0] - d[0], y = a[1] + b[1] - c[1] - d[1], z = a[2] + b[2] - c[2] - d[2], u = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) + 2 * r; return x * x + y * y + z * z > u * u; };
interface Side { n: Vec; at: number; /** ticks he has been on the wrong side of it without a way back */ stuck: number }
interface Touch { a: Limb | null; p: Part | null; b: Limb | null; q: Part | null; c: WorldCapsule | null; e: WorldCapsule | null; /** trunks concerned: 0, 1 or -1 */ ta: number; tb: number; m: number; wa: number; wb: number; /** on which side of the other he was */ side: Vec }
/** How much more tightly wound they get in a tick. */ const EASED = 1 / 18;
/** Skin on skin: how far it gives before a body has to, metres. */ const SOFT_SKIN = 0.006;
export class Flesh {
  /** The two of them by their real skins, when they have been measured (`rig.solid`). Else the capsules do. */ private readonly skins: Skins | null;
  /** What was left between them after the last tick because no limb could get out of the way: then the man himself has to. */ private readonly still = [v3(), v3()];
  /** They have hold of each other: then a trunk gives way further. */ held = false;
  /** 0..1: a submission is closed (grapple/squeeze.ts). Arms and legs squeezed round a neck never come free of it: nobody is to be carried out of the hold for that. */ tight = 0; private wound = 0;
  private readonly l: Limb[][]; private readonly t: Trunk[]; private readonly near: Touch[] = []; private readonly low: Limb[] = [];
  constructor(private readonly S: readonly [BodySolver, BodySolver]) { this.l = S.map((x) => [0, 1, 2, 3].map((i) => new Limb(x, i))); this.t = S.map((x) => new Trunk(x)); const a = S[0].rig.solid, b = S[1].rig.solid; this.skins = a && b ? new Skins(S, [a, b]) : null; }
  clear(): void { this.wound = 0; this.sides.clear(); this.skins?.forget(); for (const s of this.still) s.fill(0); for (const m of this.l) for (const x of m) x.clear(); for (const t of this.t) t.clear(); }
  /** This limb is planned from where it has been pushed to: nothing is left to turn it by. */ let(man: number, limb: number): void { this.l[man][limb].clear(); }
  /** `stands[man][foot]`, `lands[man][limb]` 0..1: a blow is arriving with it. */
  part(stands: readonly (readonly boolean[])[], lands: readonly ArrayLike<number>[], /** with what: see Limb.corner */ corner: readonly number[], /** men who are on the canvas: their limbs lie on it, not in it */ floor: readonly boolean[]): void {
    const L = this.l, T = this.t, N = this.near, K = this.skins; this.now++; this.wound += Math.max(-EASED, Math.min(EASED, (this.held ? this.tight : 0) - this.wound)); /* over a third of a second: a trunk that has been pushed comes back, it does not jump */ for (const s of this.S) s.caps.update();
    // trunks and heads first, for the limbs hang on them
    N.length = 0; for (const t of T) t.begin(); const P0 = this.S[0].pose.P[0], P1 = this.S[1].pose.P[0], meet = Math.hypot(P0[0] - P1[0], P0[2] - P1[2]) < 2.4; if (meet && !K) for (const c of T[0].caps) for (const e of T[1].caps) if ((c.name !== 'neck' || e.name === 'head') && (e.name !== 'neck' || c.name === 'head')) N.push({ a: null, p: null, b: null, q: null, c, e, ta: 0, tb: 1, m: c.r + e.r - GIVE * 1.5, wa: 0.5, wb: 0.5, side: this.sideOf(c, e) });
    for (let m = 0; m < 2; m++) { this.lies[m] = floor[m] && !this.held; this.firm[m] = Math.max(lands[m][0], lands[m][1], lands[m][2], lands[m][3]); }
    K?.tick(); if (K && meet) this.trunks(K, lands, corner, floor);
    for (let it = 0; it < 4; it++) for (const n of N) { const d = this.depth(n); if (d <= 0) continue; T[0].push(n.c === T[0].head, AT, NN, d, 0.5); T[0].lay(); for (let k = 0; k < 3; k++) NN[k] *= -1; T[1].push(n.e === T[1].head, BT, NN, d, 0.5); T[1].lay(); }
    // a head also turns away from an arm that is in it
    if (meet && !K) for (let m = 0; m < 2; m++) for (let i = 0; i < 2; i++) for (const c of [this.S[1 - m].caps.by[i ? 'uarmR' : 'uarmL'], this.S[1 - m].caps.by[i ? 'farmR' : 'farmL']]) { const h = T[m].head; segSeg(HIT, h.a, h.b, c.a, c.b); const d = h.r + c.r - GIVE - HIT.d; if (d <= 0 || lands[1 - m][i] > 0.3) continue; for (let k = 0; k < 3; k++) AT[k] = h.a[k] + (h.b[k] - h.a[k]) * HIT.s; T[m].push(true, AT, HIT.n, d * 0.45, 0); T[m].lay(); }
    for (let m = 0; m < 2; m++) { T[m].finish(stands[m]); this.S[m].caps.update(); for (let i = 0; i < 4; i++) L[m][i].begin(i > 1 && stands[m][i - 2], lands[m][i], corner[m]); }
    N.length = 0; const add = (a: Limb, p: Part, b: Limb | null, q: Part | null, e: WorldCapsule | null, slack: number): void => {
      const o = q ?? e!; if (apart(p.a, p.b, o.a, o.b, p.r + o.r + NEAR)) return; segSeg(HIT, p.a, p.b, o.a, o.b); if (HIT.d > p.r + o.r + NEAR) return; const la = a.lands, lb = b ? b.lands : 0; if (la + lb > 0.3 && b && a.S !== b.S && (p.cap.name.startsWith('foot') && (q!.cap.name.startsWith('foot') || la > 0.3 && a.corner === 0 && q!.cap.name.startsWith('shin')) || lb > 0.3 && b.corner === 0 && q!.cap.name.startsWith('foot') && p.cap.name.startsWith('shin'))) return; /* a foot that comes down on a foot does not push it aside, nor slide off the shin above it */ let wa = b ? 1 - la * (b.stands ? 0.4 : 1) : 1, wb = b ? 1 - lb * (a.stands ? 0.4 : 1) : 0; /* a leg he stands on does not get out of the way: the kick stops on it */ if (a.stands) wa *= 0.5; if (b?.stands) wb *= 0.5; if (wa + wb < 0.02) wa = wb = 1; const t = wa + wb;
      N.push({ a, p, b, q, c: null, e, ta: -1, tb: -1, m: p.r + o.r - slack - Math.max(la, lb) * (LANDS - GIVE), wa: wa / t, wb: wb / t, side: (segSeg(HIT, p.a0, p.b0, q ? q.a0 : e!.a, q ? q.b0 : e!.b), this.side(p.cap, q ? q.cap : e!, p.r + o.r - slack)) });
    };
    for (let m = 0; m < 2; m++) for (const a of L[m]) for (const p of a.parts) {
      if (meet && !K) for (const c of this.S[1 - m].caps.torso) add(a, p, null, null, c, GIVE); if (meet && !K && m === 0) for (const b of L[1]) for (const q of b.parts) add(a, p, b, q, null, GIVE);
      const k = a.parts.indexOf(p); for (const c of this.S[m].caps.torso) if (!joined(a.i, k, c.name)) add(a, p, null, null, c, GIVE + 0.012); for (const b of L[m]) if (b.i > a.i) for (const q of b.parts) if (!(p.low === 0 && q.low === 0)) add(a, p, b, q, null, GIVE + 0.006);
    }
    const low = this.low; low.length = 0; for (let m = 0; m < 2; m++) if (floor[m]) for (const a of L[m]) if (!a.stands) low.push(a);
    if (K && meet) { for (let m = 0; m < 2; m++) { K.men[m].begin(); for (const a of L[m]) a.carry(K.men[m]); } K.gather(0.07, (p, q) => p.limb < 4 || q.limb < 4); } else if (K) K.pairs.length = 0;
    if (N.length || low.length || K) for (let it = 0; it < ROUNDS; it++) { let any = K && meet ? this.limbs(K, lands, stands, corner) : false; for (const a of low) any = a.rise() || any; for (const n of N) { const d = this.depth(n); if (d <= 0) continue; any = true; if (n.wa > 0) { n.a!.push(n.p!, AT, NN, d * n.wa); n.a!.lay(); } if (n.b && n.wb > 0) { for (let k = 0; k < 3; k++) NN[k] *= -1; n.b.push(n.q!, BT, NN, d * n.wb); n.b.lay(); } } if (!any) break; }
    for (const a of low) { for (let it = 0; it < 4 && a.rise(); it++); if (a.dry()) for (const p of a.parts) { this.sides.delete(p.cap); for (const t of this.sides.values()) t.delete(p.cap); } } // held between the other man and the canvas a limb is squeezed against him: flesh gives, the canvas does not
    for (const m of L) for (const x of m) x.settle();
    if (K && meet) { for (let m = 0; m < 2; m++) for (const a of L[m]) a.carry(K.men[m]); for (let it = 0; it < 4; it++) { let any = this.limbs(K, lands, stands, corner); for (const a of low) any = a.rise() || any; if (!any) break; } for (const m of L) for (const x of m) x.hold(0.03); }
    if (this.held) for (let m = 0; m < 2; m++) if (floor[m]) for (const x of L[m]) x.leash(LEASH);
    for (const m of L) for (const x of m) x.finish(); for (const s of this.S) s.caps.update(); if (K && meet) { for (let m = 0; m < 2; m++) K.men[m].begin(); this.left(K, lands, corner); this.grasp(K); } else for (const s of this.still) s.fill(0);
    // two men who stand on each other's feet shuffle off them
    for (const m of this.shove) for (const v of m) v.fill(0); if (meet) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if (stands[0][i] || stands[1][j]) for (const [p, q] of [['foot', 'foot'], ['shin', 'foot'], ['foot', 'shin'], ['shin', 'shin']]) {
      const a = this.S[0].caps.by[p + SIDE[i]], b = this.S[1].caps.by[q + SIDE[j]]; segSeg(HIT, a.a, a.b, b.a, b.b); const d = a.r + b.r - GIVE - HIT.d, h = Math.hypot(HIT.n[0], HIT.n[2]); if (d <= 0 || h < 0.05) continue; const k = Math.min(0.007, d * 0.3) / h; if (stands[0][i]) { this.shove[0][i][0] += HIT.n[0] * k; this.shove[0][i][2] += HIT.n[2] * k; } if (stands[1][j]) { this.shove[1][j][0] -= HIT.n[0] * k; this.shove[1][j][2] -= HIT.n[2] * k; }
    }
  }
  /** Trunks and heads, skin on skin. Both give, by weight; what limbs could not get out of last time counts as well. */
  /** How much of a push each of two trunks takes. Nobody is pushed into the canvas he lies on; who has been knocked down lies where he lies, on every screen; and a man who is just landing a blow stands his ground. `y`: how much of the way out for the first is up. */
  private share(m: number, y: number): number { const P = this.S[m].pose.P[0][1], Q = this.S[1 - m].pose.P[0][1], k = this.S[0].rig.k, a = this.lies[m], b = this.lies[1 - m]; if (a !== b) return a ? 0 : 1; if (a) return 0; const h = y > 0.25 && Q < 0.45 * k && Q < P + 0.05 ? 0.5 + 0.5 * smooth(0.25, 0.6, y) : y < -0.25 && P < 0.45 * k && P < Q + 0.05 ? 0.5 - 0.5 * smooth(0.25, 0.6, -y) : 0.5, u = h * (1 - 0.9 * this.firm[m]), v = (1 - h) * (1 - 0.9 * this.firm[1 - m]); return u + v > 1e-3 ? u / (u + v) : h; }
  private readonly lies = [false, false]; private readonly firm = [0, 0];
  private trunks(K: Skins, lands: readonly ArrayLike<number>[], corner: readonly number[], floor: readonly boolean[]): void {
    const T = this.t; for (let m = 0; m < 2; m++) { const t = T[m]; t.reach = this.held ? 0.24 - 0.19 * this.wound : 0.14; t.pace = this.held ? 0.022 : 0.016; const under = this.S[m].pose.P[0][1] < 0.4 * this.S[m].rig.k && this.S[m].pose.P[0][1] < this.S[1 - m].pose.P[0][1] + 0.03; t.tall = this.S[m].pose.P[0][1] > 0.6 * this.S[m].rig.k || under; t.sink = 0; if (floor[m] && this.held && this.S[m].pose.P[0][1] < 0.7 * this.S[m].rig.k) { let low = 1, his = 1; for (const c of this.S[1 - m].caps.torso) his = Math.min(his, Math.min(c.a[1], c.b[1]) - c.r); for (const c of this.S[m].caps.all) low = Math.min(low, Math.min(c.a[1], c.b[1]) - c.r); if (low > 0.012 && low < 0.2 && low < his) t.sink = low - 0.008; } /* nothing holds him up: he comes down */ vmad(t.go, t.go, this.still[m], 0.6); { const far = len(t.go), most = Math.max(t.reach, len(t.was0) - t.pace); if (this.wound > 0 && far > most) for (let k = 0; k < 3; k++) t.go[k] *= most / far; } /* in a closed hold what is left over does not add up either */ if (t.tall) t.go[1] = clampN(t.go[1], -0.03, 0.012); if (t.sink > 0) t.go[1] = -t.sink; K.men[m].begin(); t.lay(); t.carry(K.men[m]); }
    K.gather(0.05, (p, q) => p.limb > 3 && q.limb > 3 || p.limb === 5 && q.limb < 2 || q.limb === 5 && p.limb < 2);
    for (let it = 0; it < 5; it++) { let any = false; for (const o of K.pairs) {
      const p = K.men[o.m].solid.parts[o.a], q = K.men[1 - o.m].solid.parts[o.b], arm = Math.max(hits(p, lands[o.m], corner[o.m]), hits(q, lands[1 - o.m], corner[1 - o.m])); if (arm > 0.3 || !K.ask(o, SOFT_SKIN)) continue; any = true; const d = Math.min(o.d, 0.05), h = this.share(o.m, o.out[1]); vmad(B2, B2.fill(0) as Vec, o.out, -1);
      if (p.limb > 3) { T[o.m].push(p.limb === 5, o.at, o.out, q.limb < 2 ? d * 0.45 : d, q.limb < 2 ? 0 : h); T[o.m].carry(K.men[o.m]); } if (q.limb > 3) { T[1 - o.m].push(q.limb === 5, o.at, B2, p.limb < 2 ? d * 0.45 : d, p.limb < 2 ? 0 : this.lies[1 - o.m] ? 0 : 1 - h); T[1 - o.m].carry(K.men[1 - o.m]); }
    } if (!any) break; } for (const t of T) t.lay();
  }
  /** Limbs, against anything of the other man: one round. */
  private limbs(K: Skins, lands: readonly ArrayLike<number>[], stands: readonly (readonly boolean[])[], corner: readonly number[]): boolean {
    let any = false; const L = this.l; for (const o of K.pairs) {
      const A = K.men[o.m], B = K.men[1 - o.m], p = A.solid.parts[o.a], q = B.solid.parts[o.b], a = p.limb < 4 ? L[o.m][p.limb] : null, b = q.limb < 4 ? L[1 - o.m][q.limb] : null, la = hits(p, lands[o.m], corner[o.m]), lb = hits(q, lands[1 - o.m], corner[1 - o.m]), grip = FINGER.test(p.name) || FINGER.test(q.name) ? 0.018 : 0; // fingers can close or open that far by themselves
      if (a && b && la + lb > 0.3 && (p.name.startsWith('foot') && (q.name.startsWith('foot') || la > 0.3 && corner[o.m] === 0 && q.name.startsWith('shin')) || lb > 0.3 && corner[1 - o.m] === 0 && q.name.startsWith('foot') && p.name.startsWith('shin'))) continue;
      if (!K.ask(o, SOFT_SKIN + Math.max(grip, 0.04 * Math.max(a ? lands[o.m][p.limb] : 0, b ? lands[1 - o.m][q.limb] : 0)) + Math.max(la, lb) * 0.012) /* a limb on its way to its target is not talked out of it by what it brushes: skin gives */) continue; any = true; let wa = a ? (b ? 1 - la * (b.stands ? 0.4 : 1) : 1) * (a.stands ? 0.5 : 1) : 0, wb = b ? (a ? 1 - lb * (a.stands ? 0.4 : 1) : 1) * (b.stands ? 0.5 : 1) : 0; if (wa + wb < 0.02) wa = wb = 1; const t = wa + wb;
      if (a) a.keeps = la > 0; if (b) b.keeps = lb > 0; if (a && wa > 0) { PA.low = p.low; a.push(PA as Part, o.at, o.out, (o.d * wa) / t); a.lay(); a.carry(A); } if (b && wb > 0) { vmad(B2, B2.fill(0) as Vec, o.out, -1); PA.low = q.low; b.push(PA as Part, o.at, B2, (o.d * wb) / t); b.lay(); b.carry(B); } if (a) a.keeps = true; if (b) b.keeps = true;
    } void stands; return any;
  }
  /** How far each hand has had to open or close, from what was asked: [man][hand] fingers, thumb. */ private readonly grip = [0, 1].map(() => [[0, 0], [0, 0]]);
  /** A hand closes until it meets what it holds, and opens as far as it must: nobody's fingers are in the other man. */
  private grasp(K: Skins): void {
    for (let m = 0; m < 2; m++) { const S = this.S[m], C = K.men[m], parts = C.solid.parts; for (let s = 0; s < 2; s++) {
      const n = s ? 'R' : 'L', at = ['near', 'tips', 'thumb'].map((x) => parts.findIndex((p) => p.name === x + n)), g = this.grip[m][s], f0 = S.closed(s, false), t0 = S.closed(s, true), deep = (thumb: boolean): number => { for (const i of thumb ? [at[2]] : [at[0], at[1]]) C.again(i); return thumb ? K.depth(m, at[2]) : Math.max(K.depth(m, at[0]), K.depth(m, at[1])); };
      let f = f0 + g[0], t = t0 + g[1]; const seek = (thumb: boolean, want: number): number => { let best = want, low = 9; for (const o of TRY) { const c = want + o; if (c < 0 || c > 1.05) continue; if (thumb) S.close_(s, f, c); else S.close_(s, c, t); const d = deep(thumb) + Math.abs(o) * 0.012; if (d < low - 1e-4) { low = d; best = c; } if (low < 0.004) break; } return best; };
      f = clampN(f, 0, 1); t = clampN(t, 0, 1); S.close_(s, f0, t0); if (Math.max(deep(false), deep(true)) < 0.004 && Math.abs(g[0]) + Math.abs(g[1]) < 0.02) { g[0] = g[1] = 0; continue; }
      const F = seek(false, f0); g[0] += clampN(F - f0 - g[0], -0.22, 0.22); f = clampN(f0 + g[0], 0, 1); const H = seek(true, t0); g[1] += clampN(H - t0 - g[1], -0.22, 0.22); S.close_(s, f, clampN(t0 + g[1], 0, 1)); for (const i of at) C.again(i);
    } }
  }
  /** What is still inside after all that. */
  private left(K: Skins, lands: readonly ArrayLike<number>[], corner: readonly number[]): void {
    for (let m = 0; m < 2; m++) { K.men[m].begin(); vmad(this.still[m], this.still[m], this.still[m], -0.5); } for (const o of K.pairs) {
      const p = K.men[o.m].solid.parts[o.a], q = K.men[1 - o.m].solid.parts[o.b]; if (p.limb < 4 && lands[o.m][p.limb] > 0.02 || q.limb < 4 && lands[1 - o.m][q.limb] > 0.02) continue; /* a blow on its way in does its own pushing: the simulation says how far he goes back from it */ if (FINGER.test(p.name) || FINGER.test(q.name) || !K.ask(o, SOFT_SKIN + 0.004 + 0.02 * Math.max(hits(p, lands[o.m], corner[o.m]), hits(q, lands[1 - o.m], corner[1 - o.m])))) continue;
      if (o.d > 0.022) { if (this.wound < 0.5 /* in a closed hold he is on the right side */ && ++o.stuck > 16) { o.stuck = -40; for (let k = 0; k < 3; k++) o.was[k] *= -1; } } else if (o.stuck > 0) o.stuck--; else if (o.stuck < 0) o.stuck++; // no way out on this side: then he belongs on the other
      const d = Math.min(0.04, o.d), w = this.share(o.m, o.out[1]), z = this.lies[0] && this.lies[1] ? 0 : w - 1; for (const [m, e] of [[o.m, w], [1 - o.m, z]] as const) { const s = this.still[m], g = e < 0 ? -1 : 1; let h = 0; for (let k = 0; k < 3; k++) h += s[k] * o.out[k] * g; if (h < d * Math.abs(e)) vmad(s, s, o.out, (d * Math.abs(e) - h) * g); }
    }
  }
  /** How a standing foot has to give way this tick, metres along the canvas: [man][foot]. For the footwork to take up. */ readonly shove = [[v3(), v3()], [v3(), v3()]];
  /** Two parts that cross have two ways out. They keep to the side they came from until they are clear of each other, and what was clear before anything was moved is on the side where it was then. */ private readonly sides = new Map<WorldCapsule, Map<WorldCapsule, Side>>(); private now = 0;
  private sideOf(c: WorldCapsule, e: WorldCapsule): Vec { segSeg(HIT, c.a, c.b, e.a, e.b); return this.side(c, e, c.r + e.r - GIVE * 1.5); }
  private side(a: WorldCapsule, b: WorldCapsule, m: number): Vec { let t = this.sides.get(a); if (!t) this.sides.set(a, (t = new Map())); let v = t.get(b); if (!v) t.set(b, (v = { n: v3(), at: -9, stuck: 0 })); if (HIT.d > m || v.at < this.now - 1 || v.stuck > PATIENCE) { vcopy(v.n, HIT.n); v.stuck = 0; } else if (dot(v.n, HIT.n) < 0) v.stuck++; else v.stuck = 0; v.at = this.now; return v.n; }
  /** How deep, and where: AT on the first, BT on the second, NN from the second to the first. */
  private depth(n: Touch): number { const p = n.p ?? n.c!, o = n.q ?? n.e!; segSeg(HIT, p.a, p.b, o.a, o.b); vcopy(NN, HIT.n); for (let k = 0; k < 3; k++) { AT[k] = p.a[k] + (p.b[k] - p.a[k]) * HIT.s; BT[k] = o.a[k] + (o.b[k] - o.a[k]) * HIT.t; } const S = n.side, d = HIT.d, way = dot(S, NN); if (d > n.m) return n.m - d; if (way < 0 && d < n.m * 0.7) { for (let k = 0; k < 3; k++) NN[k] *= -1; return n.m + d; } vmad(S, S, NN, 0.25); norm(S); return n.m - d; }
}
/** Fingers close round what they hold (`grasp`): they are not a reason to take the hand away. */ const FINGER = /^(near|tips|thumb)/; /** Openings that are tried, nearest first. */ const TRY = [0, -0.12, 0.12, -0.25, 0.25, -0.4, 0.4, -0.6, 0.6, -0.8, 0.8, -1]; const PA = { low: 0 }, B2 = v3();
/** How much this part is the one that lands a blow just now, 0..1: hand or foot, or what is next to the elbow or knee, or the shin. The rest of the limb has no right of way. */
const hits = (p: SkinPart, l: ArrayLike<number>, corner: number): number => (p.limb > 3 ? 0 : l[p.limb] > 0 && (corner === 0 ? /^(hand|near|tips|foot|farm)/ : corner === 1 ? /^(uarm|farm|thigh|shin)/ : /^(shin|foot)/).test(p.name) ? l[p.limb] : 0);
const SIDE = ['L', 'R']; const NN = v3(), AT = v3(), BT = v3(), ROW = new Float64Array(4);
