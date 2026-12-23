/**
 * The last layer: whatever technique, footwork, seams, blows and holds have made of a body, no joint is drawn outside its human range
 * (anatomy.ts). It is a net, not a style: a posture inside the ranges passes untouched, and near a stop a joint slows down instead of hitting it.
 *
 * What a joint cannot do its neighbours do first: a pelvis tips after a thigh that is too far behind, the back takes that up, elbows and knees
 * swing round the line from root to end without the hand or foot noticing, a standing foot turns on its ball. Only what is left then moves the
 * hand or the foot itself.
 */
import { type Quat, type Vec, clampN, dot, len, norm, perp, q4, qarc, qaxis, qcopy, qexp, qlog, qmul, qrel, qrot, qrotInv, qslerp, twistAngle, v3, vcopy, vmad, vset, vsub } from '../core/q';
import { A, CHANNELS, J, R2D, RANGE, at, bounds, read, rollAbove, rollOf, rolled, socket, stop } from './anatomy';
import type { BodySolver } from './solver';

const SPINE: [string, number][] = [['spine1', 0.3], ['spine2', 0.52], ['spine3', 0.74], ['chest', 0.92], ['upper', 1]];
const V = v3(), U = v3(), D = v3(), F = v3(), G = v3(), Q = q4(), QA = q4(), QB = q4(), QC = q4(), DH = q4(), DU = q4(), HAND = q4(), ID = q4(), UP = v3(0, 1, 0);
/** How near to a stop (degrees) the net begins to matter: the softness of `stop`. */ const NEAR = 7;

