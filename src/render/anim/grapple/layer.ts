/**
 * Plays MatchState.grapple on both bodies. The state machine is one joint thing, so the picture is too: which key
 * poses, which frame and how far along all come from state; this file only adds what flesh does in between -
 * steps in the clinch, weight, strain, breath, blows and the closing of a submission.
 */
import { Move, Pos, SubStage } from '../../../shared/ids';
import type { MatchState } from '../../../shared/state';
import { POSITIONS, moveFrames } from '../../../sim/grapple';
import { type Quat, qaxis, qmul, qrot, sat, smooth, q4, v3, vset } from '../../core/q';
import type { FView, FighterAnim } from '../fighter';
import { FL, Goals, HUNCH } from '../goals';
import { type Frame, PairPlayer, type PairKeyGoals, toWorld } from '../pair';
import { Blows } from './blows';
import { type PoseStore, poseStore } from './poseStore';
import { POSES, POSES_UP, SUBS, SUBS_AT, clipFor } from './poses';

const lerpF = (a: Frame, b: Frame, t: number, o: Frame): Frame => { o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t; const d = b.yaw - a.yaw; o.yaw = a.yaw + (d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * t; return o; };
const EASE = { linear: (t: number) => t, smooth: (t: number) => t * t * (3 - 2 * t), in: (t: number) => t * t, out: (t: number) => t * (2 - t) };
/** From 0 to 1 with a given speed at each end. Keys in the middle of a move are places a body passes through, not places it stops. */
const through = (t: number, m0: number, m1: number): number => { const q = t * t, c = q * t; return (c - 2 * q + t) * m0 + 3 * q - 2 * c + (c - q) * m1; };
const copy = (f: Frame): Frame => ({ x: f.x, z: f.z, yaw: f.yaw });
const X = v3(), Q: Quat = q4(), Q2: Quat = q4(), B = v3();

export class GrappleLayer {
  private readonly pp: PairPlayer; private readonly stand: [Goals, Goals] = [new Goals(), new Goals()]; private readonly fs: Frame = { x: 0, z: 0, yaw: 0 }; private readonly fe: Frame = { x: 0, z: 0, yaw: 0 }; 
  private strain = 0; /** how far the top man has postured up */ private up = 0; private dt = 1 / 60; private was = false; private readonly blows = [new Blows(), new Blows()];
  private readonly store: PoseStore;
  constructor(private readonly f: [FighterAnim, FighterAnim]) { this.store = poseStore(f[0].rig, f[1].rig); this.pp = new PairPlayer([f[0].solver, f[1].solver], [f[0].g, f[1].g], this.store.cache); }
  /** For the checks: poses that had to be solved in the middle of a frame. */ get late(): number { return this.pp.late; }
  static active(s: MatchState): boolean { return s.grapple.pos !== Pos.None; }

  /** Without a worker: solve one unseen pose while nothing is happening, so the first takedown of the night does not cost a frame. */
  prepare(): void { const w = this.store.spare(); if (w) { this.pp.key('', w[0], w[1], w[2]); this.pp.late--; } }
  private base(pos: Pos, top: number, side: number): PairKeyGoals | null { const p = POSES[pos]; return p ? this.pp.key('', p, top, side === 1) : null; }

  /** Returns false when there is no picture for this state (then the standing layer carries on). `standing(i)` fills fighter i's own goals as if free. */
  update(prev: MatchState, curr: MatchState, al: number, dt: number, v: [FView, FView], standing: (i: number) => void): boolean {
    this.dt = dt;  const g = curr.grapple, a = prev.grapple, same = a.pos === g.pos && a.move === g.move && a.top === g.top, from = this.base(g.pos, g.top, g.side); if (!from) return false;
    // moveFrames returns shared objects: take what we need from the older state first
    let mp = moveFrames(prev); const p0 = mp.p, s0 = copy(mp.start), e0 = copy(mp.end); mp = moveFrames(curr); const entry = mp.entry, p1 = mp.p; if (same) { lerpF(s0, mp.start, al, this.fs); lerpF(e0, mp.end, al, this.fe); } else { lerpF(mp.start, mp.start, 0, this.fs); lerpF(mp.end, mp.end, 0, this.fe); }
    for (const f of this.f) if (entry) f.solver.close = false; else f.solver.closeUp(); // still rushing at each other they move like standing men; from contact on, like men who hold each other
    const spot = g.pos * 4 + g.top * 2 + g.side; if (spot !== this.at) { this.at = spot; this.away = null; this.hold = null; this.up = 0; } // a new position starts bare
    const p = same ? p0 + (p1 - p0) * al : p1, moving = g.move !== Move.None, exit = moving && g.to === Pos.None, pp = this.pp;
    if (moving) { this.hold = null; if (p > 0.7) { this.away = null; this.up = 0; } } // if it fails and runs back it runs back to the bare position
    if (moving) {
      // One path: where they are, the key poses of the movement, where it leads. Coming together it begins with two standing men, letting go it ends with them.
      const free = entry || exit; if (free) for (let i = 0; i < 2; i++) { const f = this.f[i]; if (entry && f.lying) { this.stand[i].copy(f.lieG); continue; } f.feet.over = entry ? this.steps0(i) : null; standing(i); f.feet.over = null; this.stand[i].copy(f.g); }
      if (!entry) for (const f of this.f) f.lying = false;
      const to = exit ? null : this.base(g.to, g.toTop, g.toSide) ?? from, role = g.mover === g.top ? 0 : 1, K = clipFor(g.pos, g.move, role)?.keys ?? [], m = g.toSide === 1; /* the whole movement goes to the side he chose, not to the old side and then across */
      let i = 0; while (i < K.length && p > K[i].t) i++; const last = i >= K.length, ta = i ? K[i - 1].t : 0, tb = last ? 1 : K[i].t, ka = i ? pp.key('', K[i - 1].pose, g.top, m) : entry ? null : this.away ?? from, kb = last ? to : pp.key('', K[i].pose, g.top, m), fa = this.fs, fb = last && !exit ? this.fe : this.fs;
      const t = sat((p - ta) / Math.max(1e-4, tb - ta)), ease = last ? undefined : K[i].ease, u = ease ? EASE[ease](t) : through(t, i > 0 ? 1 : 0, last ? 0 : 1);
      if (!ka) pp.mixStanding(this.stand, kb ?? from, fb, u); else if (!kb) pp.mixStanding(this.stand, ka, fa, 1 - u); else pp.mix(ka, fa, kb, fb, u);
    } else this.settled(curr, from);
    this.flesh(curr, dt, v, moving, p); this.steps(curr, dt, v, moving, entry); for (let i = 0; i < 2; i++) this.f[i].dressPair(v[i], 1); pp.finish(moving && p > 0.5 ? g.toTop : g.top, 3, dt);
    for (let i = 0; i < 2; i++) this.blows[i].play(this.f[i], v[i], this.f[1 - i].solver, !POSITIONS[g.pos].standing, dt, () => { pp.clear(i as 0 | 1); }); this.was = true; return true;
  }
  /** The hold on the picture: its four keys (from, setup, locked, finishing), which submission it is and how deep, 0..3. Outlives the submission until the grip has been let go. */
  private hold: PairKeyGoals[] | null = null; private holdId = 0; private depth = 0;
  /** Where the bodies really are when something new begins, if that is not the bare position: sat up to punch, or still in a hold. */
  private away: PairKeyGoals | null = null; private at = -1;
  private settled(s: MatchState, from: PairKeyGoals): void {
    const g = s.grapple, sub = g.sub, pp = this.pp, m = g.side === 1, d = sub.id ? SUBS_AT[`${sub.id}:${g.pos}:${sub.attacker === g.top ? 'top' : 'bottom'}`] ?? SUBS_AT[`${sub.id}:${g.pos}`] ?? SUBS[sub.id as keyof typeof SUBS] : undefined, on = d !== undefined && sub.stage !== SubStage.None, id = sub.id * 2 + (sub.attacker === g.top ? 1 : 0);
    if (on && (!this.hold || this.holdId !== id)) { this.hold = [this.away ?? from, pp.key('', d.setup, g.top, m), pp.key('', d.locked, g.top, m), pp.key('', d.finishing, g.top, m)]; this.holdId = id; this.depth = 0; this.up = 0; }
    if (this.hold) {
      // stages jump in the state (a lock starts half tight, an escape is over in a tick); arms and legs get there at their own speed
      const want = on ? Math.min(3, sub.stage) - 1 + sat(sub.progress * 1.15) * (1 - 0.3 * sub.defense) : 0, sp = this.dt * (on ? 3.2 : 2.4); this.depth += Math.max(-sp, Math.min(sp, want - this.depth)); if (!on) this.hold[0] = from;
      const K = this.hold, q = Math.min(2, Math.floor(this.depth)), near = Math.round(this.depth); this.away = near ? K[near] : null; pp.mix(K[q], this.fs, K[q + 1], this.fs, smooth(0, 1, this.depth - q)); if (!on && this.depth <= 0) this.hold = null; return;
    }
    const u = POSES_UP[g.pos as Pos], want = u ? smooth(0.6, 0.15, g.pressure) : 0; // he only sits up when he has stopped driving his weight in
    this.up += (want - this.up) * (1 - Math.exp(-this.dt * 5)); const k = u && this.up > 0.01 ? pp.key('', u, g.top, m) : null; this.away = k && this.up > 0.5 ? k : null; if (k) pp.mix(from, this.fs, k, this.fs, smooth(0, 1, this.up)); else pp.mix(from, this.fs, from, this.fs, 0);
  }
  /** Weight, posture and strain on top of the authored pose. */
  private flesh(s: MatchState, dt: number, v: [FView, FView], moving: boolean, p: number): void {
    const g = s.grapple, work = moving ? 0.6 + 0.6 * Math.abs(g.contest) : g.sub.id ? 0.35 + 0.6 * g.sub.danger + 0.3 * g.sub.defense : 0.22 + 0.25 * g.pressure; this.strain += (work - this.strain) * Math.min(1, dt * 6);
    for (let i = 0; i < 2; i++) {
      const G = this.f[i].g, top = i === g.top, t = v[i].tick / 60, k = this.f[i].rig.k, q = this.strain * (top ? 0.8 : 1.15) * (0.6 + 0.4 * v[i].s.stamina), ph = i * 2.4; // two men never strain in time
      const n = (f: number, o: number): number => Math.sin(t * f + o + ph) * 0.55 + Math.sin(t * f * 1.83 + o * 2.1 + ph) * 0.45, quiver = this.strain > 0.7 ? Math.sin(t * 47 + ph) * 0.0025 * (this.strain - 0.7) : 0;
      G.pelvis[0] += (0.016 * n(3.1, 0) + quiver) * q * k; G.pelvis[2] += 0.016 * n(2.6, 1.3) * q * k; G.pelvis[1] += 0.008 * n(3.7, 2) * q * k - (top && !POSITIONS[g.pos].standing ? 0.04 * g.pressure : 0);
      const tilt = (o: Quat, ax: number, ay: number, az: number): void => { vset(X, ax, ay, az); const l = Math.hypot(ax, ay, az); if (l < 1e-5) return; vset(X, ax / l, ay / l, az / l); qrot(X, o, X); qaxis(Q, X[0], X[1], X[2], l); qmul(Q2, Q, o); o.set(Q2); };
      tilt(G.pelvisQ, 0.05 * n(2.3, 0.4) * q, 0.05 * n(1.9, 3) * q, 0); tilt(G.chestQ, 0.06 * n(2.9, 0.7) * q, 0.07 * n(2.2, 2.2) * q, 0.05 * n(2.6, 4) * q); tilt(G.headQ, 0.06 * n(2.1, 5) * q, 0.09 * n(1.7, 1) * q, 0);
      // broken posture folds a man, good frames open him
      if (!POSITIONS[g.pos].neutral) { const po = top ? (isGuardLike(g.pos) ? -g.posture * 0.16 : -0.06 * (1 - g.pressure)) : -g.posture * 0.08; if (!moving || p < 0.5) { tilt(G.chestQ, top ? po : -po, 0, 0); G.d[HUNCH] += top ? po * 0.4 : 0; } }
      for (let h = 0; h < 2; h++) { G.pole[h][0] += 0.12 * n(2.4, h * 3) * q; G.pole[h][2] += 0.12 * n(2.8, h * 2 + 1) * q; }
    }
  }
  /** Where the ball of each foot belongs in the pose they are heading for: [x, z, yaw]. */
  private spots(G: Goals, R: FighterAnim['rig']): [number, number, number][] { return [0, 1].map((j) => { const l = FL + j, t = R.id[j ? 'toeR' : 'toeL'] * 3, a = R.leg[j].end * 3; vset(X, R.rest[t] - R.rest[a], 0, R.rest[t + 2] - R.rest[a + 2]); qrot(X, G.q[l], X); vset(B, 0, 0, 1); qrot(B, G.q[l], B); return [G.pos[l][0] + X[0], G.pos[l][2] + X[2], Math.atan2(B[0], B[2])]; }); }
  /** Coming together the standing layer walks: this is where to. Known from the second frame on. */
  private readonly ahead: ([number, number, number][] | null)[] = [null, null]; private steps0(i: number): [number, number, number][] | null { return this.ahead[i]; }
  /** On the feet the pair pose says where the feet belong; the footwork system walks them there. */
  private steps(s: MatchState, dt: number, v: [FView, FView], moving: boolean, entry: boolean): void {
    const g = s.grapple, exit = moving && g.to === Pos.None, there = moving && !exit ? g.to : g.pos, here = POSITIONS[g.pos].standing && (!moving || exit || POSITIONS[g.to].standing); for (const f of this.f) { f.solver.plant.fill(false); f.walks = false; } this.ahead[0] = this.ahead[1] = null; if (!here) { this.pp.feet = null; return; }
    if (entry) { const to = this.base(there as Pos, g.toTop, g.toSide)!; for (let i = 0; i < 2; i++) { toWorld(to.by[i].g, this.fe, this.tmp); this.ahead[i] = this.spots(this.tmp, this.f[i].rig); } }
    this.pp.feet = [0, 1].map((i) => {
      const f = this.f[i], G = f.g, R = f.rig, over = this.spots(G, R), up = [0, 1].map((j) => G.pos[FL + j][1] > 0.2 * R.k && !(entry || exit) || (entry || exit) && f.feet.f[j].held), a = v[i].s.action; f.walks = true;
      if (!entry && !exit) { f.feet.over = over; for (let j = 0; j < 2; j++) if (f.feet.f[j].held !== up[j]) f.feet.hold(j, up[j]); f.feet.update(dt, v[i].x, v[i].z, v[i].yaw, 0, 0, 0, f.spot, 0.5, 0.2, [v[i].s.body.leftLeg, v[i].s.body.rightLeg], [0.12, 0.12], a.kind === 1 && a.strike >= 28); f.feet.over = null; }
      return [0, 1].map((j) => (up[j] ? null : (o: Goals): void => { const q = f.feet.f[j]; o.pos[FL + j].set(q.ankle); o.q[FL + j].set(q.q); o.d[15 + (FL + j) * 11 + 10] = 1; f.solver.plant[j] = q.down; }));
    });
  }
  private readonly tmp = new Goals();
  /** Called when nobody is holding anybody. */
  rest(): void { if (this.was) { this.pp.forget(); this.at = -1; this.hold = null; this.away = null; this.up = 0; for (const b of this.blows) b.forget(); for (const f of this.f) f.solver.close = false; this.was = false; this.strain = 0; this.pp.feet = null; } }
}
const isGuardLike = (p: Pos): boolean => p === Pos.FullGuard || p === Pos.ClosedGuard || p === Pos.HalfGuard || p === Pos.ButterflyGuard;
