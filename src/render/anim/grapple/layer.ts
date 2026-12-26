/**
 * Plays MatchState.grapple on both bodies. The state machine is one joint thing, so the picture is too: which key
 * poses, which frame and how far along all come from state; this file only adds what flesh does in between -
 * steps in the clinch, weight, strain, breath, blows and the closing of a submission.
 */
import { ActionKind, Guard, Limb, Move, Pos, SubStage } from '../../../shared/ids';
import { STRIKES } from '../../../sim/combat/strikes';
import type { MatchState } from '../../../shared/state';
import { LANDING, POSITIONS, moveFrames } from '../../../sim/grapple';
import { type Quat, clampN, qaxis, qmul, qrot, sat, smooth, q4, v3, vcopy, vset } from '../../core/q';
import type { FView, FighterAnim } from '../fighter';
import { FL, Goals, HUNCH } from '../goals';
import { type Frame, PairPlayer, type PairKeyGoals, toWorld } from '../pair';
import { Blows } from './blows';
import { Effort } from './effort';
import { Struggle } from './struggle';
import { Squeeze } from './squeeze';
import { Mat } from './mat';
import { type Movement, along, going, hold, movements, rest, takes } from './mats';
import type { Track } from './track';
import { type PoseStore, poseStore } from './poseStore';
import { POSES, POSES_UP, SUBS, SUBS_AT, clipFor } from './poses';