export class Joints {
  private readonly v = new Float64Array(CHANNELS); private readonly lo = new Float64Array(CHANNELS); private readonly hi = new Float64Array(CHANNELS);
  private readonly ends = [v3(), v3(), v3(), v3()]; private readonly turns = [q4(), q4(), q4(), q4()]; private readonly sides = [v3(), v3(), v3(), v3()];
  constructor(private readonly S: BodySolver) {}
  /** Joints before canvas: what is still out of range when the canvas has had its say is put right whatever it touches. */ private dry = false; /** ...or has had it already (flesh.ts): then only the range counts, or the canvas would choose sides twice */ private laid = false;
  private tight(from: number, n: number): boolean { for (let c = from; c < from + n; c++) if (this.v[c] > this.hi[c] - NEAR || this.v[c] < this.lo[c] + NEAR) return true; return false; }
  /** By how much each leg has the pelvis tipped after it: back, out, degrees. */ private readonly tipped = [[0, 0], [0, 0]]; /** How far a foot that stands takes the hip beyond its range, degrees: what the pelvis gives to it and what is still missing: he should take a step (feet.ts). */ readonly over = [0, 0]; forget(): void { for (const t of this.tipped) t[0] = t[1] = 0; this.over[0] = this.over[1] = 0; }
  /** `stands`: feet whose ball is on the canvas and stays there. `trails`: feet the footwork has, standing or stepping: the hips go after them. */
  limit(stands: readonly boolean[], trails: readonly boolean[], forced: number, /** not the first time in this tick */ again = false): void {
    this.laid = again; if (!again) this.over[0] = this.over[1] = 0; const S = this.S, P = S.pose, W = P.W, R = S.rig, id = R.id, v = this.v; read(S, S.an, v); bounds(v, forced, this.lo, this.hi); const T0 = this.tipped[0], T1 = this.tipped[1]; if (!this.tight(0, CHANNELS) && T0[0] + T1[0] + Math.abs(T0[1]) + Math.abs(T1[1]) < 0.05) return;
    let trunk = this.tight(J.BackFlex, 3); qcopy(DH, ID); qcopy(DU, ID);
    // the pelvis goes after a standing leg that has run out of hip
    for (let s = 0; s < 2; s++) {
      const b = at(0, s), e = s ? -1 : 1, on = trails[s] && !forced, w = this.tipped[s], back = on ? Math.min(30, Math.max(0, v[b + A.HipBack] - stop(v[b + A.HipBack], -999, this.hi[b + A.HipBack]))) : 0, out = on ? clampN(v[b + A.HipOut] - stop(v[b + A.HipOut], this.lo[b + A.HipOut], this.hi[b + A.HipOut]), -30, 30) : 0;
      // a pelvis is heavy: it comes and goes by a few degrees a tick, and what it has not done yet the leg gives up
      const b1 = again ? Math.min(TIP, back) : (w[0] = clampN(back, w[0] - TIP, w[0] + TIP + 0.4 * Math.max(0, back - w[0]))), o1 = again ? clampN(out, -TIP, TIP) : (w[1] = clampN(out, w[1] - TIP - 0.4 * Math.max(0, Math.min(0, w[1]) - out), w[1] + TIP + 0.4 * Math.max(0, out - Math.max(0, w[1])))); if (forced || b1 + Math.abs(o1) < 0.05) continue; trunk = true; qaxis(QA, 1, 0, 0, b1 / R2D); qaxis(QB, 0, 0, 1, (o1 / R2D) * e); qmul(QA, QA, QB); qmul(QA, W[id.hips], QA); W[id.hips].forEach((x, i) => { Q[i] = i < 3 ? -x : x; }); qmul(QB, QA, Q); qmul(DH, QB, DH); qcopy(HIPS, QA); qcopy(W[id.hips], HIPS); }
    if (trunk || this.tight(J.NeckFlex, 3)) this.trunk(forced, trunk);
    for (let s = 0; s < 2; s++) if (this.tight(at(A.Blade, s), 2)) this.girdle(s, forced);
    for (let limb = 0; limb < 4; limb++) if (trunk || this.tight(at(0, limb & 1) + (limb < 2 ? 0 : A.HipUp), limb < 2 ? A.HipUp : A.N - A.HipUp)) this.limb(limb, limb > 1 && stands[limb & 1], forced);
    // what the canvas, a foot that stands or the forearm under a hand has changed since may have left a range again: round once more, and then hands and feet for good
    for (let n = 0; n < 4; n++) { this.dry = n > 0; read(S, S.an, v); bounds(v, forced, this.lo, this.hi); let any = false; for (let limb = 0; limb < 4; limb++) { const f = at(0, limb & 1) + (limb < 2 ? 0 : A.HipUp), m = limb < 2 ? A.HipUp : A.N - A.HipUp; let out = false; for (let c = f; c < f + m; c++) if (v[c] > this.hi[c] + 0.3 || v[c] < this.lo[c] - 0.3) out = true; if (out) { any = true; if (n < 3) this.limb(limb, limb > 1 && stands[limb & 1], forced); else if (limb < 2) this.hand(limb, qcopy(HAND, W[R.arm[limb].end]), forced); else this.foot(limb - 2, qcopy(HAND, W[R.leg[limb - 2].end]), v[at(A.Knee, limb & 1)], forced); } } if (!any) break; } this.dry = false; if (!again) for (let s = 0; s < 2; s++) if (stands[s]) { const b = at(0, s) + A.HipBack; this.over[s] = this.tipped[s][0] + Math.max(0, v[b] - this.hi[b]); }
  }
  /** Back and neck. Limbs keep hold of what they had. */
  private trunk(forced: number, back: boolean): void {
    const S = this.S, P = S.pose, W = P.W, R = S.rig, id = R.id, B = RANGE.back, N = RANGE.neck;
    if (back) {
      for (let i = 0; i < 4; i++) { const l = i < 2 ? R.arm[i] : R.leg[i - 2]; vcopy(this.ends[i], P.P[l.end]); qcopy(this.turns[i], W[l.end]); S.kneeOf(this.sides[i], V, i); }
      qcopy(QC, W[id.upper]); this.ball(W[id.hips], W[id.upper], B, B.more * forced); W[id.upper].forEach((_, i) => { Q[i] = i < 3 ? -QC[i] : QC[i]; }); qmul(DU, W[id.upper], Q); qcopy(W[id.upper], QC);
      for (const [n, w] of SPINE) { const i = id[n]; qslerp(QA, DH, DU, w); qmul(QB, QA, W[i]); qcopy(W[i], QB); P.fk(i); }
      for (const n of ['neck', 'head', 'jaw', 'eyeL', 'eyeR', 'clavL', 'clavR'] as const) { const i = id[n]; if (n.startsWith('clav')) { qmul(QB, DU, W[i]); qcopy(W[i], QB); } P.fk(i); }
      for (let i = 0; i < 4; i++) { if (i < 2) { S.hangArm(i, this.ends[i], qrel(QA, S.fore[i], this.turns[i]), this.sides[i]); S.hangArm(i, this.ends[i], qrel(QA, S.fore[i], this.turns[i]), this.sides[i]); } else S.hang(i - 2, this.ends[i], this.turns[i], this.sides[i]); }
    }
    qcopy(QC, W[id.head]); const h = id.head; this.ball(W[id.upper], W[h], N, N.more * forced); if (Math.abs(W[h][0] - QC[0]) + Math.abs(W[h][1] - QC[1]) + Math.abs(W[h][2] - QC[2]) + Math.abs(W[h][3] - QC[3]) < 1e-6) return;
    // the neck is bent through its middle; jaw and eyes ride on the head
    qrel(QA, W[id.upper], W[h]); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; qlog(V, QA); for (let i = 0; i < 3; i++) V[i] *= 0.46; qexp(QB, V); qmul(W[id.neck], W[id.upper], QB); P.fk(id.neck); P.fk(h);
    for (const n of ['jaw', 'eyeL', 'eyeR']) { qrel(QA, QC, W[id[n]]); qmul(W[id[n]], W[h], QA); P.fk(id[n]); }
  }
  /** Brings `b` inside the range against `a`: a bow or a side bend inside an ellipse, and a turn. */
  private ball(a: Quat, b: Quat, R: { flex: number; ext: number; side: number; turn: number }, more: number): void {
    qrel(QA, a, b); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; const tw = twistAngle(QA, UP) * R2D, t = stop(tw, -R.turn - more, R.turn + more); qaxis(QB, 0, 1, 0, -tw / R2D); qmul(QA, QA, QB); qlog(V, QA); const f = (V[0] > 0 ? R.flex : R.ext) + more, w = R.side + more, r = Math.hypot((V[0] * R2D) / f, (V[2] * R2D) / w), k = r > 1e-6 ? stop(r * f, -999, f) / (r * f) : 1; if (k > 0.9999 && Math.abs(t - tw) < 0.01) return;
    for (let i = 0; i < 3; i++) V[i] *= k; qexp(QA, V); qaxis(QB, 0, 1, 0, t / R2D); qmul(QA, QA, QB); qmul(QB, a, QA); qcopy(b, QB);
  }
  /** Collarbone and shoulder blade; the hand stays where it is. */
  private girdle(s: number, forced: number): void {
    const S = this.S, P = S.pose, W = P.W, R = S.rig, n = s ? 'R' : 'L', e = s ? -1 : 1, c = R.id['clav' + n], up = R.id.upper, l = R.arm[s], B = RANGE.blade, m = B.more * forced, b = at(0, s), v = this.v, dy = stop(v[b + A.Blade], -B.down - m, B.up + m) - v[b + A.Blade], dz = stop(v[b + A.BladeFwd], -B.back - m, B.fwd + m) - v[b + A.BladeFwd]; if (Math.abs(dy) + Math.abs(dz) < 0.02) return;
    vcopy(this.ends[s], P.P[l.end]); qcopy(this.turns[s], W[l.end]); S.kneeOf(this.sides[s], V, s); vset(V, R.rest[l.root * 3] - R.rest[c * 3], R.rest[l.root * 3 + 1] - R.rest[c * 3 + 1], R.rest[l.root * 3 + 2] - R.rest[c * 3 + 2]); qrel(QA, W[up], W[c]); qrot(V, QA, V); norm(V);
    const y = Math.asin(clampN(V[1], -1, 1)) + dy / R2D, z = Math.atan2(V[2], V[0] * e) + dz / R2D; vset(U, Math.cos(y) * Math.cos(z) * e, Math.sin(y), Math.cos(y) * Math.sin(z)); qarc(QB, V, U); qmul(QA, QB, QA); qmul(W[c], W[up], QA); for (let i = 0; i < 2; i++) S.hangArm(s, this.ends[s], qrel(QA, S.fore[s], this.turns[s]), this.sides[s]);
  }
  private limb(limb: number, stands: boolean, forced: number): void {
    const S = this.S, P = S.pose, W = P.W, R = S.rig, s = limb & 1, arm = limb < 2, e = s ? -1 : 1, l = arm ? R.arm[s] : R.leg[s], base = W[arm ? R.id.upper : R.id.hips], root = P.P[l.root], mid = P.P[l.mid], end = P.P[l.end], Rn = RANGE;
    qcopy(HAND, W[l.end]); if (stands) this.ball0(s, BALL);
    vcopy(V, end); if (!forced && S.relieve(l, limb, V, 0.1, stands ? HAND : null) && arm) { qcopy(W[R.id[s ? 'uarmTR' : 'uarmTL']], W[l.root]); qcopy(S.fore[s], W[l.mid]); }
    for (let it = 0; it < (stands ? 3 : 1); it++) {
      vsub(D, mid, root); norm(D); vsub(U, end, mid); norm(U); let bend = Math.acos(clampN(dot(D, U), -1, 1)); qrot(F, W[arm ? R.id[s ? 'uarmTR' : 'uarmTL'] : l.root], (arm ? S.an.fold : S.an.hipFold)[s]); perp(F, D); /* as the bone has it: a straight knee faces somewhere too */ const b1 = stop(bend * R2D, -999, arm ? Rn.elbow.flex + Rn.elbow.more * forced : Rn.knee.flex + Rn.knee.more * forced) / R2D, folded = bend - b1 > 1e-4; bend = b1;
      qrotInv(D, base, D); qrotInv(F, base, F); const h = at(arm ? A.ElbowSide : A.KneeSide, s), broken = Math.abs(this.v[h]) + Math.abs(this.v[h + 1]) > 1; const lay = forced ? rollOf(arm, D, F, e) : 0; let moved = socket(arm, D, F, e, bend * R2D, forced); if (moved) socket(arm, D, F, e, bend * R2D, forced); moved ||= broken;
      if (forced && moved && !this.dry && !this.laid) { const low = arm ? 0.045 : 0.06, y = clampN((low - root[1]) / l.a, -1, 1); qrot(D, base, D); if (D[1] < y) { const h = Math.hypot(D[0], D[2]) || 1e-6, f = Math.sqrt(1 - y * y) / h; vset(D, D[0] * f, y, D[2] * f); } qrotInv(D, base, D); vset(U, 0, 1, 0); qrotInv(U, base, U); rolled(F, arm, D, rollAbove(arm, D, lay, rollOf(arm, D, F, e), e, bend, U, (low - root[1] - dot(D, U) * l.a) / l.b), e); } qrot(D, base, D); qrot(F, base, F); if (moved || folded) S.place(limb, D, F, bend, W[l.end]);
      if (forced && !S.close && !this.dry && !(this.laid && arm) && end[1] < (arm ? 0.035 : 0.05)) { vcopy(V, end); V[1] = arm ? 0.045 : 0.06; S.kneeOf(U, G, limb); if (arm) S.hangArm(s, V, qrel(QA, S.fore[s], HAND), U); else S.hang(s, V, HAND, U); } // the canvas has the very last word
      if (arm) { this.hand(s, HAND, forced); return; } const turned = this.foot(s, HAND, bend * R2D, forced); if (forced && !S.close && !this.dry && P.P[l.end][1] < 0.12) S.footUp(s, 0.6); if (!stands && !forced) { vcopy(V, end); S.sole(s, W[l.end], V); if (V[1] - end[1] > 5e-4) { S.kneeOf(U, G, limb); S.hang(s, V, W[l.end], U); } return; } /* a foot that is turned to where an ankle lets it does not go through the canvas */ if (!stands || !(moved || folded || turned)) return;
      // the ball of a standing foot is where it was: the ankle goes to where the foot, as it can be turned, wants it
      this.ball0(s, G); vsub(V, BALL, G); if (len(V) < 5e-4) return; vmad(V, end, V, 1); S.kneeOf(U, G, limb); S.hang(s, V, W[l.end], U);
    }
  }
  private ball0(s: number, o: Vec): void { const R = this.S.rig, a = R.leg[s].end * 3, t = R.id[s ? 'toeR' : 'toeL'] * 3, r = R.rest; vset(o, r[t] - r[a], r[t + 1] - r[a + 1], r[t + 2] - r[a + 2]); this.S.pose.point(o, R.leg[s].end, o); }
  /** Forearm and wrist. The forearm winds, the wrist bends, and what is left the hand gives up. */
  private hand(s: number, want: Quat, forced: number): void {
    const S = this.S, l = S.rig.arm[s], an = S.an, e = s ? -1 : 1, a = l.dLo, R = RANGE.wrist, m = R.more * forced, T = RANGE.forearm, n = T.more * forced; qrel(QA, S.fore[s], want); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1;
    const raw = twistAngle(QA, a); let p = (an.thumb[s] - raw * e) * R2D; p -= 360 * Math.round(p / 360); qaxis(QB, a[0], a[1], a[2], -raw); qmul(QA, QB, QA); qlog(V, QA); const x = an.hx[s], y = an.hy[s], f0 = an.wrist[s] * R2D, d0 = an.wristSide[s] * R2D, f = f0 - e * dot(V, x) * R2D, d = d0 - e * dot(V, y) * R2D;
    const p1 = stop(p, -T.out - n, T.in + n), f1 = stop(f, -R.ext - m, R.flex + m), d1 = stop(d, -R.ulnar - m, R.radial + m); for (let i = 0; i < 3; i++) V[i] = (-e * (x[i] * (f1 - f0) + y[i] * (d1 - d0))) / R2D; qexp(QA, V); const turn = (an.thumb[s] - p1 / R2D) * e; qaxis(QB, a[0], a[1], a[2], turn); qmul(QA, QB, QA); for (let i = 0; i < 2; i++) { const o = turn - twistAngle(QA, a); qaxis(QB, a[0], a[1], a[2], o - 2 * Math.PI * Math.round(o / (2 * Math.PI))); qmul(QA, QB, QA); } /* a wrist bent far has a little of the forearm's turn in it */ S.setHand(s, QA);
  }
  private foot(s: number, want: Quat, knee: number, forced: number): boolean {
    const S = this.S, P = S.pose, l = S.rig.leg[s], e = s ? -1 : 1, R = RANGE.ankle, m = R.more * forced, u = clampN((knee - 5) / 45, 0, 1), soft = u * u * (3 - 2 * u), t = R.turn + (R.turnBent - R.turn) * soft + m; qrel(QA, P.W[l.mid], want); if (QA[3] < 0) for (let i = 0; i < 4; i++) QA[i] *= -1; const yaw = twistAngle(QA, UP) * R2D; qaxis(QB, 0, 1, 0, -yaw / R2D); qmul(QA, QB, QA); qlog(V, QA);
    const x = V[0] * R2D, z = -e * V[2] * R2D, z1 = stop(z, -R.ev - m, R.inv + m), x1 = stop(x, -(R.up + (R.upBent - R.up) * soft + m), R.down + m - 0.25 * Math.abs(z1)) /* a sole that is turned in points less far */, y1 = stop(yaw, -t, t); vset(V, x1 / R2D, 0, (-e * z1) / R2D); qexp(QA, V); qaxis(QB, 0, 1, 0, y1 / R2D); qmul(QA, QB, QA); qmul(QB, P.W[l.mid], QA); S.setFoot(s, QB); return Math.abs(x - x1) + Math.abs(z - z1) + Math.abs(yaw - y1) > 0.02;
  }
}
/** Fastest it does that, degrees a tick. */ const TIP = 2.5;
const HIPS = q4(), BALL = v3();
