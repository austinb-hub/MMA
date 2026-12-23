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
import type { BodySolver, WorldCapsule } from './solver';

/** Skin and muscle give this much before one body is visibly inside the other, metres. */ const GIVE = 0.012, LANDS = 0.03;
/** Most a limb is turned out of the way, and most of that in one tick, radians. */ const MOST = 1.1, RATE = 0.2, FADE = 0.86, ROUNDS = 6;
const PATIENCE = 8; const NEAR = 0.3; const REACH = 0.1; const HIT = closest(), A = v3(), B = v3(), C = v3(), W3 = v3(), X = v3(), Q = q4(), QA = q4(), QB = q4(), D = v3(), F = v3(), J = v3();
/** Bodies have weight: they start to give way, they do not switch. */ const SOFT = 0.7;
function ease(o: Vec, was: Vec, v: Vec, most: number): void { vsub(X, o, was); const m = len(X), k = m > most ? most / m : 1; for (let i = 0; i < 3; i++) { v[i] += (X[i] * k - v[i]) * SOFT; o[i] = was[i] + v[i]; } }
class Part { readonly a = v3(); readonly b = v3(); readonly a0 = v3(); readonly b0 = v3(); constructor(readonly cap: WorldCapsule, /** 0 upper bone, 1 beyond the hinge */ readonly low: number, readonly r = cap.r) {} }
class Limb {
  readonly parts: Part[]; /** turn at the root in the frame of the trunk, and at the hinge */ readonly w = v3(); bend = 0; readonly root = v3(); readonly mid = v3(); readonly end = v3(); readonly hinge = v3(); readonly line = v3(); stands = false; lands = 0; readonly was = v3(); wasBend = 0; bend0 = 0; /** how fast it is being turned, per tick */ readonly v = v3(); vb = 0; readonly base = q4(); room = 0; private readonly up0 = v3(); private readonly fold0 = v3(); private strain = 0;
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
    for (const p of this.parts) for (const [o, s] of [[p.a, p.a0], [p.b, p.b0]] as const) { if (p.low) { vsub(X, s, this.mid); qrot(X, QA, X); vadd(X, X, this.mid); } else vcopy(X, s); vsub(X, X, this.root); qrot(X, Q, X); vadd(o, X, this.root); }
  }
  /** What a push of one metre along n at the point `at` does for each of its turns: three at the root in the frame of the trunk, one at the hinge. */
  reach(part: Part, at: Vec, n: Vec, o: Float64Array, hard: boolean): void {
    vsub(A, at, this.root); cross(J, A, n); if (this.stands) { const t = dot(J, this.line); qrotInv(X, this.base, this.line); for (let k = 0; k < 3; k++) o[k] = X[k] * t; o[3] = 0; return; }
    qrotInv(X, this.base, J); vcopy(o, X); o[3] = 0; if (!part.low) { if (!hard) this.keep(at, o); return; } qrot(W3, this.base, this.w); qexp(Q, W3); qrot(C, Q, this.hinge); vsub(B, this.mid, this.root); qrot(B, Q, B); vadd(B, B, this.root); vsub(B, at, B); cross(X, C, B); o[3] = dot(X, n); if (!hard) this.keep(at, o);
  }
  /** A blow that is landing lands: what is pushed at behind it swings round the line to where it hits, and only what is pushed there itself takes it away. */
  private keep(at: Vec, o: Float64Array): void {
    if (this.lands < 0.02 || this.corner > 1) return; const near = this.corner === 1 ? this.mid : this.end; qrot(W3, this.base, this.w); qexp(Q, W3); vsub(A, near, this.root); qrot(A, Q, A); vsub(B, at, this.root); const k = this.lands * smooth(0.1, 0.18, dist(A, B)); if (k <= 0) return; norm(A); qrotInv(A, this.base, A); const t = o[0] * A[0] + o[1] * A[1] + o[2] * A[2]; for (let i = 0; i < 3; i++) o[i] += (A[i] * t - o[i]) * k; if (!this.corner) o[3] *= 1 - k;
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
  /** Put on the body what has been found, no faster than flesh is moved. */
  finish(): void {
    ease(this.w, this.was, this.v, RATE); this.vb += (clampN(this.bend - this.wasBend, -RATE, RATE) - this.vb) * SOFT; this.bend = this.wasBend + this.vb; this.lay(); if (len(this.w) + Math.abs(this.bend) + len(this.v) < 1e-3) { this.clear(); return; }
    const S = this.S, P = S.pose, W = P.W, s = this.i & 1, arm = this.i < 2, l = arm ? S.rig.arm[s] : S.rig.leg[s]; this.bend = clampN(this.bend, -this.bend0, this.room);
    qrot(W3, this.base, this.w); if (this.stands) { const t = dot(W3, this.line); for (let k = 0; k < 3; k++) W3[k] = this.line[k] * t; qexp(Q, W3); for (let k = 0; k < 3; k++) A[k] = -this.fold0[k]; qrot(A, Q, A); perp(A, this.line); /* a knee points the other way than it folds, and that a straight leg knows too */ qcopy(HELD, W[l.end]); vcopy(B, this.end); S.hang(s, B, HELD, A); return; }
    qexp(Q, W3); qrot(D, Q, this.up0); qrot(F, Q, this.fold0); const bend = this.bend0 + this.bend; if (arm) qrel(REL, S.fore[s], W[l.end]); else qrel(REL, W[l.mid], W[l.end]); S.place(this.i, D, F, bend, W[l.end]); if (arm) S.setHand(s, REL); else { qmul(HELD, W[l.mid], REL); S.setFoot(s, HELD); }
  }
}
const HELD: Quat = q4(), REL = q4(), LOW = v3(), UP = v3(0, 1, 0);
/** A man's trunk as one piece, that can be moved a little, and his head, that turns aside on its neck. */
class Trunk {
  /** where he has been moved to, metres, world */ readonly go = v3(); /** how his head is turned aside, in the frame of his chest */ readonly w = v3(); private readonly was = v3(); private readonly wasW = v3(); private readonly v = v3(); private readonly vw = v3(); readonly head: WorldCapsule; readonly a0 = v3(); readonly b0 = v3(); readonly root = v3(); readonly base = q4(); readonly caps: WorldCapsule[]; private readonly at0: Vec[];
  constructor(readonly S: BodySolver) { this.head = S.caps.by.head; this.caps = S.caps.torso; this.at0 = this.caps.flatMap(() => [v3(), v3()]); }
  clear(): void { this.go.fill(0); this.w.fill(0); this.v.fill(0); this.vw.fill(0); }
  begin(): void { const P = this.S.pose, id = this.S.rig.id; vcopy(this.was, this.go); vcopy(this.wasW, this.w); for (let k = 0; k < 3; k++) { this.go[k] *= 0.95; this.w[k] *= 0.9; } qcopy(this.base, P.W[id.upper]); vcopy(this.root, P.P[id.neck]); this.caps.forEach((c, i) => { vcopy(this.at0[2 * i], c.a); vcopy(this.at0[2 * i + 1], c.b); }); this.lay(); }
  lay(): void { qrot(W3, this.base, this.w); qexp(Q, W3); this.caps.forEach((c, i) => { for (const [o, s] of [[c.a, this.at0[2 * i]], [c.b, this.at0[2 * i + 1]]] as const) { if (c === this.head) { vsub(X, s, this.root); qrot(X, Q, X); vadd(o, X, this.root); vadd(o, o, this.go); } else vadd(o, s, this.go); } }); }
  /** Push at a point of the trunk or, `head`, of the head. */
  push(head: boolean, at: Vec, n: Vec, d: number, by: number): void {
    if (head) { vsub(A, at, this.root); vsub(A, A, this.go); cross(J, A, n); const q = dot(J, J) + 0.01, g = (d * 0.7) / q; qrotInv(X, this.base, J); vmad(this.w, this.w, X, g); const m = len(this.w); if (m > 0.55) for (let k = 0; k < 3; k++) this.w[k] *= 0.55 / m; d *= 0.3; }
    vmad(this.go, this.go, n, d * by); const m = len(this.go); if (m > REACH) for (let k = 0; k < 3; k++) this.go[k] *= REACH / m;
  }
  /** He is moved, his feet with him unless they stand. */
  finish(stands: readonly boolean[]): void {
    ease(this.go, this.was, this.v, 0.012); ease(this.w, this.wasW, this.vw, 0.09); const S = this.S, P = S.pose, id = S.rig.id;
    if (len(this.w) > 1e-3) { qrot(W3, this.base, this.w); vmad(X, X.fill(0) as Vec, W3, 0.5); qexp(QA, X); qmul(Q, QA, P.W[id.neck]); qcopy(P.W[id.neck], Q); P.fk(id.neck); qexp(QA, W3); for (const n of ['head', 'jaw', 'eyeL', 'eyeR']) { qmul(Q, QA, P.W[id[n]]); qcopy(P.W[id[n]], Q); P.fk(id[n]); } }
    if (len(this.go) < 5e-4) return; const L = S.rig.leg; for (let i = 0; i < 2; i++) if (stands[i]) { vcopy(FOOT[i], P.P[L[i].end]); qcopy(FQ[i], P.W[L[i].end]); S.kneeOf(KN[i], A, 2 + i); } if (!stands[0] && !stands[1] && this.go[1] < 0) this.go[1] = 0; for (const p of P.P) vadd(p, p, this.go); for (let i = 0; i < 2; i++) if (stands[i]) S.hang(i, FOOT[i], FQ[i], KN[i]);
  }
}
const FOOT = [v3(), v3()], KN = [v3(), v3()], FQ = [q4(), q4()];
/** Parts of one man that lie against each other anyway. */
const joined = (limb: number, part: number, c: string): boolean => (limb < 2 ? part === 0 || c === 'neck' && part === 1 : c === 'pelvis' || c === 'belly' && part === 0 || part === 0);
/** Too far from each other whatever the nearest points are: middles further apart than both can reach. */
const apart = (a: Vec, b: Vec, c: Vec, d: Vec, r: number): boolean => { const x = a[0] + b[0] - c[0] - d[0], y = a[1] + b[1] - c[1] - d[1], z = a[2] + b[2] - c[2] - d[2], u = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) + Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) + 2 * r; return x * x + y * y + z * z > u * u; };
interface Side { n: Vec; at: number; /** ticks he has been on the wrong side of it without a way back */ stuck: number }
interface Touch { a: Limb | null; p: Part | null; b: Limb | null; q: Part | null; c: WorldCapsule | null; e: WorldCapsule | null; /** trunks concerned: 0, 1 or -1 */ ta: number; tb: number; m: number; wa: number; wb: number; /** on which side of the other he was */ side: Vec }
export class Flesh {
  private readonly l: Limb[][]; private readonly t: Trunk[]; private readonly near: Touch[] = []; private readonly low: Limb[] = [];
  constructor(private readonly S: readonly [BodySolver, BodySolver]) { this.l = S.map((x) => [0, 1, 2, 3].map((i) => new Limb(x, i))); this.t = S.map((x) => new Trunk(x)); }
  clear(): void { this.sides.clear(); for (const m of this.l) for (const x of m) x.clear(); for (const t of this.t) t.clear(); }
  /** This limb is planned from where it has been pushed to: nothing is left to turn it by. */ let(man: number, limb: number): void { this.l[man][limb].clear(); }
  /** `stands[man][foot]`, `lands[man][limb]` 0..1: a blow is arriving with it. */
  part(stands: readonly (readonly boolean[])[], lands: readonly ArrayLike<number>[], /** with what: see Limb.corner */ corner: readonly number[], /** men who are on the canvas: their limbs lie on it, not in it */ floor: readonly boolean[]): void {
    const L = this.l, T = this.t, N = this.near; this.now++; for (const s of this.S) s.caps.update();
    // trunks and heads first, for the limbs hang on them
    N.length = 0; for (const t of T) t.begin(); const P0 = this.S[0].pose.P[0], P1 = this.S[1].pose.P[0], meet = Math.hypot(P0[0] - P1[0], P0[2] - P1[2]) < 2.4; if (meet) for (const c of T[0].caps) for (const e of T[1].caps) if ((c.name !== 'neck' || e.name === 'head') && (e.name !== 'neck' || c.name === 'head')) N.push({ a: null, p: null, b: null, q: null, c, e, ta: 0, tb: 1, m: c.r + e.r - GIVE * 1.5, wa: 0.5, wb: 0.5, side: this.sideOf(c, e) });
    for (let it = 0; it < 4; it++) for (const n of N) { const d = this.depth(n); if (d <= 0) continue; T[0].push(n.c === T[0].head, AT, NN, d, 0.5); T[0].lay(); for (let k = 0; k < 3; k++) NN[k] *= -1; T[1].push(n.e === T[1].head, BT, NN, d, 0.5); T[1].lay(); }
    // a head also turns away from an arm that is in it
    if (meet) for (let m = 0; m < 2; m++) for (let i = 0; i < 2; i++) for (const c of [this.S[1 - m].caps.by[i ? 'uarmR' : 'uarmL'], this.S[1 - m].caps.by[i ? 'farmR' : 'farmL']]) { const h = T[m].head; segSeg(HIT, h.a, h.b, c.a, c.b); const d = h.r + c.r - GIVE - HIT.d; if (d <= 0 || lands[1 - m][i] > 0.3) continue; for (let k = 0; k < 3; k++) AT[k] = h.a[k] + (h.b[k] - h.a[k]) * HIT.s; T[m].push(true, AT, HIT.n, d * 0.45, 0); T[m].lay(); }
    for (let m = 0; m < 2; m++) { T[m].finish(stands[m]); this.S[m].caps.update(); for (let i = 0; i < 4; i++) L[m][i].begin(i > 1 && stands[m][i - 2], lands[m][i], corner[m]); }
    N.length = 0; const add = (a: Limb, p: Part, b: Limb | null, q: Part | null, e: WorldCapsule | null, slack: number): void => {
      const o = q ?? e!; if (apart(p.a, p.b, o.a, o.b, p.r + o.r + NEAR)) return; segSeg(HIT, p.a, p.b, o.a, o.b); if (HIT.d > p.r + o.r + NEAR) return; const la = a.lands, lb = b ? b.lands : 0; if (la + lb > 0.3 && b && a.S !== b.S && (p.cap.name.startsWith('foot') && (q!.cap.name.startsWith('foot') || la > 0.3 && a.corner === 0 && q!.cap.name.startsWith('shin')) || lb > 0.3 && b.corner === 0 && q!.cap.name.startsWith('foot') && p.cap.name.startsWith('shin'))) return; /* a foot that comes down on a foot does not push it aside, nor slide off the shin above it */ let wa = b ? 1 - la * (b.stands ? 0.4 : 1) : 1, wb = b ? 1 - lb * (a.stands ? 0.4 : 1) : 0; /* a leg he stands on does not get out of the way: the kick stops on it */ if (a.stands) wa *= 0.5; if (b?.stands) wb *= 0.5; if (wa + wb < 0.02) wa = wb = 1; const t = wa + wb;
      N.push({ a, p, b, q, c: null, e, ta: -1, tb: -1, m: p.r + o.r - slack - Math.max(la, lb) * (LANDS - GIVE), wa: wa / t, wb: wb / t, side: (segSeg(HIT, p.a0, p.b0, q ? q.a0 : e!.a, q ? q.b0 : e!.b), this.side(p.cap, q ? q.cap : e!, p.r + o.r - slack)) });
    };
    for (let m = 0; m < 2; m++) for (const a of L[m]) for (const p of a.parts) {
      if (meet) for (const c of this.S[1 - m].caps.torso) add(a, p, null, null, c, GIVE); if (meet && m === 0) for (const b of L[1]) for (const q of b.parts) add(a, p, b, q, null, GIVE);
      const k = a.parts.indexOf(p); for (const c of this.S[m].caps.torso) if (!joined(a.i, k, c.name)) add(a, p, null, null, c, GIVE + 0.012); for (const b of L[m]) if (b.i > a.i) for (const q of b.parts) if (!(p.low === 0 && q.low === 0)) add(a, p, b, q, null, GIVE + 0.006);
    }
    const low = this.low; low.length = 0; for (let m = 0; m < 2; m++) if (floor[m]) for (const a of L[m]) if (!a.stands) low.push(a);
    if (N.length || low.length) for (let it = 0; it < ROUNDS; it++) { let any = false; for (const a of low) any = a.rise() || any; for (const n of N) { const d = this.depth(n); if (d <= 0) continue; any = true; if (n.wa > 0) { n.a!.push(n.p!, AT, NN, d * n.wa); n.a!.lay(); } if (n.b && n.wb > 0) { for (let k = 0; k < 3; k++) NN[k] *= -1; n.b.push(n.q!, BT, NN, d * n.wb); n.b.lay(); } } if (!any) break; }
    for (const a of low) { for (let it = 0; it < 4 && a.rise(); it++); if (a.dry()) for (const p of a.parts) { this.sides.delete(p.cap); for (const t of this.sides.values()) t.delete(p.cap); } } // held between the other man and the canvas a limb is squeezed against him: flesh gives, the canvas does not
    for (const m of L) for (const x of m) x.finish(); for (const s of this.S) s.caps.update();
    // two men who stand on each other's feet shuffle off them
    for (const m of this.shove) for (const v of m) v.fill(0); if (meet) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) if (stands[0][i] || stands[1][j]) for (const [p, q] of [['foot', 'foot'], ['shin', 'foot'], ['foot', 'shin'], ['shin', 'shin']]) {
      const a = this.S[0].caps.by[p + SIDE[i]], b = this.S[1].caps.by[q + SIDE[j]]; segSeg(HIT, a.a, a.b, b.a, b.b); const d = a.r + b.r - GIVE - HIT.d, h = Math.hypot(HIT.n[0], HIT.n[2]); if (d <= 0 || h < 0.05) continue; const k = Math.min(0.007, d * 0.3) / h; if (stands[0][i]) { this.shove[0][i][0] += HIT.n[0] * k; this.shove[0][i][2] += HIT.n[2] * k; } if (stands[1][j]) { this.shove[1][j][0] -= HIT.n[0] * k; this.shove[1][j][2] -= HIT.n[2] * k; }
    }
  }
  /** How a standing foot has to give way this tick, metres along the canvas: [man][foot]. For the footwork to take up. */ readonly shove = [[v3(), v3()], [v3(), v3()]];
  /** Two parts that cross have two ways out. They keep to the side they came from until they are clear of each other, and what was clear before anything was moved is on the side where it was then. */ private readonly sides = new Map<WorldCapsule, Map<WorldCapsule, Side>>(); private now = 0;
  private sideOf(c: WorldCapsule, e: WorldCapsule): Vec { segSeg(HIT, c.a, c.b, e.a, e.b); return this.side(c, e, c.r + e.r - GIVE * 1.5); }
  private side(a: WorldCapsule, b: WorldCapsule, m: number): Vec { let t = this.sides.get(a); if (!t) this.sides.set(a, (t = new Map())); let v = t.get(b); if (!v) t.set(b, (v = { n: v3(), at: -9, stuck: 0 })); if (HIT.d > m || v.at < this.now - 1 || v.stuck > PATIENCE) { vcopy(v.n, HIT.n); v.stuck = 0; } else if (dot(v.n, HIT.n) < 0) v.stuck++; else v.stuck = 0; v.at = this.now; return v.n; }
  /** How deep, and where: AT on the first, BT on the second, NN from the second to the first. */
  private depth(n: Touch): number { const p = n.p ?? n.c!, o = n.q ?? n.e!; segSeg(HIT, p.a, p.b, o.a, o.b); vcopy(NN, HIT.n); for (let k = 0; k < 3; k++) { AT[k] = p.a[k] + (p.b[k] - p.a[k]) * HIT.s; BT[k] = o.a[k] + (o.b[k] - o.a[k]) * HIT.t; } const S = n.side, d = HIT.d, way = dot(S, NN); if (d > n.m) return n.m - d; if (way < 0 && d < n.m * 0.7) { for (let k = 0; k < 3; k++) NN[k] *= -1; return n.m + d; } vmad(S, S, NN, 0.25); norm(S); return n.m - d; }
}
const SIDE = ['L', 'R']; const NN = v3(), AT = v3(), BT = v3(), ROW = new Float64Array(4);
