/** Both fighters for one frame: interpolates the two sim states and runs whichever layer owns each body. No DOM, no WebGL. */
import { Dents } from './dent';
import type { MatchState } from '../../shared/state';
import { DT } from '../../shared/constants';
import { cloneState } from '../../shared/stateCodec';
import { likeOf } from '../../data/roster';
import { STRIKES } from '../../sim/combat/strikes';
import { onCourse } from '../../sim/combat/fight';
import { lockTick } from '../../sim/combat/move';
import { Finish, ActionKind, Guard, Limb, MatchPhase, Mode, RefSignal, Zone } from '../../shared/ids';
import { BREAK, DECISION, GLOVE_OUT, INTRO, READY, RISE, RISE_ON, RULES, STOPPED_TICKS } from '../../sim/match/timing';
import { CORNER_Z } from '../../sim/match/staging';
import { type Vec, smooth, v3, vlerp, vset } from '../core/q';
import type { Rig } from '../body/rig';
import type { ClipLibrary } from './clips';
import { FighterAnim, type FView, newView } from './fighter';
import { CapsuleSet, Pose } from './solver';
import { Face } from './face';
import type { Blow } from './live';
import { GrappleLayer } from './grapple/layer';
import { Steady } from './grapple/steady';
import { HEARING, INTROS, LISTENING, LOOSEN, LOSSES, WAITING, WINS, newAct, play, tended, drinking } from './stage';
import { Flesh } from './flesh';
import { Road } from './road';
import { Contacts, type SkinContact } from './grapple/contact';