const lerpF = (a: Frame, b: Frame, t: number, o: Frame): Frame => { o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t; const d = b.yaw - a.yaw; o.yaw = a.yaw + (d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * t; return o; };
const EASE = { linear: (t: number) => t, smooth: (t: number) => t * t * (3 - 2 * t), in: (t: number) => t * t, out: (t: number) => t * (2 - t), fall: (t: number) => t * (0.3 + 0.7 * t) };
/** From 0 to 1 with a given speed at each end. Keys in the middle of a move are places a body passes through, not places it stops. */
const through = (t: number, m0: number, m1: number): number => { const q = t * t, c = q * t; return (c - 2 * q + t) * m0 + 3 * q - 2 * c + (c - q) * m1; };
const copy = (f: Frame): Frame => ({ x: f.x, z: f.z, yaw: f.yaw });
const X = v3(), Q: Quat = q4(), Q2: Quat = q4(), B = v3();

export class GrappleLayer {
  private readonly pp: PairPlayer; private readonly stand: [Goals, Goals] = [new Goals(), new Goals()]; private readonly fs: Frame = { x: 0, z: 0, yaw: 0 }; private readonly fe: Frame = { x: 0, z: 0, yaw: 0 }; 
  /** how far the top man has postured up */ private up = 0; private dt = 1 / 60; private was = false; private readonly blows = [new Blows(), new Blows()];
  private readonly store: PoseStore;
  constructor(private readonly f: [FighterAnim, FighterAnim]) { this.store = poseStore(f[0].rig, f[1].rig); this.pp = new PairPlayer([f[0].solver, f[1].solver], [f[0].g, f[1].g], this.store.cache); this.mat = new Mat(f, this.store); }
  /** 0..1: a submission is closed (squeeze.ts). */ get tight(): number { return this.held || this.hold ? this.squeeze.tight : 0; }
  /** A submission is on the picture: on its way, closed or being let go where they are. Going somewhere else has a blend of its own (fighter.ts). */ get holding(): boolean { return this.was && (this.held !== null || this.hold !== null); }
  /** For the checks: poses that had to be solved in the middle of a frame. */ get late(): number { return this.pp.late; }
  private readonly mat: Mat;
  static active(s: MatchState): boolean { return s.grapple.pos !== Pos.None; }

  /** Without a worker: solve one unseen pose while nothing is happening, so the first takedown of the night does not cost a frame. */
  prepare(): void { const w = this.store.spare(); if (w) { this.pp.key('', w[0], w[1], w[2]); this.pp.late--; } }
  private base(pos: Pos, top: number, side: number): PairKeyGoals | null { const p = POSES[pos]; return !p ? null : POSITIONS[pos].standing ? this.pp.key('', p, top, side === 1) : this.store.ready(rest(pos, top)!) ? this.mat.track(rest(pos, top)!, side).first : this.pp.key('', p, top, side === 1); }

  /** Returns false when there is no picture for this state (then the standing layer carries on). `standing(i)` fills fighter i's own goals as if free. */
  update(prev: MatchState, curr: MatchState, al: number, dt: number, v: [FView, FView], standing: (i: number) => void): boolean {
    this.dt = dt;  const g = curr.grapple, a = prev.grapple, same = a.pos === g.pos && a.move === g.move && a.top === g.top, from = this.base(g.pos, g.top, g.side); if (!from) return false;
    // moveFrames returns shared objects: take what we need from the older state first
    let mp = moveFrames(prev); const p0 = mp.p, s0 = copy(mp.start), e0 = copy(mp.end); mp = moveFrames(curr); const entry = mp.entry, p1 = mp.p; if (same) { lerpF(s0, mp.start, al, this.fs); lerpF(e0, mp.end, al, this.fe); } else { lerpF(mp.start, mp.start, 0, this.fs); lerpF(mp.end, mp.end, 0, this.fe); }
    for (const f of this.f) if (entry) f.solver.close = false; else f.solver.closeUp(); // still rushing at each other they move like standing men; from contact on, like men who hold each other
    const spot = g.pos * 4 + g.top * 2 + g.side; if (spot !== this.at) { this.at = spot; this.store.hurry(movements().filter((m) => m.top === g.top && m.way.startsWith(`m${g.pos}:`) || m.way === `u${g.pos}` && m.top === g.top)); this.away = null; this.hold = null; this.up = 0; } // a new position starts bare
    const p = same ? p0 + (p1 - p0) * al : p1, moving = g.move !== Move.None, exit = moving && g.to === Pos.None, pp = this.pp;
    if (moving) { if (this.held || this.hold) this.squeeze.drop(); /* somebody has got away with something: there is no hold any more, wherever the movement ends */ this.held = this.hold = null; if (p > 0.7) { this.away = null; this.up = 0; } } // if it fails and runs back it runs back to the bare position
    const low = !entry && !(moving && POSITIONS[g.pos].standing) ? !POSITIONS[g.pos].standing : false, way = moving ? going(g) : null, laid = way && this.store.ready(way) ? this.mat.track(way, g.side) : null, onMat = laid ? p <= laid.until : low && !moving && this.store.ready(rest(g.pos as Pos, g.top)!);
    for (const f of this.f) f.laid = onMat;
    if (onMat) {
      for (const f of this.f) f.lying = false; if (way && laid) { this.hold = null; this.up = g.move === Move.PostureUp && POSES_UP[g.pos as Pos] ? p : 0; this.mat.lay(`${way.id}${g.side}`, laid, p, this.fs, dt); } else this.lie(curr, dt);
      this.calm += ((moving ? 0 : 1) - this.calm) * (1 - Math.exp(-dt / 0.08)); this.flesh(curr, dt, v, moving, p); this.steps(curr, dt, v, moving, entry); for (let i = 0; i < 2; i++) this.f[i].dressPair(v[i], 1); this.shield(curr, dt); this.mat.place(this.effort.nudge); for (let i = 0; i < 2; i++) if (this.f[i].onWay(dt)) this.mat.where(i);
      this.squeeze.tap(curr, this.f, v, dt); this.pp.adopt();
      for (let i = 0; i < 2; i++) { this.f[1].solver.bare = i === 0; this.blows[i].play(this.f[i], v[i], this.f[1 - i].solver, true, dt, () => { /* flesh.ts parts them, a little every tick */ }, POSITIONS[g.pos].standing ? 1 - smooth(0.08, 0.3, p) : 1); } this.was = true; return true;
    } this.mat.off();
    if (moving) {
      // One path: where they are, the key poses of the movement, where it leads. Coming together it begins with two standing men, letting go it ends with them.
      const free = entry || exit; if (free) for (let i = 0; i < 2; i++) { const f = this.f[i]; if (entry && f.lying) { f.falling(g.mt / 60, this.stand[i]); continue; } f.feet.over = entry ? this.steps0(i) : null; f.shot = entry && i === g.mover && (g.move === Move.ShootDouble || g.move === Move.ShootSingle) ? 1 : 0; standing(i); f.shot = 0; f.feet.over = null; this.stand[i].copy(f.g); }
      if (!entry) for (const f of this.f) f.lying = false;
      const to = exit ? null : this.base(g.to as Pos, g.toTop, g.toSide) ?? from, role = g.mover === g.top ? 0 : 1, K = clipFor(g.pos, g.move, role)?.keys ?? [], m = g.toSide === 1; /* the whole movement goes to the side he chose, not to the old side and then across */
      let i = 0; while (i < K.length && p > K[i].t) i++; const last = i >= K.length, ta = i ? K[i - 1].t : 0, tb = last ? 1 : K[i].t, ka = i ? (last && laid ? laid.last : pp.key('', K[i - 1].pose, g.top, m)) : entry ? null : this.away ?? from, kb = last ? to : pp.key('', K[i].pose, g.top, m), fa = this.fs, fb = last && !exit ? this.fe : this.fs;
      const t = sat((p - ta) / Math.max(1e-4, tb - ta)), ease = last ? undefined : K[i].ease, u = ease ? EASE[ease](t) : through(t, i > 0 ? 1 : 0, last ? 0 : 1);
      if (!ka) pp.mixStanding(this.stand, kb ?? from, fb, u); else if (!kb) pp.mixStanding(this.stand, ka, fa, 1 - u); else { pp.mix(ka, fa, kb, fb, u); if (!POSITIONS[g.pos].standing) pp.turnOver(); }
    } else this.settled(curr, from);
    this.calm += ((moving ? 0 : 1) - this.calm) * (1 - Math.exp(-dt / 0.08)); pp.calm = this.calm; this.flesh(curr, dt, v, moving, p); this.steps(curr, dt, v, moving, entry); for (let i = 0; i < 2; i++) this.f[i].dressPair(v[i], 1); pp.finish(moving && p > 0.5 ? g.toTop : g.top, 3, dt); this.squeeze.tap(curr, this.f, v, dt);
    for (let i = 0; i < 2; i++) this.blows[i].play(this.f[i], v[i], this.f[1 - i].solver, !POSITIONS[g.pos].standing, dt, () => { pp.clear(i as 0 | 1); }, moving && !entry && !exit && POSITIONS[g.pos].standing && !POSITIONS[g.to].standing ? 1 - smooth(0.08, 0.3, p) : 1); this.was = true; return true;
  }
  /** The hold on the picture: its four keys (from, setup, locked, finishing) and which submission it is. Outlives the submission until the grip has been let go. */
  private calm = 0; private hold: PairKeyGoals[] | null = null; private holdId = 0; private readonly squeeze = new Squeeze();
  /** Where the bodies really are when something new begins, if that is not the bare position: sat up to punch, or still in a hold. */
  private away: PairKeyGoals | null = null; private at = -1;
  /** On the canvas and nobody is going anywhere: in the bare position, sat up to hit, or some way into a hold. Each of these is a movement too, and he is somewhere in it. */
  private inHold = ''; private lie(s: MatchState, dt: number): void {
    const g = s.grapple, sub = g.sub, top = g.top, M = this.mat, deep = sub.id && sub.stage !== SubStage.None ? hold(g.pos as Pos, sub.id, sub.attacker, top) : null, into = deep && this.store.ready(deep) ? deep : null, at = `${g.pos}:${top}${g.side}`;
    if (this.heldAt !== at) { this.held = null; this.heldAt = at; } if (into) { const id = `${into.id}${g.side}`; if (!this.held || this.inHold !== id) { this.inHold = id; this.squeeze.start(); this.up = 0; this.held = M.track(into, g.side); this.heldWay = into; } }
    if (this.held) { M.lay(this.inHold, this.held, along(this.heldWay!, this.squeeze.step(s, into !== null, dt, takes(this.heldWay!))), this.fs, dt); if (!into && this.squeeze.depth <= 0) this.held = null; return; }
    const way = rest(g.pos as Pos, top)!, want = POSES_UP[g.pos as Pos] ? smooth(0.6, 0.15, g.pressure) : 0, sp = dt * 2.4; this.up += Math.max(-sp, Math.min(sp, want - this.up)); M.lay(`${way.id}${g.side}`, M.track(way, g.side), this.up, this.fs, dt);
  }
  private heldAt = ''; private held: Track | null = null; private heldWay: Movement | null = null;
  private settled(s: MatchState, from: PairKeyGoals): void {
    const g = s.grapple, sub = g.sub, pp = this.pp, m = g.side === 1, d = sub.id ? SUBS_AT[`${sub.id}:${g.pos}:${sub.attacker === g.top ? 'top' : 'bottom'}`] ?? SUBS_AT[`${sub.id}:${g.pos}`] ?? SUBS[sub.id as keyof typeof SUBS] : undefined, on = d !== undefined && sub.stage !== SubStage.None, id = sub.id * 2 + (sub.attacker === g.top ? 1 : 0);
    if (on && (!this.hold || this.holdId !== id)) { this.hold = [this.away ?? from, pp.key('', d.setup, g.top, m), pp.key('', d.locked, g.top, m), pp.key('', d.finishing, g.top, m)]; this.holdId = id; this.squeeze.start(); this.up = 0; }
    if (this.hold) {
      const depth = this.squeeze.step(s, on, this.dt); if (!on) this.hold[0] = from;
      const K = this.hold, q = Math.min(2, Math.floor(depth)), near = Math.round(depth); this.away = near ? K[near] : null; pp.mix(K[q], this.fs, K[q + 1], this.fs, smooth(0, 1, depth - q)); pp.turnOver(); if (!on && this.squeeze.depth <= 0) this.hold = null; return;
    }
    const u = POSES_UP[g.pos as Pos], want = u ? smooth(0.6, 0.15, g.pressure) : 0; // he only sits up when he has stopped driving his weight in
    this.up += (want - this.up) * (1 - Math.exp(-this.dt * 5)); const k = u && this.up > 0.01 ? pp.key('', u, g.top, m) : null; this.away = k && this.up > 0.5 ? k : null; if (k) pp.mix(from, this.fs, k, this.fs, smooth(0, 1, this.up)); else pp.mix(from, this.fs, from, this.fs, 0);
  }
  /** Posture and work on top of the authored pose: see effort.ts for the work. */
  private flesh(s: MatchState, dt: number, v: [FView, FView], moving: boolean, p: number): void {
    const g = s.grapple; if (!POSITIONS[g.pos].neutral && (!moving || p < 0.5)) for (let i = 0; i < 2; i++) { // broken posture folds a man, good frames open him
      const G = this.f[i].g, top = i === g.top, po = (top ? (isGuardLike(g.pos) ? -g.posture * 0.16 : -0.06 * (1 - g.pressure)) : g.posture * 0.08) * (moving ? 1 - smooth(0.2, 0.5, p) : 1); vset(X, 1, 0, 0); qrot(X, G.chestQ, X); qaxis(Q, X[0], X[1], X[2], po); qmul(Q2, Q, G.chestQ); G.chestQ.set(Q2); if (top) G.d[HUNCH] += po * 0.4;
    }
    const held = this.held !== null || this.hold !== null; if (held) this.squeeze.before(this.f); this.effort.apply(s, this.f, v, dt, moving, p); this.struggle.apply(s, this.f, this.mat, this.effort.nudge, dt, moving, p); if (held) this.squeeze.apply(s, this.f, this.effort.nudge); this.pp.nudge = this.effort.nudge; this.impact(s, dt, moving, p);
  }
  /** Seconds since somebody was put on the canvas, who, and how hard. */ private hit = 9; private hitMan = 0; private hitBy = 0;
  /** The canvas hits back: a man who lands is driven flat, his head and shoulders whip, arms and legs fly up and fall; whoever put him there comes down on him. */
  private impact(s: MatchState, dt: number, moving: boolean, p: number): void {
    const g = s.grapple, how = moving ? HARD[g.move] : undefined; if (how && p >= LANDING && this.hit > 0.8) { this.hit = Math.min(0.1, ((p - LANDING) * g.mdur) / 60); this.hitMan = 1 - g.mover; this.hitBy = how; } else if (this.hit < 9) this.hit += dt; if (this.hit > 1.5) return;
    const t = this.hit, blow = (t / 0.045) * Math.exp(1 - t / 0.045) * this.hitBy, fly = Math.sin(Math.PI * sat(t / 0.26)) * this.hitBy, whip = Math.sin(Math.PI * sat((t - 0.02) / 0.2)) * this.hitBy, turn = (o: Quat, a: number): void => { vset(X, 1, 0, 0); qrot(X, o, X); qaxis(Q, X[0], X[1], X[2], a); qmul(Q2, Q, o); o.set(Q2); };
    const v = this.f[this.hitMan].g, N = this.effort.nudge[this.hitMan], a = this.f[1 - this.hitMan].g; vset(X, 0, 0, 1); qrot(X, v.chestQ, X); const supine = X[1] > 0.2; // on his back the head goes back, on his belly it is thrown forward
    v.pelvis[1] -= 0.015 * blow; v.d[HUNCH] += 0.12 * blow; turn(v.headQ, (supine ? -0.4 : 0.3) * whip); turn(v.chestQ, (supine ? -0.09 : 0.08) * whip); for (let l = 0; l < 4; l++) { N[l][1] += (l < 2 ? 0.07 : 0.12) * fly * (l & 1 ? 0.8 : 1); qrot(X, v.chestQ, vset(X, (l & 1 ? -1 : 1) * 0.09, 0, 0)); N[l][0] += X[0] * fly; N[l][2] += X[2] * fly; }
    { const on = smooth(0, 0.12, t) * (1 - smooth(0.35, 1.5, t)) * Math.min(1, this.hitBy); turn(a.chestQ, 0.12 * on); turn(a.headQ, 0.1 * on); a.pelvis[1] -= 0.01 * on; } // he stays where he has come down, his weight on the other, and sits up when he has his breath
    turn(a.chestQ, 0.08 * whip); a.pelvis[1] -= 0.012 * blow; turn(a.headQ, 0.12 * whip);
  }
  /** Underneath and under fire: hands up, or elbows down, for as long as he holds his guard; and when it is beaten open his arms are out of the way. */
  /** Hands have weight: they come up and go down, they are not there. */ private readonly coverV = [[0, 0, 0], [0, 0, 0]];
  private shield(s: MatchState, dt: number): void {
    const g = s.grapple; for (let i = 0; i < 2; i++) { const f = s.fighters[i], c = this.mat.cover[i], under = i !== g.top && !g.sub.id && f.action.kind !== ActionKind.Strike && g.move === Move.None, want = [under && f.guard === Guard.High ? 1 : 0, under && f.guard === Guard.Low ? 1 : 0, under && f.guardOut > 0 ? 0.9 * smooth(0, 16, f.guardOut) : 0]; if (want[2] > 0) want[0] = want[1] = 0; for (let q = 0; q < 3; q++) { const e = q === 2 && want[q] > c[q] ? 34 : 20, u = this.coverV[i], h = Math.min(dt, 1 / 30); u[q] = (u[q] + (want[q] - c[q]) * e * e * h) / (1 + 2 * e * h + e * e * h * h); c[q] = clampN(c[q] + u[q] * h, 0, 1); } }
  }
  private readonly effort = new Effort(); private readonly struggle = new Struggle();
  /** Where the ball of each foot belongs in the pose they are heading for: [x, z, yaw]. */
  private spots(G: Goals, R: FighterAnim['rig']): [number, number, number][] { return [0, 1].map((j) => { const l = FL + j, t = R.id[j ? 'toeR' : 'toeL'] * 3, a = R.leg[j].end * 3; vset(X, R.rest[t] - R.rest[a], 0, R.rest[t + 2] - R.rest[a + 2]); qrot(X, G.q[l], X); vset(B, 0, 0, 1); qrot(B, G.q[l], B); return [G.pos[l][0] + X[0], G.pos[l][2] + X[2], Math.atan2(B[0], B[2])]; }); }
  /** Coming together the standing layer walks: this is where to. Known from the second frame on. */
  private readonly ahead: ([number, number, number][] | null)[] = [null, null]; private steps0(i: number): [number, number, number][] | null { return this.ahead[i]; }
  /** On the feet the pair pose says where the feet belong; the footwork system walks them there. */
  private steps(s: MatchState, dt: number, v: [FView, FView], moving: boolean, entry: boolean): void {
    const g = s.grapple, exit = moving && g.to === Pos.None, there = moving && !exit ? g.to : g.pos, here = POSITIONS[g.pos].standing && (!moving || exit || POSITIONS[g.to].standing); for (const f of this.f) { f.solver.plant.fill(false); f.walks = false; } this.ahead[0] = this.ahead[1] = null; if (!here) { this.pp.feet = null; this.low = true; return; }
    if (this.low) { this.low = false; for (const f of this.f) this.afoot(f); }
    if (entry) { const to = this.base(there as Pos, g.toTop, g.toSide)!; for (let i = 0; i < 2; i++) { toWorld(to.by[i].g, this.fe, this.tmp); this.ahead[i] = this.spots(this.tmp, this.f[i].rig); } }
    this.pp.feet = [0, 1].map((i) => {
      const f = this.f[i], G = f.g, R = f.rig, over = this.spots(G, R), sh = this.effort.shift[i], up = [0, 1].map((j) => G.pos[FL + j][1] > 0.2 * R.k && !(entry || exit) || (entry || exit) && f.feet.f[j].held), a = v[i].s.action; f.walks = true; for (const q of over) { q[0] += sh[0]; q[1] += sh[2]; } { const w = this.blows[i].stride; over[w.foot][0] += w.x; over[w.foot][1] += w.z; }
      if (!entry && !exit) { f.feet.over = over; for (let j = 0; j < 2; j++) if (f.feet.f[j].held !== up[j]) f.feet.hold(j, up[j]); f.feet.update(dt, v[i].x, v[i].z, v[i].yaw, Math.sin(g.yaw) * g.driveV * 0.8, Math.cos(g.yaw) * g.driveV * 0.8, 0, f.spot, 0.5, 0.2, [v[i].s.body.leftLeg, v[i].s.body.rightLeg], [0.12, 0.12], a.kind === ActionKind.Strike && STRIKES[a.strike].limb >= Limb.LeadLeg); f.feet.over = null; }
      return [0, 1].map((j) => (up[j] ? null : (o: Goals): void => { const q = f.feet.f[j]; o.pos[FL + j].set(q.ankle); o.q[FL + j].set(q.q); o.d[15 + (FL + j) * 11 + 10] = 1; f.solver.plant[j] = q.down; }));
    });
  }
  /** They have been on the canvas: the footwork system knows nothing of where their feet are now. */ private low = false;
  /** Getting up, his feet begin to walk from where they are on the screen, not from where they last stood. */
  private afoot(f: FighterAnim): void { const P = f.solver.pose, R = f.rig; for (let j = 0; j < 2; j++) { const toe = R.id[j ? 'toeR' : 'toeL'], q = P.W[R.leg[j].end]; vcopy(X, P.P[toe]); X[1] -= R.rest[toe * 3 + 1]; qrot(B, q, vset(B, 0, 0, 1)); f.feet.hold(j, true, X, Math.atan2(B[0], B[2]), q); f.feet.hold(j, false, undefined, undefined, q); } }
  private readonly tmp = new Goals();
  /** Called when nobody is holding anybody. */
  rest(): void { if (this.was) { this.mat.off(); this.held = null; this.pp.forget(); this.at = -1; this.hold = null; this.away = null; this.up = 0; for (const b of this.blows) b.forget(); for (const f of this.f) f.solver.close = false; this.was = false; this.effort.forget(); this.struggle.forget(); this.squeeze.forget(); this.low = false; this.hit = 9; this.pp.feet = null; } }
}
/** How hard a man comes down, by technique. */
const HARD: Partial<Record<number, number>> = { [Move.SuplexThrow]: 1.25, [Move.HipThrow]: 1.1, [Move.LateralDrop]: 1, [Move.FinishDouble]: 0.85, [Move.BodyLockTakedown]: 0.85, [Move.MatReturn]: 0.9, [Move.FinishSingle]: 0.65, [Move.RunThePipe]: 0.7, [Move.OutsideTrip]: 0.7, [Move.InsideTrip]: 0.7, [Move.Foot_Sweep]: 0.7, [Move.CatchKickSweep]: 0.75 };
const isGuardLike = (p: Pos): boolean => p === Pos.FullGuard || p === Pos.ClosedGuard || p === Pos.HalfGuard || p === Pos.ButterflyGuard;
