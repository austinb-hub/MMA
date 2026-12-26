/**
 * How a limb gets from what it was doing to what it is asked to do next. Hands do not travel through space on their own: a shoulder turns,
 * an elbow bends. So a limb is held here as the few numbers its joints have (where the upper bone points, how it is rolled, how far the
 * hinge is bent, how hand or foot stands), and every change of plan is worked off in those numbers.
 *
 * Where the upper bone points is a place on a map drawn round the middle of what the joint can reach. The far side of that map, behind the
 * back and through the neck, is where no arm goes, so the straight way between two places on it never leads there: an arm that has
 * swung back in a kick comes forward past the ribs for the next punch, and one that has crossed over does not go round the head.
 *
 * A planted foot belongs to the canvas and is left alone.
 */
import { type Vec, clampN, cross, dot, norm, perp, q4, qaxis, qexp, qlog, qmul, qrel, qrot, qrotInv, twistAngle, v3, vcopy, vset, vsub } from '../core/q';
import { RANGE, R2D, rollAbove, rollOf, rolled, socket, stop } from './anatomy';
import type { BodySolver } from './solver';

/** Numbers of a limb: map x and y, roll, bend, then three for the hand (turn of the forearm, wrist bent, wrist sideways) or the foot (turn, up and down, sole in and out). */
const enum L { X, Y, ROLL, BEND, E0, E1, E2, N }
const N = L.N;
/** Middle of the reach, x away from the middle of the body. */
const MID = [v3(0.42, -0.38, 0.82), v3(0.2, -0.78, 0.59)]; for (const m of MID) norm(m);
const AX = MID.map((m) => { const a = v3(1, 0, 0); perp(a, m); return a; }), AY = MID.map((m, i) => cross(v3(), m, AX[i]));
/** What muscles can add to or take from the speed of each number in a tick and it is still a movement, radians per second squared: an arm that hits is allowed more. */
const MOST = [[320, 320, 420, 520, 420, 420, 420], [260, 260, 300, 420, 320, 320, 320]], FREE = 2.6;
/** Fastest any joint turns, rad/s: a hard punch opens the elbow at about 20. */ const SLOW = 26; /** that of a limb which is hitting, */ const WHIP = 38; /** and of one that is only taking another hold of a man */ const HOLD = 16;
const D = v3(), F = v3(), U = v3(), V = v3(), Q = q4(), QB = q4(), R = q4(), UP = v3(0, 1, 0);

/**
 * One limb's numbers and how fast each is changing. A wanted movement that muscles can make is made exactly, without delay. One they cannot
 * make (the plan has jumped) is caught up with as fast as strength allows, and never faster than can still be braked before it gets there.
 */
