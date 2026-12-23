/**
 * NOBODY LIES STILL. Two men who hold each other work all the time, in bursts: a bump of the hips, a push with the frames, a grip
 * let go and taken again, weight dropped, a head driven under a chin, a step. This file adds those bursts to the authored hold,
 * before the bodies are pressed together, so that what one man does really moves the other.
 *
 * Every burst is drawn from the clock of the fight with an integer hash: no memory, no dice, no wall clock. Both players see the same
 * man do the same thing at the same moment, and nothing ever repeats. The state decides how often and how hard: fresh or empty,
 * settled or fighting for the position, winning or losing the exchange.
 */
import { Pos } from '../../../shared/ids';
import type { MatchState } from '../../../shared/state';
import { POSITIONS } from '../../../sim/grapple';
import { massOf } from '../../../sim/combat/weight';
import { type Quat, type Vec, clampN, q4, qaxis, qmul, qrot, sat, smooth, v3, vmad, vset } from '../../core/q';
import type { FView, FighterAnim } from '../fighter';
import { CLAV, HUNCH } from '../goals';

const U = v3(), F = v3(), R = v3(), X = v3(), Q: Quat = q4(), Q2: Quat = q4();
/** 0..1 from three whole numbers. */
function dice(a: number, b: number, c: number): number { let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b) ^ Math.imul(c + 13, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
/** One lane of bursts: about one every `every` seconds, each `lasts` long. Quick to take hold, slower to let go. */
interface Beat { e: number; kind: number; a: number; b: number; n: number }
function beat(o: Beat, t: number, who: number, lane: number, every: number, lasts: number, /** share of the bursts he still has in him: the period itself must not change with it, or the clock would race */ keep = 1): Beat {
  const x = t / every + dice(who, lane, 99), n = Math.floor(x), len0 = Math.min(0.9, lasts / every), at = dice(n, who * 8 + lane, 1) * (1 - len0), y = (x - n - at) / len0; o.n = n; o.kind = dice(n, who * 8 + lane, 2); o.a = dice(n, who * 8 + lane, 3) * 2 - 1; o.b = dice(n, who * 8 + lane, 4);
  o.e = y <= 0 || y >= 1 ? 0 : smooth(0, 0.3, y) * (1 - smooth(0.42, 1, y)) * (0.65 + 0.35 * o.b) * sat((keep - dice(n, who * 8 + lane, 5)) * 8 + 1); return o;
}
const BT: Beat = { e: 0, kind: 0, a: 0, b: 0, n: 0 };
/** How many of his bursts a man still has in him. */
const left = (stamina: number): number => 1 - 0.62 * sat((0.65 - stamina) / 0.5);
/** Turn o about an axis given in its own frame. */
function tilt(o: Quat, x: number, y: number, z: number): void { const l = Math.hypot(x, y, z); if (l < 1e-5) return; vset(X, x / l, y / l, z / l); qrot(X, o, X); qaxis(Q, X[0], X[1], X[2], l); qmul(Q2, Q, o); o.set(Q2); }

export class Effort {
  /** Metres added to each hand and foot after its grip has been found: a hand that lets go and takes hold again, a foot set anew. */ readonly nudge = [0, 1].map(() => [0, 1, 2, 3].map(() => v3()));
  /** On the feet: how far each man shifts his stance, x and z; the footwork turns it into steps. */ readonly shift = [v3(), v3()];
  private readonly jolt = [0, 0]; private work = 0; /** how fast the pair is being walked, m/s, as their bodies feel it; and how that changes */ private drive = 0; private surge = 0;
  forget(): void { this.jolt.fill(0); this.work = 0; this.drive = this.surge = 0; }

  apply(s: MatchState, f: readonly [FighterAnim, FighterAnim], v: readonly [FView, FView], dt: number, moving: boolean, p: number): void {
    const g = s.grapple, P = POSITIONS[g.pos], sub = g.sub, strainNow = moving ? 0.45 + 0.75 * Math.abs(g.contest) + (Math.abs(g.contest) < 0.35 ? 0.35 : 0) : sub.id ? 0.4 + 0.5 * sub.tightness + 0.5 * sub.danger + 0.3 * sub.defense : 0.3 + 0.3 * Math.abs(g.posture) + 0.2 * g.pressure;
    this.work += (strainNow - this.work) * (1 - Math.exp(-dt / 0.12)); { const was = this.drive; this.drive += ((P.standing ? g.driveV : 0) - this.drive) * (1 - Math.exp(-dt / 0.09)); this.surge += ((this.drive - was) / dt - this.surge) * (1 - Math.exp(-dt / 0.06)); }
    const quiet = moving ? 0.45 : sub.id ? 0.6 : 1; // a technique is under way: the bursts stay out of its road
    for (let i = 0; i < 2; i++) {
      const G = f[i].g, me = v[i].s, k = f[i].rig.k, top = i === g.top, t = v[i].tick / 60, fresh = 0.35 + 0.65 * me.stamina, tired = sat((0.62 - me.stamina) / 0.5), o = v[1 - i].s, N = this.nudge[i]; for (const n of N) n.fill(0); this.shift[i].fill(0);
      // something asked for that did not come off: he is seen to have tried
      const failed = g.cd[i] > 14 ? 1 : 0; this.jolt[i] += (failed - this.jolt[i]) * (1 - Math.exp(-dt / (failed ? 0.05 : 0.11))); const J = this.jolt[i] * fresh;
      qrot(F, G.pelvisQ, vset(F, 0, 0, 1)); qrot(R, G.pelvisQ, vset(R, 1, 0, 0)); qrot(U, G.pelvisQ, vset(U, 0, 1, 0)); // his own front, left and spine
      const amp = quiet * fresh * (0.75 + 0.5 * this.work) * (P.standing ? 1.15 : 1.5), hold = me.guard ? 1.35 : 1;
      if (P.standing) this.load(i, G, top ? 1 : -1, k, massOf(me) / (massOf(me) + massOf(o)));
      if (P.standing) this.stand(i, G, N, t, k, amp * hold, top, g.pos as Pos, me.stamina, J);
      else if (top) this.above(i, G, N, t, k, amp * hold, g.pressure, g.pos as Pos, me.stamina, J);
      else this.below(i, G, N, t, k, amp * hold, g.posture, g.pos as Pos, me.stamina, J, moving);
      // answering the other man: what he throws at you comes back a moment later
      const r = beat(BT, t - 0.17, 1 - i, 0, this.pace(P.standing, !top), 0.62, left(o.stamina)), back = r.e * amp * 0.5; tilt(G.chestQ, 0.05 * back * (r.kind - 0.3), 0.09 * back * r.a, 0.05 * back * r.a);
      // muscles at the limit shake: nine times a second, in the limbs first
      const shake = sat((this.work - 0.72) * 1.7) * (0.6 + 0.4 * tired); if (shake > 0) { const w = (h: number): number => Math.sin(t * 57 + h * 2.1 + i * 1.3) * 0.6 + Math.sin(t * 71 + h * 3.7) * 0.4; for (let l = 0; l < 4; l++) { N[l][0] += 0.0035 * shake * w(l); N[l][1] += 0.003 * shake * w(l + 5); } G.pelvis[1] += 0.0022 * shake * w(9); tilt(G.headQ, 0.012 * shake * w(11), 0.01 * shake * w(12), 0); }
      // breath: chest and shoulders; an empty man heaves, and whoever lies on him goes up and down with him
      const b = Math.sin(v[i].breath * 6.283), hot = Math.max(1 - me.stamina, me.body.wind); G.d[HUNCH] += 0.02 * b * (0.4 + hot * 1.6); tilt(G.chestQ, -0.03 * b * (0.35 + 1.3 * hot), 0, 0); for (let q = 0; q < 2; q++) G.d[CLAV + q * 2 + 1] += 0.05 * b * (0.3 + 1.5 * hot);
      const ob = Math.sin(v[1 - i].breath * 6.283), oh = Math.max(1 - o.stamina, o.body.wind); if (top && !P.standing && !P.neutral) { G.pelvis[1] += 0.006 * ob * (0.4 + oh) * k; tilt(G.chestQ, -0.018 * ob * (0.4 + oh), 0, 0); }
      // exhaustion: the head hangs, the back rounds, he lies on what he holds
      if (tired > 0) { tilt(G.headQ, 0.3 * tired * (P.standing || top ? 1 : -0.35), 0.1 * tired * Math.sin(t * 0.9 + i * 2), 0.12 * tired * Math.sin(t * 0.63 + i)); G.d[HUNCH] += 0.16 * tired * (P.standing || top ? 1 : 0); if (P.standing) G.pelvis[1] -= 0.02 * tired * k; }
      if (moving && p > 0.02) { const c = g.contest, mine = i === g.mover ? c : -c; vmad(G.pelvis, G.pelvis, F, 0.02 * mine * Math.sin(t * 9.1 + i) * k); }
   
    }
  }
  /** Who drives leans in low behind it, head and chest first, legs far back; who is driven is stood up straight, sits against it with his hips and gives way step by step. `part`: his share of the weight of both. */
  private load(i: number, G: FighterAnim['g'], sign: number, k: number, part: number): void {
    const v = this.drive * sign, a = clampN(this.surge * sign, -3, 3), in_ = sat(v / 0.8 + 0.12 * Math.max(0, a)), back = sat(-v / 0.8 + 0.16 * Math.max(0, -a)), w = 1.5 - part; void i;
    if (in_ > 0.01) { const up = 1 - 0.85 * smooth(0.25, 0.7, -qrot(X, G.chestQ, vset(X, 0, 0, 1))[1]); /* who is bent over double already does not bend further: his chest would go through his thigh */ G.pelvis[1] -= 0.07 * in_ * up * k; vmad(G.pelvis, G.pelvis, F, -0.07 * in_ * k); tilt(G.pelvisQ, 0.12 * in_ * up, 0, 0); tilt(G.chestQ, 0.3 * in_ * up, 0, 0); tilt(G.headQ, 0.1 * in_, 0, 0); G.d[HUNCH] += 0.08 * in_; }
    if (back > 0.01) { G.pelvis[1] -= 0.035 * back * w * k; vmad(G.pelvis, G.pelvis, F, 0.03 * back * w * k); tilt(G.chestQ, -0.2 * back * w, 0, 0); tilt(G.headQ, -0.06 * back * w, 0, 0); }
  }
  private pace(standing: boolean, below: boolean): number { return standing ? 1.25 : below ? 1.35 : 1.7; }

  /** Tied up on the feet: hands swim for the inside, foreheads fight for position, weight goes in and out, both step. */
  private stand(i: number, G: FighterAnim['g'], N: Vec[], t: number, k: number, a: number, top: boolean, pos: Pos, stamina: number, J: number): void {
    const b = beat(BT, t, i, 0, this.pace(true, false), 0.62, left(stamina)), e = b.e * a, s = b.a < 0 ? -1 : 1, low = pos === Pos.FrontHeadlock || pos === Pos.SingleLegHold || pos === Pos.DoubleLegShot || pos === Pos.SingleLegShot ? 0.6 : 1;
    if (b.kind < 0.34) { G.pelvis[1] -= 0.055 * e * low * k; vmad(G.pelvis, G.pelvis, F, 0.06 * e * k); tilt(G.chestQ, 0.13 * e, 0.05 * s * e, 0); } // sinks and drives in
    else if (b.kind < 0.62) { vmad(G.pelvis, G.pelvis, F, -0.055 * e * k); G.pelvis[1] -= 0.02 * e * k; tilt(G.chestQ, 0.09 * e, 0.16 * s * e, 0.06 * s * e); this.shift[i][0] -= F[0] * 0.07 * e; this.shift[i][2] -= F[2] * 0.07 * e; } // hips back and pulls
    else { vmad(G.pelvis, G.pelvis, R, 0.06 * s * e * k); tilt(G.pelvisQ, 0, 0.12 * s * e, 0); tilt(G.chestQ, 0, 0.2 * s * e, 0.09 * s * e); this.shift[i][0] += R[0] * 0.09 * s * e; this.shift[i][2] += R[2] * 0.09 * s * e; } // turns him
    const h = beat(BT, t, i, 1, 1.6, 0.5, left(stamina)), he = h.e * a; tilt(G.headQ, 0.1 * he, 0.26 * h.a * he, 0.16 * h.a * he); tilt(G.chestQ, 0.03 * he, 0.05 * h.a * he, 0);
    const locked = pos === Pos.BodyLock || pos === Pos.RearStanding || pos === Pos.SingleLegHold || pos === Pos.FrontHeadlock; if (!(locked && top)) this.regrip(i, G, N, t, a, 2, stamina, 0.075, pos === Pos.FrontHeadlock && !top ? 0.8 : 1.15);
    const w = Math.sin(t * 1.3 + i * 2.2) * 0.6 + Math.sin(t * 0.71 + i) * 0.4; this.shift[i][0] += R[0] * 0.035 * w; this.shift[i][2] += R[2] * 0.035 * w; vmad(G.pelvis, G.pelvis, R, 0.018 * w * k);
    if (J > 0.02) { vmad(G.pelvis, G.pelvis, F, 0.05 * J * k); G.pelvis[1] -= 0.04 * J * k; tilt(G.chestQ, 0.14 * J, 0.1 * J, 0); }
  }
  /** On top: weight dropped and shifted, knees and hands set anew, the head driven in. */
  private above(i: number, G: FighterAnim['g'], N: Vec[], t: number, k: number, a: number, press: number, pos: Pos, stamina: number, J: number): void {
    const b = beat(BT, t, i, 0, this.pace(false, false), 0.7, left(stamina)), e = b.e * a, s = b.a < 0 ? -1 : 1, up = 1 - press;
    if (b.kind < 0.4) { G.pelvis[1] += 0.022 * e * k; vmad(G.pelvis, G.pelvis, U, 0.045 * e * k); tilt(G.chestQ, 0.1 * e * (0.6 + 0.6 * press), 0, 0.05 * s * e); } // up on the toes and heavy again
    else if (b.kind < 0.75) { vmad(G.pelvis, G.pelvis, R, 0.05 * s * e * k); tilt(G.pelvisQ, 0, 0.08 * s * e, 0.07 * s * e); tilt(G.chestQ, 0, 0.13 * s * e, 0.06 * s * e); } // weight to one side
    else { vmad(G.pelvis, G.pelvis, U, -0.045 * e * k); tilt(G.chestQ, -0.07 * e * (0.4 + up), 0.07 * s * e, 0); } // hips back
    // a knee or a foot looks for better ground
    const c = beat(BT, t, i, 3, 2.6, 0.42, left(stamina)), q = c.a < 0 ? 2 : 3; if (c.e > 0 && G.pos[q][1] < 0.16) { const w = c.e * a; vmad(N[q], N[q], R, (q === 2 ? 1 : -1) * 0.075 * w * k); vmad(N[q], N[q], F, 0.05 * (c.kind - 0.5) * w); N[q][1] += 0.035 * w; }
    const h = beat(BT, t, i, 1, 1.9, 0.6); tilt(G.headQ, 0.09 * h.e * a, 0.24 * h.a * h.e * a, 0.1 * h.a * h.e * a);
    this.regrip(i, G, N, t, a, 2, stamina, 0.085, pos === Pos.BackControl ? 0.55 : 1);
    const w = Math.sin(t * 0.93 + 1) * 0.6 + Math.sin(t * 1.61) * 0.4; vmad(G.pelvis, G.pelvis, R, 0.014 * w * k); G.pelvis[1] -= 0.02 * press * k;
    if (J > 0.02) { vmad(G.pelvis, G.pelvis, U, 0.07 * J * k); G.pelvis[1] += 0.03 * J * k; tilt(G.chestQ, 0.1 * J, 0.12 * J, 0); }
  }
  /** Underneath: he bumps, he shrimps, he frames, he looks for an angle. Good frames make room that can be seen; a flattened man is flat. */
  private below(i: number, G: FighterAnim['g'], N: Vec[], t: number, k: number, a: number, posture: number, pos: Pos, stamina: number, J: number, moving: boolean): void {
    const seated = pos === Pos.ButterflyGuard || pos === Pos.SeatedFence || pos === Pos.BackControl, prone = pos === Pos.Turtle || pos === Pos.BackMount || pos === Pos.SprawlPos, b = beat(BT, t, i, 0, this.pace(false, true), 0.62, left(stamina)), e = b.e * a * (1 + 0.25 * posture), s = b.a < 0 ? -1 : 1;
    if (seated) { vmad(G.pelvis, G.pelvis, R, 0.04 * s * e * k); tilt(G.chestQ, (b.kind - 0.4) * 0.22 * e, 0.17 * s * e, 0.1 * s * e); }
    else if (prone) { if (b.kind < 0.5) { G.pelvis[1] += 0.05 * e * k; vmad(G.pelvis, G.pelvis, U, -0.05 * e * k); } else { vmad(G.pelvis, G.pelvis, R, 0.06 * s * e * k); tilt(G.pelvisQ, 0, 0, 0.1 * s * e); } tilt(G.chestQ, 0, 0.1 * s * e, 0.08 * s * e); }
    else if (b.kind < 0.36) { G.pelvis[1] += 0.08 * e * k; tilt(G.pelvisQ, -0.12 * e, 0, 0); tilt(G.chestQ, 0.04 * e, 0.07 * s * e, 0); } // bump
    else if (b.kind < 0.74) { vmad(G.pelvis, G.pelvis, R, 0.095 * s * e * k); G.pelvis[1] += 0.02 * e * k; tilt(G.pelvisQ, 0, 0.26 * s * e, 0.06 * s * e); tilt(G.chestQ, 0, 0.14 * s * e, -0.05 * s * e); } // half a shrimp
    else { tilt(G.chestQ, 0.09 * e, 0.22 * s * e, 0); G.pelvis[1] += 0.02 * e * k; } // turns into him
    { const c = beat(BT, t, i, 3, 1.8, 0.5, left(stamina)), q = c.a < 0 ? 2 : 3, w = c.e * a; if (w > 0) { vmad(N[q], N[q], U, -0.05 * w * k * (c.kind < 0.5 ? 1 : -1)); N[q][1] += 0.05 * w * k; vmad(N[q], N[q], R, (q === 2 ? 1 : -1) * 0.05 * (c.b - 0.4) * w); } } // legs climb, clamp, walk
    const h = beat(BT, t, i, 1, 1.7, 0.55); tilt(G.headQ, -0.06 * h.e * a, 0.3 * h.a * h.e * a, 0.1 * h.a * h.e * a); this.regrip(i, G, N, t, a, 2, stamina, 0.09, 1);
    if (!moving && !prone && !seated) { const room = Math.max(0, posture), flat = Math.max(0, -posture); vmad(G.pelvis, G.pelvis, U, -0.07 * room * k); tilt(G.pelvisQ, 0, 0.2 * room, 0); tilt(G.chestQ, 0.07 * room - 0.05 * flat, 0.1 * room, 0); }
    if (J > 0.02) { G.pelvis[1] += 0.075 * J * k; vmad(G.pelvis, G.pelvis, R, 0.05 * J * k); tilt(G.pelvisQ, -0.08 * J, 0.2 * J, 0); tilt(G.chestQ, 0, 0.12 * J, 0); }
  }
  /** One hand comes off, is fought for, and takes hold again. */
  private regrip(i: number, G: FighterAnim['g'], N: Vec[], t: number, a: number, lane: number, stamina: number, far: number, often: number): void {
    const b = beat(BT, t, i, lane, 1.55 / often, 0.44, left(stamina)), h = b.a < 0 ? 0 : 1; if (b.e <= 0) return; const e = b.e * a, out = h ? -1 : 1; qrot(X, G.chestQ, vset(X, 0.45 * out * (b.kind - 0.25), 0.55 * (b.b - 0.35), -0.55)); vmad(N[h], N[h], X, far * 1.5 * e); G.pole[h][1] += 0.5 * e * (b.kind - 0.4); G.pole[h][0] += 0.3 * out * e;
  }
}