const lerpA = (a: number, b: number, t: number): number => a + (b - a - 2 * Math.PI * Math.round((b - a) / (2 * Math.PI))) * t;
export function fillView(o: FView, p: MatchState, c: MatchState, i: number, al: number): FView {
  const a = p.fighters[i], b = c.fighters[i], cut = Math.hypot(b.x - a.x, b.z - a.z) > 0.5, k = cut ? 1 : al, L = (x: number, y: number): number => x + (y - x) * k;
  o.s = b; o.x = L(a.x, b.x); o.z = L(a.z, b.z); o.yaw = lerpA(a.yaw, b.yaw, k); o.vx = L(a.vx, b.vx); o.vz = L(a.vz, b.vz); o.hx = L(a.hx, b.hx); o.hy = L(a.hy, b.hy); o.hz = L(a.hz, b.hz);
  const same = a.action.kind === b.action.kind && a.action.strike === b.action.strike && b.action.t > a.action.t;
  o.t = same ? L(a.action.t, b.action.t) : Math.max(0, b.action.t - 1 + k); o.reactT = b.react.t > a.react.t ? L(a.react.t, b.react.t) : Math.max(0, b.react.t - 1 + k); o.modeT = b.modeT > a.modeT ? L(a.modeT, b.modeT) : b.modeT;
  o.tx = same ? L(a.action.tx, b.action.tx) : b.action.tx; o.ty = same ? L(a.action.ty, b.action.ty) : b.action.ty; o.tz = same ? L(a.action.tz, b.action.tz) : b.action.tz;
  o.breath = a.breath + (b.breath - a.breath - Math.round(b.breath - a.breath)) * k; o.tick = c.tick - (1 - k) * Math.max(1, c.tick - p.tick); return o;
}
/** Yes: the head goes down and comes up, `n` times, from tick 0 on. */ const nodAt = (t: number, n: number): number => { if (t <= 0 || t >= n * 22) return 0; const u = (t % 22) / 22; return (0.24 - 0.07 * Math.floor(t / 22)) * Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 2; };
/** Ticks after a stoppage at which the picture comes back to the winner from the replays: he has not stood still meanwhile. */ const AGAIN = 384;
/** Ticks men tied up need to stand where their hold wants them, from nothing. */ const SETTLE = 40;
export class MatchAnim {
  readonly f: [FighterAnim, FighterAnim]; readonly v: [FView, FView] = [newView(), newView()];
  readonly head: [Vec, Vec] = [v3(), v3()]; private readonly lx = [0, 0]; private readonly lz = [0, 0]; private readonly blow = [0, 0]; private readonly seam = [0, 0]; private started = false; private readonly pair: GrappleLayer; private n = 0;
  /** `keep`: this one is still the same man as in the pair before. He goes on breathing where he was; only the other is new. */
  constructor(rigs: [Rig, Rig], readonly roster: [number, number], lib: ClipLibrary, keep?: { from: MatchAnim; who: 0 | 1 }) { const one = (i: 0 | 1): FighterAnim => (keep?.who === i ? keep.from.f[i] : new FighterAnim(rigs[i], roster[i], lib)); this.f = [one(0), one(1)]; for (const i of [0, 1]) this.f[i].foe = { k: rigs[1 - i].k, height: rigs[1 - i].height }; this.was = [new Pose(rigs[0]), new Pose(rigs[1])]; this.road = [new Road(rigs[0]), new Road(rigs[1])]; if (keep) { const { from: o, who: w } = keep; this.was[w] = o.was[w]; this.road[w] = o.road[w]; this.face[w] = o.face[w]; this.lx[w] = o.lx[w]; this.lz[w] = o.lz[w]; this.v[w] = o.v[w]; vset(this.head[w], o.head[w][0], o.head[w][1], o.head[w][2]); this.acts[w] = o.acts[w]; this.greet[w] = o.greet[w]; this.menu = o.menu; this.set = o.set; this.shift = o.shift; this.tick = o.tick; this.started = o.started; this.fresh[1 - w] = true; } this.pair = new GrappleLayer(this.f); this.touch = new Contacts([this.f[0].solver, this.f[1].solver]); this.flesh = new Flesh([this.f[0].solver, this.f[1].solver]); } /** Nobody is inside anybody. */ private readonly flesh: Flesh;
  /** Expressions, blinking and gaze. Bearded mouths move less: the beard is a separate shell. */ readonly face: [Face, Face] = [new Face(1), new Face(2)];
  private readonly touch: Contacts;
  /** Put into the picture beside a man who was already there: he starts in his place, the other does not start again. */ private readonly fresh = [false, false];
  /** The menus show these two before there is a fight: in their stance, and whoever has just been chosen shows himself. `set` is what is left of that stance when the introduction takes over. */ menu = false; private set = 0; readonly greet = [1e9, 1e9];
  /** Whatever sways goes by the tick, and a fight begins at tick 0. What the menu was ahead is given back slowly, or both would twitch as it begins. */ private shift = 0; begin(first: number): void { this.shift += this.tick - first; this.tick = NaN; this.menu = false; }
  /** Where skin is pressed this frame, strongest first (`anim/grapple/contact.ts`). Read the first `contactCount`, keep none of them. */
  get contacts(): readonly SkinContact[] { return this.touch.list; } get contactCount(): number { return this.touch.count; }
  /** Whoever else stands in the cage: falling men land on him, not in him. */
  set others(o: readonly CapsuleSet[]) { for (const f of this.f) f.others = o; }
  /** The wrists the referee has at the decision, and how firmly (0: he has not). */ readonly wrists: readonly [Vec, Vec] = [v3(), v3()]; readonly grips = [0, 0];
  private readonly acts = [newAct(), newAct()]; private overAt = -1;
  /** Behaviour around the fighting: introductions, the stare, gloves, stools, winning and losing. From the phase clock alone. */
  private stage(s: MatchState): void {
    const t = s.phaseT, A = s.fighters[0], B = s.fighters[1]; if (this.menu) this.set = 1;
    /* beside the results he goes on from what he was doing, and does it again now and then */ if (s.phase !== MatchPhase.Over) this.overAt = -1; else if (this.overAt < 0) this.overAt = s.tick - (s.finish >= Finish.UnanimousDecision && s.finish <= Finish.Draw ? DECISION.end - DECISION.reveal - 215 : STOPPED_TICKS - AGAIN);
    for (let i = 0; i < 2; i++) {
      const m = this.f[i].mood, f = s.fighters[i], up = f.mode === Mode.Standing || f.mode === Mode.Walkout, who = likeOf(f.def, 'stage'), do_ = (q: [number, unknown][], from: number): void => { m.act = play(q as Parameters<typeof play>[0], (t - from) / 60, this.acts[i]); }; m.ease = 0; m.act = null; m.sit = 0; m.touch = 0; m.stare = 0; if (s.phase !== MatchPhase.Decision) { m.lifted = -1; m.grip = m.lift = this.grips[i] = 0; } if (this.menu) { this.greet[i] += 1; m.act = play(INTROS[who], (this.greet[i] - 24) / 60, this.acts[i]); m.set = this.set * (1 - Math.max(this.acts[i].w[0], this.acts[i].w[1])); m.tended = m.nod = m.glance = m.rise = 0; continue; } m.set = m.tended = m.nod = m.glance = m.rise = m.drink = 0;
      if (s.phase === MatchPhase.Intro) {
        m.touch = smooth(0, GLOVE_OUT, s.rules.gloves[i]); // out as long as he holds it out, back when he takes it back
        m.stare = smooth(INTRO.go + 30, INTRO.go + 90, t);
        if (t < INTRO.go) { do_(i === 0 ? (t < INTRO.red ? INTROS[who] : WAITING) : t < INTRO.red ? WAITING : INTROS[who], (i === 0) === t < INTRO.red ? (i === 0 ? INTRO.blue + 20 : INTRO.red + 20) : i === 0 ? INTRO.red : 0); { const a = this.acts[i], q = 1 - smooth(INTRO.go - 40, INTRO.go, t); a.w[0] *= q; a.w[1] *= q; a.pitch *= q; a.nod *= q; a.turn *= q; a.dip *= q; a.bounce *= q; } /* whatever he was doing, he is done with it when it is time to go */ m.set = 0.06 * smooth(10, 60, t) * (1 - smooth(INTRO.go - 30, INTRO.go, t)) * (1 - Math.max(this.acts[i].w[0], this.acts[i].w[1])); } else { m.set = t >= INTRO.marks && Math.abs(f.z) > 2 ? 1 /* skipped: he comes out of his corner ready */ : smooth(INTRO.marks - 22, INTRO.marks + 24, t); if (t > INTRO.rules - 20 && t < INTRO.marks) { do_(LISTENING[(who + 2 * i) % 4], INTRO.rules - 20); const a = this.acts[i], q = 1 - smooth(INTRO.touch - 30, INTRO.touch, t); a.w[0] *= q; a.w[1] *= q; a.pitch *= q; a.nod *= q; a.turn *= q; const w = smooth(INTRO.rules - 6, INTRO.rules + 30, t) * (1 - smooth(RULES[3] + INTRO.rules, RULES[3] + INTRO.rules + 30, t)), to = Math.atan2(s.ref.x - f.x, s.ref.z - f.z) - f.yaw, side = Math.max(-0.9, Math.min(0.9, to - 2 * Math.PI * Math.round(to / (2 * Math.PI)))); m.glance = side * w * (i === 0 ? 0.35 + 0.65 * smooth(8, 26, t - INTRO.rules - RULES[1]) * (1 - smooth(60, 80, t - INTRO.rules - RULES[1])) : 0.35 + 0.65 * smooth(8, 26, t - INTRO.rules - RULES[2]) * (1 - smooth(55, 75, t - INTRO.rules - RULES[2]))); m.nod = nodAt(t - INTRO.rules - RULES[1 + i] - 38, 2); } } // his hands go up as he steps away from the gloves
        if (s.rules.glove === 3 - i && s.rules.gloveT > 0) { const u = (s.tick - s.rules.gloveT) / 60; if (u > 0.2 && u < 1.5) m.glance += 0.3 * Math.sin((u - 0.2) * 12) * smooth(0.2, 0.4, u) * (1 - smooth(1.1, 1.5, u)); } // made a fool of: he shakes his head
        if (t >= INTRO.marks) m.nod = nodAt(s.ref.t - READY.ask[i] - 16, 1);
      } else if (s.phase === MatchPhase.RoundBreak) { m.ease = 1; const still = Math.hypot(f.vx, f.vz) < 0.03 && Math.abs(Math.abs(f.z) - CORNER_Z) < 0.1; m.sit = still && t > 200 && t < BREAK.up ? 1 : 0; m.rise = t >= BREAK.up && t < BREAK.up + RISE && f.mode === Mode.Walkout ? (t - BREAK.up + 0.5) / RISE : 0; if (m.rise) { const e = i ? 1 : -1; vset(m.seat, 0, 0, e * CORNER_Z); vset(m.stand, 0, 0, e * (CORNER_Z - RISE_ON)); } m.rest = (t - 260) / 60; m.tended = tended(t); m.drink = m.sit ? drinking(t) : 0; if (t >= BREAK.up + RISE) { do_(LOOSEN, BREAK.up + RISE); m.set = Math.max(0.55 * smooth(BREAK.up + RISE, BREAK.up + RISE + 80, t) * (1 - 0.8 * Math.max(this.acts[i].w[0], this.acts[i].w[1])), smooth(BREAK.walkOut - 40, BREAK.cut + 6, t)); m.stare = smooth(BREAK.up + 60, BREAK.up + 160, t); } if (s.ref.signal === RefSignal.Ready) m.nod = nodAt(s.ref.t - READY.ask[i] - 16, 1); }
      else if (s.phase === MatchPhase.Stopped && up) { m.ease = 1; if (s.winner === i) do_(WINS[who], t < AGAIN ? 0 : AGAIN); else do_(LOSSES[who], 0); }
      else if (s.phase >= MatchPhase.Decision && up) {
        m.ease = 1; const after = t - DECISION.reveal, cards = s.phase === MatchPhase.Decision, rx = s.ref.x - f.x, rz = s.ref.z - f.z, near = Math.hypot(rx, rz) < 1 && Math.hypot(f.vx, f.vz) < 0.25 && t > 70, side = rx * Math.cos(f.yaw) - rz * Math.sin(f.yaw) > 0 ? 0 : 1; if (m.grip < 0.02) m.lifted = side;
        // he has both of them by the wrist while the cards are read; one goes up, the other is let go
        const has = cards && near && (after < 18 || (s.winner === i ? after < 190 : false)); m.grip = Math.max(0, Math.min(1, m.grip + (has ? 1 / 40 : -1 / 34))); m.lift = s.winner === i ? smooth(4, 34, after) : 0; this.grips[i] = smooth(0, 1, m.grip);
        if (cards && after < 0) do_(HEARING[i], 0); else if (s.winner === i) do_(WINS[who], cards ? DECISION.reveal + 215 : t - ((s.tick - this.overAt) % 620)); else if (s.winner >= 0) do_(LOSSES[who], DECISION.reveal + 30); const a = this.acts[i]; if (m.act && m.lifted >= 0) a.w[m.lifted] *= 1 - this.grips[i];
      }
    }
    if (!this.menu && this.set > 0) { this.set = Math.max(0, this.set - 1 / 80); const q = smooth(0, 1, this.set); this.f.forEach((f, i) => { f.mood.set = Math.max(f.mood.set, q * (1 - Math.max(this.acts[i].w[0], this.acts[i].w[1]))); }); }
    const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, h = 1.28 * (this.f[0].rig.k + this.f[1].rig.k) / 2; for (let i = 0; i < 2; i++) { const f = s.fighters[i], d = Math.hypot(f.x - mx, f.z - mz) || 1, ux = (f.x - mx) / d, uz = (f.z - mz) / d, far = Math.max(0.055, d - 0.60 * this.f[i].rig.k); /* where they meet; from further off, as far as his arm goes */ vset(this.f[i].touchAt, mx + ux * far, h, mz + uz * far); }
  }
  /** Solve a few pair poses ahead of time. */
  warm(n: number): void { for (let i = 0; i < n; i++) this.pair.prepare(); }
  /** Where the skin of the two gives way to each other, for the picture (dent.ts). Null for bodies that have not been measured. */ dent(dt?: number): Dents | null { if (this.dents === undefined) this.dents = this.f.every((f) => f.pose.rig.skin) ? new Dents(this.f[0], this.f[1]) : null; this.dents?.update(dt); return this.dents; } private dents: Dents | null | undefined;
  pose(i: number): Pose { return this.f[i].pose; }
  private readonly drawnCaps: (CapsuleSet | null)[] = [null, null]; /** The body as it is drawn, in simple volumes, for the light. */ caps(i: number): CapsuleSet { const p = this.f[i].pose, c = this.drawnCaps[i] ??= new CapsuleSet(p); c.update(); return c; }
  /**
   * One picture. The bodies are solved once for every tick of the simulation, from the states both screens share, and only the finished
   * poses are interpolated to the moment of the picture. So nothing that has a memory (steps, seams, blinking) ever learns how fast
   * this machine draws: 30 and 144 pictures a second show the same movement at the same moment.
   */
  update(p: MatchState, c: MatchState, alpha: number, dt: number): void {
    const frozen = p === c, gap = c.tick - this.tick; let n = 0;
    if (frozen) { this.owed += dt; while (this.owed >= DT - 1e-6 && n++ < 4) { this.owed -= DT; this.step(p, c, 1); } if (!this.started) this.step(p, c, 1); this.owed = Math.min(this.owed, DT); if (this.tick < 0) { this.tick = c.tick; this.past = cloneState(c); } /* the first picture counts as well: a slow screen would lose a tick here that a quick one draws */ }
    else if (gap !== 0 || !this.started) {
      // pictures that were never drawn: their ticks happened all the same, and the state before this one says where to
      if (this.started && gap > 1 && gap <= 40 && this.past) for (let k = 1; k < gap; k++) { const u = k / (gap - 1); this.step(this.past, p, u); }
      else if (gap > 40) this.started = false;
      const anew = !this.started; this.step(p, c, 1);
      // Picked up in the middle of a hold (a reload, a hidden tab): the feet have no history, so they find their places before anybody looks.
      if (anew && GrappleLayer.active(c)) for (let k = 0; k < SETTLE; k++) this.step(c, c, 1);
      this.tick = c.tick; this.past = cloneState(c);
    }
    const a = frozen ? 1 : alpha; for (let i = 0; i < 2; i++) { const f = this.f[i]; (f.drawn ??= new Pose(f.rig)).between(this.was[i], this.road[i].out, a); if (!frozen) { fillView(this.v[i], p, c, i, alpha); this.besides(i); } f.headCentre(this.head[i], f.drawn); }
    for (const i of [0, 1]) if (this.grips[i] > 0) { const f = this.f[i], P = f.solver.pose, n = f.mood.lifted ? 'R' : 'L'; vlerp(this.wrists[i], P.P[P.rig.id['hand' + n]], P.P[P.rig.id['farm' + n]], 0.12); }
  }
  private tick = -1; private owed = 0; private past: MatchState | null = null; private readonly was: [Pose, Pose]; /** What is drawn: everything below decides where a body should be, this is how it gets there. */ readonly road: [Road, Road];
  /** Everything else in the picture is as far behind as the bodies: where they stand and what they are doing, for whoever draws it. */ look(p: MatchState, c: MatchState, alpha: number): void { for (const i of [0, 1]) { fillView(this.v[i], p, c, i, alpha); this.besides(i); } }
  private readonly aside: [Vec, Vec] = [v3(), v3()]; private readonly face2 = [0, 0];
  private besides(i: number): void { const v = this.v[i], a = this.aside[i], d = Math.hypot(a[0], a[2]); if (d < 1e-4) return; v.x += a[0]; v.z += a[2]; v.yaw = lerpA(v.yaw, this.face2[i], Math.min(1, d / 0.25)); }
  /** The simulation lets a standing man walk onto one who is down. Drawn, he stands beside the body and looks at it. */
  private standClear(c: MatchState, i: number, dt: number): void {
    const f = c.fighters[i], o = c.fighters[1 - i], a = this.aside[i], v = this.v[i]; let x = v.x + a[0], z = v.z + a[2], tx = 0, tz = 0;
    if (this.started && !c.grapple.pos && f.mode === Mode.Standing && (o.mode === Mode.KnockedDown || o.mode === Mode.Unconscious) && o.modeT > 30) {
      const by = this.f[1 - i].solver.caps.by, body = [by.head, by.shoulders, by.chest, by.belly, by.pelvis]; 
      // close enough to hit him: beside his shoulders, on a side both screens know from the record of the fall
      const S = by.shoulders, P = by.pelvis, sx = (S.a[0] + S.b[0]) / 2, sz = (S.a[2] + S.b[2]) / 2, ax = sx - (P.a[0] + P.b[0]) / 2, az = sz - (P.a[2] + P.b[2]) / 2, al = Math.hypot(ax, az) || 1, side = o.fall.seed < 0.5 ? 1 : -1, w = al > 0.12 ? 1 - smooth(0.55, 0.85, Math.hypot(v.x - o.x, v.z - o.z)) : 0, gx = sx + (az / al) * side * 0.5 * this.f[i].rig.k, gz = sz - (ax / al) * side * 0.5 * this.f[i].rig.k; x = v.x + (gx - v.x) * w; z = v.z + (gz - v.z) * w;
      for (let n = 0; n < 8; n++) for (const q of body) { if (!q) continue; const ex = q.b[0] - q.a[0], ez = q.b[2] - q.a[2], l = ex * ex + ez * ez, u = l > 1e-8 ? Math.max(0, Math.min(1, ((x - q.a[0]) * ex + (z - q.a[2]) * ez) / l)) : 0, dx = x - q.a[0] - ex * u, dz = z - q.a[2] - ez * u, d = Math.hypot(dx, dz) || 1e-3, r = q.r + 0.31 * this.f[i].rig.k; if (d < r) { x += (dx / d) * (r - d) * 0.7; z += (dz / d) * (r - d) * 0.7; } }
      tx = x - v.x; tz = z - v.z; const m = by.shoulders; this.face2[i] = Math.atan2((m.a[0] + m.b[0]) / 2 - x, (m.a[2] + m.b[2]) / 2 - z);
    }
    if (f.action.kind === ActionKind.Strike && STRIKES[f.action.strike].limb >= Limb.LeadLeg && f.action.t > 2) { tx = a[0]; tz = a[2]; } /* on one leg nobody walks round anybody */ const ex = tx - a[0], ez = tz - a[2], e = Math.hypot(ex, ez), step = Math.min(e, 1.6 * dt, e * 9 * dt + 0.0005); if (e > 1e-6) { a[0] += (ex / e) * step; a[2] += (ez / e) * step; } if (!this.started) a[0] = a[2] = 0; this.besides(i);
  }
  /**
   * Both men as bodies. Everything above says what each wants to do; here his weight has its say, the blow that has just landed goes
   * through him, and where the two touch they push each other. Holds have a contact solver of their own (grapple/press.ts), falls theirs.
   */
  private weigh(c: MatchState, held: boolean, cut: readonly boolean[]): void {
    const F = this.f, up = [0, 1].map((i) => !held && !cut[i] && this.started && !F[i].grounded && c.fighters[i].mode === Mode.Standing);
    for (let i = 0; i < 2; i++) { const f = F[i]; if (!up[i]) { f.live.clear(); continue; } f.ready(this.v[i]); f.live.begin(f.solver.pose); }
    for (let i = 0; i < 2; i++) { const b = up[i] ? F[i].shock.fresh : null, w = this.due[i]; if (w.m > 0) { if (up[i]) F[i].live.strike(w, this.v[i].yaw); w.m = 0; } if (!b) continue; F[i].shock.fresh = null; w.m = b.m; w.region = b.region; w.spot = b.spot; w.result = b.result; w.big = b.big; vset(w.n, b.n[0], b.n[1], b.n[2]); const a = c.fighters[1 - i].action, d = a.kind === ActionKind.Strike ? STRIKES[a.strike] : null; if (d && up[1 - i]) { const lead = c.fighters[1 - i].stance === 0 ? 0 : 1; F[1 - i].live.recoil((d.limb & 1) === 0 ? lead : 1 - lead, b.n, Math.min(1.3, b.m), d.limb >= Limb.LeadLeg); } }
    for (let n = 0; n < 2; n++) for (let i = 0; i < 2; i++) if (up[i]) F[i].live.half(up[1 - i] ? F[1 - i].live : null, up[1 - i] ? F[1 - i].solver.caps : null);
    for (let i = 0; i < 2; i++) if (up[i]) { F[i].live.dress(F[i].solver, F[i].solver.plant); F[i].human(); F[i].flow(this.v[i], DT); F[i].settle(DT); } else { F[i].human(); F[i].flow(this.v[i], DT); }
    if (cut[0] || cut[1]) this.flesh.clear(); this.flesh.held = held; this.flesh.tight = held ? this.pair.tight : 0; this.flesh.part([F[0].stands, F[1].stands], [F[0].lands, F[1].lands], [F[0].corner, F[1].corner], [F[0].grounded, F[1].grounded]); for (let m = 0; m < 2; m++) if (!held) for (let i = 0; i < 2; i++) { const v = this.flesh.shove[m][i], l = Math.hypot(v[0], v[2]); if (l < 1e-5) continue; const k = Math.min(1, 0.008 / l); F[m].feet.f[i].x += v[0] * k; F[m].feet.f[i].z += v[2] * k; } for (let i = 0; i < 2; i++) { F[i].drew(); if (!held || !this.pair.holding) this.steady[i].forget(); else if (this.steady[i].keep(F[i].solver, DT)) F[i].goesOnFrom(); } for (let m = 0; m < 2; m++) if (!held || F[m].walks) for (let i = 0; i < 2; i++) if (F[m].tangled(i)) this.flesh.let(m, 2 + i);
  }
  private readonly steady = [new Steady(), new Steady()];
  /** The blow that landed in this tick, for the body to feel in the next. */ private readonly due: [Blow, Blow] = [{ m: 0, region: 0, spot: 0, result: 0, n: v3(), big: 0 }, { m: 0, region: 0, spot: 0, result: 0, n: v3(), big: 0 }];
  /** One tick for both men. */
  private step(p: MatchState, c: MatchState, alpha: number): void {
    const dt = DT; for (let i = 0; i < 2; i++) this.was[i].copy(this.road[i].out);
    for (let i = 0; i < 2; i++) { fillView(this.v[i], p, c, i, alpha); this.standClear(c, i, dt); }
    for (const w of this.v) w.ahead = this.shift; if (this.shift) { for (const w of this.v) w.tick += this.shift; if (!this.menu) this.shift = Math.abs(this.shift) < 1 ? 0 : this.shift - Math.sign(this.shift) * 0.5; } const skipped = c.phase === p.phase && c.phase !== MatchPhase.Intro && c.phaseT - p.phaseT > c.tick - p.tick + 1; /* both agreed to go on: the picture cuts, also when a man happens to stand near where he is wanted next */ const cut = [0, 1].map((i) => !this.started || this.fresh[i] || skipped || Math.hypot(this.v[i].x - this.lx[i], this.v[i].z - this.lz[i]) > 0.5);
    for (let i = 0; i < 2; i++) { const f = this.f[i], w = this.v[i]; if (!this.started || this.fresh[i]) vset(this.head[i], w.x, 1.6 * f.rig.k, w.z); else f.headCentre(this.head[i], f.solver.pose); }
    for (let i = 0; i < 2; i++) { const o = c.fighters[1 - i]; vset(this.f[i].foeAt, o.x, 0, o.z); this.f[i].threat = o.action.kind === ActionKind.Strike || o.action.kind === ActionKind.Shoot || o.action.kind === ActionKind.TieUp; { const a = c.fighters[i].action; this.f[i].course = a.kind !== ActionKind.Strike || c.grapple.pos !== 0 || c.fighters[1 - i].mode !== Mode.Standing || (a.resolved < 0 && a.t < lockTick(a.startup)) || onCourse(c, i); } this.f[i].foeGuard = o.action.kind === ActionKind.Parry ? Guard.High : o.guard; this.f[i].shaken = (o.react.t < 32 || o.body.stunTicks > 0 || o.action.kind === ActionKind.Stunned || o.action.kind === ActionKind.Stumble) && o.headMove === 0; this.f[i].foeHurt = o.body.stunTicks > 0 ? 1 : Math.max(0, 0.6 * (o.body.head - c.fighters[i].body.head)); }
    this.stage(c); for (let i = 0; i < 2; i++) if (cut[i]) this.f[i].solver.forget(); else this.f[i].solver.begin(dt);
    if (GrappleLayer.active(c)) for (const f of this.f) f.solver.alone = false;
    const held = GrappleLayer.active(c) && this.pair.update(p, c, alpha, dt, this.v, (i) => this.f[i].update(this.v[i], dt, undefined, this.head[1 - i], cut[i]));
    // An opponent's blow can reach this screen when it is already half thrown. The limb is on its way at once, so that is a seam like any other.
    for (let i = 0; i < 2; i++) { const act = this.v[i].s.action, t = act.kind === ActionKind.Strike ? this.v[i].t : 0; if (held && t > this.blow[i] + dt * 60 + 3) this.seam[i] ^= 1; this.blow[i] = t; }
    if (held) for (let i = 0; i < 2; i++) { this.f[i].grounded = true; const g = c.grapple; this.f[i].finish(this.v[i], dt, this.seam[i] * 2 ** 40 + 8 * 4096 + g.pos * 1024 + g.move * 8 + g.top * 2 + g.side + (g.sub.id * 16 + g.sub.stage) * 65536 * 4, 0, true); this.lx[i] = this.v[i].x; this.lz[i] = this.v[i].z; }
    else { this.pair.rest(); if (++this.n % 4 === 0) this.pair.prepare(); }
    if (!held) for (let i = 0; i < 2; i++) { this.f[i].frame(this.v[i], dt, this.started ? this.f[1 - i].seen : undefined, this.head[1 - i], cut[i]); this.lx[i] = this.v[i].x; this.lz[i] = this.v[i].z; }
    this.weigh(c, held, cut);
    for (let i = 0; i < 2; i++) this.face[i].update(this.f[i].solver.pose, c, i, dt, this.head[1 - i], this.v[i].reactT, /full|goatee|moustache/.test(this.f[i].def.look.beard) ? 0.45 : 1);
    if (cut[0] || cut[1]) this.touch.clear(); this.touch.update(c, dt);
    for (let i = 0; i < 2; i++) { const f = this.f[i], r = c.fighters[i].react; if (!this.started || this.fresh[i]) this.road[i].clear(); this.road[i].step(f.solver.pose, f.lands, f.stands, cut[i], r.t < 5 ? Math.min(1, r.mag * 1.5) : 0, f.free4()); if (this.road[i].jumped) this.was[i].copy(this.road[i].out); }
    this.started = true; this.fresh.fill(false);
  }
}