/** Share of a speed that is wrong put right in a tick, and of a distance closed. Together they are just short of swinging over. */ const GRIP = 0.55, CLOSE = 0.14;
/** Most that a blow which has to land is helped along in a tick: when the plan has a bad moment just then, the arm does not follow it there. */ const PULL = 0.5;
/** How long a limb tries to get past a stop before it is pulled along it, ticks. */ const STUCK = 6;
/** Share of its top speed that a ball joint has, all its ways of turning together. */ const BALL = 0.7; const from = new Float64Array(N), before = new Float64Array(N);
/** and how much faster than it was going that leaves it, rad/s: a push onto the target is not a swing. */ const GAIN = 3;
/** Wider than any joint, but a hinge does not swing through its end. */ const LO = [-2.4, -2.4, -2.4, 0, -2.2, -1.7, -1.2], HI = [2.4, 2.4, 2.4, 2.65, 2.2, 1.7, 1.2];
class Track {
  readonly r = new Float64Array(N); readonly y = new Float64Array(N); private readonly was = new Float64Array(N); private readonly v = new Float64Array(N); /** how fast the wanted limb moves, as far as that can be believed */ private readonly up = new Float64Array(N); private readonly odd = new Uint8Array(N); private known = 0; private sure = 0; late = 0; /** 0..1 how much he goes by way of the middle of his reach */ private round = 0; /** ticks he has been kept from getting on */ private stuck = 0;
  clear(): void { this.known = 0; this.sure = 0; this.round = 0; this.stuck = 0; this.v.fill(0); this.up.fill(0); }
  /** Somebody else has put it there, and has taken its speed. */ put(read: (o: Float64Array) => void): void { read(this.y); this.v.fill(0); }
  /** What a socket has not let him do he has not done: he goes on from where the joint really is, or the difference would be made up in one tick on some other side of him. */
  legal(o: Float64Array, /** the middle of the reach is free: not down in the canvas */ open: boolean): void { const y = this.y, off = Math.hypot(o[L.X] - y[L.X], o[L.Y] - y[L.Y]); if (Math.hypot(this.was[L.X] - y[L.X], this.was[L.Y] - y[L.Y]) < 0.6) this.stuck = 0; if (off > 0.05 && open) this.round = Math.min(0.9, this.round + 0.15); /* the straight way ends at a stop: by way of the middle of the reach every place can be got to */ if (Math.hypot(o[L.X] - y[L.X], o[L.Y] - y[L.Y]) + 0.5 * Math.abs(o[L.ROLL] - y[L.ROLL]) > 0.25) { this.stuck++; if (this.stuck > STUCK) { if (this.stuck > 3 * STUCK) this.stuck = 0; return; } /* a dead end, with the canvas before him and a stop behind: he pulls it through along the stop */ for (let i: number = L.X; i <= L.ROLL; i++) y[i] = o[i]; } }
  step(dt: number, most: readonly number[], k: number, sure: number, TOP: number, pull = PULL): boolean {
    const { r, y, was, v, up, odd } = this; this.late = 0; if (this.round > 0) { this.round = Math.max(0, this.round - 0.03); const q = 1 - this.round * (1 - sure); r[L.X] *= q; r[L.Y] *= q; } if (this.known === 0) { y.set(r); was.set(r); this.known = 1; return false; } const keep = sure > this.sure ? (1 - sure) / Math.max(1e-6, 1 - this.sure) : 1; this.sure = sure;
    for (let i = 0; i < N; i++) {
      const A = most[i] * k, g = A * dt + 0.6, now = (r[i] - was[i]) / dt, jump = Math.abs(now - up[i]) > 1.6 * g && !odd[i], held = odd[i] && Math.abs(up[i]) > g && now * up[i] < 0.5 * up[i] * up[i] /* it has really stopped, or turned back: he does not run on after a plan that is not there any more */, u = (up[i] = jump ? up[i] : held ? clampN(now * Math.sign(up[i]), -g, Math.abs(up[i])) * Math.sign(up[i]) : clampN(clampN(now, up[i] - g, up[i] + g), -TOP, TOP)); odd[i] = jump ? 1 : 0; /* a plan that has jumped has not moved fast */ before[i] = was[i]; was[i] = r[i]; const y0 = y[i], left = r[i] - y[i] - u * dt, d0 = Math.abs(left), want = clampN(u + Math.sign(left) * Math.min(d0 * CLOSE / dt, Math.sqrt(0.9 * A * d0)), -TOP, TOP);
      v[i] += clampN(((want - v[i]) * GRIP) / dt, -A, A) * dt; from[i] = y0;
    }
    const swing = Math.hypot(v[L.X], v[L.Y], v[L.ROLL]), most1 = TOP * BALL; if (swing > most1) for (let i: number = L.X; i <= L.ROLL; i++) v[i] *= most1 / swing; // shoulder and hip turn as one joint, whatever way they turn
    for (let i = 0; i < N; i++) {
      const y0 = from[i], now = (r[i] - before[i]) / dt; y[i] += v[i] * dt; if (y[i] < LO[i] || y[i] > HI[i]) { y[i] = clampN(y[i], LO[i], HI[i]); v[i] = 0; } let d = r[i] - y[i]; if (keep < 1 || sure > 0.98) { const by = clampN(d * (sure > 0.98 ? 1 : 1 - keep), -pull, pull); y[i] += by; d -= by; if (sure > 0.98) { const had = Math.abs(v[i]) + GAIN; v[i] = clampN((y[i] - y0) / dt, -Math.min(had, TOP), Math.min(had, TOP)); up[i] = clampN(now, -TOP, TOP); } /* what it was stopped by has taken its speed as well: let go again it does not fly on */ } if (Math.abs(d) < 1e-4) { y[i] = r[i]; } else this.late = Math.max(this.late, Math.abs(d)); r[i] = y[i];
    }
    return this.late > 0;
  }
}
const NOW = new Float64Array(N);
export class Muscles {
  private readonly t = [new Track(), new Track(), new Track(), new Track()];
  constructor(private readonly S: BodySolver) {}
  clear(): void { for (const t of this.t) t.clear(); }
  forget(limb: number): void { this.t[limb].clear(); }
  /** It has been put somewhere else than muscles brought it, and goes on from there. */ adopt(limb: number): void { this.t[limb].put((o) => this.read(limb, o)); }
  /** After everything else has had its say. `sure`: 0..1, the limb has to be where it is wanted (a blow that is landing). `free`: it is striking. */
  move(limb: number, dt: number, free: boolean, sure: number, /** a punch from punch.ts: its road has no bad moments */ punch = false): void {
    const t = this.t[limb], arm = limb < 2; this.read(limb, t.r); if (t.step(dt, MOST[arm ? 0 : 1], free ? FREE : 1, sure, free ? WHIP : this.S.close ? HOLD : SLOW, punch ? 0.85 : PULL)) { this.write(limb, t.r); this.read(limb, NOW); t.legal(NOW, this.open(limb)); }
  }
  private open(limb: number): boolean {
    const S = this.S, arm = limb < 2, s = limb & 1, l = arm ? S.rig.arm[s] : S.rig.leg[s], y = S.pose.P[l.root][1]; if (!S.forced || y > l.a) return true; vcopy(V, MID[arm ? 0 : 1]); if (s) V[0] *= -1; qrot(V, S.pose.W[arm ? S.rig.id.upper : S.rig.id.hips], V); return V[1] * l.a + y > 0.1;
  }
  private read(limb: number, o: Float64Array): void {
    const S = this.S, P = S.pose, W = P.W, id = S.rig.id, s = limb & 1, arm = limb < 2, k = arm ? 0 : 1, e = s ? -1 : 1, l = arm ? S.rig.arm[s] : S.rig.leg[s], base = W[arm ? id.upper : id.hips]; vsub(D, P.P[l.mid], P.P[l.root]); norm(D); vsub(U, P.P[l.end], P.P[l.mid]); norm(U); o[L.BEND] = Math.acos(clampN(dot(D, U), -1, 1));
    qrot(F, W[arm ? id[s ? 'uarmTR' : 'uarmTL'] : l.root], (arm ? S.an.fold : S.an.hipFold)[s]); perp(F, D); qrotInv(D, base, D); qrotInv(F, base, F); o[L.ROLL] = rollOf(arm, D, F, e);
    vcopy(V, D); V[0] *= e; const c = clampN(dot(V, MID[k]), -1, 1), a = Math.acos(c), x = dot(V, AX[k]), y = dot(V, AY[k]), h = Math.hypot(x, y), q = h > 1e-6 ? a / h : 1; o[L.X] = x * q; o[L.Y] = y * q;
    if (arm) { const f = l.dLo, an = S.an; qrel(Q, S.fore[s], W[l.end]); if (Q[3] < 0) for (let i = 0; i < 4; i++) Q[i] *= -1; const raw = twistAngle(Q, f); let p = an.thumb[s] - raw * e; p -= 2 * Math.PI * Math.round(p / (2 * Math.PI)); o[L.E0] = p; qaxis(QB, f[0], f[1], f[2], -raw); qmul(Q, QB, Q); qlog(V, Q); o[L.E1] = an.wrist[s] - e * dot(V, an.hx[s]); o[L.E2] = an.wristSide[s] - e * dot(V, an.hy[s]); }
    else { qrel(Q, W[l.mid], W[l.end]); if (Q[3] < 0) for (let i = 0; i < 4; i++) Q[i] *= -1; const yaw = twistAngle(Q, UP); qaxis(QB, 0, 1, 0, -yaw); qmul(Q, QB, Q); qlog(V, Q); o[L.E0] = yaw; o[L.E1] = V[0]; o[L.E2] = V[2]; }
  }
  private write(limb: number, o: Float64Array): void {
    const S = this.S, P = S.pose, W = P.W, id = S.rig.id, s = limb & 1, arm = limb < 2, k = arm ? 0 : 1, e = s ? -1 : 1, l = arm ? S.rig.arm[s] : S.rig.leg[s], base = W[arm ? id.upper : id.hips], f = S.forced, B = arm ? RANGE.elbow : RANGE.knee, bend = Math.max(0, stop(o[L.BEND] * R2D, -999, B.flex + B.more * f)) / R2D;
    const a = Math.min(2.6, Math.hypot(o[L.X], o[L.Y])), g = a > 1e-6 ? Math.sin(a) / Math.hypot(o[L.X], o[L.Y]) : 1, c = Math.cos(a); for (let i = 0; i < 3; i++) D[i] = MID[k][i] * c + (AX[k][i] * o[L.X] + AY[k][i] * o[L.Y]) * g; norm(D); D[0] *= e; rolled(F, arm, D, o[L.ROLL], e); socket(arm, D, F, e, bend * R2D, f);
    const root = P.P[l.root], low = arm ? 0.045 : 0.06; if (f && root[1] < l.a + l.b) { // the way from here to there is not through the canvas: knee and elbow slide along it, and the outer half turns over above it
      const y = clampN((low - root[1]) / l.a, -1, 1), lay = rollOf(arm, D, F, e); qrot(D, base, D); if (D[1] < y) { const h = Math.hypot(D[0], D[2]) || 1e-6, w = Math.sqrt(1 - y * y) / h; vset(D, D[0] * w, y, D[2] * w); } qrotInv(D, base, D); vset(U, 0, 1, 0); qrotInv(U, base, U); rolled(F, arm, D, rollAbove(arm, D, o[L.ROLL], lay, e, bend, U, (low - root[1] - dot(D, U) * l.a) / l.b), e); }
    qrot(D, base, D); qrot(F, base, F);
    if (arm) {
      const T = RANGE.forearm, Wr = RANGE.wrist, n = T.more * f, m = Wr.more * f, an = S.an, p = stop(o[L.E0] * R2D, -T.out - n, T.in + n) / R2D, w = stop(o[L.E1] * R2D, -Wr.ext - m, Wr.flex + m) / R2D, q = stop(o[L.E2] * R2D, -Wr.ulnar - m, Wr.radial + m) / R2D, x = an.hx[s], y = an.hy[s], d = l.dLo;
      S.place(limb, D, F, bend, W[l.end]); for (let i = 0; i < 3; i++) V[i] = -e * (x[i] * (w - an.wrist[s]) + y[i] * (q - an.wristSide[s])); qexp(R, V); qaxis(QB, d[0], d[1], d[2], (an.thumb[s] - p) * e); qmul(R, QB, R); S.setHand(s, R); return;
    }
    S.place(limb, D, F, bend, W[l.end]); vset(V, o[L.E1], 0, o[L.E2]); qexp(Q, V); qaxis(QB, 0, 1, 0, o[L.E0]); qmul(Q, QB, Q); qmul(R, W[l.mid], Q); S.setFoot(s, R);
  }
}
